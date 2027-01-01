// Offline diagnostic for archived pack() rows. No mobile or scheduled changes.
// Compare the fixed-lead baseline with a capped shift to the second coldest
// member. Score subzero screen temperatures on complete 00–06 UTC nights.
import {readFileSync} from 'node:fs';
import {baseline} from '../supabase/functions/meteo74-learning/scores.mjs';
const days=JSON.parse(readFileSync(0,'utf8')).sort((a,b)=>a.day.localeCompare(b.day));
if(!days.length||new Set(days.map(d=>d.day)).size!==days.length)throw Error('Dates invalides');
const groups=new Map();
for(const {day,samples} of days){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||new Date(day).toISOString().slice(0,10)!==day)
        throw Error('Date invalide');
    const used=new Set();
    for(const {id,lat,lon,z,t1,t3} of samples){
        if(!/^74\d{6}$/.test(id)||used.has(id)||![lat,lon,z].every(Number.isFinite))
            throw Error('Poste invalide ou dupliqué');
        used.add(id);
        const night=rows=>rows.filter(r=>r[0]>=0&&r[0]<=6).sort((a,b)=>a[0]-b[0]);
        const a=night(t1),b=night(t3);
        if(![a,b].every(rs=>rs.length===7&&rs.every((r,i)=>
            r[0]===i&&r.length===7&&r.every(Number.isFinite))))continue;
        if(a.some((r,i)=>r[1]!==b[i][1]))throw Error('Températures observées contradictoires');
        for(const [lead,rows] of [[24,a],[72,b]]){
            const key=[id,lat,lon,z,lead].join(',');
            const g=groups.get(key)??{nights:0,hours:0,better:0,worse:0,abs0:0,abs1:0,
                frost:0,miss0:0,miss1:0,false0:0,false1:0,episodes:0,missRun0:0,missRun1:0,
                falseNights0:0,falseNights1:0};
            groups.set(key,g);
            g.nights++;
            let lastHit=[false,false],pred=[false,false],frozen=false;
            for(const r of rows){
                const y=r[1],ref=baseline(r,lead===24?'t1':'t3');
                // Same members as baseline (no ARPEGE at 72 hours).
                const cold=r.slice(lead===24?2:3).sort((x,y)=>x-y)[1];
                const trial=Math.max(ref-1,Math.min(ref,cold));
                const e=Math.abs(ref-y),t=Math.abs(trial-y);
                g.hours++;g.abs0+=e;g.abs1+=t;
                g.better+=Number(t<e-1e-8);g.worse+=Number(t>e+1e-8);
                if(y<0){g.frost++;frozen=true;}
                for(const [k,v] of [ref,trial].entries()){
                    if(v<0)pred[k]=true;
                    if(y<0&&v<0)lastHit[k]=true;
                    if(y<0&&v>=0)g['miss'+k]++;
                    if(y>=0&&v<0)g['false'+k]++;
                }
            }
            if(frozen){
                if(Date.parse(day)-g.last!==86400000){
                    g.episodes++;g.hit=[false,false];g.missRun0++;g.missRun1++;
                }
                g.last=Date.parse(day);
                for(const k of [0,1])if(lastHit[k]&&!g.hit[k]){
                    g.hit[k]=true;g['missRun'+k]--;
                }
            }else for(const k of [0,1])if(pred[k])g['falseNights'+k]++;
        }
    }
}
const fields=['nights','hours','better','worse','abs0','abs1','frost','miss0','miss1','false0','false1',
    'episodes','missRun0','missRun1','falseNights0','falseNights1'];
console.log('station,lat,lon,z,lead,'+fields.join(','));
for(const [key,g] of [...groups].sort(([x],[y])=>x.localeCompare(y)))
    console.log([key,...fields.map(k=>+g[k].toFixed(6))].join(','));
