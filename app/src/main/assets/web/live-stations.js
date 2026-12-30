/* One observation snapshot per device. A model forecast is never overwritten:
   recompute current air temperatures as observations arrive and expire. */
(function(root){
'use strict';
const Field=root.ObservationField||require('./observations-field.js');
const minute=60000, fresh=3*minute;
const finite=Number.isFinite;
const recent=(t,age,now)=>finite(t)&&now-t<age&&t-now<=minute;
const Wide=Field.regional();
const region=(point)=>!!point&&[point.latitude,point.longitude].every(finite)&&Wide.indexAt(point.longitude,point.latitude)>=0;

async function loadGrids(){
    const local=await (await fetch('assets/observations-terrain.bin')).arrayBuffer();
    const dem=Field.terrain(local);
    try{
        const bytes=await (await fetch('assets/forecast/altitudes.bin')).arrayBuffer();
        const n=Wide.grid.width*Wide.grid.height;
        if(bytes.byteLength===4*n){
            const wide=Wide.terrain(bytes.slice(0,2*n)),distance=new Int16Array(bytes,2*n);
            for(let i=0;i<n;i++)if(distance[i]<=500)wide[i]|=32768;
            return {local:dem,wide};
        }
    }catch{ /* The local grid is still usable. */ }
    return dem;
}
function resolve(point,current,rows,dem,now=Date.now(),spatial=Field){
    const raw=current?.temperature_2m;
    const fallback={kind:'model',raw,temperature:raw,sites:[],regional:[]};
    const usable=finite(raw)&&(current.hourlyEstimate?current.time===Math.floor(now/3600000)*3600:
        recent(current.time*1000,45*minute,now));
    if(!region(point)||!dem||!Array.isArray(rows))return fallback;
    const {latitude:lat,longitude:lon,elevation:h}=point;
    const k=spatial.indexAt(lon,lat);
    if(!(dem[k]&32768)||!finite(h)||h<100||h>4900)return fallback;
    const x=k%spatial.grid.width,y=Math.floor(k/spatial.grid.width);
    const candidates=[],matches=[];
    for(const row of rows){
        if(!row?.id)continue;
        const s=spatial.temperatureSite(row,now);
        if(!s)continue;
        if(spatial.tempUse(row)==='reference'&&finite(row.modelTemp)&&Math.abs(row.modelTemp)<=55){
            matches.push({s,reference:row.modelTemp,residual:s.temp-row.modelTemp});
        }
        const km=Math.hypot((s.site.lat-lat)*111.2,(s.site.lon-lon)*77.25);
        const dz=Math.abs(s.z-h);
        const norm=(km/s.radius)**2+(dz/s.vertical)**2;
        if(norm>=1||spatial.separated(dem,s,x,y,h))continue;
        const reference=spatial.tempUse(row)==='reference';
        if(!usable&&(!reference||km>.8||dz>40||now-row.time>20*minute))continue;
        if(!reference&&Math.abs(raw-s.temp)>4)continue;
        const influence=s.reliability*(1-norm)**2;
        if(influence<.04)continue;
        const weight=influence/(.5+km**2+(dz/60)**2);
        candidates.push({site:row,km,dz,reference,influence,weight});
    }
    const strong=candidates.filter(c=>c.reference).sort((a,b)=>b.weight-a.weight);
    // A verified, co-located thermometer is independent of the model.
    // Never blend a stale model with the latest network observations.
    const direct=strong.find(c=>c.km<=.8&&c.dz<=40&&now-c.site.time<=20*minute);
    if(direct)return {kind:'reading',raw:usable?raw:null,temperature:direct.site.values.temp,sites:[direct],regional:[]};
    if(!usable)return fallback;
    const regional=[];
    const bias=spatial.regionalBias(matches,lat,lon,h,raw,regional);
    if(!bias)regional.length=0;
    if(!strong.length){
        if(Math.abs(bias)<.05)return fallback;
        return {kind:'region',raw,temperature:Math.round((raw+bias)*10)/10,sites:[],regional};
    }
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
function refreshAfter(data){
    return data?.missing?.length||data?.rainMissing?.length?minute:fresh;
}
// Classify the displayed tenth, symmetrically around zero.
function trend(delta,kind,sites=[]){
    const tenths=Math.round(Math.abs(delta)*10+1e-8);
    const level=tenths>=20?3:tenths>=10?2:tenths>=3?1:0;
    return {delta:tenths?Math.sign(delta)*tenths/10:0,level:level?Math.sign(delta)*level:0,kind,sites};
}
function reconcile(next,old,at){
    // Retain a recent official reading across a partial network outage only.
    // Never resurrect a thermometer explicitly excluded in the new snapshot.
    const rows=new Map();
    for(const s of next.stations){
        if(!s?.id||!recent(s.time,90*minute,at))continue;
        const previous=rows.get(s.id);
        const rejected=previous&&s.time===previous.time&&(s.tempUse==='excluded'||
            Field.tempUse(s)!=='reference'&&Field.tempUse(previous)==='reference');
        if(!previous||s.time>previous.time||rejected)rows.set(s.id,s);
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
    loadTerrain=loadGrids}){
    let snapshot=storage.get('obs-v1-live',null),active=null,terrain=null,loading,failed=false;
    if(snapshot?.mode!=='live'||!Array.isArray(snapshot.stations)||!recent(snapshot.retrievedAt,90*minute,now()))snapshot=null;
    // Keep three hours of measured temperatures across WebView restarts.
    // A null temperature marks a withdrawal: an older reading at the same
    // station must not be revived for images following that withdrawal.
    const history=new Map(),historyKey='radar-readings-v1',listeners=new Set();
    const byTime=(a,b)=>a.time-b.time||(a.id<b.id?-1:a.id>b.id?1:0);
    function prune(at){
        for(const [key,s] of history)if(!recent(s.time,180*minute,at))history.delete(key);
        if(history.size>4000){
            const oldest=[...history.values()].sort(byTime).slice(0,history.size-4000);
            for(const s of oldest)history.delete(s.id+'/'+s.time);
        }
    }
    function remember(s,at,known){
        if(!s||typeof s.id!=='string'||!s.id||!recent(s.time,180*minute,at))return false;
        const use=Field.tempUse(s);
        // A downgraded thermometer ends the validity of its last reference
        // reading, but other local or indicative sensors never enter the feed.
        if(use!=='reference'&&use!=='excluded'&&!known?.has(s.id))return false;
        const {id,time,name=null,source=null,lat=null,lon=null,alt=null}=s,rh=s.values?.humidity,air=s.values?.temp;
        const valid=use==='reference'&&finite(air)&&Math.abs(air)<=55&&finite(alt)&&alt>=100&&alt<=4900&&
            finite(lat)&&Math.abs(lat)<=90&&finite(lon)&&Math.abs(lon)<=180;
        const tempUse=valid?'reference':'excluded',temp=valid?air:null;
        const humidity=valid&&finite(rh)&&rh>0&&rh<=100?rh:null;
        const key=id+'/'+time,last=history.get(key);
        if(last&&last.name===name&&last.source===source&&last.lat===lat&&last.lon===lon&&
            last.alt===alt&&last.values.temp===temp&&last.values.humidity===humidity)return false;
        history.set(key,{id,time,name,source,lat,lon,alt,tempUse,values:{temp,humidity}});
        return true;
    }
    function restore(){
        const rows=storage.get(historyKey,null),at=now();
        if(!Array.isArray(rows))return;
        let count=0;
        for(const row of rows){
            if(!Array.isArray(row)||row.length<9||(row.length-6)%3)continue;
            const [id,name,source,lat,lon,alt]=row;
            for(let i=6;i<row.length;i+=3){
                ++count;
                const temp=row[i+1],humidity=row[i+2];
                remember({id,name,source,lat,lon,alt,time:row[i],tempUse:temp===null?'excluded':'reference',
                    values:{temp,humidity}},at);
            }
        }
        prune(at);
        if(history.size!==count)save();
    }
    function save(){
        // Store the location once per site, even when it reports every six
        // minutes. Preserve the original coordinates if a sensor is moved.
        const groups=new Map();
        for(const s of history.values()){
            const site=[s.id,s.name,s.source,s.lat,s.lon,s.alt],key=JSON.stringify(site);
            if(!groups.has(key))groups.set(key,site);
            groups.get(key).push(s.time,s.values.temp,s.values.humidity);
        }
        try{storage.set(historyKey,[...groups.values()]);}catch{/* In-memory replay remains usable. */}
    }
    function capture(data,notify=true){
        const at=now(),before=history.size,changed=new Set();
        const known=new Set(Array.from(history.values(),s=>s.id));
        for(const s of data?.stations||[])if(remember(s,at,known))changed.add(s.time);
        prune(at);
        if(changed.size||before!==history.size)save();
        if(!notify||!changed.size||!listeners.size)return;
        // The worker considers an observation from its acquisition time
        // through +30 min, inclusive. Frame timestamps are in Unix seconds.
        const ranges=[];
        for(const time of [...changed].sort((a,b)=>a-b)){
            const start=Math.ceil(time/1000),end=Math.floor((time+30*minute)/1000);
            const previous=ranges.at(-1);
            if(previous&&start<=previous[1]+1)previous[1]=end;
            else ranges.push([start,end]);
        }
        // A renderer being torn down must not interrupt updates to the
        // shared snapshot used by the home, observations and resort screens.
        for(const fn of listeners)try{fn(ranges);}catch{/* The next prepare reads the full history. */}
    }
    restore();capture(snapshot,false);
    function radarStations(){
        const size=history.size;
        prune(now());
        if(size!==history.size)save();
        return [...history.values()].sort(byTime);
    }
    function onRadarChange(fn){listeners.add(fn);return ()=>listeners.delete(fn);}
    function prepare(){
        if(!terrain&&!loading)loading=loadTerrain().then(data=>{terrain=data;}).catch(()=>{}).finally(()=>{loading=null;});
        return loading;
    }
    async function get(force=false){
        if(active)return active.task;
        const controller=new AbortController(),{signal}=controller;
        const task=Promise.resolve().then(async()=>{
            const cached=!force&&!failed&&snapshot&&recent(snapshot.retrievedAt,refreshAfter(snapshot),now());
            const request=cached?Promise.resolve(snapshot):online()?fetchJSON(service.base+'meteo74-observations?mode=live',signal,40000,service.headers):Promise.reject(Error('Sans réseau'));
            const [next]=await Promise.all([request,prepare()]);
            if(signal.aborted||next?.mode!=='live'||!Array.isArray(next.stations)||!next.stations.length||
                !recent(next.retrievedAt,fresh+minute,now())||snapshot&&snapshot.retrievedAt>next.retrievedAt)
                throw Error('Relevés indisponibles ou périmés');
            if(next!==snapshot){
                snapshot=reconcile(next,snapshot,now());
                storage.set('obs-v1-live',snapshot);
                capture(snapshot);
            }
            failed=false;
            return snapshot;
        }).catch(error=>{
            if(!signal.aborted)failed=true;
            throw error;
        }).finally(()=>{if(active?.controller===controller)active=null;});
        active={controller,task};
        return task;
    }
    // Four-minute wind observations have no temperature and must never
    // enter the history used for radar, lapse rates or hourly changes.
    function supplement(mode,ttl,lifetime,valid){
        const key='obs-'+mode+'-v1';
        let latest=storage.get(key,null),job=null;
        if(latest?.mode!==mode||!Array.isArray(latest.stations)||!latest.stations.every(valid)||
            !recent(latest.retrievedAt,lifetime,now()))latest=null;
        function get(force=false){
            if(job)return job.task;
            if(!force&&latest&&recent(latest.retrievedAt,latest.missing?.length?minute:ttl,now()))return Promise.resolve(latest);
            if(!online())return Promise.reject(Error('Sans réseau'));
            const controller=new AbortController(),{signal}=controller;
            const task=Promise.resolve().then(async()=>{
                const next=await fetchJSON(service.base+'meteo74-observations?mode='+mode,signal,25000,service.headers);
                if(signal.aborted||next?.mode!==mode||!Array.isArray(next.stations)||!recent(next.retrievedAt,ttl+minute,now())||
                    latest&&latest.retrievedAt>next.retrievedAt||!next.stations.every(valid)||
                    !next.stations.length&&next.missing?.length)throw Error('Mesures indisponibles');
                latest=next;
                storage.set(key,next);
                return latest;
            }).finally(()=>{if(job?.controller===controller)job=null;});
            job={controller,task};
            return task;
        }
        return {peek:()=>latest,get,stop(){job?.controller.abort();job=null;}};
    }
    const wind=supplement('wind',fresh,90*minute,s=>s?.source==='OpenWindMap'&&/^owm-[0-9]+$/.test(s.id));
    const deferred=supplement('deferred',60*minute,24*60*minute,s=>
        s?.source==='Météo-France'&&/^mf-74[0-9]{6}$/.test(s.id)&&Array.isArray(s.readings));
    function suspend(){
        active?.controller.abort();active=null;
        wind.stop();deferred.stop();
    }
    function temperature(point,current){
        const local=terrain?.local||terrain;
        if(terrain?.wide&&point&&!(local[Field.indexAt(point.longitude,point.latitude)]&32768))
            return resolve(point,current,snapshot?.stations,terrain.wide,now(),Wide);
        return resolve(point,current,snapshot?.stations,local,now());
    }
    function hourTrend(result,data){
        const at=now(),end=data?.current?.time;
        if(!finite(result?.temperature)||!finite(end)||!recent(end*1000,30*minute,at))return null;
        // Pair each reference with itself before averaging. A change of station
        // or altitude must never produce a spurious warming or cooling signal.
        let sum=0,total=0;
        const sites=[];
        for(const {site,reference,weight} of result.sites){
            if(!reference||!recent(site.time,20*minute,at))continue;
            const prev=history.get(site.id+'/'+(site.time-60*minute));
            if(prev?.tempUse!=='reference'||prev.lat!==site.lat||prev.lon!==site.lon||
                prev.alt!==site.alt||prev.source!==site.source)continue;
            sites.push(site);
            sum+=weight*(site.values.temp-prev.values.temp);
            total+=weight;
        }
        if(total>0)return trend(sum/total,result.kind,sites);

        // The model's two endpoints come from the same uncorrected series.
        // Never subtract a model value from a thermometer reading.
        const series=data.minutely_15,values=series?.temperature_2m;
        if(!Array.isArray(series?.time)||!Array.isArray(values))return null;
        const i=series.time.indexOf(end);
        if(i<4||series.time[i-4]!==end-3600||!finite(values[i])||!finite(values[i-4]))return null;
        return trend(values[i]-values[i-4],'model');
    }
    return {peek:()=>snapshot,peekWind:wind.peek,getWind:wind.get,peekDeferred:deferred.peek,getDeferred:deferred.get,
        get,suspend,temperature,hourTrend,prepare,radarStations,onRadarChange};
}
const api={create,resolve,region,refreshAfter};
if(typeof module==='object'&&module.exports)module.exports=api;else root.MeteoLiveStations=api;
})(globalThis);
