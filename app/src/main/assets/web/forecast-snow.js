// Future snowfall, never snow depth. Model hours end at the supplied
// Unix timestamp. Accumulate contiguous hours before spatial interpolation.
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const {skyIds,horizons,profile,families,aligned}=(node?require('./forecast-clouds.js'):root.ForecastClouds).snowGuidance;
const maxHours=240,levels=201,step=25;
const finite=Number.isFinite;
const hour=ms=>Math.floor(ms/3600000)*3600;
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
function smooth(t){return t<=0?0:t>=1?1:t*t*(3-2*t);}
// Precipitation skill in the local 24 h and 72 h replays is not the
// temperature ranking. Keep CH1/CH2 together and fade expiring runs.
function snowWeights(j,ends){
    const base=profile(j,ends);
    const near=clamp((ends.fr-j)/12,0,1);
    const alpine=clamp((ends.two-j)/24,0,1);
    const late=[0,24,35,0,41],middle=[0,18,22,28,32],early=[32,15,6,30,17];
    base.weights=early.map((x,k)=>x*near+(1-near)*(middle[k]*alpine+late[k]*(1-alpine)));
    return base;
}
// Require opposing high sides AND a valley floor. A single hillside,
// ridge or poor terrain coverage is not evidence of trapped cold air.
function shelter(site,z){
    const {lat,lon}=site||{},terrain=root.MeteoTerrain;
    if(!terrain?.sample||![lat,lon,z].every(finite))return 0;
    const dx=1/(111.2*Math.cos(lat*Math.PI/180)),dy=1/111.2;
    const local=terrain.sample(lat,lon,9)?.z;
    if(!finite(local)||Math.abs(local-z)>130)return 0;
    let rim=0,floor=local;
    for(let n=0;n<6;n++){
        const x=dx*Math.cos(n*Math.PI/6),y=dy*Math.sin(n*Math.PI/6);
        for(const km of [1,2.5,4]){
            const a=terrain.sample(lat+y*km,lon+x*km,9)?.z;
            const b=terrain.sample(lat-y*km,lon-x*km,9)?.z;
            if(!finite(a)||!finite(b))continue;
            rim=Math.max(rim,Math.min(a,b)-local);
            if(km===1)floor=Math.min(floor,a,b);
        }
    }
    return smooth((rim-170)/450)*smooth(1-(local-floor)/180);
}
function surfaceInput(row,k,i,unit,min,max){
    const a=row.hourly[k],v=a?.[i];
    if(row.hourly_units?.[k]!==unit||!finite(v)||v<min||v>max)return null;
    return v;
}
function soil(row,i){
    const get=key=>{
        const t=surfaceInput(row,key,i,'°C',-55,60);
        if(t===null)return null;
        const before=surfaceInput(row,key,i-1,'°C',-55,60);
        return (t+(before??t))/2;
    };
    const skin=get('soil_temperature_0cm'),shallow=get('soil_temperature_6cm');
    // Keep a hot exposed surface from overpowering the slower soil layer.
    return skin===null?shallow:shallow===null?skin:shallow+.65*clamp(skin-shallow,-8,8);
}
function member(row,i,id,z,basin){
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
    const wind=get('wind_speed_10m','km/h',0,320,true);
    if(!mm)return snow>0?null:{cm:0,mm,temp,wind};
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
    const phase=id?null:h.localPhase?.[i];
    const rain=get('rain','mm',0,400),code=get('weather_code','wmo code',0,99);
    const allRain=snow===0&&rain>0&&rain>=mm*.95;
    const warmLayer=finite(zero)&&zero>z+650&&!(finite(native)&&native<=z);
    const liquid=phase==='rain'||[56,57,66,67].includes(code)||
        (allRain&&(phase!=='mix'||warmLayer||finite(native)&&native>z||finite(wet)&&wet>1));
    if(liquid)line=Math.max(line,z+150);
    else if(phase==='snow')line=Math.min(line,z-140);
    else if(phase==='mix')line=clamp(line,z-70,z+70);
    else if(snow>0&&(!finite(wet)||wet<2)){
        line=Math.min(line,z+(rain>0?40:-100));
    }else if(snow===0&&finite(wet)&&wet>1.5)line=Math.max(line,z+130);
    const ratio=snow>0&&rain===0?clamp(snow/mm,.5,1.8):.7;
    // Cooling by melting in persistent precipitation is conditional on
    // this same wet member. Never turn a warm nose or freezing rain into snow.
    let lowering=0;
    if(basin>0&&!liquid&&!allRain&&!warmLayer&&finite(wet)&&finite(temp)&&
       finite(wind)&&wind<18&&temp<2.8&&wet<1.6&&wet>-.8&&snow>0){
        const prev=h['precipitation'+suffix]?.[i-1];
        const sustained=finite(prev)&&prev>=0&&prev<=400?Math.min(mm,prev):0;
        lowering=110*basin*smooth((18-wind)/13)*smooth((1.6-wet)/.9)*smooth(sustained/1.6);
    }
    return {cm:ratio*mm,line,mm,temp,wind,lowering};
}
// A separate water balance for the new snow at each terrain level.
// The cap on an outlying precipitation estimate also applies to its water.
function accumulate(state,run,w,cap=1){
    if(!run||!(w>0))return;
    if(finite(run.temp)){state.temp+=w*run.temp;state.mass+=w;}
    if(finite(run.wind)){state.wind+=w*run.wind;state.windMass+=w;}
    if(!run.mm)return;
    const amount=w*cap*run.cm,mm=w*cap*run.mm;
    for(let k=0;k<levels;k++){
        const shift=run.lowering?run.lowering*state.floor[k]:0;
        const f=smooth((k*step-run.line+shift+150)/300);
        state.cm[k]+=amount*f;
        state.water[k]+=mm*f;
        const liquid=mm*(1-f);
        state.rain[k]+=liquid;
        if(finite(run.temp)){
            state.wetHeat[k]+=liquid*run.temp;
            state.wetMass[k]+=liquid;
        }
    }
}
// Temperature-index estimate, mm water equivalent per hour. The rain
// contribution only uses liquid water, never the solid part a second time.
function melt(temp,rain,ground,cover){
    const air=Math.max(0,temp)*((3+1.5*Math.min(1,rain))/24+.007*rain);
    // Shallow, discontinuous snow is exposed to the surrounding warm
    // ground. Reduce conductive heat under an insulating layer instead
    // of discarding all sub-centimetre values after an arbitrary delay.
    const exposure=1-smooth(cover/2);
    return air*(1+exposure*(.55+.45*smooth(rain)))+
        exposure*.075*clamp(ground,0,8)*smooth((temp+5)/4);
}
// One UTF-16 word per changing level, in hundredths of a cm. A prefix
// distinguishes constant runs and large values. All words are JSON-safe,
// outside the surrogate range. A dry, unchanged hour needs no new row.
// Equivalent model splits must round the same way at a 0.005 cm tie.
const hundredths=n=>Math.round(n*100+1e-8);
function encode(values){
    let out='',begin=0;
    for(let i=0;i<levels;i++){
        const q=hundredths(values[i]);
        if(i+1<levels&&q===hundredths(values[i+1]))continue;
        if(i>begin)out+=String.fromCharCode(65+i-begin);
        out+=q<54000?String.fromCharCode(320+q):
            String.fromCharCode(63,320+q%32768,320+Math.floor(q/32768));
        begin=i+1;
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
    if(typeof code!=='string'||code.length>levels*3)return null;
    const prev=recent.get(rows);
    if(prev?.code===code)return prev.values;
    const values=[];
    for(let i=0;i<code.length;){
        let word=code.charCodeAt(i++),size=1;
        if(word>=66&&word<=64+levels){size=word-64;word=code.charCodeAt(i++);}
        let q=word-320;
        if(word===63){
            const lo=code.charCodeAt(i++)-320,hi=code.charCodeAt(i++)-320;
            if(!(lo>=0&&lo<32768&&hi>=1&&hi<=1000))return null;
            q=hi*32768+lo;
        }else if(!(q>=0&&q<54000))return null;
        if(values.length+size>levels)return null;
        while(size-- > 0)values.push(q/100);
    }
    if(values.length!==levels)return null;
    recent.set(rows,{code,values});
    return values;
}
function series(data,comparison,ms,site){
    const start=hour(ms),z=data?.elevation,h=data?.hourly;
    const result={start,hours:0,retained:{},support:[0]};
    if(!finite(z)||z<0||z>=5000||!Array.isArray(h?.time))return result;
    const first=h.time.indexOf(start);
    if(first<0)return result;
    const m=aligned(data,comparison)?comparison.hourly:null;
    const offset=m?.time.indexOf(start)??-1,ends=m&&horizons(m);
    const column=()=>new Float64Array(levels);
    const net=column(),water=column();
    const basin=shelter(site,z);
    const floor=Float64Array.from(net,(_,k)=>smooth(1-Math.abs(k*step-z)/260));
    // Initial snow only insulates the ground, never increase the forecast
    // by this depth or read forecast snow_depth back into its own balance.
    const before=surfaceInput(data,'snow_depth',first,'m',0,15);
    const old=Float64Array.from(floor,x=>x*(before??0)*100);
    const state={cm:column(),water:column(),rain:column(),wetHeat:column(),wetMass:column(),floor};
    const initial=soil(data,first);
    let ground=initial,cold=0;
    for(let j=Math.max(first-6,0);j<=first;j++){
        const t=surfaceInput(data,'temperature_2m',j,'°C',-65,55);
        if(!finite(t)||h.time[j]!==start-(first-j)*3600)continue;
        if(!finite(ground))ground=t;
        if(initial===null)ground+=.28*(t-ground);
        cold=.7*cold+.3*smooth((1-t)/2);
    }
    let multi=0,remaining;
    for(let lead=1;lead<=maxHours;lead++){
        state.temp=state.mass=state.wind=state.windMass=0;
        state.cm.fill(0);state.water.fill(0);state.rain.fill(0);
        state.wetHeat.fill(0);state.wetMass.fill(0);
        const end=start+lead*3600,i=first+lead,j=offset+lead;
        if(h.time[i]!==end)break;
        let contributors=0;
        if(offset>=0&&m.time[j]===end&&m.time[j-1]===end-3600){
            const runs=skyIds.map(id=>member(comparison,j,id,z,basin));
            if(j>=ends.one)runs[3]=null;
            const weights=snowWeights(j,ends);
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
            const fallback=member(data,i,'',z,basin);
            if(!fallback)break;
            accumulate(state,fallback,1);
        }
        // A missing thermal hour breaks the continuous balance.
        const local=surfaceInput(data,'temperature_2m',i,'°C',-65,55);
        const prior=surfaceInput(data,'temperature_2m',i-1,'°C',-65,55);
        const point=finite(local)?(local+(prior??local))/2:null;
        let temp=state.mass?state.temp/state.mass:point;
        if(!finite(temp))break;
        // The local temperature series already carries HD and, where
        // supported, station calibration. Do not count it as another vote.
        if(contributors>1&&finite(point)&&data.skyCompared){
            const share=.35+.30*smooth((132-lead)/24);
            temp+=share*clamp(point-temp,-3,3);
        }
        const wind=state.windMass?state.wind/state.windMass:null;
        const quiet=finite(wind)?smooth((18-wind)/13):0;
        const sheltered=basin*quiet*smooth((3-temp)/2)*smooth((120-lead)/48);
        const pool=.75*sheltered*cold;
        cold=(.75*cold+.25*smooth((1-temp)/2))*(.4+.6*quiet);
        const predictedSoil=soil(data,i);
        const sun=surfaceInput(data,'sunshine_duration',i,'s',0,3600)??0;
        // When the provider omits soil temperatures, retain the thermal
        // history of recent hours and allow sunshine to warm exposed soil.
        ground=predictedSoil??(finite(ground) ? .75*ground+.25*(temp+3*sun/3600) : temp);
        if(contributors>=2)multi++;
        result.hours=lead;
        result.support[lead]=multi;
        for(let k=0;k<levels;k++){
            if(!water[k]&&!state.water[k]&&!old[k])continue;
            water[k]+=state.water[k];
            const dz=z-k*step,rain=state.rain[k];
            // A cold but dry run must not protect snow against another
            // model's warm rain. Only liquid contributors carry rain heat.
            const wetWarm=state.wetMass[k]?clamp(state.wetHeat[k]/state.wetMass[k]-temp,0,4):0;
            const air=temp+.006*dz-pool*floor[k]+wetWarm*smooth(rain/.45);
            const soilWeight=1-smooth(Math.abs(dz)/650);
            const soilTemp=soilWeight*(ground+.006*dz)+(1-soilWeight)*air;
            const depth=net[k]+state.cm[k];
            const loss=melt(air,rain,soilTemp,old[k]+depth);
            if(old[k])old[k]=Math.max(0,old[k]-.4*Math.max(0,loss-water[k]));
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
// Limit the influence of a high pass on an adjacent valley floor while
// keeping all available profiles. Precompute only once per terrain grid.
const terrainWeights=new WeakMap();
function localWeights(plan,count){
    if(!plan.points||!plan.dem)return plan.weights;
    if(terrainWeights.has(plan))return terrainWeights.get(plan);
    const out=plan.weights.slice();
    for(let i=0;i<out.length;i++){
        const dz=plan.points[plan.indices[i]]?.z-plan.dem[Math.floor(i/count)];
        if(finite(dz))out[i]*=.18+.82/(1+(dz/320)**2);
    }
    terrainWeights.set(plan,out);
    return out;
}
// Interpolate model profiles at one common altitude. The terrain raster
// supplies the local altitude for each pixel, even on a steep slope.
function field(plan,rows,spatial){
    const {grid,indexAt}=spatial,{width,height,north,south,east,west}=grid;
    const {mask,dem,indices,distance}=plan;
    const size=width*height,count=indices.length/size;
    const weights=localWeights(plan,count);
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
        let total=0,mass=0,covered=0;
        for(let r=0;r<4;r++){
            const k=i+(r&1)+(j+(r>>1))*width;
            if(!norm[k])continue;
            const w=(r&1?u:1-u)*(r&2?v:1-v);
            let sum=0,support=0;
            for(let l=k*count;l<(k+1)*count;l++){
                const a=profiles[indices[l]];
                if(!a)continue;
                const cm=a[b]+(a[b+1]-a[b])*t;
                sum+=weights[l]*cm;
                support+=weights[l]*smooth(cm/.08);
            }
            total+=w*sum/norm[k];covered+=w*support/norm[k];mass+=w;
        }
        if(!(mass>0))return NaN;
        // A distant snowy neighbour must not spread a persistent trace
        // over locally bare ground. Preserve a widespread light dusting.
        const mean=total/mass;
        return mean*(1-smooth(1-mean/1.5)*(1-smooth(covered/(.55*mass))));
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
