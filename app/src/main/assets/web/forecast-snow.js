// Future snowfall, never snow depth. Model hours end at the supplied
// Unix timestamp. Accumulate contiguous hours before spatial interpolation.
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const {skyIds,horizons,profile,families,aligned}=(node?require('./forecast-clouds.js'):root.ForecastClouds).snowGuidance;
const durations=[6,12,24,48,72,120,168,240],levels=51,step=100;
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
    if(!mm)return snow>0?null:{cm:0};
    const temp=get('temperature_2m','°C',-65,55,true);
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
    return {cm:ratio*mm,line};
}
function accumulate(out,run,w){
    if(!run?.cm||!(w>0))return;
    const amount=w*run.cm;
    for(let k=0;k<levels;k++)out[k]+=amount*smooth((k*step-run.line+150)/300);
}
function series(data,comparison,ms){
    const start=hour(ms),z=data?.elevation,h=data?.hourly;
    const result={start,totals:{},support:{}};
    if(!finite(z)||z<0||z>=5000||!Array.isArray(h?.time))return result;
    const first=h.time.indexOf(start);
    if(first<0)return result;
    const m=aligned(data,comparison)?comparison.hourly:null;
    const offset=m?.time.indexOf(start)??-1,ends=m&&horizons(m);
    const sum=new Float64Array(levels);
    let multi=0;
    for(let lead=1;lead<=durations.at(-1);lead++){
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
                const w=g.weight*(g.value>cap?cap/g.value:1);
                if(g.index===3){
                    const share=runs[3]&&runs[4]?weights.ch1:runs[3]?1:0;
                    accumulate(sum,runs[3],w*share);
                    accumulate(sum,runs[4],w*(1-share));
                }else accumulate(sum,runs[g.index===4?5:g.index],w);
            }
        }
        if(!contributors){
            const fallback=member(data,i,'',z);
            if(!fallback)break;
            accumulate(sum,fallback,1);
        }
        if(contributors>=2)multi++;
        if(durations.includes(lead)){
            result.totals[lead]=Array.from(sum,n=>Math.round(n*100)/100);
            result.support[lead]=multi;
        }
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
const api={durations,hour,series,depth,valid,field};
if(node)module.exports=api;else root.ForecastSnow=api;
})(globalThis);
