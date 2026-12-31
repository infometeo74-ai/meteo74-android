// Offline only. Compare the original audit with later validated observations
// from pack(). No model value from Previous Runs is used as an observation.
import {readFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {pathToFileURL} from 'node:url';
import {score} from '../supabase/functions/meteo74-audit/score.mjs';

function observations(day,samples) {
    const rows=[], ids=new Set();
    for(const s of samples) {
        if(ids.has(s.id))throw Error('Poste dupliqué');
        ids.add(s.id);
        const hours=new Map();
        for(const [key,field] of [['t1','T'],['t3','T'],['r1','RR1'],['r3','RR1']]) {
            for(const [h,value] of s[key]) {
                if(!Number.isInteger(h)||h<0||h>23||!Number.isFinite(value))
                    throw Error('Observation invalide');
                const row=hours.get(h)??{NUM_POSTE:s.id,LAT:s.lat,LON:s.lon,ALTI:s.z,
                    AAAAMMJJHH:Number(day.replaceAll('-',''))*100+h};
                if(field in row&&row[field]!==value)throw Error('Observations contradictoires');
                // pack only accepts QT=1 and QRR1=1. Never infer other fields.
                row[field]=value;
                row['Q'+field]=1;
                hours.set(h,row);
            }
        }
        rows.push(...hours.values());
    }
    return rows;
}
const iso=s=>s.replace(' ','T').replace(/\+00$/,'Z');
function series(rows,field) {
    return rows.filter(r=>r[field]).map(r=>[r.station,r.version,r.lead,r[field]])
        .sort((a,b)=>a.slice(0,3).join('/').localeCompare(b.slice(0,3).join('/')));
}
export function complete({day,samples,forecasts,initial}) {
    if(!initial.length||!forecasts.length||!samples.length)throw Error('Données absentes');
    const issued=forecasts.map(r=>({...r,cycle:iso(r.cycle),issued_at:iso(r.issued_at)}));
    const obs=observations(day,samples);
    const full=score(day,issued,obs).rows;
    const result=[];
    for(const field of ['temp','precip','wind','humidity','gust']) {
        const first=series(initial,field), next=series(full,field);
        if(!first.length)continue;
        let until=null;
        // A later snapshot replaces a whole metric only if the earlier
        // statistics can be reproduced for every station, version and lead.
        const count=groups=>groups.reduce((sum,g)=>sum+g[3].n,0);
        if(count(next)>count(first)) {
            for(let h=22;h>=0;h--) {
                const prefix=score(day,issued,obs.filter(x=>x.AAAAMMJJHH%100<=h));
                if(isDeepStrictEqual(JSON.parse(JSON.stringify(series(prefix.rows,field))),first)){until=h;break;}
            }
        }
        for(const [station,version,lead,m] of until===null?first:next) {
            const prior=first.find(([s,v,l])=>s===station&&v===version&&l===lead);
            result.push({day,station,version,lead,field,until,original:prior?.[3].n??null,...m});
        }
    }
    return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
    const rows=complete(JSON.parse(readFileSync(0,'utf8')));
    const keys=['day','station','version','lead','field','until','original','n','rawAbs','abs',
        'rawBias','bias','better','worse','frost','wet','rawMiss','miss','rawFalseFrost',
        'falseFrost','rawFalseWet','falseWet'];
    console.log(keys.join(','));
    for(const r of rows)console.log(keys.map(k=>r[k]??'').join(','));
}
