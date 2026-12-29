// Retrospective checks only. Never feed an observed wind speed or the
// observed valley contrast back to a model for the same forecast time.
import {sectors} from './inversions.mjs';
const eps=1e-8, ids=new Set(sectors.flatMap(([,a,b])=>[a,b]));
const warm=v=>v>=1-eps;
const group=v=>!Number.isFinite(v)||v<0?'unknown':v<2?'under2':'atLeast2';
const round=n=>Number(n.toFixed(5));

// Experimental +24 h rule. Use only ICON fields available at issue time.
// Do not let the total change relative to the reference exceed 1 degree.
export function trial(ref,adjusted,icon,wind,cover){
    if(group(wind)!=='under2'||!Number.isFinite(cover)||cover<0||cover>40)return adjusted;
    return Math.max(ref-1,Math.min(ref+1,adjusted+.30*(icon-adjusted)));
}
function checkPoint(day,hour,lead,row){
    const [seen,ref,adjusted,,icon]=row.values;
    if(![seen,ref,adjusted,icon].every(Number.isFinite))throw Error('Température absente');
    // Optional sample.winter[hour] = [UTC seconds, validated FF in m/s,
    // ICON 24 h wind and cloud %, ICON 72 h wind and cloud %]. Wind is
    // always at 10 m in m/s. Null FF is unknown, never calm.
    const w=row.weather;
    if(w!=null&&(!Array.isArray(w)||w.length!==6||w[0]!==Date.parse(day)/1000+3600*hour))
        throw Error('Heure de vent incohérente');
    const i=lead===1?2:4,wind=w?.[i],cloud=w?.[i+1];
    const value=lead===1?trial(ref,adjusted,icon,wind,cloud):adjusted;
    return {seen,ref,adjusted,trial:value,ff:group(w?.[1]),wind:group(wind)};
}
function loss(out,before,after,obs){
    const a=Math.abs(before-obs),b=Math.abs(after-obs);
    out.hours++;out.before+=a;out.after+=b;
    if(b>a+eps)out.worse++;
    if(a>b+eps)out.better++;
}
const score=()=>({hours:0,before:0,after:0,worse:0,better:0});
function summarize(s){
    s.before=round(s.before/s.hours);s.after=round(s.after/s.hours);
}
function tally(s,v){
    s.hours++;
    if(warm(v.seen))s.observed++;
    for(const k of Object.keys(s.models)){
        const m=s.models[k];
        if(warm(v[k]))m[warm(v.seen)?'hits':'falseAlarms']++;
        else if(warm(v.seen))m.misses++;
        m.error+=Math.abs(v[k]-v.seen);
    }
    const before=Math.abs(v.ref-v.seen),after=Math.abs(v.adjusted-v.seen);
    if(after>before+eps)s.worse++;
    if(after<before-eps)s.better++;
}
function empty(lead){
    const models={};
    for(const k of lead===1?['ref','adjusted','trial']:['ref','adjusted'])
        models[k]={hits:0,misses:0,falseAlarms:0,error:0};
    return {hours:0,observed:0,worse:0,better:0,models};
}
function sustained(rows,k,match=false){
    let n=0;
    for(const row of rows){
        n=warm(row[k])&&(!match||warm(row.seen))?n+1:0;
        if(n===3)return true;
    }
    return false;
}
function episodes(nights){
    const runs=[];
    for(const [date,night] of Object.entries(nights)){
        if(!night?.seen)continue;
        let run=runs.at(-1);
        if(!run||Date.parse(date)-Date.parse(run.end)!==86400000){
            run={start:date,end:date,detected:[]};
            runs.push(run);
        }
        run.end=date;
        for(const model of night.matched)if(!run.detected.includes(model))run.detected.push(model);
    }
    return runs;
}
export function episodeAudit(){
    const pairs={},temperatures={},last={};
    function add(day,lead,rows){
        if(![1,3].includes(lead)||day<=last[lead])throw Error('Dates ou échéances incohérentes');
        last[lead]=day;
        const byHour=new Map(),key='t'+lead;
        const t=temperatures[key]??={};
        for(const [idHour,row] of rows){
            const [id,h]=idHour.split('_');
            const [seen,ref,adjusted]=row.values;
            // Each station counts once, even if it belongs to two pairs.
            for(const place of ['all',id])loss(t[place]??=score(),ref,adjusted,seen);
            if(!ids.has(id)||Number(h)>6)continue;
            const p=checkPoint(day,Number(h),lead,row);
            byHour.set(idHour,p);
            if(lead===1)for(const place of ['trial','trial_'+id])loss(t[place]??=score(),p.adjusted,p.trial,p.seen);
        }
        for(const [name,low,high] of sectors){
            const pair=pairs[name+' / '+lead*24+' h']??={groups:{},nights:{}};
            const sequence=[];
            for(let h=0;h<=6;h++){
                const l=low+'_'+h,u=high+'_'+h,a=byHour.get(l),b=byHour.get(u);
                if(!a||!b||!(rows.get(u).z-rows.get(l).z>=250))continue;
                const v={seen:b.seen-a.seen,ref:b.ref-a.ref,adjusted:b.adjusted-a.adjusted};
                if(lead===1)v.trial=b.trial-a.trial;
                sequence.push(v);
                for(const label of ['all','observed_'+a.ff,'forecast_'+a.wind])
                    tally(pair.groups[label]??=empty(lead),v);
            }
            // Incomplete windows still inform hourly scores, never the
            // persistence test. A missing night cannot join two episodes.
            let night=null;
            if(sequence.length===7){
                const keys=Object.keys(sequence[0]);
                night=Object.fromEntries(keys.map(k=>[k,sustained(sequence,k)]));
                // No credit for two non-overlapping stretches on one date.
                night.matched=keys.filter(k=>k!=='seen'&&sustained(sequence,k,true));
            }
            pair.nights[day]=night;
        }
    }
    function finish(){
        const data=structuredClone({pairs,temperatures});
        for(const t of Object.values(data.temperatures))for(const s of Object.values(t))summarize(s);
        for(const p of Object.values(data.pairs)){
            for(const g of Object.values(p.groups))for(const m of Object.values(g.models)){
                m.mae=round(m.error/g.hours);delete m.error;
            }
            p.episodes=episodes(p.nights);
        }
        return data;
    }
    return {add,finish};
}
