(function(root) {
    'use strict';
    const C=typeof module==='object'&&module.exports?require('./core.js'):root.MeteoCore;
    const models=['meteofrance_arome_france','icon_seamless','gfs_seamless'],names=['AROME','ICON','GFS'];
    const fields=['cloud_cover','cloud_cover_low','cloud_cover_mid','cloud_cover_high','relative_humidity_2m'];
    const percent=v=>C.finite(v)&&v>=0&&v<=100;
    const [arome,icon,gfs]=models,ch1='meteoswiss_icon_ch1',ch2='meteoswiss_icon_ch2',ifs='ecmwf_ifs025';
    const skyIds=[...models,ch1,ch2,ifs],skyNames=[...names,'ICON-CH1','ICON-CH2','ECMWF IFS'];
    const extra=['sunshine_duration','temperature_2m','precipitation','weather_code','snowfall','rain','showers','wind_speed_10m','wind_gusts_10m'];
    // Never mix the timing, phase or amount of a shower between models.
    // Cloud cover can also be compared when a precipitation field is missing.
    const sky=['precipitation','weather_code','snowfall','rain','showers',...fields.slice(0,4)];
    const ramp=(lead,from,to)=>Math.max(0,Math.min(1,(to-lead)/(to-from)));
    // One contribution per family. The two Swiss grids describe the
    // same area at different resolutions; they cannot outvote two centres.
    function familyValues(values){
        const [fr,de,us,swiss1,swiss2,eu]=values;
        const swiss=C.finite(swiss1)&&C.finite(swiss2)?(swiss1+swiss2)/2:swiss1??swiss2;
        return [fr,de,us,swiss,eu].filter(C.finite);
    }
    // Clip one tail on either side. With five families, the three central
    // values still represent both sides of a 3/2 split, unlike the median.
    // With only two observations, keep both.
    function centre(values){
        const sorted=values.slice().sort((a,b)=>a-b);
        const middle=sorted.length>2?sorted.slice(1,-1):sorted;
        return middle.reduce((s,v)=>s+v,0)/middle.length;
    }
    function skyAgreement(covers){
        const votes=familyValues(covers).sort((a,b)=>a-b);
        const n=votes.length;
        if(n<2)return '';
        const spread=votes[n-1]-votes[0];
        if(spread<=20){
            const reported=covers.filter(C.finite);
            return Math.max(...reported)-Math.min(...reported)<=20?'Les modèles sont proches.':'';
        }
        if(n>=3&&(votes[n-2]-votes[0]<=20||votes[n-1]-votes[1]<=20)&&spread>=50){
            const outlier=votes[n-2]-votes[0]<=20?votes[n-1]:votes[0];
            const index=covers.indexOf(outlier);
            if(index>=0&&covers.every((v,k)=>!C.finite(v)||k===index||Math.abs(v-outlier)>=30)){
                const others=covers.filter((v,k)=>C.finite(v)&&k!==index);
                const lo=C.fmt(Math.min(...others)),hi=C.fmt(Math.max(...others));
                return skyNames[index]+' prévoit '+C.fmt(outlier)+' % de nuages. Les autres modèles en prévoient '+
                    (lo===hi?lo:'entre '+lo+' et '+hi)+' %.';
            }
            return 'Les deux grilles suisses comptent ensemble dans la comparaison.';
        }
        return spread>=50?'Les modèles divergent sur la couverture nuageuse.':'';
    }
    function cloudReadings(m,u,j){
        return skyIds.map(id=>{
            const key='cloud_cover_'+id,v=m[key]?.[j];
            if((id===arome&&j>48)||(id===ch1&&j>33))return null;
            return percent(v)&&(!u[key]||u[key]==='%')?v:null;
        });
    }
    function skyVote(h,i,m,u,j,covers,votes){
        if(votes.length<2)return false;
        (h.skyModels??=[])[i]=covers;
        // Sunshine totals end at the next timestamp. Use precisely that
        // interval for this hour, regardless of the following hour's sky.
        const next=m.time[j+1];
        const consecutive=C.finite(next)?next===m.time[j]+3600:
            typeof next==='string'&&Date.parse(next+'Z')-Date.parse(m.time[j]+'Z')===3600000;
        const seconds=familyValues(skyIds.map((id,k)=>{
            const key='sunshine_duration_'+id,v=m[key]?.[j+1];
            if(!consecutive||!C.finite(covers[k])||u[key]!=='s'||!C.finite(v)||v<0||v>3600)return null;
            return v;
        }));
        if(seconds.length>=2)(h.skySunshine??=[])[i]=centre(seconds);
        const code=h.weather_code?.[i];
        // Fog, precipitation (including traces), icing and thunderstorms
        // retain their actual model record. A cloud vote isn't a rain vote.
        if(![0,1,2,3].includes(code)||C.wetHour(h,i)||!Array.isArray(h.cloud_cover))return true;
        const total=Math.round(centre(votes));
        h.cloud_cover[i]=total;
        // Use the same contributing families for the cloud layers. If too
        // few report a layer, don't transplant it from a dissenting model.
        for(const field of ['cloud_cover_low','cloud_cover_mid','cloud_cover_high']){
            if(!Array.isArray(h[field]))continue;
            const layer=familyValues(skyIds.map((id,k)=>{
                const key=field+'_'+id,v=m[key]?.[j];
                return C.finite(covers[k])&&percent(v)&&v<=covers[k]+8&&(!u[key]||u[key]==='%')?v:null;
            }));
            h[field][i]=layer.length>=2?Math.min(total,Math.round(centre(layer))):null;
        }
        // Split forecasts yield an intermediate sky. A brief clearance is
        // allowed even between two overcast hours if confirmed at that time.
        const clear=votes.filter(v=>v<=20).length;
        const direct=h.skySunshine?.[i];
        const fullSun=clear>=2&&clear*2>votes.length&&!h.disputedRain?.[i]&&
            !(h.is_day?.[i]===1&&C.finite(direct)&&direct<600);
        h.weather_code[i]=C.drySkyCode(total,fullSun);
        return true;
    }
    // Compare occurrence separately from amount. Keep the chosen record
    // intact, including phase, clouds and WMO code. Never average rain and
    // snow, manufacture a probability or modify the radar alert here.
    function precipitationSource(h,i,read,complete){
        let source=complete[0];
        if(!source)return;
        const wet=id=>['precipitation','rain','showers','snowfall'].some(key=>read(key,id)>0);
        const liquid=id=>[0,1,2,3,51,53,55,61,63,65,80,81,82].includes(read('weather_code',id))&&
            read('snowfall',id)===0&&read('precipitation',id)>0;
        const ordinary=id=>[0,1,2,3].includes(read('weather_code',id));
        const dry=id=>ordinary(id)&&!wet(id);
        const byFamily=fn=>familyValues(skyIds.map(id=>complete.includes(id)?fn(id):null));
        const support=byFamily(id=>wet(id)?1:dry(id)?0:null);
        const count=support.length,rain=support.reduce((s,v)=>s+v,0);
        const baseWet=C.wetHour(h,i),baseOrdinary=[0,1,2,3].includes(h.weather_code?.[i]);
        const disputed=count>=2&&rain>0&&rain*2<=count&&baseOrdinary&&!baseWet&&complete.some(liquid);
        if(disputed&&(dry(source)||liquid(source))){
            // A minority rain scenario remains visible as uncertainty.
            (h.disputedRain??=[])[i]=true;
            return complete.find(dry);
        }
        if(dry(source)){
            // A single replacement cannot reverse a primary forecast.
            if(count<2)return;
            if(count>=3&&rain*3>=2*count)source=complete.find(wet);
            else if((baseWet||!baseOrdinary)&&(count<3||rain*3>count))return;
        }else if(liquid(source)&&count<2&&baseOrdinary&&!baseWet)return;
        if(!source||!wet(source))return source;
        // Only temper outliers among comparable liquid precipitation
        // forecasts. Leave thunderstorms, ice, snow and mixed phases alone.
        if(!liquid(source))return source;
        const amounts=byFamily(id=>liquid(id)?read('precipitation',id):null);
        if(amounts.length<3)return source;
        const typical=centre(amounts),amount=read('precipitation',source);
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
    function refine(data,comparison,observation){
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
                    [arome]:.50*alpine*endWeight(arome,8),
                    [ch1]:.22*ramp(j,25,33)*endWeight(ch1,6),
                    [ch2]:(.12+.55*(1-alpine))*swiss*endWeight(ch2,12),
                    [icon]:.16+.14*(1-alpine)+.55*(1-swiss)
                };
                const values=skyIds.map(id=>available.includes(id)?adjusted(id,j):null);
                const temps=familyValues(values);
                const reference=temps.length>=3?centre(temps):null;
                let sum=0,total=0;
                for(const id of available){
                    // Bound a lone residual continuously. A small input change
                    // near the old 5 °C threshold must not flip the forecast.
                    const raw=values[skyIds.indexOf(id)];
                    const value=reference===null?raw:reference+Math.max(-3,Math.min(3,raw-reference));
                    const w=weight[id];
                    total+=w;sum+=value*w;
                }
                if(total){
                    const strength=ramp(j,108,120)*Math.min(1,total);
                    h.temperature_2m[i]=Math.round((base+strength*Math.max(-5,Math.min(5,sum/total-base)))*10)/10;
                    changed.add(i);
                }
            }
            const covers=cloudReadings(m,u,j),votes=familyValues(covers);
            const complete=[...priorities,gfs,ifs].filter(id=>valid('precipitation',id,'mm')&&valid('snowfall',id,'cm')&&
                valid('rain',id,'mm')&&valid('showers',id,'mm')&&sky.every(k=>C.finite(read(k,id))&&read(k,id)>=0)&&
                fields.slice(0,4).every(k=>percent(read(k,id))&&valid(k,id,'%'))&&
                valid('weather_code',id,'wmo code')&&Number.isInteger(read('weather_code',id))&&read('weather_code',id)<=99);
            const source=precipitationSource(h,i,read,complete);
            if(source){
                if(Array.isArray(h.sunshine_duration)){
                    const seconds=read('sunshine_duration',source);
                    h.sunshine_duration[i]=valid('sunshine_duration',source,'s')&&seconds>=0&&seconds<=3600?seconds:null;
                }
                for(const key of sky)if(Array.isArray(h[key]))h[key][i]=read(key,source);
                if(h.relative_humidity_2m&&percent(read('relative_humidity_2m',source)))h.relative_humidity_2m[i]=read('relative_humidity_2m',source);
                changed.add(i);
            }
            if(skyVote(h,i,m,u,j,covers,votes)){
                changed.add(i);
                if(j<=6)data.skyCompared=true;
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
            timezone:'Europe/Paris',forecast_hours:121,models:skyIds.join(','),hourly:[...fields,...extra].join(',')});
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
        delete h.skyModels;
        delete h.skySunshine;
        delete h.disputedRain;
        refine(data,comparison,observation);
        const modelTimes=new Map((Array.isArray(m?.time)?m.time:[]).map((t,i)=>[t,i]));
        h.lowAllowed=[];h.lowModelMask=[];h.stratusSignal=[];h.lowByModel=models.map(()=>[]);
        h.time.forEach((time,i)=>{
            const j=modelTimes.get(time),total=h.cloud_cover?.[i],low=h.cloud_cover_low?.[i];
            const base=middleDeck[i]&&total>=85?false:dominant(total,low,h.cloud_cover_mid?.[i],h.cloud_cover_high?.[i]);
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
    const api={url,check,compare,names,skyNames,skyAgreement};
    if(typeof module==='object'&&module.exports)module.exports=api;else root.ForecastClouds=api;
})(globalThis);
