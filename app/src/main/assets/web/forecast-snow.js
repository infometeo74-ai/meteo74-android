// Future snowfall, never snow depth. Model hours end at the supplied
// Unix timestamp. Accumulate contiguous hours before spatial interpolation.
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const {skyIds,horizons,profile,families,aligned}=(node?require('./forecast-clouds.js'):root.ForecastClouds).snowGuidance;
const maxHours=240,levels=51,step=100;
const finite=Number.isFinite;
const hour=ms=>Math.floor(ms/3600000)*3600;
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
function smooth(t){return t<=0?0:t>=1?1:t*t*(3-2*t);}
function member(row,i,id,z){
    const h=row.hourly,units=row.hourly_units,suffix=id?'_'+id:'';
    function get(key,unit,min,max,mean=false){
        const name=key+suffix,a=h[name],v=a?.[i];
        if(units?.[name]!==unit||!finite(v)||v<min||v>max)return null;
        const prev=a[i-1];
        return mean&&finite(prev)&&prev>=min&&prev<=max?(v+prev)/2:v;
    }
    const mm=get('precipitation','mm',0,400),snow=get('snowfall','cm',0,400);
    if(mm===null)return null;
    const temp=get('temperature_2m','°C',-65,55,true);
    if(!mm)return snow>0?null:{cm:0,mm,temp};
    let wet=get('wet_bulb_temperature_2m','°C',-70,55,true);
    if(finite(temp)&&finite(wet)&&wet>temp+.25)wet=null;
    const native=get('snowfall_height','m',-1500,6500,true);
    const zero=get('freezing_level_height','m',-500,7000,true);
    // Each wet run has its own phase and water budget. Bound a remote
    // model snowline with the local wet bulb, as on the recent snow map.
    let line=null;
    if(finite(wet)){
        line=z+(wet-1)/.006;
        if(finite(native))line+=.55*clamp(native-line,-250,250);
    }else if(finite(native))line=native;
    else if(finite(zero))line=zero-250;
    else if(finite(temp))line=z+(temp-1.6)/.006;
    if(!finite(line))return null;
    // Keep a mixed transition. Native snow is in cm and already included
    // in precipitation. It is not a second amount to add to that water.
    const phase=!id&&h.localPhase?.[i];
    if(phase==='rain')line=Math.max(line,z+140);
    else if(phase==='snow')line=Math.min(line,z-140);
    else if(phase==='mix')line=clamp(line,z-70,z+70);
    else if(snow>0&&(!finite(wet)||wet<2)){
        const rain=get('rain','mm',0,400);
        line=Math.min(line,z+(rain>0?40:-100));
    }else if(snow===0&&finite(wet)&&wet>1.5)line=Math.max(line,z+130);
    const ratio=snow>0&&get('rain','mm',0,400)===0?clamp(snow/mm,.5,1.8):.7;
    return {cm:ratio*mm,line,mm,temp};
}
// A separate water balance for the new snow at each terrain level.
// The cap on an outlying precipitation estimate also applies to its water.
function accumulate(state,run,w,cap=1){
    if(!run||!(w>0))return;
    if(finite(run.temp)){state.temp+=w*run.temp;state.mass+=w;}
    if(!run.mm)return;
    const amount=w*cap*run.cm,mm=w*cap*run.mm;
    for(let k=0;k<levels;k++){
        const f=smooth((k*step-run.line+150)/300);
        state.cm[k]+=amount*f;
        state.water[k]+=mm*f;
        state.rain[k]+=mm*(1-f);
    }
}
// Temperature-index estimate, mm water equivalent per hour. The rain
// contribution only uses liquid water, never the solid part a second time.
function melt(temp,rain){
    return Math.max(0,temp)*((3+1.5*Math.min(1,rain))/24+.007*rain);
}
// Store a profile only when it changes. Runs of equal depths are common
// above/below the snowline. Each triple holds last level and hundredths of
// a cm in two base-32768 digits, safe to round-trip through JSON.
// Equivalent model splits must round the same way at a 0.005 cm tie.
const hundredths=n=>Math.round(n*100+1e-8);
function encode(values){
    let out='';
    for(let i=0;i<levels;i++){
        const q=hundredths(values[i]);
        if(i+1===levels||q!==hundredths(values[i+1]))
            out+=String.fromCharCode(65+i,64+q%32768,64+Math.floor(q/32768));
    }
    return out;
}
const recent=new WeakMap();
function atHour(s,lead){
    if(!s||!Number.isInteger(lead)||lead<1||!Number.isInteger(s.hours)||lead>s.hours||lead>maxHours)return null;
    const rows=s.retained;
    if(!rows||typeof rows!=='object')return null;
    while(lead>1&&rows[lead]===undefined)lead--;
    const code=rows[lead];
    if(typeof code!=='string'||code.length%3||code.length>levels*3)return null;
    const prev=recent.get(rows);
    if(prev?.code===code)return prev.values;
    const values=[];
    for(let i=0;i<code.length;i+=3){
        const k=code.charCodeAt(i)-65,lo=code.charCodeAt(i+1)-64,hi=code.charCodeAt(i+2)-64;
        if(k<values.length||k>=levels||lo<0||lo>=32768||hi<0||hi>1000)return null;
        while(values.length<=k)values.push((hi*32768+lo)/100);
    }
    if(values.length!==levels)return null;
    recent.set(rows,{code,values});
    return values;
}
function series(data,comparison,ms){
    const start=hour(ms),z=data?.elevation,h=data?.hourly;
    const result={start,hours:0,retained:{},support:[0]};
    if(!finite(z)||z<0||z>=5000||!Array.isArray(h?.time))return result;
    const first=h.time.indexOf(start);
    if(first<0)return result;
    const m=aligned(data,comparison)?comparison.hourly:null;
    const offset=m?.time.indexOf(start)??-1,ends=m&&horizons(m);
    const column=()=>new Float64Array(levels);
    const net=column(),water=column();
    const state={cm:column(),water:column(),rain:column()};
    let multi=0,remaining;
    for(let lead=1;lead<=maxHours;lead++){
        state.temp=state.mass=0;
        state.cm.fill(0);state.water.fill(0);state.rain.fill(0);
        const end=start+lead*3600,i=first+lead,j=offset+lead;
        if(h.time[i]!==end)break;
        let contributors=0;
        if(offset>=0&&m.time[j]===end&&m.time[j-1]===end-3600){
            const runs=skyIds.map(id=>member(comparison,j,id,z));
            const weights=profile(j,ends);
            const group=families(runs.map(r=>r?.cm??null),weights);
            contributors=group.length;
            // Do not count CH1 and CH2 as two independent forecasts.
            // Limit an isolated peak without letting a dry member supply
            // the thermal profile for another member's precipitation.
            const cap=group.length>=3?group.map(g=>g.value).sort((a,b)=>b-a)[1]*2+1:Infinity;
            for(const g of group){
                const w=g.weight,factor=g.value>cap?cap/g.value:1;
                if(g.index===3){
                    const share=runs[3]&&runs[4]?weights.ch1:runs[3]?1:0;
                    accumulate(state,runs[3],w*share,factor);
                    accumulate(state,runs[4],w*(1-share),factor);
                }else accumulate(state,runs[g.index===4?5:g.index],w,factor);
            }
        }
        if(!contributors){
            const fallback=member(data,i,'',z);
            if(!fallback)break;
            accumulate(state,fallback,1);
        }
        // A missing thermal hour breaks the continuous balance.
        const temp=state.mass?state.temp/state.mass:member(data,i,'',z)?.temp;
        if(!finite(temp))break;
        if(contributors>=2)multi++;
        result.hours=lead;
        result.support[lead]=multi;
        for(let k=0;k<levels;k++){
            water[k]+=state.water[k];
            const loss=melt(temp+.006*(z-k*step),state.rain[k]);
            const left=water[k]?Math.max(0,1-loss/water[k]):0;
            net[k]=(net[k]+state.cm[k])*left;
            water[k]*=left;
        }
        const after=encode(net);
        if(after!==remaining)result.retained[lead]=remaining=after;
    }
    return result;
}
function valid(a){return Array.isArray(a)&&a.length===levels&&a.every(v=>finite(v)&&v>=0);}
function depth(a,z){
    if(!a||!finite(z)||z<0||z>5000)return NaN;
    const k=Math.min(levels-2,Math.floor(z/step));
    return a[k]+(a[k+1]-a[k])*(z/step-k);
}
// Interpolate model profiles at one common altitude. The terrain raster
// supplies the local altitude for each pixel, even on a steep slope.
function field(plan,rows,spatial){
    const {grid,indexAt}=spatial,{width,height,north,south,east,west}=grid;
    const {mask,dem,indices,distance,weights}=plan;
    const size=width*height,count=indices.length/size;
    const profiles=rows.map(a=>valid(a)?a:null);
    if(!profiles.some(Boolean))return null;
    const norm=new Float32Array(size),alpha=new Float32Array(size);
    for(let k=0;k<size;k++){
        if(mask&&mask[k]===0)continue;
        let n=0,nearest=Infinity;
        for(let l=k*count;l<(k+1)*count;l++)if(profiles[indices[l]]){
            n+=weights[l];nearest=Math.min(nearest,distance[l]);
        }
        // A missing cluster must not let one distant station paint a valley.
        const km=Math.sqrt(nearest);
        if(km<35)norm[k]=n;
        alpha[k]=(mask?.[k]??1)*clamp((35-km)/10,0,1);
    }
    const merc=y=>Math.asinh(Math.tan(y*Math.PI/180));
    const top=merc(north),dy=height/(top-merc(south)),dx=width/(east-west);
    function at(lon,lat,z){
        if(!finite(z)||z<0||z>5000||!(lon>=west&&lon<east&&lat<=north&&lat>south))return NaN;
        const x=clamp((lon-west)*dx-.5,0,width-1),y=clamp((top-merc(lat))*dy-.5,0,height-1);
        if(!norm[Math.round(y)*width+Math.round(x)])return NaN;
        const i=Math.min(width-2,Math.floor(x)),j=Math.min(height-2,Math.floor(y));
        const u=x-i,v=y-j,b=Math.min(levels-2,Math.floor(z/step)),t=z/step-b;
        let total=0,mass=0;
        for(let r=0;r<4;r++){
            const k=i+(r&1)+(j+(r>>1))*width;
            if(!norm[k])continue;
            const w=(r&1?u:1-u)*(r&2?v:1-v);
            let sum=0;
            for(let l=k*count;l<(k+1)*count;l++){
                const a=profiles[indices[l]];
                if(a)sum+=weights[l]*(a[b]+(a[b+1]-a[b])*t);
            }
            total+=w*sum/norm[k];mass+=w;
        }
        return mass>0?total/mass:NaN;
    }
    return {at,dem,spatial,inside:(lon,lat)=>indexAt(lon,lat)>=0,
        fade(lon,lat){
            const k=indexAt(lon,lat);
            return k<0?0:norm[k]?alpha[k]:mask?.[k]??1;
        }};
}
const api={maxHours,hour,series,atHour,depth,valid,field};
if(node)module.exports=api;else root.ForecastSnow=api;
})(globalThis);
