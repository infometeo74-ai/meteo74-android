(function(root) {
    'use strict';
    const C=typeof module==='object'&&module.exports?require('./core.js'):root.MeteoCore;
    const models=['meteofrance_arome_france','icon_seamless','gfs_seamless'],names=['AROME','ICON','GFS'];
    const fields=['cloud_cover','cloud_cover_low','cloud_cover_mid','cloud_cover_high','relative_humidity_2m'];
    const percent=v=>C.finite(v)&&v>=0&&v<=100;
    const [arome,icon,gfs]=models,ch1='meteoswiss_icon_ch1',ch2='meteoswiss_icon_ch2',ifs='ecmwf_ifs025';
    const skyIds=[...models,ch1,ch2,ifs],hd='meteofrance_arome_france_hd';
    const extra=['sunshine_duration','temperature_2m','precipitation','weather_code','snowfall','rain','showers','wind_speed_10m','wind_gusts_10m'];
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
            if(C.finite(value)&&weight>0){entries.push({value,weight});sum+=weight;}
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
    function aligned(data,comparison){
        const h=data?.hourly,m=comparison?.hourly;
        if(!h?.time?.length||!Array.isArray(m?.time)||!m.time.length||!h.time.includes(m.time[0]))return false;
        const first=m.time[0];
        if(!C.finite(first))return typeof first==='string'&&h.time.every(t=>typeof t==='string');
        return !data.current||(data.current.time>=first-1800&&data.current.time<first+3600);
    }
    function refine(data,comparison,observation,ends){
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
        for(let j=1;j<m.time.length&&j<=120;j++){
            const i=j+offset;
            if(h.time[i]!==m.time[j]||(numeric&&m.time[j]!==first+j*3600))continue;
            const read=(key,id)=>m[key+'_'+id]?.[j];
            const valid=(key,id,unit)=>u[key+'_'+id]===unit&&C.finite(read(key,id));
            const weights=profile(j,ends);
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
                    const value=weighted(temps,3);
                    h.temperature_2m[i]=Math.round((base+strength*Math.max(-5,Math.min(5,value-base)))*10)/10;
                    changed.add(i);
                }
            }
            const covers=cloudReadings(m,u,j),votes=families(covers,weights);
            const complete=[...priorities,gfs,ifs].filter(id=>valid('precipitation',id,'mm')&&valid('snowfall',id,'cm')&&
                valid('rain',id,'mm')&&valid('showers',id,'mm')&&sky.every(k=>C.finite(read(k,id))&&read(k,id)>=0)&&
                fields.slice(0,4).every(k=>percent(read(k,id))&&valid(k,id,'%'))&&
                valid('weather_code',id,'wmo code')&&Number.isInteger(read('weather_code',id))&&read('weather_code',id)<=99);
            const source=precipitationSource(h,i,read,complete,weights);
            if(source){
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
    function url(points,unix=false){
        const q=new URLSearchParams({latitude:points.map(p=>p.lat).join(','),longitude:points.map(p=>p.lon).join(','),
            timezone:'Europe/Paris',forecast_hours:121,models:[...skyIds,hd].join(','),hourly:[...fields,...extra].join(',')});
        if(unix)q.set('timeformat','unixtime');
        return 'https://api.open-meteo.com/v1/forecast?'+q;
    }
    function dominant(total,low,mid,high){
        if(!percent(total)||!percent(low)||low>total+8)return null;
        if(!C.hasLowCloudLayer(total,Math.min(low,total)))return false;
        // A similarly extensive middle deck makes a specifically low sky ambiguous.
        if(percent(mid)&&mid>=85&&mid>=low-8)return false;
        return low>=78||Math.max(percent(mid)?mid:0,percent(high)?high:0)<=low+8;
    }
    function check(data,comparison,observation){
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
        refine(data,comparison,observation,ends);
        const modelTimes=new Map((Array.isArray(m?.time)?m.time:[]).map((t,i)=>[t,i]));
        h.lowAllowed=[];h.lowModelMask=[];h.stratusSignal=[];h.lowByModel=models.map(()=>[]);
        h.time.forEach((time,i)=>{
            const j=modelTimes.get(time),total=h.cloud_cover?.[i],low=h.cloud_cover_low?.[i];
            const base=middleDeck[i]&&total>=85?false:dominant(total,low,h.cloud_cover_mid?.[i],h.cloud_cover_high?.[i]);
            let mask=0,available=0,majority=false,damp=false,estimate=null;
            if(j!==undefined&&j<=120){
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
    async function compare(points,fetchJSON,signal,unix=false){
        const result=new Map();
        if(!points.length)return result;
        try{
            const response=await fetchJSON(url(points,unix),signal,10000);
            const records=Array.isArray(response)?response:[response];
            records.forEach((r,i)=>{
                const id=r?.location_id??i,p=points[id];
                if(Number.isInteger(id)&&p&&Array.isArray(r?.hourly?.time))result.set(p.lat+','+p.lon,r);
            });
        }catch{/* The primary model still supplies its own cloud layers. */}
        return result;
    }
    const api={url,check,compare,names};
    if(typeof module==='object'&&module.exports)module.exports=api;else root.ForecastClouds=api;
})(globalThis);
