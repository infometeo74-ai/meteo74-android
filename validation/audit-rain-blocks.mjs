// Validation only. Same JSON as complete-audit.mjs. Use measured RR1 only,
// never a Previous Runs forecast. Windows (00,03] ... (18,21] in UTC.
// The block ending at midnight requires the next day's records and is omitted.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {score} from '../supabase/functions/meteo74-audit/score.mjs';

const iso=s=>s.replace(' ','T').replace(/\+00$/,'Z');
const sum=a=>Number(a.reduce((n,x)=>n+x,0).toFixed(6));
export function blocks({day,forecasts,samples}){
    const start=Date.parse(day)/1000;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||new Date(start*1000).toISOString().slice(0,10)!==day)
        throw Error('Jour UTC invalide');
    const stations=new Map(),seen=new Set(),results=[];
    for(const s of samples){
        if(stations.has(s.id))throw Error('Poste dupliqué');
        const obs=new Map();
        for(const [h,mm] of [...s.r1,...s.r3]){
            if(!Number.isInteger(h)||h<0||h>23||!Number.isFinite(mm)||mm<0||mm>400)
                throw Error('RR1 invalide');
            if(obs.has(h)&&obs.get(h)!==mm)throw Error('RR1 contradictoire');
            obs.set(h,mm);
        }
        stations.set(s.id,{s,obs});
    }
    for(const row of forecasts){
        const {station,version}=row,site=stations.get(station);
        if(!site)continue;
        const {s,obs}=site,cycle=iso(row.cycle),issued_at=iso(row.issued_at);
        const key=station+'/'+Date.parse(cycle);
        if(seen.has(key))throw Error('Cycle dupliqué');
        seen.add(key);
        const hours=new Map();
        for(const h of row.hours){
            if(hours.has(h[0]))throw Error('Heure dupliquée');
            hours.set(h[0],h);
        }
        for(let end=3;end<=21;end+=3){
            const times=[end-2,end-1,end];
            const selected=times.map(h=>hours.get(start+h*3600));
            if(!times.every(h=>obs.has(h))||!selected.every(Array.isArray))continue;
            // Reuse the production checks for station identity, actual issuance
            // (including fractions of a second), input ranges and complete RR1.
            const measurements=times.map(h=>({NUM_POSTE:station,LAT:s.lat,LON:s.lon,ALTI:s.z,
                AAAAMMJJHH:Number(day.replaceAll('-',''))*100+h,RR1:obs.get(h),QRR1:1}));
            const {rows}=score(day,[{...row,cycle,issued_at,hours:selected}],measurements);
            if(rows.reduce((n,x)=>n+(x.precip?.n??0),0)!==3)continue;
            const actual=times.map(h=>obs.get(h)),raw=selected.map(h=>h[15]),model=selected.map(h=>h[2]);
            const error=arr=>sum(arr.map((x,i)=>Math.abs(x-actual[i])));
            // Lead is measured at the end of the accumulation window.
            const lead=score(day,[{...row,cycle,issued_at,
                hours:[selected[2]]}],[measurements[2]]).rows[0].lead;
            results.push({day,station,z:s.z,version,cycle,issued_at,end,lead,
                observed:sum(actual),raw:sum(raw),model:sum(model),rawHourlyAbs:error(raw),modelHourlyAbs:error(model)});
        }
    }
    return results;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const keys=['day','station','z','version','cycle','issued_at','end','lead','observed','raw','model','rawHourlyAbs','modelHourlyAbs'];
    console.log(keys.join(','));
    for(const r of blocks(JSON.parse(readFileSync(0,'utf8'))))console.log(keys.map(k=>r[k]).join(','));
}
