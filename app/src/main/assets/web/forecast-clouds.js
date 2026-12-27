(function(root) {
    'use strict';
    const C=typeof module==='object'&&module.exports?require('./core.js'):root.MeteoCore;
    const models=['meteofrance_arome_france','icon_seamless','gfs_seamless'],names=['AROME','ICON','GFS'];
    const fields=['cloud_cover','cloud_cover_low','cloud_cover_mid','cloud_cover_high','relative_humidity_2m'];
    const percent=v=>C.finite(v)&&v>=0&&v<=100;
    const arome=models[0],icon=models[1],ch1='meteoswiss_icon_ch1',ch2='meteoswiss_icon_ch2';
    const extra=['sunshine_duration','temperature_2m','precipitation','weather_code','snowfall','rain','showers','wind_speed_10m','wind_gusts_10m'];
    // Keep precipitation, phase and sky from a single run to avoid mixing two
    // different timings of the same shower. The cloud vote remains independent.
    const sky=['precipitation','weather_code','snowfall','rain','showers',...fields.slice(0,4)];
    const ramp=(lead,from,to)=>Math.max(0,Math.min(1,(to-lead)/(to-from)));
    function refine(data,comparison,observation){
        const h=data.hourly,m=comparison?.hourly,u=comparison?.hourly_units;
        if(!h?.time?.length||!Array.isArray(m?.time)||!m.time.length||!u)return;
        // The extra request starts at the current hour, not local midnight.
        const first=m.time[0],offset=h.time.indexOf(first);
        if(offset<0)return;
        const numeric=typeof first==='number';
        // A quarter-hour observation may lag the new hourly run. The forecast
        // timestamps must still match exactly, and an older run is never reused.
        if(numeric&&data.current&&!(data.current.time>=first-1800&&data.current.time<first+3600))return;
        if(!numeric&&!h.time.every(t=>typeof t==='string'))return;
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
            const priorities=[...(j<=48?[arome]:[]),...(j<=33?[ch1]:[]),ch2,icon];
            const available=priorities.filter(id=>valid('temperature_2m',id,'°C')&&Math.abs(read('temperature_2m',id))<=60);
            const base=h.temperature_2m?.[i];
            if(available.length&&C.finite(base)){
                // Taper at the last available hours, even for an abbreviated run.
                const endWeight=(id,n)=>{
                    let left=1;
                    while(left<n&&C.finite(m['temperature_2m_'+id]?.[j+left]))left++;
                    return left/n;
                };
                const alpine=ramp(j,36,48),swiss=ramp(j,96,120);
                const weight={
                    [arome]:.70*alpine*endWeight(arome,8),
                    [ch1]:.22*ramp(j,25,33)*endWeight(ch1,6),
                    [ch2]:(.12+.55*(1-alpine))*swiss*endWeight(ch2,12),
                    [icon]:.08+.22*(1-alpine)+.55*(1-swiss)
                };
                const votes=available.map(id=>adjusted(id,j)).sort((a,b)=>a-b);
                const median=(votes[Math.floor((votes.length-1)/2)]+votes[Math.floor(votes.length/2)])/2;
                let sum=0,total=0;
                for(const id of available){
                    const value=adjusted(id,j);
                    const w=weight[id]*(votes.length>=3&&Math.abs(value-median)>5 ? .15 : 1);
                    total+=w;sum+=value*w;
                }
                if(total){
                    const strength=ramp(j,108,120)*Math.min(1,total);
                    h.temperature_2m[i]=Math.round((base+strength*Math.max(-5,Math.min(5,sum/total-base)))*10)/10;
                    changed.add(i);
                }
            }
            const complete=priorities.filter(id=>valid('precipitation',id,'mm')&&valid('snowfall',id,'cm')&&
                valid('rain',id,'mm')&&valid('showers',id,'mm')&&sky.every(k=>C.finite(read(k,id))&&read(k,id)>=0)&&
                fields.slice(0,4).every(k=>percent(read(k,id)))&&Number.isInteger(read('weather_code',id))&&read('weather_code',id)<=99);
            // Reject a lone clear forecast only with strong independent support.
            // Keep the entire sky and precipitation group from one model.
            let source=complete[0];
            // Codes 1 and 2 can also be the only prediction of sunny spells.
            // Avoid counting the two Swiss resolutions as independent votes.
            if(source&&[0,1,2].includes(read('weather_code',source))&&read('cloud_cover',source)<65&&
               ['precipitation','rain','showers','snowfall'].every(key=>read(key,source)===0)){
                const covered=complete.filter(id=>read('cloud_cover',id)>=85);
                const independent=new Set(covered.map(id=>id===ch1||id===ch2?'ch':id));
                if(independent.size>=2&&covered.length*3>=complete.length*2){
                    const wet=covered.filter(id=>read('precipitation',id)>0);
                    source=wet.length>complete.length/2?wet[0]:covered.find(id=>read('precipitation',id)===0)??covered[0];
                }
            }
            if(source){
                if(Array.isArray(h.sunshine_duration)){
                    const seconds=read('sunshine_duration',source);
                    h.sunshine_duration[i]=valid('sunshine_duration',source,'s')&&seconds>=0&&seconds<=3600?seconds:null;
                }
                for(const key of sky)if(Array.isArray(h[key]))h[key][i]=read(key,source);
                if(h.relative_humidity_2m&&percent(read('relative_humidity_2m',source)))h.relative_humidity_2m[i]=read('relative_humidity_2m',source);
                changed.add(i);
            }
            const wind=priorities.find(id=>['wind_speed_10m','wind_gusts_10m'].every(k=>valid(k,id,'km/h')&&read(k,id)>=0));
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
            timezone:'Europe/Paris',forecast_hours:121,models:[...models,ch1,ch2].join(','),hourly:[...fields,...extra].join(',')});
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
        const h=data?.hourly,m=comparison?.hourly;
        if(!Array.isArray(h?.time))return data;
        refine(data,comparison,observation);
        const modelTimes=new Map((Array.isArray(m?.time)?m.time:[]).map((t,i)=>[t,i]));
        h.lowAllowed=[];h.lowModelMask=[];h.stratusSignal=[];h.lowByModel=models.map(()=>[]);
        h.time.forEach((time,i)=>{
            const j=modelTimes.get(time),total=h.cloud_cover?.[i],low=h.cloud_cover_low?.[i];
            const base=dominant(total,low,h.cloud_cover_mid?.[i],h.cloud_cover_high?.[i]);
            let available=0,yes=0,damp=0,mask=0,sum=0;
            if(j!==undefined)models.forEach((model,k)=>{
                const v=fields.map(field=>m[field+'_'+model]?.[j]);
                const agree=dominant(...v);
                if(agree===null)return;
                h.lowByModel[k][i]=v[1];
                available++;mask|=1<<k;
                if(agree){yes++;sum+=v[1];if(v[0]>=85&&v[1]>=80&&percent(v[4])&&v[4]>=88)damp++;}
            });
            const majority=available>=2&&yes>available/2;
            const dry=[0,1,2,3].includes(h.weather_code?.[i])&&!C.wetHour(h,i);
            if(dry&&!percent(low)&&majority&&percent(total)&&total>=70&&sum/yes<=total+8){
                (h.cloud_cover_low??=[])[i]=Math.min(total,sum/yes);
            }
            h.lowAllowed[i]=dry?(available>=2?majority&&base!==false:base):false;
            h.lowModelMask[i]=available>=2?mask:0;
            h.stratusSignal[i]=dry&&majority&&base!==false&&damp>=2&&total>=85&&h.cloud_cover_low?.[i]>=78;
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
