// Feed a JSON array of {day,samples} produced by pack, in any order.
// Use archived station-hour forecasts only, never reanalysis or later runs.
// Run with Node.js, outside the mobile app and the scheduled job.
import { readFileSync } from 'node:fs';
import { learn,baseline,daylight } from '../supabase/functions/meteo74-learning/scores.mjs';
import { compareHeights,summary } from './inversions.mjs';
import { episodeAudit } from './winter-episodes.mjs';
import mobile from '../app/src/main/assets/web/forecast-learning.js';

const days=JSON.parse(readFileSync(0,'utf8')).sort((a,b)=>a.day.localeCompare(b.day));
if(!days.length||new Set(days.map(d=>d.day)).size!==days.length)throw Error('Dates absentes ou dupliquées');
const date=day=>Date.parse(day)/86400000;
const results={},contrasts={};
const winter=process.argv.includes('--episodes')?episodeAudit():null;
function record(label,ref,adjusted,seen){
    const row=results[label]??={n:0,active:0,before:0,after:0};
    row.n++;
    row.active+=Number(ref!==adjusted);
    row.before+=Math.abs(ref-seen);
    row.after+=Math.abs(adjusted-seen);
}
for(const {day,samples} of days){
    // Use identical target days for the two leads. Allow three days
    // between the last archive date and the issue date, even at 00 UTC.
    if(date(day)-date(days[0].day)<25)continue;
    for(const lead of [1,3]){
        const end=date(day)-lead-3;
        const report=learn(days.filter(d=>date(d.day)<=end&&date(d.day)>end-28));
        if(!report||date(report.through)<end-2)continue;
        const rows=new Map();
        for(const target of samples){
            const key='t'+lead,site=report.sites.find(s=>s.id===target.id&&s.lat===target.lat&&
                s.lon===target.lon&&s.z===target.z);
            for(const r of target[key]){
                const [hour,seen,...values]=r,seconds=Date.parse(day)/1000+3600*hour;
                const ref=baseline(r,key);
                const adjusted=mobile.adjust(site?{site,scale:1}:null,lead*24,ref,values,seconds);
                rows.set(target.id+'_'+hour,{z:target.z,weather:target.winter?.[hour],values:[seen,ref,adjusted,...values]});
                const period=daylight(seconds,target.lat,target.lon)>=.5?'day':'night';
                for(const suffix of ['all',period,target.id]){
                    record(key+'_'+suffix,ref,adjusted,seen);
                }
            }
        }
        compareHeights(rows,lead,contrasts);
        winter?.add(day,lead,rows);
    }
}
for(const row of Object.values(results)){
    for(const k of ['before','after'])row[k]=Number((row[k]/row.n).toFixed(4));
}
if(!results.t1_all||!results.t3_all)throw Error('Période de contrôle insuffisante');
const output=winter?winter.finish():process.argv.includes('--inversions')?summary(contrasts):results;
console.log(JSON.stringify(output,null,2));
