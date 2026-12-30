const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../app/src/main/assets/web/core.js');
const {create}=require('../app/src/main/assets/web/weather-store.js');
const place={name:'Reignier-Ésery',latitude:46.1333,longitude:6.2667};
const start=Date.UTC(2026,11,20,7,30);
function sample(time=start,value=4){
    const daily={time:[start/1000]};
    for(const k of ['temperature_2m_min','temperature_2m_max','weather_code','precipitation_sum',
        'precipitation_probability_max','wind_speed_10m_max','wind_gusts_10m_max','uv_index_max','sunrise','sunset'])daily[k]=[1];
    return {current:{time:time/1000,temperature_2m:value,weather_code:3},timezone:'Europe/Paris',
        hourly:{time:[start/1000]},daily};
}
function fixture(){
    const f={time:start+12*60000,calls:0,reply:()=>sample(),online:true};
    const cache=new Map();
    const storage={get:(k,d)=>cache.get(k)??d,set:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)};
    const clouds={compare:async()=>new Map(),check(){}};
    const fetchJSON=async(url,signal)=>{f.calls++;return f.reply(signal);};
    return Object.assign(f,{cache},create({C,clouds,storage,fetchJSON,now:()=>f.time,online:()=>f.online}));
}
test('A city revalidates at the next quarter-hour, even on an already open screen',async()=>{
    const f=fixture();
    const first=await f.ensureWeather(place);
    assert.ok(f.fresh(first));
    assert.equal(await f.ensureWeather(place),first);
    assert.equal(f.calls,1);
    f.time=start+15*60000;f.reply=()=>sample(f.time,8);
    assert.equal(f.fresh(first),false);
    await f.ensureWeather(place);
    assert.equal(f.cached(place).data.current.temperature_2m,8);
    await f.ensureWeather(place,true);
    assert.equal(f.calls,3);
});
test('Stale, incomplete, older and offline responses cannot redate the previous city forecast',async()=>{
    const f=fixture(),old=await f.ensureWeather(place);
    for(const data of [sample(start-15*60000),sample(start+60*60000),{...sample(),daily:{time:[0]}},sample(start,null)]){
        f.reply=()=>data;
        assert.equal(await f.ensureWeather(place,true),old);
        assert.equal(f.cached(place),old);assert.equal(f.errors.size,1);
    }
    f.online=false;assert.equal(await f.ensureWeather(place,true),old);
    f.online=true;f.reply=()=>sample(start,6);
    await f.ensureWeather(place);
    assert.equal(f.errors.size,0);
    assert.equal(f.cached(place).data.current.temperature_2m,6);
    f.time+=3600000;
    assert.equal(await f.ensureWeather(place),f.cached(place));
    assert.equal(f.errors.size,1);
});
test('Suspending a pending city request allows immediate resume without stale overwrite',async()=>{
    const f=fixture();
    let finish,request;
    f.reply=signal=>new Promise(resolve=>{finish=resolve;request=signal;});
    const old=f.ensureWeather(place);
    assert.equal(old,f.ensureWeather(place));
    await Promise.resolve();
    f.suspend();assert.ok(request.aborted);
    f.reply=()=>sample(start,9);
    const latest=await f.ensureWeather(place);
    finish(sample(start,5));await old;
    assert.equal(f.cached(place),latest);assert.equal(f.errors.size,0);
});
test('A full persistent store does not hide a successful manual update',async()=>{
    const f=fixture();f.cache.set=()=>{};
    await f.ensureWeather(place,true);
    assert.equal(f.cached(place).data.current.temperature_2m,4);
});
test('La prévision de secours reste disponible et la comparaison est retentée après trois minutes',async()=>{
    let time=start,calls=0;
    const clouds=require('../app/src/main/assets/web/forecast-clouds.js');
    const storage={get:(k,d)=>d,set(){},remove(){}};
    const store=create({C,clouds,storage,fetchJSON:async url=>{
        if(new URL(url).searchParams.has('forecast_hours')){
            calls++;
            if(calls===1)throw Error('timeout');
            return {hourly:{time:[start/1000,start/1000+3600],cloud_cover_icon_seamless:[90,99],cloud_cover_gfs_seamless:[89,95]}};
        }
        const data=sample();
        data.hourly={time:[start/1000,start/1000+3600],cloud_cover:[90,50],weather_code:[3,2]};
        return data;
    },now:()=>time,online:()=>true});
    const old=await store.ensureWeather(place);
    assert.equal(old.retrySky,true);
    assert.equal(old.data.hourly.cloud_cover[1],50);
    time+=179999;
    assert.equal(await store.ensureWeather(place),old);
    time++;
    const next=await store.ensureWeather(place);
    assert.equal(calls,2);
    assert.equal(next.retrySky,false);
    assert.equal(next.data.hourly.cloud_cover[1],97);
});
test('La fiche recalcule les éclaircies à chaque actualisation sans interaction sur une heure',async()=>{
    const clouds=require('../app/src/main/assets/web/forecast-clouds.js');
    const storage={get:(k,d)=>d,set(){},remove(){}};
    const origin=Date.UTC(2026,11,27,9);
    const hours=[0,1,2].map(n=>origin/1000+n*3600);
    let time=origin,calls=0;
    const store=create({C,clouds,storage,now:()=>time,online:()=>true,fetchJSON:async url=>{
        if(new URL(url).searchParams.has('forecast_hours')){
            calls++;
            const hourly={time:hours},hourly_units={};
            for(const id of ['meteofrance_arome_france','icon_seamless','meteoswiss_icon_ch1']){
                hourly['cloud_cover_'+id]=[100,88,100];
                hourly['sunshine_duration_'+id]=[0,0,calls===1||id==='meteofrance_arome_france'?3600:0];
                hourly_units['sunshine_duration_'+id]='s';
            }
            return {hourly,hourly_units};
        }
        const data=sample(time);
        data.hourly={time:hours,cloud_cover:[100,100,100],weather_code:[3,3,3],precipitation:[0,0,0],is_day:[1,1,1]};
        return data;
    }});
    const nextIcon=async()=>{
        const {data}=await store.ensureWeather(place);
        const h=C.hours(data,time/1000+3600)[0];
        assert.equal(h.time,hours[1]);
        return C.weatherSymbol(h.code,h.isDay,h.cloud,h.precip,h.details);
    };
    assert.equal(await nextIcon(),'m74-005');
    time+=14*60000;
    assert.equal(await nextIcon(),'m74-005');
    assert.equal(calls,1);
    time+=60000;
    assert.equal(await nextIcon(),'m74-006');
    assert.equal(calls,2);
});

test('Le dernier cumul de la fiche inclut le minuit suivant et conserve dix jours d’affichage',async()=>{
    const f=fixture(),data=sample();
    const midnight=Date.parse('2026-12-20T00:00:00+01:00')/1000;
    for(const [k,v] of Object.entries(data.daily))
        data.daily[k]=Array.from({length:11},(_,i)=>k==='time'?midnight+86400*i:v[0]);
    data.hourly.time=Array.from({length:264},(_,i)=>midnight+3600*i);
    data.hourly.precipitation=data.hourly.time.map((t,i)=>i===216?3:i===217?.2:i===240?.4:0);
    f.reply=()=>data;
    const row=await f.ensureWeather(place);
    assert.equal(row.data.daily.time.length,10);
    assert.equal(row.data.hourly.time.length,241);
    assert.equal(row.data.daily.precipitation_sum[9],.6);
});
test('Concurrent cards share three forecast slots and let satellite calls through immediately',async()=>{
    const {limitForecasts}=require('../app/src/main/assets/web/weather-store.js');
    const tasks=[],releases=[];
    const get=limitForecasts((url,signal,timeout)=>{
        tasks.push([url,timeout]);
        return new Promise(resolve=>releases.push(resolve));
    });
    const base='https://api.open-meteo.com/v1/forecast?latitude=';
    const ctl=new AbortController();
    const jobs=[1,2,3,4,5,6].map(i=>get(base+i,i===4?ctl.signal:null,12345));
    assert.equal(tasks.length,3);
    const parallel=get('https://view.eumetsat.int/geoserver/wms');
    assert.equal(tasks.length,4);
    const cancelled=assert.rejects(jobs[3],{name:'AbortError'});
    ctl.abort();await cancelled;
    releases[0]('ok');await jobs[0];
    assert.deepEqual(tasks[4],[base+5,12345]);
    releases[1]('ok');await jobs[1];
    assert.deepEqual(tasks[5],[base+6,12345]);
    releases.slice(2).forEach(done=>done('ok'));
    await Promise.all([...jobs.filter((_,i)=>i!==3),parallel]);
    assert.equal(tasks.length,6);
});
test('Un 429 suspend aussi les appels encore en attente, sans relancer les requêtes annulées',async()=>{
    const {limitForecasts}=require('../app/src/main/assets/web/weather-store.js');
    let calls=0;
    const url='https://api.open-meteo.com/v1/forecast?x=1';
    const get=limitForecasts(async()=>{if(++calls===1)throw Object.assign(Error('limited'),{status:429});return true;});
    const cancelled=new AbortController();cancelled.abort();
    await assert.rejects(get(url,cancelled.signal),{name:'AbortError'});
    const results=await Promise.allSettled([get(url),get(url),get(url),get(url)]);
    assert.equal(calls,3);assert.equal(results[0].reason.status,429);
    assert.ok(results.slice(1,3).every(r=>r.value===true));
    assert.equal(results[3].reason.status,429);
});

test('Le délai de reprise du fournisseur survit à la fermeture de l’application',async()=>{
    const {limitForecasts}=require('../app/src/main/assets/web/weather-store.js');
    const storage=new Map(),url='https://api.open-meteo.com/v1/forecast?latitude=46';
    let time=Date.now(),calls=0;
    const fetch=async()=>{if(!calls++)throw Object.assign(Error('limited'),{status:429,retryAfter:'160'});return 'ok';};
    await assert.rejects(limitForecasts(fetch,storage,()=>time)(url),{status:429});
    time+=155000;
    const get=limitForecasts(fetch,storage,()=>time);
    await assert.rejects(get(url),{status:429});
    assert.equal(calls,1);
    time+=5000;
    assert.equal(await get(url),'ok');
    assert.equal(calls,2);
});
test('Les 93 profils principaux ont la priorité sur les comparaisons différées',async()=>{
    const base='../app/src/main/assets/web/',{limitForecasts}=require(base+'weather-store.js');
    const F=require(base+'forecast-model.js'),clouds=require(base+'forecast-clouds.js');
    const points=['towns','snow-valleys','thermal-points','region'].flatMap(f=>require(base+'assets/forecast/'+f+'.json'));
    let t=Date.now(),compared=0,all=0;
    const storage=new Map(),get=limitForecasts(async url=>{
        const q=new URL(url).searchParams;
        if(q.has('models'))compared+=q.get('latitude').split(',').length;
        else all+=q.get('latitude').split(',').length;
    },storage,()=>t);
    const later=[];
    for(let i=0;i<points.length;i+=12){
        const group=points.slice(i,i+12),url=clouds.url(group,true);
        await get(F.url(group));
        if(get.canCompare(url,275))await get(url);
        else later.push(url);
    }
    assert.equal(all,93);
    assert.ok(compared>0&&compared<93);
    for(let j=0;j<4;j++){
        const usage=storage.get('forecast-load').history.filter(([time])=>time===t);
        assert.ok(usage.reduce((a,[,cost])=>a+cost,0)<=550);
        t+=61000;
        while(later.length&&get.canCompare(later[0]))await get(later.shift());
    }
    assert.equal(compared,93);
});

const midnight=Date.parse('2026-12-31T00:00:00+01:00');
const yesterday=Date.parse('2026-12-30T12:15:00+01:00');
const town={name:'Reignier-Ésery',latitude:46.1368,longitude:6.2702,ground:476};
function recovery(){
    const t={at:midnight+11*60000,online:true};
    const old=sample(yesterday,5);
    old.elevation=476;
    old.current.is_day=1;old.current.apparent_temperature=3;
    old.hourly={time:[midnight/1000,midnight/1000+3600],temperature_2m:[7,8],weather_code:[61,63],
        is_day:[0,0],wind_speed_10m:[14,21],relative_humidity_2m:[94,91]};
    const cache=new Map([['weather.'+C.placeKey(town),{data:old,fetchedAt:yesterday}]]);
    const options={C,storage:cache,online:()=>t.online,now:()=>t.at,ground:p=>p.ground,
        clouds:{compare:async()=>new Map(),check(){}},fetchJSON:async()=>{throw Error('panne');}};
    return {options,t,cache,old};
}
test('Le secours franchit minuit et suit les heures sans antidater la prévision ni alimenter le radar',async()=>{
    const {options,t,old}=recovery();t.online=false;
    const store=create(options);
    const row=await store.ensureWeather(town,true);
    assert.equal(store.latest(town),null);
    const c=store.conditions(town).current;
    assert.equal(c.time,midnight/1000);assert.equal(c.is_day,0);
    assert.equal(c.hourlyEstimate,true);assert.equal(c.temperature_2m,7);
    assert.equal(c.wind_speed_10m,14);assert.equal(c.apparent_temperature,undefined);
    t.at+=3600000;
    assert.equal(store.conditions(town).current.temperature_2m,8);
    assert.equal(row.data,old);assert.equal(row.data.current.time,yesterday/1000);
    assert.equal(row.fetchedAt,yesterday);assert.equal(store.fresh(row),false);
    t.at+=3600000;assert.equal(store.conditions(town),null);
    t.at=midnight+60000;old.current.time-=86400;
    assert.equal(store.conditions(town),null);
});
test('En cas de réponse complète invalide, le temps actuel seul survit au redémarrage puis expire',async()=>{
    const {options,t,cache}=recovery(),calls=[];
    const {limitForecasts}=require('../app/src/main/assets/web/weather-store.js');
    cache.set('forecast-load',{history:[[t.at-3600001,9298]]});
    options.fetchJSON=limitForecasts(async url=>{
        const q=new URL(url).searchParams;
        calls.push(q);
        assert.equal(q.has('hourly')||q.has('daily'),false);
        assert.equal(q.get('elevation'),'476');
        return {timezone:'Europe/Paris',elevation:476,current:{...sample(midnight,7.6).current,is_day:0}};
    },cache,options.now);
    const store=create(options);
    await store.ensureWeather(town,true);
    assert.equal(calls.length,1);assert.equal(cache.get('forecast-load').history.at(-1)[1],2);
    assert.equal(store.conditions(town).current.temperature_2m,7.6);
    t.online=false;
    const restart=create(options);
    assert.equal(restart.conditions(town).current.temperature_2m,7.6);
    assert.equal(restart.cached(town).fetchedAt,yesterday);
    t.at=midnight+30*60000;
    assert.equal(restart.latest(town),null);assert.equal(restart.conditions(town).current.hourlyEstimate,true);
});
test('Le temps de la carte est partagé dans les deux sens, sans substituer un autre point GPS ou étage',async()=>{
    const {options,t,cache}=recovery();
    const key=town.latitude+','+town.longitude;
    const c={...sample(midnight,7.6).current,mapElevation:476,is_day:0};
    cache.set('obs-current-v2',[[key,c]]);
    const store=create(options);
    assert.equal(store.latest(town).current,c);
    assert.equal(store.latest({...town,latitude:46.1369}),null);
    assert.equal(store.latest({...town,ground:516}),null);
    t.at=midnight+19*60000;
    store.rememberMap(key,{...c,time:midnight/1000+900,temperature_2m:8});
    store.rememberMap(key,c);
    assert.equal(store.conditions(town).current.temperature_2m,8);
    store.rememberMap(key,{...c,time:midnight/1000+1800,temperature_2m:10});
    assert.equal(store.conditions(town).current.temperature_2m,8);
    assert.equal(store.cached(town).data.current.time,yesterday/1000);
});
test('Le bloc courant précède les modèles et une exception de comparaison laisse le bulletin principal intact',async()=>{
    const {options}=recovery();let release,seen;
    options.fetchJSON=async()=>sample(midnight,7.5);
    options.clouds={compare:()=>new Promise(resolve=>{release=resolve;}),check(data){data.hourly.time=[];throw Error('test');}};
    const store=create({...options,onCurrent:()=>{seen=store.latest(town).current.temperature_2m;}});
    const task=store.ensureWeather(town,true);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(seen,7.5);assert.equal(store.cached(town).fetchedAt,yesterday);
    release(new Map());const row=await task;
    assert.equal(row.data.current.temperature_2m,7.5);assert.equal(row.data.hourly.time.length,1);
    assert.equal(store.errors.size,0);
});
test('Une journée absente ne bloque plus le quart d’heure valide, un 429 ne provoque aucune relance',async()=>{
    const {options,t}=recovery();let calls=0;
    options.fetchJSON=async()=>{
        if(++calls===1)return {...sample(midnight,6),daily:{}};
        throw Object.assign(Error('Pause'),{status:429});
    };
    const store=create(options);
    await store.ensureWeather(town,true);
    assert.equal(store.conditions(town).current.temperature_2m,6);
    assert.equal(store.cached(town).fetchedAt,yesterday);
    t.at+=900000;
    await store.ensureWeather(town,true);assert.equal(calls,2);
});
test('Les cartes lourdes gardent une réserve par minute, par heure et sur 24 h pour les fiches',async()=>{
    const {limitForecasts}=require('../app/src/main/assets/web/weather-store.js');
    for(const [age,cost] of [[1000,528],[65000,4500],[3600001,8700]]){
        const {options,t,cache}=recovery();
        cache.set('forecast-load',{history:[[t.at-age,cost]]});
        const get=limitForecasts(async()=>sample(midnight,6),cache,options.now);
        await assert.rejects(get('https://api.open-meteo.com/v1/forecast?latitude=46&hourly=temperature_2m'),{status:429});
        const store=create({...options,fetchJSON:get});
        assert.equal((await store.ensureWeather(town)).data.current.temperature_2m,6);
    }
});
