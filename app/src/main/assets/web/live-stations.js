/* One observation snapshot per device. A model forecast is never overwritten:
   recompute current air temperatures as observations arrive and expire. */
(function(root){
'use strict';
const Field=root.ObservationField||require('./observations-field.js');
const minute=60000, fresh=3*minute;
const finite=Number.isFinite;
const recent=(t,age,now)=>finite(t)&&now-t<age&&t-now<=minute;
const region=(point)=>!!point&&[point.latitude,point.longitude].every(finite)&&Field.indexAt(point.longitude,point.latitude)>=0;

function resolve(point,current,rows,dem,now=Date.now()){
    const raw=current?.temperature_2m;
    const fallback={kind:'model',raw,temperature:raw,sites:[],regional:[]};
    if(!finite(raw)||!recent(current.time*1000,45*minute,now)||!region(point)||!dem||!Array.isArray(rows))return fallback;
    const {latitude:lat,longitude:lon,elevation:h}=point;
    const k=Field.indexAt(lon,lat);
    if(!(dem[k]&32768)||!finite(h)||h<100||h>4900)return fallback;
    const x=k%Field.grid.width,y=Math.floor(k/Field.grid.width);
    const candidates=[],matches=[];
    for(const row of rows){
        if(!row?.id)continue;
        const s=Field.temperatureSite(row,now);
        if(!s)continue;
        if(Field.tempUse(row)==='reference'&&finite(row.modelTemp)&&Math.abs(row.modelTemp)<=55){
            matches.push({s,reference:row.modelTemp,residual:s.temp-row.modelTemp});
        }
        const km=Math.hypot((s.site.lat-lat)*111.2,(s.site.lon-lon)*77.25);
        const dz=Math.abs(s.z-h);
        const norm=(km/s.radius)**2+(dz/s.vertical)**2;
        if(norm>=1||Field.separated(dem,s,x,y,h))continue;
        const reference=Field.tempUse(row)==='reference';
        if(!reference&&Math.abs(raw-s.temp)>4)continue;
        const influence=s.reliability*(1-norm)**2;
        if(influence<.04)continue;
        const weight=influence/(.5+km**2+(dz/60)**2);
        candidates.push({site:row,km,dz,reference,influence,weight});
    }
    const strong=candidates.filter(c=>c.reference).sort((a,b)=>b.weight-a.weight);
    const regional=[];
    const bias=Field.regionalBias(matches,lat,lon,h,raw,regional);
    if(!bias)regional.length=0;
    if(!strong.length){
        if(Math.abs(bias)<.05)return fallback;
        return {kind:'region',raw,temperature:Math.round((raw+bias)*10)/10,sites:[],regional};
    }
    const direct=strong.find(c=>c.km<=.8&&c.dz<=40&&now-c.site.time<=20*minute);
    if(direct)return {kind:'reading',raw,temperature:direct.site.values.temp,sites:[direct],regional:[]};
    // In a winter inversion a higher slope can be warmer than a valley.
    // Use observed air directly at comparable heights, without a fixed lapse rate.
    const sites=strong.slice(0,4);
    const total=sites.reduce((sum,c)=>sum+c.weight,0);
    const observed=sites.reduce((sum,c)=>sum+c.weight*c.site.values.temp,0)/total;
    const support=candidates.filter(c=>!c.reference&&Math.abs(observed-c.site.values.temp)<=2)
        .sort((a,b)=>b.weight-a.weight)[0];
    if(support){
        support.weight=Math.min(support.weight,.15*total);
        sites.push(support);
    }
    const sum=sites.reduce((a,c)=>a+c.weight,0);
    const delta=sites.reduce((a,c)=>a+c.weight*(c.site.values.temp-raw),0)/sum;
    const strength=1-strong.slice(0,3).reduce((p,c)=>p*(1-c.influence),1);
    const bound=strong.length>=2?5:3;
    const temperature=Math.round(10*(raw+(1-strength)*bias+strength*Math.max(-bound,Math.min(bound,delta))))/10;
    if(Math.round(raw*10)===Math.round(temperature*10))return fallback;
    return {kind:'local',raw,temperature,sites,regional};
}
function reconcile(next,old,at){
    // Retain a recent official reading across a partial network outage only.
    // Never resurrect a thermometer explicitly excluded in the new snapshot.
    const rows=new Map();
    for(const s of next.stations){
        if(!s?.id||!recent(s.time,90*minute,at))continue;
        if(!rows.has(s.id)||s.time>rows.get(s.id).time)rows.set(s.id,s);
    }
    if(!rows.size)throw Error('Aucun relevé récent');
    for(const s of old?.stations||[]){
        if(!s?.id||!recent(s.time,60*minute,at)||Field.tempUse(s)!=='reference')continue;
        const received=rows.get(s.id);
        if(received?.tempUse==='excluded')continue;
        if(received?s.time>received.time:next.missing?.length)rows.set(s.id,s);
    }
    return {...next,stations:[...rows.values()]};
}
function create({storage,fetchJSON,service,now=()=>Date.now(),online=()=>navigator.onLine,
    loadTerrain=async()=>Field.terrain(await (await fetch('assets/observations-terrain.bin')).arrayBuffer())}){
    let snapshot=storage.get('obs-v1-live',null),active=null,terrain=null,loading;
    if(snapshot?.mode!=='live'||!Array.isArray(snapshot.stations)||!recent(snapshot.retrievedAt,90*minute,now()))snapshot=null;
    // Keep at most three hours of reference observations in memory. A radar
    // replay must never use today's newest temperature on an older image.
    const history=new Map();
    function capture(data){
        const earliest=now()-180*minute;
        for(const [key,s] of history)if(s.time<earliest)history.delete(key);
        for(const s of data?.stations||[]){
            if(!s?.id||!Number.isFinite(s.time)||s.time<earliest||s.time>now()+minute)continue;
            const tempUse=Field.tempUse(s);
            if(tempUse!=='reference'&&tempUse!=='excluded')continue;
            const {id,time,name,source,lat,lon,alt}=s;
            history.set(id+'/'+time,{id,time,name,source,lat,lon,alt,tempUse,values:{temp:s.values?.temp,humidity:s.values?.humidity}});
        }
        while(history.size>4000)history.delete(history.keys().next().value);
    }
    capture(snapshot);
    function radarStations(){capture(snapshot);return Array.from(history.values());}
    function prepare(){
        if(!terrain&&!loading)loading=loadTerrain().then(data=>{terrain=data;}).catch(()=>{}).finally(()=>{loading=null;});
        return loading;
    }
    async function get(force=false){
        if(active)return active.task;
        const controller=new AbortController(),{signal}=controller;
        const task=Promise.resolve().then(async()=>{
            const cached=!force&&snapshot&&recent(snapshot.retrievedAt,fresh,now());
            const request=cached?Promise.resolve(snapshot):online()?fetchJSON(service.base+'meteo74-observations?mode=live',signal,40000,service.headers):Promise.reject(Error('Sans réseau'));
            const [next]=await Promise.all([request,prepare()]);
            if(signal.aborted||next?.mode!=='live'||!Array.isArray(next.stations)||!next.stations.length||
                !recent(next.retrievedAt,fresh+minute,now())||snapshot&&snapshot.retrievedAt>next.retrievedAt)
                throw Error('Relevés indisponibles ou périmés');
            if(next!==snapshot){
                snapshot=reconcile(next,snapshot,now());capture(snapshot);
                storage.set('obs-v1-live',snapshot);
            }
            return snapshot;
        }).finally(()=>{if(active?.controller===controller)active=null;});
        active={controller,task};
        return task;
    }
    function suspend(){active?.controller.abort();active=null;}
    function temperature(point,current){
        return resolve(point,current,snapshot?.stations,terrain,now());
    }
    return {peek:()=>snapshot,get,suspend,temperature,prepare,radarStations};
}
const api={create,resolve,region};
if(typeof module==='object'&&module.exports)module.exports=api;else root.MeteoLiveStations=api;
})(globalThis);
