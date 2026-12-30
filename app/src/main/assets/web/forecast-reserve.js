// Keep snow balances independent of icons. Never splice, subtract or redate
// a retained depth: every pixel on a map must share the same starting hour.
(function(root){
'use strict';
const key=p=>p.lat+','+p.lon, hour=3600;
const maxAge=12*hour;
function create({S,C,cache,notify,fetchJSON,service}){
    const cycles=new Map();
    let db,met,regional=new Map(),regionalStart,building,loading=false,nextTry=0,dirty=false;
    const valid=(r,now)=>{
        const s=r?.snow;
        return [24,25,26,27].includes(r?.version)&&Number.isFinite(r.time)&&r.time<=now&&now-r.time<maxAge*1000&&
            Number.isInteger(s?.start)&&s.start===S.hour(r.time)&&S.hour(now)-s.start<maxAge&&
            Number.isInteger(s.hours)&&s.hours>0&&s.hours<=S.maxHours;
    };
    function remember(k,r,write=true){
        if(!valid(r,Date.now()))return;
        const start=r.snow.start;
        if(!cycles.has(start))cycles.set(start,new Map());
        const run=cycles.get(start),old=run.get(k);
        if(old&&(old.snow.hours>r.snow.hours||old.snow.hours===r.snow.hours&&old.time>r.time))return;
        run.set(k,{snow:r.snow,time:r.time,version:r.version,elevation:r.elevation,values:{}});
        if(write)dirty=true;
    }
    for(const [k,r] of cache)remember(k,r);
    function prune(){
        const now=Date.now();
        for(const [stamp,run] of cycles){
            for(const [k,r] of run)if(!valid(r,now))run.delete(k);
            if(!run.size)cycles.delete(stamp);
        }
        // Keep the latest cycle plus the best covered previous one, even
        // when a string of partial refreshes reaches only a couple of towns.
        const sorted=[...cycles.keys()].sort((a,b)=>b-a);
        if(sorted.length>2){
            const score=t=>[...cycles.get(t).values()].reduce((s,r)=>s+Math.min(120,r.snow.hours),0);
            for(const t of sorted.slice(1).sort((a,b)=>score(b)-score(a)).slice(1))cycles.delete(t);
        }
    }
    // IndexedDB has its own, larger quota. If unavailable, the normal
    // localStorage cache and the in-memory balances are still usable.
    function save(){
        prune();
        if(!db||!dirty)return;
        try{
            const tx=db.transaction('runs','readwrite');
            tx.objectStore('runs').put({cycles:[...cycles.values()].map(run=>[...run]),met},'last');
            tx.onabort=()=>{dirty=true;};
            dirty=false;
        }catch{/* WebView may close the database in the background. */}
    }
    try{
        const open=root.indexedDB?.open('meteo74-forecast-snow',1);
        if(open){
            open.onupgradeneeded=()=>open.result.createObjectStore('runs');
            open.onsuccess=()=>{
                const conn=open.result;
                conn.onversionchange=()=>{conn.close();db=null;};
                const read=conn.transaction('runs').objectStore('runs').get('last');
                read.onsuccess=()=>{
                    const result=read.result;
                    if(Array.isArray(result?.cycles))for(const rows of result.cycles){
                        if(Array.isArray(rows))for(const row of rows)if(Array.isArray(row))remember(row[0],row[1],false);
                    }
                    if(result?.met?.fetchedAt>(met?.fetchedAt??0)&&result.met.fetchedAt<=Date.now()){
                        met=result.met;regionalStart=null;
                    }
                    db=conn;save();notify();
                };
            };
        }
    }catch{/* Storage disabled. */}
    function build(points,now){
        if(!met||!root.ForecastBackup||regionalStart===S.hour(now))return;
        const start=S.hour(now),packet=met,next=new Map();
        regionalStart=start;building=next;
        const sites=points.map(p=>({...p,z:C.forecastAltitude(p)}));
        // Computing all 93 snow balances in one task freezes the WebView.
        // Yield between short groups and swap the complete map only once.
        let rows,i=0;
        function stale(){
            if(building!==next)return true;
            const t=Date.now();
            if(met===packet&&S.hour(t)===start&&t>=packet.fetchedAt&&t-packet.fetchedAt<18*3600000)return false;
            building=null;regionalStart=null;notify();
            return true;
        }
        function batch(){
            if(stale())return;
            if(!rows){
                try{rows=root.ForecastBackup.profiles(packet,sites,now);}
                catch{building=null;notify();return;}
                setTimeout(batch,0);return;
            }
            const end=Math.min(i+4,sites.length),until=performance.now()+10;
            while(i<end){
                const point=sites[i++],k=key(point),row=rows.get(k);
                if(!row)continue;
                try{
                    const snow=S.series(row,null,now,point);
                    if(snow?.hours&&snow.start===start)next.set(k,{snow,values:{},elevation:point.z,met:row.updated,coarseFrom:row.coarseFrom});
                }catch{/* Isolate a malformed profile. */}
                if(performance.now()>=until)break;
            }
            if(i<sites.length){setTimeout(batch,0);return;}
            if(stale())return;
            regional=next;building=null;notify();
        }
        setTimeout(batch,0);
    }
    async function recover(){
        const now=Date.now();
        if(loading||!service||!root.ForecastBackup||now<nextTry||!root.navigator?.onLine||
            met&&now-met.fetchedAt<3*3600000)return;
        loading=true;nextTry=now+120000;
        try{
            const value=await fetchJSON(service.base+'meteo74-forecast',undefined,73000,service.headers);
            if(value?.source==='met.no'&&value.rows?.length&&value.fetchedAt>=Date.now()-18*3600000&&
                value.fetchedAt<=Date.now()&&value.fetchedAt>=(met?.fetchedAt??0)){
                met=value;regionalStart=null;dirty=true;save();
                nextTry=Math.max(nextTry,value.fetchedAt+3*3600000);
            }
        }catch{/* Keep the original start and last usable forecast. */}
        finally{loading=false;notify();}
    }
    function select(points,start,lead){
        const now=Date.now();
        const validFor=(row,p)=>row&&(!Number.isFinite(C.forecastAltitude(p))||
            !Number.isFinite(row.elevation)||Math.abs(C.forecastAltitude(p)-row.elevation)<=2)&&S.atHour(row.snow,lead);
        const live=new Map(),selection={start,rows:live,missing:false};
        for(const p of points){
            const k=key(p),r=cache.get(k),held=cycles.get(start)?.get(k);
            const current=valid(r,now)&&r.snow.start===start&&validFor(r,p);
            if(valid(held,now)&&(!current||held.snow.hours>r.snow.hours)&&validFor(held,p))live.set(k,held);
            else if(current)live.set(k,r);
        }
        selection.missing=live.size<points.length;
        if(!selection.missing)return selection;
        // A recent complete multimodel run is preferable to a blank screen
        // or a lone patch while the new cycle is arriving.
        if(live.size<points.length*.6){
            for(const [stamp,run] of cycles){
                if(stamp>=start||stamp<=start-maxAge)continue;
                const rows=new Map();
                for(const p of points){
                    const k=key(p),r=run.get(k);
                    if(valid(r,now)&&validFor(r,p))rows.set(k,r);
                }
                if(rows.size>selection.rows.size){selection.start=stamp;selection.rows=rows;}
            }
        }
        if(met&&start===S.hour(now)&&now>=met.fetchedAt&&now-met.fetchedAt<18*3600000){
            build(points,now);
            const combined=new Map(live);
            for(const p of points){
                const k=key(p),r=regional.get(k);
                if(!combined.has(k)&&r?.snow.start===start&&now-r.met<18*3600000&&validFor(r,p))combined.set(k,r);
            }
            if(combined.size>selection.rows.size||selection.start===start||start-selection.start>=3*hour&&combined.size===selection.rows.size){
                selection.start=start;selection.rows=combined;
            }
        }
        return selection;
    }
    return {remember,save,select,recover,get loading(){return loading||!!building;}};
}
// If the WebView's small synchronous storage fills up, retain the first
// hours at ALL sites ahead of a few complete profiles at the start of a list.
function persist(storage,name,rows){
    if(storage.set(name,rows)!==false)return true;
    for(const limit of [72,24,0]){
        const smaller=rows.map(([k,r])=>{
            if(!r?.snow)return [k,r];
            const {snow,...copy}=r;
            if(limit)copy.snow={...snow,hours:Math.min(limit,snow.hours),support:Array.isArray(snow.support)?snow.support.slice(0,limit+1):[],
                retained:Object.fromEntries(Object.entries(snow.retained||{}).filter(([lead])=>+lead<=limit))};
            return [k,copy];
        });
        if(storage.set(name,smaller)!==false)return true;
    }
    return false;
}
const api={create,persist};
if(typeof module==='object'&&module.exports)module.exports=api;else root.ForecastReserve=api;
})(globalThis);
