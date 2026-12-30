/* One in-flight forecast per location. Keep the last usable response on failure. */
(function(root){
'use strict';
const minute=60000, ttl=15*minute, review=20;
// Cards request both the point forecast and its model comparison. Share
// the same three network slots with maps and resorts. Do not retry a 429
// or make radar, station and satellite requests wait behind this queue.
// A batch counts once per location, with all selected models and fields.
// Keep space for the primary forecast before scheduling model comparisons.
function cost(url){
    const params=new URL(url).searchParams;
    const count=k=>params.get(k)?.split(',').length||0;
    const variables=['current','minutely_15','hourly','daily','weekly','monthly'].reduce((n,k)=>n+count(k),0);
    const hours=['past','forecast'].reduce((n,k)=>n+(Number(params.get(k+'_hours'))||24*Number(params.get(k+'_days'))),0);
    return Math.ceil(Math.max(1,count('latitude'))*Math.max(1,variables*Math.max(1,count('models'))/10*Math.max(1,hours/336)));
}
function limitForecasts(request,storage,now=Date.now){
    const queue=[],budgetKey='forecast-load';
    const saved=storage?.get(budgetKey,null);
    let active=0,until=Number.isFinite(saved?.until)?saved.until:0;
    let history=Array.isArray(saved?.history)?saved.history.filter(r=>Array.isArray(r)&&r.length===2&&r.every(Number.isFinite)&&r[1]>0):[];
    // Keep room for point forecasts when maps or comparisons are busy,
    // then a smaller reserve for the lightweight current-only request.
    function room(weight,reserve=0,priority=0){
        const t=now();
        if(t<until)return false;
        history=history.filter(([time])=>time<=t&&t-time<86400000);
        const spent=ms=>history.reduce((s,[time,n])=>s+(t-time<ms?n:0),0);
        return spent(minute)+weight+Math.max(reserve,[24,4,0][priority])<=550&&
            spent(60*minute)+weight+[144,16,0][priority]<=4600&&
            spent(1440*minute)+weight+[960,96,0][priority]<=9300;
    }
    function save(){storage?.set(budgetKey,{history,until});}
    function pump(){
        while(active<3&&queue.length){
            const item=queue.shift();
            item.signal?.removeEventListener('abort',item.cancel);
            if(!room(item.weight,0,item.priority)){
                item.reject(Object.assign(Error('Pause des prévisions'),{status:429}));
                continue;
            }
            history.push([now(),item.weight]);save();
            active++;
            (async()=>{
                try{item.resolve(await request(...item.args));}
                catch(error){
                    if(error?.status===429){
                        const header=error.retryAfter?.trim()||'';
                        const resume=/^\d+$/.test(header)?now()+Number(header)*1000:Date.parse(header);
                        until=Math.max(until,now()+minute,Number.isFinite(resume)?resume:0);
                        save();
                    }
                    item.reject(error);
                }
                finally{active--;pump();}
            })();
        }
    }
    function get(...args){
        const [url,signal]=args;
        if(!String(url).startsWith('https://api.open-meteo.com/v1/forecast?'))return request(...args);
        return new Promise((resolve,reject)=>{
            const q=new URL(url).searchParams;
            const priority=q.has('current')&&!q.get('latitude')?.includes(',')?(q.has('daily')?1:2):0;
            const item={args,signal,resolve,reject,weight:cost(url),priority};
            item.cancel=()=>{
                const index=queue.indexOf(item);
                if(index>=0)queue.splice(index,1);
                reject(signal.reason??new Error('Annulé'));
            };
            if(signal?.aborted)return item.cancel();
            signal?.addEventListener('abort',item.cancel,{once:true});
            const next=queue.findIndex(other=>other.priority<priority);
            if(next<0)queue.push(item);else queue.splice(next,0,item);
            pump();
        });
    }
    get.canLoadCard=(url,compact=false)=>room(cost(url),0,compact?2:1);
    get.canCompare=(url,reserve=0)=>room(cost(url)+queue.reduce((n,r)=>n+r.weight,0),reserve);
    return get;
}
function readable(C,data){
    if(!C.validForecast(data)||!data.hourly.time.length||!data.daily.time.length)return false;
    const daily=data.daily;
    return ['weather_code','temperature_2m_min','temperature_2m_max','precipitation_sum',
        'precipitation_probability_max','wind_speed_10m_max','wind_gusts_10m_max','uv_index_max',
        'sunrise','sunset'].every(field=>Array.isArray(daily[field])&&daily[field].length===daily.time.length);
}
// End the ten displayed days with the interval ending at midnight.
// Keep that extra hourly sample for totals, never an eleventh day.
function trimForecast(data){
    const d=data.daily,h=data.hourly;
    if(d.time.length<=10)return;
    const end=h.time.indexOf(d.time[10]),start=h.time.indexOf(d.time[9]);
    if(end>=0&&start>=0&&end-start>=23&&end-start<=25){
        const amounts=h.precipitation?.slice(start+1,end+1);
        if(amounts?.length===end-start&&amounts.every((v,k)=>Number.isFinite(v)&&v>=0&&
            h.time[start+k+1]-h.time[start+k]===3600))
            d.precipitation_sum[9]=Math.round(amounts.reduce((sum,v)=>sum+v,0)*100)/100;
    }
    const cut=end<0?h.time.findIndex(t=>t>d.time[10]):end+1;
    if(cut>0)for(const values of Object.values(h))if(Array.isArray(values)&&values.length>cut)values.length=cut;
    for(const values of Object.values(d))if(Array.isArray(values)&&values.length>10)values.length=10;
}
function timely(data,now){
    const time=data.current.time*1000;
    return time<=now+minute&&now-time<45*minute;
}
function currentURL(url){
    const query=new URL(url);
    query.searchParams.delete('hourly');
    query.searchParams.delete('daily');
    query.searchParams.set('minutely_15','sunshine_duration');
    query.searchParams.set('forecast_days','1');
    return query.href;
}
function usableCurrent(data,at){
    const c=data?.current;
    return Number.isFinite(c?.time)&&c.time*1000<=at+minute&&at-c.time*1000<30*minute&&
        Number.isFinite(c.temperature_2m)&&Number.isFinite(c.weather_code);
}
// Presentation only. Never promote an older run to a fresh observation,
// seed the forecast map, or use these projected conditions in radar alerts.
function hourEstimate(data,at){
    const time=Math.floor(at/3600000)*3600,h=data?.hourly;
    if(!h||data.current.time>at/1000+60||at/1000-data.current.time>86400)return null;
    const i=h.time.indexOf(time);
    if(i<0||!Number.isFinite(h.temperature_2m?.[i])||!Number.isFinite(h.weather_code?.[i])||
        ![0,1].includes(h.is_day?.[i]))return null;
    const current={time,hourlyEstimate:true};
    for(const key of ['temperature_2m','apparent_temperature','relative_humidity_2m','pressure_msl','visibility',
        'wind_speed_10m','wind_gusts_10m','wind_direction_10m','weather_code','is_day','precipitation',
        'rain','snowfall','showers','cloud_cover','cloud_cover_low','cloud_cover_mid','cloud_cover_high',
        'lowAllowed','sunThroughCloud','localPhase'])current[key]=h[key]?.[i];
    return {current,timezone:data.timezone,elevation:data.elevation};
}
function create({C,clouds,storage,fetchJSON,reading,ground,onCurrent,online=()=>navigator.onLine,now=()=>Date.now()}){
    const active=new Map(),memory=new Map(),errors=new Map(),updates=new Map(),towns=new Map();
    const updateKey='weather-current-v1';
    const list=k=>{const a=storage.get(k,[]);return Array.isArray(a)?a:[];};
    for(const entry of list(updateKey).slice(-16)){
        if(Array.isArray(entry)&&typeof entry[0]==='string'&&usableCurrent(entry[1],now())&&
            typeof entry[1].timezone==='string'&&Number.isFinite(entry[1].received))updates.set(entry[0],entry[1]);
    }
    function persist(){
        storage.set(updateKey,[...updates].filter(([,d])=>usableCurrent(d,now())));
    }
    // The map already holds quarter-hour conditions for the labelled towns.
    // Index their actual coordinates, never a town name or a rounded GPS cell.
    function rememberMap(key,c){
        if(typeof key!=='string'||!usableCurrent({current:c},now())||![0,1].includes(c.is_day)||
            !C.weatherSymbol(c.weather_code,c.is_day===1,c.cloud_cover,c.precipitation,c)||
            towns.get(key)?.time>c.time)return;
        towns.delete(key);towns.set(key,c);
        if(towns.size>96)towns.delete(towns.keys().next().value);
    }
    for(const pair of list('obs-current-v2').slice(-96))if(Array.isArray(pair))rememberMap(pair[0],pair[1]);
    function sameLevel(data,z){
        return !C.finite(z)||!C.finite(data?.elevation)||Math.abs(data.elevation-z)<=2;
    }
    function latest(place,row=cached(place)){
        const key=C.placeKey(place),base=row?.data,extra=updates.get(key),at=now();
        let best=usableCurrent(base,at)?base:null;
        const z=C.forecastAltitude({...place,ground:ground?.(place)});
        if(usableCurrent(extra,at)&&sameLevel(extra,z)&&(!best||extra.current.time>=best.current.time))best=extra;
        const lat=+place.latitude.toFixed(4),lon=+place.longitude.toFixed(4),c=towns.get(lat+','+lon);
        if(c&&(!best||c.time>best.current.time)&&usableCurrent({current:c},at)){
            const elevation=c.mapElevation??C.forecastAltitude({lat,lon});
            if(C.finite(elevation)&&sameLevel({elevation},z))
                best={current:c,timezone:'Europe/Paris',elevation};
        }
        return best;
    }
    function conditions(place,row=cached(place)){
        return latest(place,row)??hourEstimate(row?.data,now());
    }
    function accept(key,data,old,z){
        if(!usableCurrent(data,now())||!sameLevel(data,z)||typeof data.timezone!=='string'||
            usableCurrent(old?.data,now())&&data.current.time<old.data.current.time||
            usableCurrent(updates.get(key),now())&&data.current.time<updates.get(key).current.time)return false;
        const {current,current_units,minutely_15,minutely_15_units,timezone,elevation}=data;
        updates.delete(key);
        updates.set(key,{current,current_units,minutely_15,minutely_15_units,timezone,elevation,received:now()});
        if(updates.size>16)updates.delete(updates.keys().next().value);
        persist();
        onCurrent?.(key);
        return true;
    }
    function cached(place){
        const key=C.placeKey(place);
        if(memory.has(key))return memory.get(key);
        const row=storage.get('weather.'+key,null);
        if(!row||!C.finite(row.fetchedAt)||!readable(C,row.data))return null;
        memory.set(key,row);
        return row;
    }
    function save(key,row){
        // A full WebView store must not leave the old forecast on the screen.
        memory.set(key,row);
        let keys=storage.get('weather-index',[]);
        keys=Array.isArray(keys)?keys.filter(k=>k!==key):[];
        keys.push(key);
        while(keys.length>16){
            const expired=keys.shift();
            memory.delete(expired);storage.remove('weather.'+expired);
        }
        storage.set('weather.'+key,row);storage.set('weather-index',keys);
    }
    function fresh(row){
        if(!row||row.data.cloudReview!==review)return false;
        const t=now(),age=t-row.fetchedAt;
        if(age<0||age>=(row.retrySky?3*minute:ttl)||!timely(row.data,t))return false;
        // Recheck at the next published quarter-hour, including the first forecast after midnight.
        const observed=row.data.current.time*1000;
        return observed>=Math.floor(t/ttl)*ttl;
    }
    function ensureWeather(place,force=false){
        const key=C.placeKey(place),old=cached(place);
        const z=C.forecastAltitude({...place,ground:ground?.(place)});
        if(active.has(key))return active.get(key).task;
        if(!force&&fresh(old)&&!errors.has(key)&&(!C.finite(z)||!C.finite(old.data.elevation)||Math.abs(old.data.elevation-z)<30))return Promise.resolve(old);
        const held=updates.get(key);
        if(!force&&held&&(!old||held.current.time>old.data.current.time)&&now()>=held.received&&now()-held.received<3*minute&&
            usableCurrent(held,now())&&sameLevel(held,z)&&held.current.time*1000>=Math.floor(now()/ttl)*ttl)
            return Promise.resolve(old);
        const controller=new AbortController(),{signal}=controller;
        const task=Promise.resolve().then(async()=>{
            if(signal.aborted)return old;
            if(!online())throw Error('Sans réseau');
            const point={lat:place.latitude,lon:place.longitude,ground:z};
            const regional=point.lat>44.5&&point.lat<47.8&&point.lon>4&&point.lon<9;
            const url=C.forecastURL({...place,ground:z},regional);
            const full=fetchJSON.canLoadCard?.(url)!==false;
            let request;
            try{request=full?fetchJSON(url,signal,15000):null;}
            catch(error){request=Promise.reject(error);}
            const checking=full&&regional?Promise.resolve().then(()=>{
                if(clouds.url&&fetchJSON.canCompare&&!fetchJSON.canCompare(clouds.url([point],true,240)))return null;
                return clouds.compare([point],fetchJSON,signal,true,240);
            }).catch(()=>null):null;
            let data,limited=false;
            try{data=await request;}catch(error){limited=error?.status===429;}
            if(signal.aborted)return old;
            // Publish the current block without waiting for comparison models.
            // Daily or hourly gaps must not invalidate an independent reading.
            const accepted=accept(key,data,old,z);
            if(!accepted||!readable(C,data)){
                const current=latest(place,old)?.current;
                if(!accepted&&!limited&&online()&&(force||!current||current.time*1000<Math.floor(now()/ttl)*ttl)){
                    const compact=currentURL(url);
                    if(fetchJSON.canLoadCard?.(compact,true)!==false){
                        const short=await fetchJSON(compact,signal,9000);
                        if(signal.aborted)return old;
                        accept(key,short,old,z);
                    }
                }
                throw Error('Prévisions incomplètes ou dépassées');
            }
            let timer,checks;
            try{
                checks=checking&&await Promise.race([checking,new Promise(resolve=>{
                    timer=setTimeout(()=>resolve(null),10000);
                })]);
            }finally{clearTimeout(timer);}
            if(signal.aborted)return old;
            if(regional)trimForecast(data);
            const comparison=checks?.get?.(point.lat+','+point.lon);
            let observation;
            if(comparison&&reading){
                try{observation=reading(place,data);}catch{/* Optional station network. */}
            }
            // Comparisons refine the hourly series in place. If refinement
            // fails, keep the intact primary forecast, including its real time.
            const base=JSON.stringify(data);
            try{clouds.check(data,comparison,observation,point,old?.data?.valleyHistory);}
            catch{data=JSON.parse(base);data.skyCompared=false;}
            data.cloudReview=review;
            const row={data,fetchedAt:now(),retrySky:!!checks&&data.skyCompared===false};
            save(key,row);updates.delete(key);persist();errors.delete(key);
            if(checking&&!checks)controller.abort();
            return row;
        }).catch(()=>{
            if(!signal.aborted)errors.set(key,online()?'Météo indisponible':'Sans réseau');
            controller.abort();return old;
        }).finally(()=>{if(active.get(key)?.task===task)active.delete(key);});
        active.set(key,{controller,task});
        return task;
    }
    function suspend(){
        for(const entry of active.values())entry.controller.abort();
        active.clear();
    }
    return {cached,fresh,conditions,latest,rememberMap,ensureWeather,errors,suspend};
}
const api={create,limitForecasts};
if(typeof module==='object'&&module.exports)module.exports=api;else root.MeteoWeatherStore=api;
})(globalThis);
