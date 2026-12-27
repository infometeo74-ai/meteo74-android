/* All dates and period boundaries on the regional map use local civil time. */
(function (root) {
    'use strict';
    const C = typeof module === 'object' && module.exports ? require('./core.js') : root.MeteoCore;
    const paris = new Intl.DateTimeFormat('en-GB', {
        timeZone:'Europe/Paris', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', hourCycle:'h23'
    });
    const weekday = new Intl.DateTimeFormat('fr-FR', {timeZone:'UTC', weekday:'long'});
    const dateLabel = new Intl.DateTimeFormat('fr-FR', {timeZone:'UTC', day:'numeric', month:'short'});
    const slots = {dawn:[0,6], morning:[6,12], afternoon:[12,18], evening:[18,22], night:[22,30]};
    const firstLabels = {dawn:'Fin de nuit', morning:'Ce matin', afternoon:'Cet après-midi', evening:'Ce soir', night:'Cette nuit'};

    function localNow(now = new Date()) {
        const parts = Object.fromEntries(paris.formatToParts(now).map(p => [p.type,p.value]));
        return {date:parts.year+'-'+parts.month+'-'+parts.day, hour:Number(parts.hour)};
    }
    function plus(date, days) {
        const d = new Date(date+'T12:00:00Z');
        d.setUTCDate(d.getUTCDate()+days);
        return d.toISOString().slice(0,10);
    }
    function periods(now = new Date()) {
        const {date,hour} = localNow(now);
        const list = [];
        for (let i=0; i<20; i++) {
            const day = plus(date,i), instant = new Date(day+'T12:00:00Z');
            const lower = weekday.format(instant), name = lower[0].toUpperCase()+lower.slice(1);
            const kinds = i===0 ? Object.keys(slots).filter(k => slots[k][1]>hour) :
                i<=2 ? ['morning','afternoon'] : ['day'];
            for (const kind of kinds) {
                const label = i===0 ? firstLabels[kind] : kind==='day' ? name :
                    name+(kind==='morning'?' matin':' après-midi');
                const slot=slots[kind];
                const span=slot?(i===0?Math.max(hour,slot[0]):slot[0])+' h – '+(slot[1]%24)+' h':'';
                list.push({span,key:day+'/'+kind,date:day,kind,label,dateLabel:dateLabel.format(instant),dayNumber:i+1,trend:i>=10,extended:i>=14});
            }
        }
        return list;
    }
    const hourlyFields = ['weather_code','temperature_2m','cloud_cover','cloud_cover_low','cloud_cover_mid','cloud_cover_high','is_day','sunshine_duration','precipitation','rain','showers','snowfall'];
    function url(towns) {
        const params = new URLSearchParams({
            latitude:towns.map(t => t.lat).join(','), longitude:towns.map(t => t.lon).join(','),
            timezone:'Europe/Paris', timeformat:'unixtime', forecast_days:14,
            current:'temperature_2m',hourly:hourlyFields.join(','),
            daily:'weather_code,temperature_2m_min,temperature_2m_max,cloud_cover_mean,precipitation_sum'
        });
        return 'https://api.open-meteo.com/v1/forecast?'+params;
    }
    function summary(code,day,cloud,precip,low,high,details) {
        const icon=C.weatherSymbol(code,day,cloud,precip,details);
        if(!icon && !C.finite(low) && !C.finite(high)) return null;
        return {icon,label:icon?C.condition(code,day,cloud,precip,details).label:'',low,high,
            cloud:details?.lowSky&&C.finite(cloud)?Math.round(cloud):null,
            modelMask:details?.modelMask||0,modelLow:details?.modelMask?details.modelLow:null,stratus:!!(details?.lowSky&&details?.stratus),
            lowCloud:details?.lowSky&&C.finite(details.cloud_cover_low)?Math.round(details.cloud_cover_low):null};
    }
    function family(code) {
        if (code<=3) return code;
        if (code>=95) return 95;
        if (code>=85) return 85;
        if (code>=80) return 80;
        if (code>=71) return 71;
        if (code>=66) return 66;
        if (code>=61) return 61;
        if (code>=56) return 56;
        if (code>=51) return 51;
        return 45;
    }
    // Fixed windows [06,12) use the six instantaneous temperatures at
    // 06..11 and the six accumulated amounts ending at 07..12. Rolling
    // outlooks already supply the end times. Never bridge a missing hour.
    function endings(h,indices){
        return indices.flatMap(i=>{
            const t=h.time[i],n=h.time[i+1];
            if(C.finite(t))return n===t+3600?[i+1]:[];
            return typeof n==='string'&&Date.parse(n+'Z')-Date.parse(t+'Z')===3600000?[i+1]:[];
        });
    }
    function hourSummary(h,indices,kind,amounts=indices) {
        const temperatures=indices.map(i=>h.temperature_2m?.[i]).filter(C.finite);
        const low=temperatures.length?Math.min(...temperatures):null, high=temperatures.length?Math.max(...temperatures):null;
        const codeAt=i=>C.reportedWeather(h.weather_code?.[i],h.precipitation?.[i],{
            rain:h.rain?.[i],showers:h.showers?.[i],snowfall:h.snowfall?.[i]
        }).code;
        const wet=amounts.filter(i=>C.wetHour(h,i));
        const valid=indices.filter(i=>C.finite(codeAt(i))&&(!C.wetHour(h,i)||wet.includes(i)));
        const storms=[...new Set([...valid,...wet])].filter(i=>codeAt(i)>=95);
        const freezing=wet.filter(i=>[56,57,66,67].includes(codeAt(i)));
        const candidates=storms.length?storms:freezing.length?freezing:wet.length?wet:valid;
        if(!candidates.length)return summary(null,false,null,null,low,high);
        const counts=new Map();
        for (const i of candidates) {
            const group=family(codeAt(i));
            counts.set(group,(counts.get(group)||0)+1);
        }
        const group=[...counts].sort((a,b)=>b[1]-a[1] || b[0]-a[0])[0][0];
        const match=candidates.filter(i=>family(codeAt(i))===group);
        const representative=match.sort((a,b)=>codeAt(a)-codeAt(b))[Math.floor(match.length/2)];
        const daylight=indices.filter(i=>h.is_day?.[i]===1).length;
        const day=kind==='day'||(kind!=='night'&&kind!=='dawn'&&daylight*2>=indices.length);
        const code=codeAt(representative),dry=code>=0&&code<=3&&!wet.length;
        const clouds=kind==='day'?C.daytimeClouds(h,indices):C.periodClouds(h,indices);
        const lowSky=dry&&clouds.lowAllowed!==false&&C.hasLowCloudLayer(clouds.total,clouds.low);
        const cover=(dry||clouds.total>=85)&&C.finite(clouds.total)?clouds.total:h.cloud_cover?.[representative];
        const details={cloud_cover_low:lowSky?clouds.low:null,sunnyBreaks:clouds.sunnyBreaks,lowAllowed:clouds.lowAllowed,modelMask:clouds.modelMask,modelLow:clouds.modelLow,stratus:clouds.stratus,lowSky,
            sunThroughCloud:dry&&clouds.sunThroughCloud,intermittent:wet.length>0&&wet.length*2<indices.length};
        for (const key of ['rain','showers','snowfall']) details[key]=h[key]?.[representative];
        const periodCode=dry&&C.finite(clouds.dryCode)?clouds.dryCode:code;
        return summary(periodCode,day,cover,h.precipitation?.[representative],low,high,details);
    }
    function daySky(d,i,clouds){
        const original=d.weather_code?.[i],precip=d.precipitation_sum?.[i];
        const code=[0,1,2,3].includes(original)&&precip===0&&C.finite(clouds.dryCode)?clouds.dryCode:original;
        const lowSky=[0,1,2,3].includes(code)&&!(precip>0)&&clouds.lowAllowed!==false&&C.hasLowCloudLayer(clouds.total,clouds.low);
        const total=clouds.total??d.cloud_cover_mean?.[i];
        const details={cloud_cover_low:lowSky?clouds.low:null,sunnyBreaks:clouds.sunnyBreaks,lowAllowed:clouds.lowAllowed,
            sunThroughCloud:precip===0&&clouds.sunThroughCloud,modelMask:clouds.modelMask,modelLow:clouds.modelLow,stratus:clouds.stratus,lowSky};
        return {code,total,precip,details};
    }
    // Convert timestamps once per hour for a whole batch. Keep the epoch
    // for arithmetic so both 02:00 readings survive the October clock change.
    const civilCache=new Map();
    function civil(t){
        if(!C.finite(t))return t;
        if(!civilCache.has(t)){
            if(civilCache.size>=1000)civilCache.clear();
            const {date,hour}=localNow(new Date(t*1000));
            civilCache.set(t,date+'T'+String(hour).padStart(2,'0')+':00');
        }
        return civilCache.get(t);
    }
    function firstDate(data){return civil(data?.daily?.time?.[0])?.slice(0,10);}
    function summarize(data,now){
        const d=data?.daily;
        if(!Array.isArray(d?.time))return null;
        const h={time:[],weather_code:[],...data.hourly};
        if(!Array.isArray(h.time)||!Array.isArray(h.weather_code))return null;
        const dates=d.time.map(t=>civil(t).slice(0,10));
        const values={},byDate=new Map(),hours=new Map();
        const cutoff=now&&Math.floor(now.getTime()/3600000)*3600;
        // A 15-minute update supersedes the earlier temperature at the start
        // of this hour for the remaining window only. Leave daily extrema,
        // chart history and the provider response untouched.
        const current=data.current;
        if(now&&current?.time>cutoff&&current.time<=now.getTime()/1000+60&&
            C.finite(current.temperature_2m)&&Array.isArray(h.temperature_2m)){
            const at=h.time.indexOf(cutoff);
            if(at>=0){
                h.temperature_2m=h.temperature_2m.slice();
                h.temperature_2m[at]=current.temperature_2m;
            }
        }
        for(let i=0;i<h.time.length;i++){
            const t=civil(h.time[i]), date=t.slice(0,10), hour=Number(t.slice(11,13));
            if(!byDate.has(date))byDate.set(date,[]);
            byDate.get(date).push(i);
            if(dates.length>=3&&date>dates[2])continue;
            if(now&&C.finite(h.time[i])&&h.time[i]<cutoff)continue;
            const kind=hour<6?'dawn':hour<12?'morning':hour<18?'afternoon':hour<22?'evening':'night';
            const keys=[date+'/'+kind];
            if(kind==='dawn')keys.push(plus(date,-1)+'/night');
            for(const key of keys){
                if(!hours.has(key))hours.set(key,[]);
                hours.get(key).push(i);
            }
        }
        dates.forEach((date,i)=>{
            const indices=byDate.get(date)||[];
            const {code,total,precip,details}=daySky(d,i,C.daytimeClouds(h,indices));
            const low=d.temperature_2m_min?.[i],high=d.temperature_2m_max?.[i];
            let item=summary(code,true,total,precip,low,high,details);
            // A daily WMO maximum can hide the actual phase, or an entire
            // period of precipitation. Only prefer the hourly series when
            // the day is covered; keep the daily extrema and full-day total.
            if(indices.length>=23){
                const ends=endings(h,indices);
                if(ends.some(j=>C.wetHour(h,j))&&!(code>=95)&&![56,57,66,67].includes(code)){
                    const wet=hourSummary(h,indices,'day',ends);
                    if(wet?.icon)item={...wet,low,high};
                }
            }
            if(item)values[date+'/day']=item;
        });
        for(const [key,indices] of hours){
            const ends=endings(h,indices);
            const item=hourSummary(h,indices,key.split('/')[1],ends.length?ends:indices);
            if(item)values[key]=item;
        }
        return Object.keys(values).length?values:null;
    }
    const cardCache=new WeakMap();
    function card(data,now=new Date()){
        if(!data)return null;
        const hour=Math.floor(now.getTime()/3600000);
        let rec=cardCache.get(data);
        if(rec?.hour!==hour){
            rec={hour,date:firstDate(data),values:summarize(data,now),elevation:data.elevation};
            cardCache.set(data,rec);
        }
        return rec;
    }
    function ensembleUrl(towns,today) {
        const params=new URLSearchParams({
            latitude:towns.map(t=>t.lat).join(','),longitude:towns.map(t=>t.lon).join(','),
            timezone:'Europe/Paris',models:'ecmwf_ec46',start_date:plus(today,14),end_date:plus(today,19),
            daily:'temperature_2m_min,temperature_2m_max,precipitation_sum,snowfall_sum,cloud_cover_mean'
        });
        return 'https://seasonal-api.open-meteo.com/v1/seasonal?'+params;
    }
    function quantile(sorted,p) {
        const index=(sorted.length-1)*p, lo=Math.floor(index), fraction=index-lo;
        return sorted[lo]*(1-fraction)+sorted[Math.ceil(index)]*fraction;
    }
    function ensembleSummary(data) {
        const d=data?.daily;
        if(!Array.isArray(d?.time))return null;
        const result={};
        d.time.forEach((date,i)=>{
            const lows=[], highs=[], cloud=[], rain=[], snow=[];
            for(let member=0;member<51;member++){
                const suffix=member?'_member'+String(member).padStart(2,'0'):'';
                const low=d['temperature_2m_min'+suffix]?.[i],high=d['temperature_2m_max'+suffix]?.[i];
                if(C.finite(low)&&C.finite(high)&&low<=high){lows.push(low);highs.push(high);}
                for(const [field,list] of [['cloud_cover_mean',cloud],['precipitation_sum',rain],['snowfall_sum',snow]]){
                    const value=d[field+suffix]?.[i];
                    if(C.finite(value)&&value>=0)list.push(value);
                }
            }
            const minimum=26;
            const pct=(values,threshold)=>values.length>=minimum?Math.round(100*values.filter(v=>v>=threshold).length/values.length):null;
            const wet=pct(rain,1), snowy=pct(snow,1);
            cloud.sort((a,b)=>a-b);
            const cover=cloud.length>=minimum?quantile(cloud,.5):null;
            let code=null,label='';
            if(snowy!==null&&snowy>=65){code=71;label='Tendance neigeuse';}
            else if(wet!==null&&wet>=65){code=61;label='Tendance humide';}
            else if(cover!==null){
                code=cover<25?0:cover<60?2:3;
                label=code===0?'Tendance ensoleillée':code===2?'Tendance variable':'Tendance nuageuse';
                if(wet!==null&&wet>=35)label+=' · précipitations possibles';
            }
            lows.sort((a,b)=>a-b);highs.sort((a,b)=>a-b);
            const enough=lows.length>=minimum;
            const value=summary(code,true,cover,null,enough?quantile(lows,.5):null,enough?quantile(highs,.5):null);
            if(value)result[date+'/day']={...value,label,wet,members:lows.length,
                lowBand:enough?[quantile(lows,.25),quantile(lows,.75)]:null,highBand:enough?[quantile(highs,.25),quantile(highs,.75)]:null};
        });
        return Object.keys(result).length?result:null;
    }
    // Open-Meteo returns the model cell coordinates, which may differ from the requested town.
    // Its location_id is the request index. Some deployments omit it for the first location.
    function batch(response,towns,parse=summarize) {
        const items=Array.isArray(response)?response:[response];
        const records=new Map();
        for (const [index,item] of items.entries()) {
            const id=item?.location_id ?? index;
            if(!Number.isInteger(id)||id<0||id>=towns.length||records.has(id)) continue;
            const values=parse(item);
            if(values) records.set(id,values);
        }
        return records;
    }
    const api={card,civil,firstDate,hourSummary,daySky,localNow,periods,url,summarize,ensembleUrl,ensembleSummary,batch};
    if(typeof module==='object'&&module.exports) module.exports=api; else root.MeteoForecastModel=api;
})(globalThis);
