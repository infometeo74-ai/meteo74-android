// Future snowfall, never snow depth. Model hours end at the supplied
// Unix timestamp. Accumulate contiguous hours before spatial interpolation.
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const Pack=node?require('./forecast-pack.js'):root.ForecastPack;
const Sun=node?require('./forecast-sun.js'):root.ForecastSun;
const {snowTransition,skyIds,horizons,profile,families,aligned,landform,valleyCooling,valleyEffects}=(node?require('./forecast-clouds.js'):root.ForecastClouds).snowGuidance;
const maxHours=240,levels=201,step=25,thawCeiling=1150;
const finite=Number.isFinite;
const hour=ms=>Math.floor(ms/3600000)*3600;
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
function smooth(t){return t<=0?0:t>=1?1:t*t*(3-2*t);}
// Inverse of the vertical smoothstep centred on the transition level.
function lineForShare(z,fraction){
    return z+300*Math.sin(Math.asin(1-2*clamp(fraction,0,1))/3);
}
// Precipitation skill in the local 24 h and 72 h replays is not the
// temperature ranking. Keep CH1/CH2 together and fade expiring runs.
function snowWeights(j,ends,z){
    const base=profile(j,ends);
    const near=clamp((ends.fr-j)/12,0,1);
    const alpine=clamp((ends.two-j)/24,0,1);
    // IFS had the lowest individual hourly precipitation MAE at both
    // leads among stations at 800–1500 m. Taper this modest adjustment
    // outside that sample. Do not extrapolate it to the high mountains.
    const band=smooth((z-650)/300)*smooth((1650-z)/300);
    const late=[0,24,35,0,41],middle=[0,18-3*band,22-band,28-band,32+5*band];
    const early=[32-2*band,15-2*band,6,30-band,17+5*band];
    base.weights=early.map((x,k)=>x*near+(1-near)*(middle[k]*alpine+late[k]*(1-alpine)));
    return base;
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
function member(row,i,id,z,shape,lead,hd){
    const h=row.hourly,units=row.hourly_units,suffix=id?'_'+id:'';
    function get(key,unit,min,max,mean=false){
        const name=key+suffix,a=h[name];
        const raw=j=>!id&&key==='temperature_2m'&&finite(a?.[j])?a[j]+(h.valleyCooling?.[j]??0):a?.[j];
        const v=raw(i);
        if(units?.[name]!==unit||!finite(v)||v<min||v>max)return null;
        const prev=raw(i-1);
        return mean&&finite(prev)&&prev>=min&&prev<=max?(v+prev)/2:v;
    }
    const mm=get('precipitation','mm',0,400),snow=get('snowfall','cm',0,400);
    if(mm===null)return null;
    const temp=get('temperature_2m','°C',-65,55,true);
    const wind=get('wind_speed_10m','km/h',0,320,true);
    let wet=get('wet_bulb_temperature_2m','°C',-70,55,true);
    if(finite(temp)&&finite(wet)&&wet>temp+.25)wet=null;
    const sun=get('sunshine_duration','s',0,3600);
    const depression=finite(temp)&&finite(wet)?clamp(temp-wet,0,3):0;
    // A trace below half a 0.1 mm precipitation step can accompany
    // a rounded zero. It carries no water and must not end the series.
    if(!mm)return snow>.035?null:{mm,temp,wind,depression,sun};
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
    const showers=get('showers','mm',0,400);
    // Convective precipitation can overlap the reported solid amount.
    // Use showers to confirm liquid water only when there is no snow.
    const allRain=snow===0&&((rain??0)+(showers??0)>=mm*.95||[51,53,55,61,63,65,80,81,82].includes(code));
    // Each amount may have been rounded independently to 0.01.
    // Normalize only the standard conversion when rain is absent.
    const standard=snow>0&&!(rain>0)&&Math.abs(snow-.7*mm)<=.005+.7*.005+1e-10;
    const fraction=standard?1:finite(snow)?clamp(snow/(.7*mm),0,1):null;
    const mixed=snow>0&&fraction<1&&(rain>0||showers>0||rain===null||snow<.5*mm);
    const warmLayer=finite(zero)&&zero>z+650&&!(finite(native)&&native<=z);
    const fine=hd?.mm>0?hd:null;
    const {cool,drop:lowering}=valleyEffects(row,i,id,z,shape,lead,fine?.wind??wind,wet,fine?.temp??temp,native,zero,mm,snow,code);
    const liquid=phase==='rain'||(!snow&&lowering>0)||[56,57,66,67].includes(code)||
        (allRain&&(phase!=='mix'||warmLayer||finite(native)&&native>z||finite(wet)&&wet>1));
    // Protect both bracketing levels: interpolation must keep a purely
    // liquid hour liquid at the exact site, even between two grid levels.
    if(liquid){
        // The extra half-grid protection only applies to unambiguous
        // rain. Do not lose up to 25 m of a supported local lowering.
        const pad=(Math.ceil(z/step)*step-z)*(1-smooth(lowering/80));
        line=Math.max(line,z+150+pad);
    }
    else if(mixed){
        // Invert the smooth vertical transition at the model point. A
        // small solid fraction is not a full snowfall. Warm, wet air or
        // a higher melting layer can further reduce surface accumulation.
        const anchor=lineForShare(z,fraction);
        if(warmLayer||finite(wet)&&wet>=2)line=Math.max(line,anchor);
        else line=finite(wet)?Math.max(anchor,z+(wet-1.6)/.006):anchor;
    }
    else if(phase==='snow')line=Math.min(line,z-140);
    else if(phase==='mix')line=clamp(line,z-70,z+70);
    else if(snow>0&&(!finite(wet)||wet<2)){
        line=Math.min(line,z+(rain>0?40:-100));
    }else if(snow===0&&finite(wet)&&wet>1.5)line=Math.max(line,z+130);
    const ratio=!standard&&!mixed&&snow>0&&rain===0?clamp(snow/mm,.5,1.8):.7;
    // Open-Meteo's standard 0.7 cm/mm is a conversion of solid water.
    // Adapt Vionnet et al. (2012), Eq. 1, for fresh, cold snow only.
    const density=finite(wind)&&finite(temp)&&Math.abs(ratio-.7)<.001?
        109+26*Math.sqrt(wind/3.6):null;
    return {ratio,density,line,mm,temp,wind,cool,lowering,depression,sun,canMix:allRain||mixed,native,zero,wet,code,snow,
        endZero:get('freezing_level_height','m',-500,7000)};
}
// The finer AROME grid often supplies total water but no phase fields.
// Refine intensity only when both grids are wet in this very hour. Keep
// AROME's phase and a single family vote. Never move a dry/wet boundary.
function refineArome(run,hd){
    if(!run||!hd||!run.mm||!hd.mm)return;
    const bound=Math.min(run.mm,hd.mm);
    run.mm+=.5*clamp(hd.mm-run.mm,-bound,bound);
    if(finite(hd.temp)){run.temp=hd.temp;run.depression=hd.depression;}
    if(finite(hd.wind))run.wind=hd.wind;
    if(run.density!==null)run.density=109+26*Math.sqrt(run.wind/3.6);
}
const column=()=>new Float64Array(levels);
// Build the solid water profile once per family and forecast hour. CH1
// and CH2 share a single vote even when their snowlines differ.
function prepare(g,run,share,z,floor){
    if(!run||!share)return;
    const w=g.weight*share;
    if(finite(run.temp)){g.temp+=w*run.temp;g.mass+=w;}
    if(finite(run.wind))g.quiet+=w*smooth((18-run.wind)/13);
    g.depression+=w*run.depression;
    if(finite(run.sun)){g.sun+=w*run.sun;g.sunMass+=w;}
    if(!run.mm)return;
    if(finite(run.temp)){
        const wetWeight=w*smooth(run.mm/.3);
        g.precipTemp+=wetWeight*run.temp;
        g.precipMass+=wetWeight;
    }
    const mm=share*run.mm;
    const lowering=run.lowering;
    const calm=run.density===null?0:smooth((3-run.wind/3.6)/2);
    // Weight ventilation by the liquid part of this member only. A dry,
    // windy scenario must not accelerate melt in a calm, rainy scenario.
    const breeze=finite(run.wind)?smooth((run.wind-8)/14):0;
    for(let k=0;k<levels;k++){
        const f=smooth((k*step-run.line+lowering*floor[k]+150)/300);
        let ratio=run.ratio;
        if(f&&run.density!==null){
            const t=run.temp+.006*(z-k*step);
            const dry=100/clamp(run.density+6*t,75,220);
            ratio+=.65*smooth((1-t)/3)*(dry-ratio);
            // Sheltered, cold fresh snow can be lighter than the default.
            // Blend Hedstrom & Pomeroy (1998), Eq. 13 in calm air. Bound
            // the ratio, and keep water and nonstandard provider ratios.
            if(calm&&t<1.5){
                const fresh=100/clamp(67.92+51.25*Math.exp(t/2.59),85,180);
                ratio+=calm*smooth((1.5-t)/1.5)*(fresh-ratio);
            }
        }
        g.cm[k]+=mm*f*ratio;
        g.solid[k]+=mm*f;
        if(finite(run.temp)){
            g.solidHeat[k]+=mm*f*run.temp;
            g.solidMass[k]+=mm*f;
            g.heat[k]+=mm*(1-f)*run.temp;
            g.liquid[k]+=mm*(1-f);
            if(breeze&&k*step<thawCeiling){
                const mild=smooth((run.temp+.006*(z-k*step))/1.5);
                g.breeze[k]+=mm*(1-f)*breeze*mild;
            }
        }
    }
}
function frame(runs,weights,z,floor,slot){
    const group=families(runs.map(r=>r?.mm??null),weights);
    for(const g of group){
        g.backing=weights.backing?.[g.index]??1;
        g.quiet=g.temp=g.mass=g.depression=g.sun=g.sunMass=g.precipTemp=g.precipMass=0;
        if(g.value){
            // A slot is reused only after its hour leaves the five-hour
            // window. Avoid allocating four buffers on every wet hour.
            const p=slot[g.index]??={solid:column(),cm:column(),heat:column(),solidHeat:column(),solidMass:column(),liquid:column(),breeze:column()};
            g.solid=p.solid.fill(0);g.cm=p.cm.fill(0);
            g.heat=p.heat.fill(0);g.liquid=p.liquid.fill(0);
            g.breeze=p.breeze.fill(0);g.solidHeat=p.solidHeat.fill(0);g.solidMass=p.solidMass.fill(0);
        }
        if(g.index===3){
            const share=runs[3]&&runs[4]?weights.ch1:runs[3]?1:0;
            prepare(g,runs[3],share,z,floor);
            prepare(g,runs[4],1-share,z,floor);
        }else prepare(g,runs[g.index===4?5:g.index],1,z,floor);
    }
    return group;
}
// Compare the same episode within two hours either side. The window
// only sets bounds. No precipitation is copied into another hour.
function episode(group,nearby,scratch){
    if(group.length<3||!group.some(g=>g.value))return;
    const peak=scratch.peak.fill(0),second=scratch.second.fill(0);
    let max=0,next=0;
    for(const g of group){
        const total=g.total=scratch.totals[g.index].fill(0);
        g.mm=0;
        for(const other of nearby){
            const p=other.find(x=>x.index===g.index);
            if(!p?.value)continue;
            g.mm+=p.value;
            for(let k=0;k<levels;k++)total[k]+=p.solid[k];
        }
        // A regional run nearing expiry must not provide a full
        // second vote until its last hour, then vanish suddenly.
        const support=g.mm*g.backing;
        next=Math.max(next,Math.min(max,support));max=Math.max(max,support);
        for(let k=0;k<levels;k++){
            const snow=total[k]*g.backing;
            second[k]=Math.max(second[k],Math.min(peak[k],snow));
            peak[k]=Math.max(peak[k],snow);
        }
    }
    for(const g of group){
        g.peak=peak;g.second=second;
        g.cap=limit(g.mm,g.mm*g.backing===max?next:max);
    }
}
// Keep some signal from an isolated shower. Require independent support
// for high totals, separately for total water and snow at this elevation.
function limit(total,second){
    return total<=2*second?1:Math.min(1,(2*second+Math.min(1.4,.4*total))/total);
}
function accumulate(state,g){
    state.temp+=g.temp;state.mass+=g.mass;
    state.precipTemp+=g.precipTemp;state.precipMass+=g.precipMass;
    if(g.precipMass>0)state.wetFamilies++;
    state.quiet+=g.quiet;state.depression+=g.depression;state.sun+=g.sun;state.sunMass+=g.sunMass;
    if(!g.value)return;
    const w=g.weight*(g.cap??1);
    for(let k=0;k<levels;k++){
        let solid=w;
        if(g.second){
            const other=g.total[k]*g.backing===g.peak[k]?g.second[k]:g.peak[k];
            solid=Math.min(w,g.weight*limit(g.total[k],other));
        }
        state.cm[k]+=solid*g.cm[k];
        state.water[k]+=solid*g.solid[k];
        state.solidHeat[k]+=solid*g.solidHeat[k];
        state.solidMass[k]+=solid*g.solidMass[k];
        // The cap limits the solid share of the accepted water. Retain
        // its complement as liquid, without inventing warm or windy runs.
        state.rain[k]+=Math.max(0,w*g.value-solid*g.solid[k]);
        state.wetHeat[k]+=w*g.heat[k];
        state.wetMass[k]+=w*g.liquid[k];
        state.breeze[k]+=w*g.breeze[k];
    }
}
// A model soil sensor under simulated snow can stay warm for hours
// while an exposed valley floor freezes. Track only the reduction of
// the positive ground heat. It can neither freeze rain nor create snow.
function contactCooling(previous,basin,ground,air,quiet,shade,rain){
    if(!basin||!(ground>0)||!quiet||!shade)return 0;
    const release=Math.max(smooth((air-1)/3),1-shade,1-quiet,smooth(rain/1.5));
    const target=clamp(ground-Math.max(0,air),0,8*basin);
    const rate=.45*basin*quiet*shade*smooth((1.5-air)/1.8);
    return (1-release)*Math.min(ground,previous+rate*(target-previous));
}
// Temperature-index estimate, mm water equivalent per hour. The rain
// contribution only uses liquid water, never the solid part a second time.
function melt(temp,rain,ground,cover,cooling=0,airShield=0){
    // Near freezing, the wet-bulb depression can offset a small part of
    // the available heat. Limit that effect in sun or rain. It cannot
    // cancel heat from the ground or the liquid precipitation itself.
    const positive=Math.max(0,temp);
    const index=positive-Math.min(positive,cooling)*.75*smooth((2-temp)/2)*(1-smooth(rain));
    const air=index*(3*(1-airShield)+1.5*Math.min(1,rain))/24+positive*.007*rain;
    // Shallow, discontinuous snow is exposed to the surrounding warm
    // ground. Reduce conductive heat under an insulating layer instead
    // of discarding all sub-centimetre values after an arbitrary delay.
    const exposure=1/(1+cover*cover*cover);
    return air*(1+exposure*(.55+.45*smooth(rain)))+
        exposure*.075*clamp(ground,0,8)*smooth((temp+5)/4);
}
// Empirical extra air exchange during sustained, mild rain on low ground.
// The decaying index measures recent warm rain, not additional water.
// A refreeze, a fresh dry fall or an empty pack clears the previous episode.
// Do not multiply the energy of rain itself or the ground contribution.
function wetThaw(recent,k,air,wet,rain,share,breeze,stock){
    const t=Math.min(air,wet);
    if(t<=0||!stock){recent[k]=0;return 0;}
    const mild=smooth((t-1.5)/2.5);
    const liquid=smooth((share-.6)/.4);
    const index=recent[k]=.8*recent[k]+Math.min(2,rain)*mild*liquid;
    if(index<=2||!mild||!liquid||!rain||!breeze)return 0;
    const sustained=smooth((index-2)/4)*smooth(rain/.8);
    const low=smooth((thawCeiling-k*step)/450);
    // Thin layers already see stronger losses in melt(). Taper this
    // extra term by the remaining water rather than fresh snow density.
    return low*mild*liquid*sustained*smooth(stock/15)*2.25*breeze*t/24;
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
// Optional diagnostic callback receives live per-level inputs and state
// synchronously. None of this extra state goes into the phone's cache.
function series(data,comparison,ms,site,trace){
    const start=hour(ms),z=data?.elevation,h=data?.hourly;
    const result={start,hours:0,retained:{},support:[0]};
    if(!finite(z)||z<0||z>=5000||!Array.isArray(h?.time))return result;
    const first=h.time.indexOf(start);
    if(first<0)return result;
    const m=aligned(data,comparison)?comparison.hourly:null;
    const offset=m?.time.indexOf(start)??-1,ends=m&&horizons(m);
    const net=column(),water=column(),recentRain=column();
    const shape=landform(site,z),aspect=Sun.profile(site);
    const packs=Array.from(net,()=>new Pack());
    const slope=Float64Array.from(net,(_,k)=>1-(1-(aspect?.up??1))*(1-smooth(Math.abs(k*step-z)/500)));
    // ForecastClouds already adjusts the local hourly temperatures. Rebuild
    // the unadjusted reference here so that the anomaly is only applied at
    // valley-floor elevations, once, including during precipitation.
    const coolingByHour=h.valleyCooling??valleyCooling(data,m?comparison:null,shape.basin,start);
    const rawTemp=i=>{
        const t=surfaceInput(data,'temperature_2m',i,'°C',-65,55);
        return finite(t)?t+(h.valleyCooling?.[i]??0):null;
    };
    const floor=Float64Array.from(net,(_,k)=>smooth(1-Math.abs(k*step-z)/260));
    // Initial snow only insulates the ground, never increase the forecast
    // by this depth or read forecast snow_depth back into its own balance.
    const before=surfaceInput(data,'snow_depth',first,'m',0,15);
    const old=Float64Array.from(floor,x=>x*(before??0)*100);
    const state={cm:column(),water:column(),rain:column(),solidHeat:column(),solidMass:column(),wetHeat:column(),wetMass:column(),breeze:column(),floor};
    const initial=soil(data,first);
    let ground=initial,contact=0;
    // At refresh, use only a contiguous, elapsed surface history.
    // No earlier precipitation is included in the future accumulation.
    for(let j=Math.max(first-6,0);j<=first;j++){
        const t=surfaceInput(data,'temperature_2m',j,'°C',-65,55);
        if(!finite(t)||h.time[j]!==start-(first-j)*3600){contact=0;continue;}
        if(shape.basin&&j>0&&h.time[j-1]===h.time[j]-3600){
            const wind=surfaceInput(data,'wind_speed_10m',j,'km/h',0,320);
            const sun=surfaceInput(data,'sunshine_duration',j,'s',0,3600);
            const rain=surfaceInput(data,'rain',j,'mm',0,400);
            contact=wind===null||sun===null||rain===null?0:
                contactCooling(contact,shape.basin,soil(data,j),t,smooth((18-wind)/13),1-sun/3600,rain);
        }else contact=0;
        if(!finite(ground))ground=t;
        if(initial===null)ground+=.28*(t-ground);
    }
    const frames=[],slots=Array.from({length:5},()=>[]);
    const scratch={peak:column(),second:column(),totals:Array.from({length:5},column)};
    function models(lead){
        const j=offset+lead,end=start+lead*3600;
        if(offset<0||m.time[j]!==end||m.time[j-1]!==end-3600)return [];
        const hd=j<ends.fr&&m['precipitation_'+skyIds[0]]?.[j]>0?
            member(comparison,j,skyIds[0]+'_hd',z,0,lead):null;
        const runs=skyIds.map((id,k)=>member(comparison,j,id,z,shape,lead,k?null:hd));
        if(j>=ends.one)runs[3]=null;
        if(hd)refineArome(runs[0],hd);
        const weights=snowWeights(j,ends,z);
        if(runs.some(r=>r?.canMix)){
            const layer=snowTransition(runs,weights,z,shape.basin);
            if(layer)runs.forEach((a,k)=>{
                const hint=layer[k];
                if(!hint||!a.canMix)return;
                // Weight the solid fraction before converting to metres.
                // Moving the artificial rain barrier by half the distance
                // can erase almost all of a half-supported mixed phase.
                const share=hint.strength*smooth((z+150-hint.level)/300);
                const pad=(Math.ceil(z/step)*step-z)*(1-smooth(share/.05));
                const adjusted=lineForShare(z,share)+pad;
                // Keep the larger effect of the two diagnoses, never both.
                a.line=Math.min(a.line,adjusted+a.lowering);
            });
        }
        return frame(runs,weights,z,floor,slots[lead%5]);
    }
    let multi=0,remaining;
    for(let lead=1;lead<=maxHours;lead++){
        state.temp=state.mass=state.precipTemp=state.precipMass=state.wetFamilies=0;
        state.quiet=state.depression=state.sun=state.sunMass=0;
        state.cm.fill(0);state.water.fill(0);state.solidHeat.fill(0);state.solidMass.fill(0);state.rain.fill(0);
        state.wetHeat.fill(0);state.wetMass.fill(0);state.breeze.fill(0);
        const i=first+lead;
        if(h.time[i]!==start+lead*3600)break;
        if(lead>3)frames[lead-3]=null;
        for(let q=lead;q<=Math.min(maxHours,lead+2);q++){
            if(h.time[first+q]!==start+q*3600)break;
            frames[q]??=models(q);
        }
        const group=frames[lead],contributors=group.length;
        if(contributors){
            episode(group,frames.slice(Math.max(1,lead-2),lead+3),scratch);
            for(const g of group)accumulate(state,g);
        }else{
            const fallback=member(data,i,'',z,shape,lead);
            if(!fallback)break;
            accumulate(state,frame([fallback],{weights:[1]},z,floor,slots[lead%5])[0]);
        }
        // A missing thermal hour breaks the continuous balance.
        const local=rawTemp(i),prior=rawTemp(i-1);
        const point=finite(local)?(local+(prior??local))/2:null;
        let temp=state.mass?state.temp/state.mass:point;
        if(!finite(temp))break;
        // The local temperature series already carries HD and, where
        // supported, station calibration. Do not count it as another vote.
        if(contributors>1&&finite(point)&&data.skyCompared){
            const share=.35+.30*smooth((132-lead)/24);
            temp+=share*clamp(point-temp,-3,3);
        }

        const predictedSoil=soil(data,i);
        const sunshine=surfaceInput(data,'sunshine_duration',i,'s',0,3600);
        const sun=sunshine??0;
        const light=clamp((state.sun+(1-state.sunMass)*(sunshine??1800))/3600,0,1);
        // Contrast with a flat surface. Never use the default cloud
        // assumption as evidence for sunshine. Hours end in Unix time.
        const bright=clamp((state.sun+(1-state.sunMass)*sun)/3600,0,1);
        const solar=bright?Sun.factor(aspect,h.time[i])*bright:0;
        const pool=((coolingByHour[i-1]??0)+(coolingByHour[i]??0))/2;
        const ice=[56,57,66,67].includes(surfaceInput(data,'weather_code',i,'wmo code',0,99));
        const cooling=state.depression*(1-light);
        // Dry runs already reduce the water input. Where two or more
        // wet families support snow, partially favour their temperature
        // for its survival during the fall. No effect during a dry thaw.
        const wetShare=state.mass?clamp(state.precipMass/state.mass,0,1):0;
        const wetAdjustment=state.wetFamilies>=2&&state.mass>0?
            clamp(temp-state.precipTemp/state.precipMass,0,2)*clamp(1-wetShare,0,.5):0;
        // When the provider omits soil temperatures, retain the thermal
        // history of recent hours and allow sunshine to warm exposed soil.
        ground=predictedSoil??(finite(ground) ? .75*ground+.25*(temp+3*sun/3600) : temp);
        // A missing model wind carries no vote for shelter. Keep the
        // stronger ventilation or sunshine signal if the local run differs.
        const wind=surfaceInput(data,'wind_speed_10m',i,'km/h',0,320);
        const quiet=clamp(state.quiet,0,wind===null?1:smooth((18-wind)/13));
        const shade=1-Math.max(light,sun/3600);
        const shelter=shape.basin*quiet*shade;
        contact=contactCooling(contact,shape.basin,predictedSoil,temp-pool,quiet,shade,depth(state.rain,z));
        // Fade the added wind term between the regional model horizons.
        // A 6 h amount spread across hours cannot confirm steady rain.
        const coarse=!contributors&&data.coarseFrom>0&&lead>=data.coarseFrom;
        const confidence=coarse?0:1-smooth((lead-48)/72);
        if(contributors>=2)multi++;
        result.hours=lead;
        result.support[lead]=multi;
        for(let k=0;k<levels;k++){
            if(!water[k]&&!state.water[k]&&!old[k]){
                if(trace)packs[k].step(0,0,state.rain[k],0,0);
                continue;
            }
            // A protected local freezing-rain code must survive even if
            // another grid predicts snow. Keep the snow profile aloft.
            if(ice&&k<=Math.ceil(z/step)){
                state.rain[k]+=state.water[k];
                state.cm[k]=state.water[k]=0;
            }
            water[k]+=state.water[k];
            const dz=z-k*step,rain=state.rain[k];
            // A cold but dry run must not protect snow against another
            // model's warm rain. Only liquid contributors carry rain heat.
            const wet=state.wetMass[k]?state.wetHeat[k]/state.wetMass[k]:temp;
            const rainShare=rain>0?rain/(rain+state.water[k]):0;
            // The common temperature already contains the rainy runs.
            // Retain extra rain heat when dry members dilute the mean or
            // little snow falls. Never reduce the rain-only melt below.
            const falling=smooth(state.water[k]/.3);
            const extraRain=rainShare*(1-falling*wetShare);
            const flushing=extraRain*smooth(rain/2)*smooth((wet-temp)/1.5);
            const localShift=.006*dz-pool*floor[k]*(1-flushing);
            // The amount falling as snow is conditioned on a colder subset
            // of runs. Weight its temperature by the retained solid water.
            // Phase uncertainty decreases the influence of this correction.
            const snowAdjustment=state.wetFamilies>=2&&state.solidMass[k]>0?
                clamp(temp-state.solidHeat[k]/state.solidMass[k],0,2):0;
            const air=temp+localShift+extraRain*clamp(wet-temp,0,4)*smooth(rain/.45)
                -(1-rainShare)*Math.max(wetAdjustment,snowAdjustment)*falling;
            const soilWeight=1-smooth(Math.abs(dz)/650);
            const soilTemp=soilWeight*(ground+.006*dz)+(1-soilWeight)*air
                -floor[k]*contact*(1-smooth(rain/1.5));
            const depth=net[k]+state.cm[k];
            const cover=old[k]+depth;
            // Shelter slows turbulent melt, never the direct heat of
            // rain. Taper along the same vertical band as the cold pool.
            const airShield=.6*shelter*floor[k]*smooth((3.5-air)/2.5)*(1-rainShare*smooth(rain/.6));
            // Shade only reduces the ambient component, never rain or
            // ground heat. A sunny slope can warm a slightly subzero pack.
            const contrast=solar*(1-smooth(Math.abs(dz)/500));
            const shadeShield=(1-airShield)*.65*Math.max(0,-contrast);
            let loss=melt(air,rain,soilTemp,cover,cooling,airShield+shadeShield);
            loss+=.55*Math.max(0,contrast)*smooth((air+4)/4);
            // Positive thermal input from a mild, rainy scenario cannot
            // be cancelled by subzero dry ones. Weight it by the retained
            // rain rate, without adding a second melt or ground flux.
            if(wet+localShift>0&&air<wet+localShift&&rain>0){
                loss=Math.max(loss,rainShare*Math.min(1,rain)*melt(wet+localShift,rain,0,cover));
            }
            if(confidence&&k*step<thawCeiling){
                // Require a local thaw after cold-pool correction, even
                // when one warm member raises the rain-only temperature.
                if((!rain&&state.water[k])||(ice&&k<=Math.ceil(z/step)))recentRain[k]=0;
                else loss+=confidence*wetThaw(recentRain,k,temp+localShift,wet+localShift,rain,rainShare,
                    state.wetMass[k]?state.breeze[k]/state.wetMass[k]:0,water[k]);
            }
            const p=packs[k].step(state.water[k],state.cm[k],rain,air,loss,slope[k]);
            if(old[k])old[k]=Math.max(0,old[k]-.4*p.remaining);
            net[k]=p.cm;water[k]=p.ice;
            if(!p.ice)recentRain[k]=0;
        }
        if(trace)trace(lead,state,packs);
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
// Fixed geometry for the snow layer only. Keep the six original neighbours
// as fallbacks even if a local profile ends early. Nearby valley points
// enter progressively and never displace them. Build once, in short slices.
function* terrainRows(plan,extra,spatial){
    const {dem,mask}=plan,{grid}=spatial;
    const {width,height,north,south,west,east}=grid;
    const merc=y=>Math.asinh(Math.tan(y*Math.PI/180));
    const top=merc(north),dy=(top-merc(south))/height,dx=(east-west)/width;
    const points=plan.points.concat(extra);
    const xy=points.map(p=>({x:(p.lon-west)/dx-.5,y:(top-merc(p.lat))/dy-.5}));
    const size=dem.length,count=plan.indices.length/size;
    const offsets=new Int32Array(size+1);
    // Only store links in the visible area. The sparse layout also avoids
    // extra work per pixel in the rest of the department during playback.
    const kmX=77.25*dx,radius=18;
    const latitudes=Array.from({length:height},(_,y)=>Math.atan(Math.sinh(top-(y+.5)*dy))*180/Math.PI);
    const bands=latitudes.map(lat=>[]);
    let capacity=0;
    for(let i=0;i<size;i++)if(!mask||mask[i])capacity+=count;
    for(let p=plan.points.length;p<points.length;p++){
        // Where two valley profiles are only a few kilometres apart,
        // narrow their cores from 1 km to 500 m. Keep the same smooth
        // outer taper and the original weights for isolated profiles.
        let spacing=6;
        for(let q=plan.points.length;q<points.length;q++)if(q!==p){
            spacing=Math.min(spacing,Math.hypot((xy[p].x-xy[q].x)*kmX,
                (points[p].lat-points[q].lat)*111.2));
        }
        const core=.5+.5*smooth((spacing-4)/2);
        const left=Math.max(0,Math.ceil(xy[p].x-radius/kmX));
        const right=Math.min(width-1,Math.floor(xy[p].x+radius/kmX));
        for(let y=0;y<height;y++){
            const deltaY=(points[p].lat-latitudes[y])*111.2;
            if(Math.abs(deltaY)>=radius||left>right)continue;
            bands[y].push({p,left,right,dy2:deltaY*deltaY,core2:core*core});capacity+=right-left+1;
        }
    }
    const indices=new Int16Array(capacity),distance=new Float32Array(capacity),weights=new Float32Array(capacity);
    function heightAt(x,y){
        x=clamp(x,0,width-1);y=clamp(y,0,height-1);
        const i=Math.min(width-2,Math.floor(x)),j=Math.min(height-2,Math.floor(y));
        const k=j*width+i,u=x-i,v=y-j;
        return (1-v)*((1-u)*dem[k]+u*dem[k+1])+v*((1-u)*dem[k+width]+u*dem[k+width+1]);
    }
    // A ridge above BOTH ends separates two low basins. Climbing one
    // uninterrupted slope should not count as crossing a divide. Smooth
    // the crest across a narrow corridor to allow small bends in a valley.
    function connection(x,y,z,p,km){
        if(km<=2||km>=35)return 1;
        const level=Math.max(z,points[p].z);
        const a=xy[p].x-x,b=xy[p].y-y,n=Math.ceil(km/1.6);
        const ox=-b/km,oy=a/km;
        let crest=level;
        for(let q=1;q<n;q++){
            const u=x+a*q/n,v=y+b*q/n;
            const center=heightAt(u,v);
            if(center<=crest)continue;
            const low=Math.min(center,heightAt(u+ox,v+oy),heightAt(u-ox,v-oy));
            crest=Math.max(crest,low);
            if(crest>=level+430)break;
        }
        return 1-.88*smooth((km-2)/3)*smooth((35-km)/10)*smooth((crest-level-90)/340);
    }
    let next=0;
    for(let y=0;y<height;y++){
        for(let x=0;x<width;x++){
            const i=y*width+x;
            offsets[i]=next;
            if(mask&&!mask[i])continue;
            const z=dem[i];
            function add(p,d,w){
                const km=Math.sqrt(d),dz=points[p].z-z;
                indices[next]=p;distance[next]=d;
                weights[next++]=w*(.18+.82/(1+(dz/320)**2))*connection(x,y,z,p,km);
            }
            for(let j=i*count;j<(i+1)*count;j++){
                if(plan.indices[j]>=0)add(plan.indices[j],plan.distance[j],plan.weights[j]);
            }
            for(const band of bands[y]){
                const {p,left,right,dy2,core2}=band;
                if(x<left||x>right)continue;
                const d=dy2+((xy[p].x-x)*kmX)**2;
                if(d>=radius*radius)continue;
                const km=Math.sqrt(d);
                add(p,d,smooth((radius-km)/7)/((core2+d)*(1+km/8)));
            }
        }
        yield;
    }
    offsets[size]=next;
    return {points,dem,mask,offsets,indices,distance,weights,extraFrom:plan.points.length,radius};
}
// Interpolate model profiles at one common altitude. The terrain raster
// supplies the local altitude for each pixel, even on a steep slope.
function field(plan,rows,spatial){
    const {grid,indexAt}=spatial,{width,height,north,south,east,west}=grid;
    const {mask,dem,indices,distance,offsets}=plan;
    const size=width*height,count=indices.length/size;
    const weights=offsets?plan.weights:localWeights(plan,count);
    const profiles=rows.map(a=>valid(a)?a:null);
    if(!profiles.some(Boolean))return null;
    const norm=new Float32Array(size),alpha=new Float32Array(size);
    for(let k=0;k<size;k++){
        if(mask&&mask[k]===0)continue;
        let n=0,nearest=Infinity,valley=Infinity;
        for(let l=offsets?offsets[k]:k*count,end=offsets?offsets[k+1]:(k+1)*count;l<end;l++)if(profiles[indices[l]]){
            n+=weights[l];
            if(offsets&&indices[l]>=plan.extraFrom)valley=Math.min(valley,distance[l]);
            else nearest=Math.min(nearest,distance[l]);
        }
        // A missing cluster must not let one distant station paint a valley.
        // A lone local profile also needs a fade after normalization.
        const regional=clamp((35-Math.sqrt(nearest))/10,0,1);
        const local=valley===Infinity?0:smooth((plan.radius-Math.sqrt(valley))/7);
        if(regional||local)norm[k]=n;
        alpha[k]=(mask?.[k]??1)*Math.max(regional,local);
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
            for(let l=offsets?offsets[k]:k*count,end=offsets?offsets[k+1]:(k+1)*count;l<end;l++){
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
        const mean=total/mass,coverage=covered/mass;
        const supported=smooth(coverage/.55);
        // Even a large amount beyond a ridge should not override a
        // locally dry forecast on the strength of a few percent of weight.
        const signal=smooth(mean/1.5)*smooth(coverage/.30);
        return mean*(supported+(1-supported)*signal);
    }
    return {at,dem,spatial,inside:(lon,lat)=>indexAt(lon,lat)>=0,
        fade(lon,lat){
            const k=indexAt(lon,lat);
            return k<0?0:norm[k]?alpha[k]:mask?.[k]??1;
        }};
}
const api={maxHours,hour,series,atHour,depth,valid,terrainRows,field};
if(node)module.exports=api;else root.ForecastSnow=api;
})(globalThis);
