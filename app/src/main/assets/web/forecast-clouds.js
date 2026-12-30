(function(root) {
    'use strict';
    const C=typeof module==='object'&&module.exports?require('./core.js'):root.MeteoCore;
    const models=['meteofrance_arome_france','icon_seamless','gfs_seamless'],names=['AROME','ICON','GFS'];
    const fields=['cloud_cover','cloud_cover_low','cloud_cover_mid','cloud_cover_high','relative_humidity_2m'];
    const percent=v=>C.finite(v)&&v>=0&&v<=100;
    const [arome,icon,gfs]=models,ch1='meteoswiss_icon_ch1',ch2='meteoswiss_icon_ch2',ifs='ecmwf_ifs025';
    const arpege='meteofrance_arpege_europe';
    const skyIds=[...models,ch1,ch2,ifs],hd='meteofrance_arome_france_hd';
    const extra=['wet_bulb_temperature_2m','snowfall_height','freezing_level_height','sunshine_duration','temperature_2m','precipitation','weather_code','snowfall','rain','showers','wind_speed_10m','wind_gusts_10m','cape'];
    // Never mix the timing, phase or amount of a shower between models.
    // Cloud cover can also be compared when a precipitation field is missing.
    const sky=['precipitation','weather_code','snowfall','rain','showers',...fields.slice(0,4)];
    const ramp=(lead,from,to)=>Math.max(0,Math.min(1,(to-lead)/(to-from)));
    // Relative regional priorities, not skill scores. ICON seamless can
    // change grid as the lead grows. CH1 and CH2 share a single budget.
    // The global models retain a say even at very short lead times.
    // The last run can end a few hours earlier than its nominal horizon.
    // Don't infer expiry from an isolated gap or from a shortened request.
    function horizons(m){
        const end=(id,limit)=>{
            if(m.time.length<=limit)return limit;
            let j=limit;
            while(j>0&&!['cloud_cover','temperature_2m','precipitation'].some(k=>C.finite(m[k+'_'+id]?.[j])))j--;
            return j||limit;
        };
        return {fr:end(arome,48),one:end(ch1,33),two:end(ch2,120)};
    }
    function profile(j,ends){
        const near=ramp(j,ends.fr-12,ends.fr),swiss=ramp(j,ends.two-24,ends.two);
        const global=8+6*(1-near)+16*(1-swiss);
        return {ch1:.8*ramp(j,ends.one-9,ends.one),
            weights:[26*near,22+8*(1-near)+10*(1-swiss),global,(42-6*near)*swiss,global]};
    }
    function families(values,profile){
        const [fr,de,us,one,two,eu]=values;
        const ch=C.finite(one)&&C.finite(two)?two+(one-two)*profile.ch1:one??two;
        const entries=[];
        let sum=0;
        [fr,de,us,ch,eu].forEach((value,k)=>{
            const weight=profile.weights[k];
            if(C.finite(value)&&weight>0){entries.push({value,weight,index:k});sum+=weight;}
        });
        // Redistribute missing weights without letting a lone available
        // regional family drown out the others. Never count either grid twice.
        const limit=entries.length===2 ? .60 : .50;
        const top=entries.length>1&&entries.find(e=>e.weight>sum*limit);
        for(const e of entries){
            if(top&&e!==top)e.weight*=((1-limit)/(sum-top.weight));
            else if(!top)e.weight/=sum;
        }
        if(top)top.weight=limit;
        return entries;
    }
    function weighted(entries,margin=Infinity){
        // Bound only the isolated tails. Two families on the same side of
        // a disagreement keep their full influence, including the fine grids.
        let min=-Infinity,max=Infinity;
        if(entries.length>=3&&C.finite(margin)){
            const ordered=entries.map(e=>e.value).sort((a,b)=>a-b);
            min=ordered[1]-margin;
            max=ordered[ordered.length-2]+margin;
        }
        return entries.reduce((s,e)=>s+e.weight*Math.max(min,Math.min(max,e.value)),0);
    }
    function cloudReadings(m,u,j){
        return skyIds.map(id=>{
            const key='cloud_cover_'+id,v=m[key]?.[j];
            if((id===arome&&j>48)||(id===ch1&&j>33))return null;
            return percent(v)&&(!u[key]||u[key]==='%')?v:null;
        });
    }
    function skyVote(h,i,m,u,j,covers,votes,weights){
        if(votes.length<2)return false;
        (h.comparedSky??=[])[i]=true;
        // Sunshine totals end at the next timestamp. Use precisely that
        // interval for this hour, regardless of the following hour's sky.
        const next=m.time[j+1];
        const consecutive=C.finite(next)?next===m.time[j]+3600:
            typeof next==='string'&&Date.parse(next+'Z')-Date.parse(m.time[j]+'Z')===3600000;
        const durations=skyIds.map((id,k)=>{
            const key='sunshine_duration_'+id,v=m[key]?.[j+1];
            if(!consecutive||!C.finite(covers[k])||u[key]!=='s'||!C.finite(v)||v<0||v>3600)return null;
            return v;
        });
        const seconds=families(durations,weights);
        if(seconds.length>=2)(h.skySunshine??=[])[i]=weighted(seconds,600);
        const code=h.weather_code?.[i];
        // Fog, precipitation (including traces), icing and thunderstorms
        // retain their actual model record. A cloud vote isn't a rain vote.
        if(![0,1,2,3].includes(code)||C.wetHour(h,i)||!Array.isArray(h.cloud_cover))return true;
        const total=Math.round(weighted(votes,20));
        h.cloud_cover[i]=total;
        // Use the same contributing families for the cloud layers. If too
        // few report a layer, don't transplant it from a dissenting model.
        for(const field of ['cloud_cover_low','cloud_cover_mid','cloud_cover_high']){
            if(!Array.isArray(h[field]))continue;
            const layer=families(skyIds.map((id,k)=>{
                const key=field+'_'+id,v=m[key]?.[j];
                return C.finite(covers[k])&&percent(v)&&v<=covers[k]+8&&(!u[key]||u[key]==='%')?v:null;
            }),weights);
            h[field][i]=layer.length>=2?Math.min(total,Math.round(weighted(layer,20))):null;
        }
        // Split forecasts yield an intermediate sky. A brief clearance is
        // allowed even between two overcast hours if confirmed at that time.
        const clear=votes.filter(e=>e.value<=20);
        const direct=h.skySunshine?.[i];
        // Cover is a snapshot. A mostly overcast sky can still break up
        // within the hour. Require independent, simultaneous evidence and
        // keep the weight of missing sunshine reports out of the support.
        if(total>=85&&h.is_day?.[i]===1&&seconds.length>=2){
            const support=families(covers.map((v,k)=>C.finite(v)?Number(durations[k]>=900):null),weights);
            // Ask for a majority under a dense deck or with a minority
            // rain signal. Never change the rain signal or the WMO code here.
            const strict=total>=90||C.hasLowCloudLayer(total,h.cloud_cover_low?.[i])||h.disputedRain?.[i];
            if(support.filter(e=>e.value>=.5).length>=2&&weighted(support)>=(strict ? .55 : .40)&&
               Math.min(direct,weighted(seconds))>=(strict?1800:1200)){
                (h.sunThroughCloud??=[])[i]=true;
            }
        }
        const fullSun=clear.length>=2&&clear.reduce((s,e)=>s+e.weight,0)>.5&&!h.disputedRain?.[i]&&
            !(h.is_day?.[i]===1&&C.finite(direct)&&direct<600);
        h.weather_code[i]=C.drySkyCode(total,fullSun);
        return true;
    }
    // Compare occurrence separately from amount. Keep the chosen record
    // intact, including phase, clouds and WMO code. Never average rain and
    // snow, manufacture a probability or modify the radar alert here.
    function precipitationSource(h,i,read,complete,weights){
        let source=complete[0];
        if(!source)return;
        const wet=id=>['precipitation','rain','showers','snowfall'].some(key=>read(key,id)>0);
        const plain=code=>[0,1,2,3,51,53,55,61,63,65,80,81,82].includes(code);
        const liquid=id=>plain(read('weather_code',id))&&
            read('snowfall',id)===0&&read('precipitation',id)>0;
        const ordinary=id=>[0,1,2,3].includes(read('weather_code',id));
        const dry=id=>ordinary(id)&&!wet(id);
        // A liquid WMO code without any measured amount in the forecast
        // interval is not enough on its own to describe a rainy day.
        if(!wet(source)&&!ordinary(source)&&plain(read('weather_code',source)))
            source=complete.find(dry)??source;
        const byFamily=fn=>families(skyIds.map(id=>complete.includes(id)?fn(id):null),weights);
        const support=byFamily(id=>wet(id)?1:dry(id)?0:null);
        const count=support.length,rain=weighted(support);
        // Require independent support before replacing dry weather. The
        // 45–55 % band favours keeping the underlying forecast uncertain.
        const confirmed=count>=2&&rain>=.55&&support.filter(e=>e.value>.5).length>=2;
        const baseWet=C.wetHour(h,i),baseOrdinary=plain(h.weather_code?.[i]);
        const disputed=count>=2&&rain>0&&!confirmed&&baseOrdinary&&!baseWet&&complete.some(liquid);
        if(disputed&&(dry(source)||liquid(source))){
            // A minority rain scenario remains visible as uncertainty.
            (h.disputedRain??=[])[i]=true;
            return complete.find(dry);
        }
        if(dry(source)){
            // A single replacement cannot reverse a primary forecast.
            if(count<2)return;
            if(confirmed)source=complete.find(wet);
            else if((baseWet||!baseOrdinary)&&(count<3||rain>.45))return;
        }else if(liquid(source)&&count<2&&baseOrdinary&&!baseWet)return;
        if(!source||!wet(source))return source;
        // Only temper outliers among comparable liquid precipitation
        // forecasts. Leave thunderstorms, ice, snow and mixed phases alone.
        if(!liquid(source))return source;
        if(confirmed){
            // Choose one native high-resolution record, including its code.
            // As CH1 winds down CH2 takes over the Swiss contribution.
            const preferred=weights.ch1>.5?[ch1,arome,ch2,icon]:[ch2,arome,icon,ch1];
            source=preferred.find(id=>complete.includes(id)&&liquid(id))??source;
        }
        const amounts=byFamily(id=>liquid(id)?read('precipitation',id):null);
        if(amounts.length<3)return source;
        const typical=weighted(amounts,0),amount=read('precipitation',source);
        if(Math.abs(amount-typical)<=1||Math.max(amount,typical)<=3*Math.min(amount,typical))return source;
        const distance=id=>Math.abs(read('precipitation',id)-typical);
        return complete.filter(liquid).reduce((a,b)=>distance(b)<distance(a)?b:a,source);
    }
    // Sample the same offline terrain as the map, at a constant zoom. Two
    // opposing flanks distinguish an enclosed valley or a crest from a
    // single nearby slope. Never apply a second lapse rate to model data.
    function landform(site,z){
        const {lat,lon}=site||{},terrain=root.MeteoTerrain;
        if(!terrain?.sample||![lat,lon,z].every(C.finite))return 0;
        const unit=111.2*Math.cos(lat*Math.PI/180);
        let relief=0;
        for(const km of [2,4])for(let n=0;n<6;n++){
            const dy=km*Math.sin(n*Math.PI/6)/111.2,dx=km*Math.cos(n*Math.PI/6)/unit;
            const a=terrain.sample(lat+dy,lon+dx,9)?.z,b=terrain.sample(lat-dy,lon-dx,9)?.z;
            if(C.finite(a)&&C.finite(b))relief=Math.max(relief,Math.min(a,b)-z,z-Math.max(a,b));
        }
        return Math.max(0,Math.min(1,(relief-150)/550));
    }

    // The automatic series can be ICON itself. It must not confirm its
    // own thunderstorm. Model agreement can straddle an hourly boundary.
    // CAPE is only a confidence check, never a trigger or an all-clear.
    function convection(data,comparison,ends){
        const h=data.hourly,m=comparison?.hourly,u=comparison?.hourly_units;
        const first=m?.time?.[0],offset=m?h.time.indexOf(first):-1;
        const now=data.current?.time??first;
        if(!C.finite(now))return;
        const energy=(a,b,k,i)=>{
            const v=a?.[k]?.[i];
            return b?.[k]==='J/kg'&&C.finite(v)&&v>=0&&v<=15000?v:null;
        };
        for(let i=0;i<h.time.length;i++){
            const t=h.time[i],code=h.weather_code?.[i];
            if(!(t>now)||![80,81,82,85,86,95].includes(code)||!C.wetHour(h,i))continue;
            const lead=(t-now)/3600,j=i-offset;
            const aligned=m&&j>0&&m.time[j]===t&&t===first+j*3600;
            const votes=[],caps=[];
            const local=energy(h,data.hourly_units,'cape',i);
            if(local!==null)caps.push(local);
            if(aligned){
                const weights=profile(j,ends);
                const signals=skyIds.map(id=>{
                    const key='weather_code_'+id;
                    if(u?.[key]!=='wmo code'||!C.finite(m[key]?.[j]))return null;
                    let level=0;
                    for(const k of [j-1,j,j+1]){
                        if(k<1||m.time[k]!==t+(k-j)*3600)continue;
                        const w=m[key][k];
                        if([95,96,97,99].includes(w))level=2;
                        else if([80,81,82,85,86].includes(w))level=Math.max(level,1);
                        const v=energy(m,u,'cape_'+id,k);
                        if(v!==null)caps.push(v);
                    }
                    return level;
                });
                for(const threshold of [1,2])
                    votes.push(families(signals.map(s=>s===null?null:Number(s>=threshold)),weights));
            }
            const [showers=[],storms=[]]=votes;
            const support=list=>list.filter(e=>e.value>0).length;
            const weak=caps.length>0&&Math.max(...caps)<200;
            if(code===95){
                if(support(storms)>=2)continue;
                // Keep near-term warnings and codes for hail, severe or
                // dry storms. If all supplementary fields are missing,
                // absence of evidence alone is not a negative vote.
                const isolated=storms.length>=2&&weighted(storms)<=.60;
                if(lead<=24||!isolated&&(!weak||lead<=48))continue;
                if(!weak&&caps.some(v=>v>=500)&&lead<=72)continue;
                (h.thunderRisk??=[])[i]=weak&&lead>48?'weak':'possible';
            }else{
                // A continuous rain/snow field can carry a stray shower
                // code. Keep genuine convective amounts and brief showers.
                if(!weak||showers.length<2||support(showers)>=2||h.showers?.[i]>0||
                   !C.wetHour(h,i-1)||!C.wetHour(h,i+1))continue;
            }
            const mm=h.precipitation?.[i];
            const snow=h.snowfall?.[i]>0||[85,86].includes(code)&&!(h.rain?.[i]>0);
            const shower=code===95&&(h.showers?.[i]>0||support(showers)>=2&&!weak);
            h.weather_code[i]=snow?(shower?mm>=2?86:85:mm>=2.5?75:mm>=1?73:71):
                shower?mm>=7.5?82:mm>=2.5?81:80:mm>=7.5?65:mm>=2.5?63:61;
        }
    }

    // Ordinary codes can be interpolated across completely dry slots.
    // Keep every trace and every hazard, and never treat a null as zero.
    function dryIntervals(data){
        const h=data.hourly;
        for(let i=0;i<h.time.length;i++){
            if(!C.finite(h.time[i])||!(h.time[i]>data.current?.time)||
               ![51,53,55,61,63,65,71,73,75,80,81,82,85,86].includes(h.weather_code?.[i])||
               !percent(h.cloud_cover?.[i]))continue;
            if(['precipitation','rain','showers','snowfall'].every(key=>h[key]?.[i]===0))
                h.weather_code[i]=C.drySkyCode(h.cloud_cover[i],false);
        }
    }
    // The WMO code and snow amount can refer to model terrain far from
    // the village. Diagnose the phase only for an existing wet interval.
    // Keep liquid equivalent and native component amounts intact.
    function localPhase(data,comparison,ends,chosen,relief,primary){
        const h=data.hourly,z=data.elevation,m=comparison?.hourly;
        if(!C.finite(z)||z<=0||z>=5000)return;
        const first=m?.time?.[0],offset=m?h.time.indexOf(first):-1;
        const cutoff=data.current?.time;
        const bounded=(v,a,b)=>C.finite(v)&&v>=a&&v<=b;
        const clamp=x=>Math.max(-1,Math.min(1,x));
        const ice=[56,57,66,67];
        const from=(series,units,i,id='')=>{
            const read=(key,unit,a,b)=>{
                const name=id?key+'_'+id:key,arr=series[name];
                if(units?.[name]!==unit||!bounded(arr?.[i],a,b))return null;
                // Accumulation is for (t-1,t]. Smooth only adjacent samples
                // of that very same field, never an earlier precipitation.
                return i>0&&C.finite(series.time[i])&&series.time[i]-series.time[i-1]===3600&&
                    bounded(arr[i-1],a,b)?(arr[i]+arr[i-1])/2:arr[i];
            };
            const temp=read('temperature_2m','°C',-65,55);
            let wet=read('wet_bulb_temperature_2m','°C',-65,55);
            if(temp!==null&&wet!==null&&wet>temp+.25)wet=null;
            let line=read('snowfall_height','m',-1500,6500);
            const zero=read('freezing_level_height','m',-500,7000);
            // An isotherm is not a snowfall height. Reject a spurious
            // near-ground snow line in distinctly warm, humid valley air.
            if(line!==null&&wet!==null&&((wet>2.3&&line<z+70)||(wet<-.7&&line>z+300)))line=null;
            return {wet,line,zero};
        };
        for(let i=0;i<h.time.length;i++){
            const t=h.time[i],code=h.weather_code?.[i];
            if(!C.wetHour(h,i)||!C.finite(t)||t<=cutoff||!C.finite(code)||
                ice.includes(code)||code>=95||[45,48,77].includes(code))continue;
            const own=from(primary,data.hourly_units,i),j=i-offset;
            const aligned=m&&j>0&&m.time[j]===t&&t===first+j*3600;
            // Cold, dry members must never turn a different model's rain
            // into snow. Compare only members predicting precipitation in
            // this interval. If alone, follow the selected wet forecast.
            const group=aligned?skyIds.map(id=>{
                const key='precipitation_'+id,mm=m[key]?.[j];
                if(comparison.hourly_units?.[key]!=='mm'||!bounded(mm,.001,400))return null;
                return {...from(m,comparison.hourly_units,j,id),mm};
            }):[];
            const id=chosen[i],selected=group[skyIds.indexOf(id)];
            const weights=aligned&&profile(j,ends);
            // Do not constrain the consensus around an expiring fine run
            // when its contribution has already faded to nearly zero.
            const trust=!selected?0:id===ch2?ramp(j,ends.two-24,ends.two):
                id===ch1?ramp(j,ends.one-9,ends.one):id===arome?ramp(j,ends.fr-12,ends.fr):1;
            const anchorAt=key=>{
                if(!selected)return own[key];
                const v=selected[key],base=primary.wet[i]?own[key]:null;
                if(v===null)return base;
                return base===null?(trust>0?v:null):base+trust*(v-base);
            };
            if(aligned){
                // A trace on a coarse grid is a poor match for a much
                // heavier event in a narrow valley. Weight agreement on
                // the event, never rescale the displayed amount itself.
                const target=h.precipitation?.[i];
                const amounts=[group[0]?.mm,group[1]?.mm,group[2]?.mm,
                    Math.max(group[3]?.mm||0,group[4]?.mm||0),group[5]?.mm];
                const coarse=[0,.20,.45,0,.50];
                weights.weights=weights.weights.map((w,k)=>{
                    const mm=amounts[k];
                    const match=target>.2&&mm>0?Math.max(.25,Math.sqrt(Math.min(1,mm/target))):1;
                    return w*match*(1-coarse[k]*relief);
                });
            }
            function consensus(key,margin){
                if(!aligned)return own[key];
                const values=families(group.map(p=>p?.[key]??null),weights);
                const anchor=anchorAt(key);
                // Even a single wet regional run can be the only source
                // of a snow line. Do not lose it when the base lacks one.
                if(values.length<2)return anchor??values[0]?.value??null;
                const vote=weighted(values,margin);
                if(anchor===null)return vote;
                // Keep the wet-bulb at the point influential across a
                // steep valley wall. Do not adjust by elevation twice.
                const bound=margin*(1-.45*relief);
                return j>120||relief>0?Math.max(anchor-bound,Math.min(anchor+bound,vote)):vote;
            }
            const wet=consensus('wet',1.25),line=consensus('line',200),zero=consensus('zero',300);
            const nativeSnow=h.snowfall?.[i]>0;
            // Convective water can be part of the snow total. Rain is
            // explicit, but a shower field by itself has no liquid phase.
            const liquid=h.rain?.[i]>0||!nativeSnow&&h.showers?.[i]>0;
            if(wet===null)continue;
            const solid=nativeSnow||[71,73,75,85,86].includes(code)&&!liquid;
            // Snow can reach the ground at positive air temperatures.
            // Weight the near-surface wet bulb more heavily than either a
            // single precipitation code or the interpolated snow line.
            const thermal=clamp((1.1-wet)/1.1);
            const terrain=line===null?thermal:clamp((z-line)/(160+80*relief));
            const native=nativeSnow&&liquid?0:solid?1:-1;
            const score=.60*thermal+.30*terrain+.10*native;
            let phase=score>.38?'snow':score<-.38?'rain':'mix';
            if(wet>=2.4)phase='rain';
            // A sub-zero valley under a deep warm layer can have liquid
            // precipitation. Never manufacture an ice warning or erase one.
            const phases=aligned?families(skyIds.map((id,k)=>{
                if(!group[k]||comparison.hourly_units['snowfall_'+id]!=='cm')return null;
                const cm=m['snowfall_'+id]?.[j];
                if(cm>0)return 1;
                return cm===0&&['rain','showers'].some(key=>comparison.hourly_units[key+'_'+id]==='mm'&&
                    m[key+'_'+id]?.[j]>0)?0:null;
            }),weights):[];
            const water=phases.filter(p=>p.value===0).length;
            const localWet=anchorAt('wet');
            const air=h.temperature_2m?.[i],previous=h.temperature_2m?.[i-1];
            const aboveZero=air>0&&previous>0&&h.time[i-1]===t-3600;
            const allRain=water>0&&water===phases.length;
            const mostlyRain=water>0&&weighted(phases)<=.5;
            const warmLayer=zero!==null&&zero>z+650&&(line===null||line>z+100);
            if(!solid&&warmLayer&&liquid&&!phases.some(p=>p.value>0))phase='rain';
            else if(!solid&&phase==='snow'){
                if(warmLayer||line!==null&&line>z+180)phase='mix';
                else if(line===null&&liquid&&(wet>0||aboveZero&&mostlyRain))phase='mix';
            }
            // Do not turn a liquid valley forecast into snow because a
            // colder, coarser run predicts a trace. Use the actual line,
            // where available, and allow for trapped sub-zero air.
            if(liquid&&!nativeSnow&&aboveZero&&C.finite(localWet)&&localWet>0&&mostlyRain&&
               (line===null||line>z+100)){
                if(phase==='snow')phase='mix';
                if((allRain&&localWet>=1.1||localWet>=1.6)&&wet>=.7)phase='rain';
            }
            if(nativeSnow&&liquid&&wet>.35&&wet<1.9)phase='mix';
            if(phase==='snow'&&water>=2&&mostlyRain&&aboveZero&&localWet>0&&
               (line===null||line>z+100)&&air>=1)phase='mix';
            // Treat a lone low snowline cautiously in warm air when two
            // other wet families explicitly predict only liquid water.
            if(phase==='mix'&&wet>=1.5&&h.temperature_2m?.[i]>=3&&
               h.time[i-1]===t-3600&&h.temperature_2m[i-1]>=3&&water>=2&&
               phases.length-water<=1&&weighted(phases)<.5)phase='rain';
            (h.localPhase??=[])[i]=phase;
            if(phase==='rain'&&![51,53,55,61,63,65,80,81,82].includes(code)){
                h.weather_code[i]=code===86?82:code===85?80:code===75?65:code===73?63:61;
            }else if(phase==='snow'&&![71,73,75,85,86].includes(code)){
                h.weather_code[i]=code===82?86:code>=80?85:code===65?75:code===63?73:71;
            }
        }
    }
    function aligned(data,comparison){
        const h=data?.hourly,m=comparison?.hourly;
        if(C.finite(data?.elevation)&&C.finite(comparison?.elevation)&&
           Math.abs(data.elevation-comparison.elevation)>2)return false;
        if(!h?.time?.length||!Array.isArray(m?.time)||!m.time.length||!h.time.includes(m.time[0]))return false;
        const first=m.time[0];
        if(!C.finite(first))return typeof first==='string'&&h.time.every(t=>typeof t==='string');
        return !data.current||(data.current.time>=first-1800&&data.current.time<first+3600);
    }
    function refine(data,comparison,observation,ends,chosen,local){
        const h=data.hourly,m=comparison?.hourly,u=comparison?.hourly_units??{};
        if(!m)return;
        const first=m.time[0],offset=h.time.indexOf(first),numeric=C.finite(first);
        const changed=new Set();
        // Compare an actual nearby reading with each run at the observation
        // time. Fade the residual out over six hours. Never recycle estimates.
        const reading=observation?.sites?.[0]?.site;
        const age=data.current?.time-reading?.time/1000;
        const anchor=numeric&&observation?.kind==='reading'&&C.finite(reading?.values?.temp)&&
            Math.abs(age)<=1200&&reading.time/1000>=first&&reading.time/1000<=first+3600;
        function adjusted(id,j){
            const series=m['temperature_2m_'+id],v=series[j];
            if(!anchor||j>=7||!C.finite(series[0])||!C.finite(series[1]))return v;
            const elapsed=(reading.time/1000-first)/3600;
            const error=reading.values.temp-(series[0]+elapsed*(series[1]-series[0]));
            if(Math.abs(error)>6)return v;
            return v+Math.max(-2.5,Math.min(2.5,error))*Math.max(0,1-(j-elapsed)/6);
        }
        for(let j=1;j<m.time.length&&j<=336;j++){
            const i=j+offset;
            if(h.time[i]!==m.time[j]||(numeric&&m.time[j]!==first+j*3600))continue;
            const read=(key,id)=>m[key+'_'+id]?.[j];
            const valid=(key,id,unit)=>u[key+'_'+id]===unit&&C.finite(read(key,id));
            const weights=profile(j,ends);
            // After the regional runs end, compare the remaining families
            // only for the sky and precipitation phase. Keep the primary
            // timeline and amounts instead of importing a distant shower.
            if(j>120){
                const covers=cloudReadings(m,u,j);
                if(skyVote(h,i,m,u,j,covers,families(covers,weights),weights))changed.add(i);
                continue;
            }
            const priorities=[...(j<=48?[arome]:[]),...(j<=33?[ch1]:[]),ch2,icon];
            const validTemp=id=>valid('temperature_2m',id,'°C')&&Math.abs(read('temperature_2m',id))<=60;
            const base=h.temperature_2m?.[i];
            if(C.finite(base)){
                // HD supplies temperature and wind even when weather codes,
                // total cover and the phase of precipitation are unavailable.
                // Substitute it within AROME, never give it a second vote.
                const tempIds=skyIds.map(id=>id===arome&&validTemp(hd)?hd:id);
                const values=tempIds.map(id=>{
                    if(!validTemp(id)||((id===arome||id===hd)&&j>48)||(id===ch1&&j>33))return null;
                    return adjusted(id,j);
                });
                const temps=families(values,weights);
                if(temps.length>=2){
                    const strength=ramp(j,108,120);
                    let value=weighted(temps,3);
                    if(local&&j>8&&j<94){
                        // Exactly one archived member per family. Preserve
                        // the finer CH1 contribution in the underlying blend.
                        const fr=j<48?(tempIds[0]===hd?values[0]:null):
                            validTemp(arpege)?read('temperature_2m',arpege):null;
                        value=root.MeteoLearning.adjust(local,j,value,[fr,values[1],values[2],values[4],values[5]],m.time[j]);
                    }
                    h.temperature_2m[i]=Math.round((base+strength*Math.max(-5,Math.min(5,value-base)))*10)/10;
                    changed.add(i);
                }
            }
            const covers=cloudReadings(m,u,j),votes=families(covers,weights);
            const complete=[...priorities,gfs,ifs].filter(id=>valid('precipitation',id,'mm')&&valid('snowfall',id,'cm')&&
                valid('rain',id,'mm')&&valid('showers',id,'mm')&&sky.every(k=>C.finite(read(k,id))&&read(k,id)>=0)&&
                fields.slice(0,4).every(k=>percent(read(k,id))&&valid(k,id,'%'))&&
                valid('weather_code',id,'wmo code')&&Number.isInteger(read('weather_code',id))&&read('weather_code',id)<=99);
            // Rain alone must not replace an explicit ice or severe storm
            // signal, including hail. Keep imminent thunderstorms too.
            const baseCode=h.weather_code?.[i];
            const protectedCode=[56,57,66,67,96,97,99].includes(baseCode)||baseCode===95&&j<=24;
            const source=protectedCode?null:precipitationSource(h,i,read,complete,weights);
            if(source){
                chosen[i]=source;
                if(Array.isArray(h.sunshine_duration)){
                    const seconds=read('sunshine_duration',source);
                    h.sunshine_duration[i]=valid('sunshine_duration',source,'s')&&seconds>=0&&seconds<=3600?seconds:null;
                }
                for(const key of sky)if(Array.isArray(h[key]))h[key][i]=read(key,source);
                if(h.relative_humidity_2m&&percent(read('relative_humidity_2m',source)))h.relative_humidity_2m[i]=read('relative_humidity_2m',source);
                changed.add(i);
            }
            if(skyVote(h,i,m,u,j,covers,votes,weights)){
                changed.add(i);
                if(j<=6)data.skyCompared=true;
            }
            const windOrder=[...(j<=33?[ch1]:[]),...(j<=48?[hd]:[]),ch2,icon,...(j<=48?[arome]:[])];
            const wind=windOrder.find(id=>['wind_speed_10m','wind_gusts_10m'].every(k=>valid(k,id,'km/h')&&read(k,id)>=0));
            if(wind&&h.wind_speed_10m&&h.wind_gusts_10m){
                h.wind_speed_10m[i]=read('wind_speed_10m',wind);
                h.wind_gusts_10m[i]=Math.max(h.wind_speed_10m[i],read('wind_gusts_10m',wind));
                changed.add(i);
            }
        }
        if(!changed.size)return;
        data.regionalForecast=true;
        const d=data.daily;
        if(!Array.isArray(d?.time))return;
        // Use the provider's civil-day boundaries, including 23/25-hour days.
        d.time.forEach((date,k)=>{
            const indices=[];
            h.time.forEach((t,i)=>{
                if(numeric?t>=date&&t<(d.time[k+1]??date+86400):t.slice(0,10)===date)indices.push(i);
            });
            if(indices.length<23||!indices.some(i=>changed.has(i)))return;
            const summarize=(key,out,fn)=>{
                if(!d[out]||!h[key]||!indices.every(i=>C.finite(h[key][i])))return;
                d[out][k]=fn(...indices.map(i=>h[key][i]));
            };
            summarize('temperature_2m','temperature_2m_min',Math.min);
            summarize('temperature_2m','temperature_2m_max',Math.max);
            summarize('wind_speed_10m','wind_speed_10m_max',Math.max);
            summarize('wind_gusts_10m','wind_gusts_10m_max',Math.max);
            // Totals end at the timestamp, so midnight belongs to the previous day.
            const amounts=indices.map(i=>h.precipitation?.[i+1]);
            if(d.precipitation_sum&&amounts.every(v=>C.finite(v)&&v>=0))
                d.precipitation_sum[k]=Math.round(amounts.reduce((a,b)=>a+b,0)*100)/100;
            summarize('weather_code','weather_code',Math.max);
            summarize('cloud_cover','cloud_cover_mean',(...v)=>Math.round(v.reduce((a,b)=>a+b,0)/v.length));
        });
    }
    function url(points,unix=false,hours=336,regional=true){
        const ids=[...skyIds,hd];
        if(regional&&hours>50&&root.MeteoLearning?.needsArpege(points,C.forecastAltitude))ids.push(arpege);
        const q=new URLSearchParams({latitude:points.map(p=>p.lat).join(','),longitude:points.map(p=>p.lon).join(','),
            timezone:'Europe/Paris',forecast_hours:hours,models:ids.join(','),hourly:[...fields,...extra].join(',')});
        if(unix)q.set('timeformat','unixtime');
        return 'https://api.open-meteo.com/v1/forecast?'+C.elevationQuery(q,points);
    }
    function dominant(total,low,mid,high){
        if(!percent(total)||!percent(low)||low>total+8)return null;
        if(!C.hasLowCloudLayer(total,Math.min(low,total)))return false;
        // A similarly extensive middle deck makes a specifically low sky ambiguous.
        if(percent(mid)&&mid>=85&&mid>=low-8)return false;
        return low>=78||Math.max(percent(mid)?mid:0,percent(high)?high:0)<=low+8;
    }
    function check(data,comparison,observation,site){
        const h=data?.hourly;
        if(!Array.isArray(h?.time))return data;
        if(!aligned(data,comparison))comparison=null;
        const m=comparison?.hourly;
        // Preserve the original middle-deck veto even when an updated
        // low-layer estimate would otherwise look like isolated stratus.
        const middleDeck=h.time.map((_,i)=>{
            const mid=h.cloud_cover_mid?.[i];
            return percent(mid)&&mid>=85&&mid>=(h.cloud_cover_low?.[i]??0)-8;
        });
        data.skyCompared=false;
        delete h.comparedSky;
        delete h.skySunshine;
        delete h.sunThroughCloud;
        delete h.disputedRain;
        const ends=m&&horizons(m);
        const chosen=[];
        // Preserve matching temperature / wet-bulb pairs for validation.
        const primary={...h,temperature_2m:h.temperature_2m?.slice(),wet:h.time.map((_,i)=>C.wetHour(h,i))};
        refine(data,comparison,observation,ends,chosen,m&&root.MeteoLearning?.match(site,data.elevation));
        dryIntervals(data);
        convection(data,comparison,ends);
        localPhase(data,comparison,ends,chosen,landform(site,data.elevation),primary);
        const modelTimes=new Map((Array.isArray(m?.time)?m.time:[]).map((t,i)=>[t,i]));
        h.lowAllowed=[];h.lowModelMask=[];h.stratusSignal=[];h.lowByModel=models.map(()=>[]);
        h.time.forEach((time,i)=>{
            const j=modelTimes.get(time),total=h.cloud_cover?.[i],low=h.cloud_cover_low?.[i];
            const base=middleDeck[i]&&total>=85?false:dominant(total,low,h.cloud_cover_mid?.[i],h.cloud_cover_high?.[i]);
            let mask=0,available=0,majority=false,damp=false,estimate=null;
            if(j!==undefined&&j<=336){
                const weights=profile(j,ends),u=comparison.hourly_units??{};
                const covers=cloudReadings(m,u,j);
                const readings=skyIds.map((id,k)=>{
                    const v=fields.map(field=>{
                        const key=field+'_'+id;
                        return !u[key]||u[key]==='%'?m[key]?.[j]:null;
                    });
                    if(!percent(covers[k]))return null;
                    const agree=dominant(...v);
                    if(agree===null)return null;
                    if(k<models.length){h.lowByModel[k][i]=v[1];mask|=1<<k;}
                    return {low:v[1],agree,damp:agree&&v[0]>=85&&v[1]>=80&&percent(v[4])&&v[4]>=88};
                });
                const votesFor=field=>families(readings.map(r=>r?Number(r[field]):null),weights);
                const votes=votesFor('agree');
                available=votes.length;
                const backed=entries=>entries.filter(e=>e.value>.5).length>=2&&weighted(entries)>.5;
                majority=backed(votes);
                if(majority){
                    damp=backed(votesFor('damp'));
                    estimate=weighted(families(readings.map(r=>r?.agree?r.low:null),weights),20);
                }
            }
            const dry=[0,1,2,3].includes(h.weather_code?.[i])&&!C.wetHour(h,i);
            if(dry&&!percent(low)&&majority&&percent(total)&&total>=70&&estimate<=total+8){
                (h.cloud_cover_low??=[])[i]=Math.min(total,estimate);
            }
            h.lowAllowed[i]=dry?(available>=2?majority&&base!==false:base):false;
            h.lowModelMask[i]=available>=2?mask:0;
            h.stratusSignal[i]=dry&&majority&&base!==false&&damp&&total>=85&&h.cloud_cover_low?.[i]>=78;
        });
        if(data.current&&typeof data.current.time==='number'){
            const index=h.time.indexOf(Math.floor(data.current.time/3600)*3600);
            if(index>=0)data.current.lowAllowed=h.lowAllowed[index];
        }
        return data;
    }
    async function compare(points,fetchJSON,signal,unix=false,hours=336){
        const result=new Map();
        if(!points.length)return result;
        try{
            root.MeteoLearning?.refresh();
            const terrain=root.MeteoTerrain;
            const query=url(points,unix,hours),timeout=points.length>1?16000:10000;
            const models=async()=>{
                try{return await fetchJSON(query,signal,timeout);}
                catch(error){
                    // An unsupported optional column must not turn off
                    // the seven existing model series. Respect rate limits.
                    if(!query.includes(arpege)||signal?.aborted||![400,422].includes(error?.status))throw error;
                    return fetchJSON(url(points,unix,hours,false),signal,timeout);
                }
            };
            const [response]=await Promise.all([models(),
                terrain?.load&&points.some(p=>terrain.inArea?.(p.lat,p.lon))?terrain.load().catch(()=>false):null]);
            const records=Array.isArray(response)?response:[response];
            const specified=points.every(p=>C.finite(C.forecastAltitude(p)));
            records.forEach((r,i)=>{
                const id=r?.location_id??i,p=points[id];
                if(!Number.isInteger(id)||!p||!Array.isArray(r?.hourly?.time))return;
                if(r.location_id==null&&records.length!==points.length)return;
                const z=specified?C.forecastAltitude(p):null;
                if(C.finite(z)&&C.finite(r.elevation)&&Math.abs(z-r.elevation)>2)return;
                result.set(p.lat+','+p.lon,r);
            });
        }catch{/* The primary model still supplies its own cloud layers. */}
        return result;
    }
    const api={url,check,compare,names,snowGuidance:{skyIds,horizons,profile,families,aligned}};
    if(typeof module==='object'&&module.exports)module.exports=api;else root.ForecastClouds=api;
})(globalThis);
