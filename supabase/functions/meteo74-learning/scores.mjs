// Inputs are public observations and fixed-lead forecasts at the same
// station coordinates, elevation, UTC timestamp and units. No phone data.
const inRange=(n,lo,hi)=>Number.isFinite(n)&&n>=lo&&n<=hi;
const clamp=(x,limit)=>Math.max(-limit,Math.min(limit,x));
const average=values=>values.reduce((s,n)=>s+n,0)/values.length;
const round=n=>Math.round(n*1000)/1000;
const dayStart=day=>Number(day.replaceAll('-','')+'00');
const goodT=r=>r.QT===1&&inRange(r.T,-65,55);
const goodR=r=>r.QRR1===1&&inRange(r.RR1,0,400);
const sameSite=(r,s)=>r.LAT===s.lat&&r.LON===s.lon&&r.ALTI===s.z;
export function sitesFor(day,rows){
    const groups=new Map(),start=dayStart(day);
    for(const r of rows){
        const id=String(r.NUM_POSTE);
        if(!/^74\d{6}$/.test(id)||!Number.isInteger(r.AAAAMMJJHH)||
            !inRange(r.AAAAMMJJHH-start,0,23)||!inRange(r.LAT,45.5,46.6)||
            !inRange(r.LON,5.7,7.2)||!inRange(r.ALTI,200,4900))continue;
        if(!groups.has(id))groups.set(id,{site:{id,lat:r.LAT,lon:r.LON,z:r.ALTI},hours:new Set()});
        const g=groups.get(id);
        if(!sameSite(r,g.site)||g.hours.has(r.AAAAMMJJHH))g.conflict=true;
        if(goodT(r)||goodR(r))g.hours.add(r.AAAAMMJJHH);
    }
    return [...groups.values()].filter(g=>!g.conflict&&g.hours.size>=16).map(g=>g.site)
        .sort((a,b)=>a.id.localeCompare(b.id));
}
const other=['icon_seamless','gfs_seamless','meteoswiss_icon_ch2','ecmwf_ifs025'];
const fields={};
for(const key of ['t1','t3','r1','r3']){
    const temp=key[0]==='t';
    const fr=key[1]==='3'?'meteofrance_arpege_europe':'meteofrance_arome_france'+(temp?'_hd':'');
    fields[key]=[fr,...other].map(model=>(temp?'temperature_2m':'precipitation')+'_previous_day'+key[1]+'_'+model);
}
export function pack(day,rows,sites,forecasts){
    const lookup=new Map(),midnight=Date.parse(day+'T00:00:00Z')/1000;
    for(const r of rows){
        const k=r.NUM_POSTE+'_'+r.AAAAMMJJHH;
        lookup.set(k,lookup.has(k)?null:r);
    }
    const result=[];
    sites.forEach((s,i)=>{
        const f=forecasts[i],h=f?.hourly,units=f?.hourly_units;
        if(!h?.time||f.utc_offset_seconds!==0||units?.time!=='unixtime'||Math.abs(f.elevation-s.z)>1||
           !Number.isFinite(f.elevation)||!(Math.hypot((f.latitude-s.lat)*111.2,(f.longitude-s.lon)*77.25)<=8))return;
        const entry={...s,t1:[],t3:[],r1:[],r3:[]};
        const offset=h.time.indexOf(midnight);
        if(offset<0)return;
        for(let hour=0;hour<24;hour++){
            const r=lookup.get(s.id+'_'+(dayStart(day)+hour)),j=offset+hour;
            if(!r||!sameSite(r,s)||h.time[j]!==midnight+hour*3600)continue;
            for(const [key,names] of Object.entries(fields)){
                const temp=key[0]==='t';
                if(!(temp?goodT(r):goodR(r)))continue;
                // Compare only like for like. An absent model, zero rainfall
                // and an unvalidated measurement are three different cases.
                if(!names.every(n=>temp?units[n]==='°C'&&inRange(h[n]?.[j],-65,55):
                    units[n]==='mm'&&inRange(h[n]?.[j],0,400)))continue;
                entry[key].push([hour,temp?r.T:r.RR1,...names.map(n=>h[n][j])]);
            }
        }
        if(Object.keys(fields).some(k=>entry[k].length>=12))result.push(entry);
    });
    return result;
}

// Same robust reference as forecast-clouds.js at 24/72 h. CH2 is
// the archived Swiss representative. CH1 has no fixed-lead history.
export function baseline(row,key){
    const near=key==='t1',v=row.slice(2,7);
    const sorted=v.slice(near?0:1).sort((a,b)=>a-b);
    const lo=sorted[1]-3,hi=sorted.at(-2)+3;
    return (near?[26,22,8,36,8]:[0,30,14,42,14]).reduce((s,w,i)=>
        s+w*Math.max(lo,Math.min(hi,v[i]))/100,0);
}
export const delta=(p,ref,v)=>clamp(p.bias+.15*clamp(v-ref,3),1);
// Approximate solar elevation for twilight blending only. The reported
// time is UTC, so a change of civil clock cannot shift the local phases.
export function daylight(seconds,lat,lon){
    const t=new Date(seconds*1000),r=Math.PI/180;
    const day=(t.getTime()-Date.UTC(t.getUTCFullYear(),0,1))/86400000;
    const dec=-23.44*r*Math.cos(2*Math.PI*(day+10)/365.25);
    const h=(seconds%86400/240+lon-180)*r;
    const sun=Math.sin(lat*r)*Math.sin(dec)+Math.cos(lat*r)*Math.cos(dec)*Math.cos(h);
    return Math.max(0,Math.min(1,(sun+.10)/.26));
}
function temperature(train,trial,key,split=false){
    if(train.length<14||trial.length<5)return null;
    const rows=train.flat();
    const errors=[0,1,2,3,4].map(i=>average(rows.map(r=>Math.abs(r[1]-r[2+i]))));
    const k=errors.indexOf(Math.min(...errors));
    // Shrink the systematic residual, discard the tails. A single difficult
    // weather episode should neither set nor validate its own correction.
    const bias=round(clamp(.65*average(rows.map(r=>{
        const ref=baseline(r,key);
        return clamp(r[1]-ref-.15*clamp(r[2+k]-ref,3),3);
    })),1));
    const p={k,bias};
    let before=0,after=0,n=0,wins=0;
    for(const group of trial){
        let diff=0;
        for(const row of group){
            const ref=baseline(row,key),a=Math.abs(row[1]-ref),b=Math.abs(row[1]-ref-delta(p,ref,row[2+k]));
            before+=a;after+=b;diff+=a-b;n++;
        }
        if(diff>0)wins++;
    }
    if(n<(split?32:90)||wins<trial.length*2/3||
       before-after<Math.max((split ? .12 : .08)*n,(split ? .08 : .05)*before))return null;
    return {...p,n,mae:round(before/n),adjusted:round(after/n)};
}
// Retain the split only if it beats the validated whole-day alternative
// on the same six days, including dawn and dusk. A missing phase is neutral.
function localTemperature(train,trial,key){
    const whole=temperature(train,trial,key);
    // Only +24 h has sufficient evidence for different light regimes.
    if(key!=='t1'||train.length<14||trial.length<5)return whole;
    const partition=(days,light)=>days.map(d=>d.filter(r=>(r[7]>=.5)===light)).filter(d=>d.length>=6);
    const byLight=light=>temperature(partition(train,light),partition(trial,light),key,true);
    const day=byLight(true),night=byLight(false);
    if(!day&&!night)return whole;
    let gain=0,n=0,wins=0;
    for(const group of trial){
        let diff=0;
        for(const row of group){
            const ref=baseline(row,key),change=p=>p?delta(p,ref,row[2+p.k]):0;
            const mixed=row[7]*change(day)+(1-row[7])*change(night);
            diff+=Math.abs(row[1]-ref-change(whole))-Math.abs(row[1]-ref-mixed);
            n++;
        }
        if(diff>0)wins++;
        gain+=diff;
    }
    return n>=90&&wins>=trial.length*2/3&&gain>=.05*n?{day,night}:whole;
}
// Liquid equivalent in the past hour does not identify snow or thunder.
// Keep wet/dry scores for diagnostics, never change the alert or rain type.
function precipitation(days){
    const rows=days.flat();
    const wet=rows.filter(r=>r[1]>=.1),dry=rows.filter(r=>r[1]<.1);
    if(wet.length<12||dry.length<72||days.filter(d=>d.some(r=>r[1]>=.1)).length<3)return null;
    return {wet:wet.length,dry:dry.length,balancedErrors:[2,3,4,5,6].map(i=>round(.5*(
        wet.filter(r=>r[i]<.1).length/wet.length+dry.filter(r=>r[i]>=.1).length/dry.length)))};
}
export function learn(input){
    const days=[...input].sort((a,b)=>a.day.localeCompare(b.day));
    if(!days.length||new Set(days.map(d=>d.day)).size!==days.length)return null;
    const through=days.at(-1).day,end=Date.parse(through);
    const recent=days.filter(d=>end-Date.parse(d.day)<28*86400000);
    if(recent.length<20)return null;
    const group=new Map(),sites=[];
    for(const {day,samples} of recent){
        const trial=end-Date.parse(day)<6*86400000;
        for(const {id,lat,lon,z,...sets} of samples){
            if(!group.has(id)||group.get(id).location!==[lat,lon,z].join(',')){
                group.set(id,{location:[lat,lon,z].join(','),site:{id,lat,lon,z},
                    train:{t1:[],t3:[]},trial:{t1:[],t3:[]},rain:{r1:[],r3:[]}});
            }
            const g=group.get(id);
            for(const k of ['t1','t3'])if(sets[k]?.length>=16){
                const midnight=Date.parse(day)/1000;
                g[trial?'trial':'train'][k].push(sets[k].map(r=>[...r,daylight(midnight+r[0]*3600,lat,lon)]));
            }
            for(const k of ['r1','r3'])if(sets[k]?.length>=16)g.rain[k].push(sets[k]);
        }
    }
    for(const g of group.values()){
        const s=g.site;
        for(const k of ['t1','t3'])s[k]=localTemperature(g.train[k],g.trial[k],k);
        for(const k of ['r1','r3'])s[k]=precipitation(g.rain[k]);
        sites.push(s);
    }
    return {version:1,revision:2,through,days:recent.length,sites};
}
