// Météo-France via LiveStation. Only the regional collector holds these
// samples. Its six-minute rain series and the users' positions are unrelated.
const minute=60000,hour=60*minute,window=20*minute;
const rows=a=>Array.isArray(a)?a:[];
const validSite=s=>typeof s?.id==='string'&&/^mf-74\d{6}$/.test(s.id)&&!s.outside&&
    [s.lon,s.lat,s.alt].every(Number.isFinite)&&s.lon>=5.77&&s.lon<=7.09&&
    s.lat>=45.65&&s.lat<=46.45&&s.alt>=100&&s.alt<=4900;
const same=(a,b)=>a?.lat===b.lat&&a.lon===b.lon&&a.alt===b.alt;
const validTemp=t=>Number.isFinite(t)&&Math.abs(t)<=55;
// The unclassified regional cache precedes currentStations(). That pass
// classifies the official mf- IDs as references. Reject an explicit downgrade.
const measured=(s,now)=>validSite(s)&&typeof s.source==='string'&&/^Météo-France(?: · |$)/.test(s.source)&&
    (s.tempUse==null||s.tempUse==='reference')&&Number.isSafeInteger(s.time)&&
    s.time<=now&&s.time>now-90*minute&&validTemp(s.values?.temp);
function add(samples,time,temp,now){
    const slot=Math.round(time/hour)*hour,delta=time-slot;
    if(!Number.isSafeInteger(time)||time>now||slot>now||slot<=now-48*hour||
       Math.abs(delta)>window||!validTemp(temp))return;
    const old=samples.get(slot);
    // Keep the offset privately, so a later six-minute report cannot
    // displace one taken closer to the top of the UTC hour.
    if(!old||Math.abs(delta)<Math.abs(old[2])||Math.abs(delta)===Math.abs(old[2])&&delta>=old[2])
        samples.set(slot,[slot,Math.round(temp*10)/10,delta]);
}

// The stations cache may have been produced by an older worker. Ignore
// malformed entries without invalidating the other weather observations.
function savedSamples(site,now){
    const samples=new Map();
    for(const entry of rows(site.values)){
        if(!Array.isArray(entry)||entry.length!==3)continue;
        const [slot,temp,offset]=entry;
        if(!Number.isSafeInteger(slot)||slot%hour||!Number.isSafeInteger(offset)||Math.abs(offset)>window)continue;
        add(samples,slot+offset,temp,now);
    }
    return samples;
}
const pause=(until,now)=>Number.isSafeInteger(until)&&until>now&&until<=now+6*hour;
function archive(site,payload,now){
    if(String(payload?.station)!==site.id.slice(3)||!Array.isArray(payload.availableKeys)||
       !payload.availableKeys.includes('t')||!Array.isArray(payload.data)||payload.data.length>2000)return [];
    const readings=new Map();
    for(const row of payload.data){
        if(!Number.isFinite(row?.t)||typeof row.reference_time!=='string'||
           !/(?:Z|[+-]\d\d:\d\d)$/.test(row.reference_time))continue;
        const time=Date.parse(row.reference_time),temp=row.t-273.15;
        if(!validTemp(temp)||!Number.isFinite(time)||time>now||time<=now-48*hour-window)continue;
        const [lo,hi]=readings.get(time)??[temp,temp];
        readings.set(time,[Math.min(lo,temp),Math.max(hi,temp)]);
    }
    const samples=new Map();
    // Some releases duplicate a publication timestamp. Never count it
    // twice or use conflicting values as separate hours.
    for(const [time,[lo,hi]] of readings)if(hi-lo<=.51)add(samples,time,(lo+hi)/2,now);
    return [...samples.values()];
}

// Start in parallel with the ordinary regional refresh. No history fetch
// on a cache hit, on an unleased fallback, or from the phone itself.
export async function prefillSnowAir(previous,now,leased,headers,request=fetch){
    if(!leased||pause(previous?.snowAirPause,now))return [];
    const old=new Map(rows(previous?.snowAir).filter(validSite).map(s=>[s.id,s]));
    const targets=new Map();
    for(const s of rows(previous?.stations)){
        if(!measured(s,now)||!s.source.includes('LiveStation'))continue;
        const cached=old.get(s.id);
        // Backfill the second day from the same response, under the
        // existing per-site cooldown and regional limit of four requests.
        if(same(cached,s)){
            if(pause(cached.retryAt,now))continue;
            const saved=savedSamples(cached,now);
            if(saved.size>=46&&[...saved.keys()].filter(t=>t>now-24*hour).length===24)continue;
        }
        targets.set(s.id,s);
    }
    const score=s=>Math.abs(s.values.temp)+s.alt/450;
    const batch=[...targets.values()].sort((a,b)=>score(a)-score(b)||a.id.localeCompare(b.id)).slice(0,4);
    return Promise.all(batch.map(async site=>{
        const url='https://meteo.kstl.fr/api/station/'+site.id.slice(3)+'/obs-120h?keys=t';
        try{
            const r=await request(url,{headers,signal:AbortSignal.timeout(2000)});
            if(!r.ok){
                await r.body?.cancel();
                return {site,values:[],limited:r.status===429||r.status===403};
            }
            return {site,values:archive(site,await r.json(),now)};
        }catch{return {site,values:[]};}
    }));
}

export function snowAirCache(previous,stations,now,batch=[]){
    const sites=new Map();
    let snowAirPause=pause(previous?.snowAirPause,now)?previous.snowAirPause:0;
    function site(s){
        const old=sites.get(s.id);
        if(same(old,s))return old;
        const {id,lat,lon,alt}=s,entry={id,lat,lon,alt,samples:new Map(),retryAt:0};
        sites.set(id,entry);
        return entry;
    }
    for(const s of rows(previous?.snowAir))if(validSite(s)){
        const row=site(s);
        if(pause(s.retryAt,now))row.retryAt=s.retryAt;
        row.samples=savedSamples(s,now);
    }
    for(const result of rows(batch)){
        if(!validSite(result?.site)||!Array.isArray(result.values))continue;
        const row=site(result.site);
        row.retryAt=now+(result.values.length?6:1)*hour;
        if(result.limited)snowAirPause=now+hour;
        for(const [t,temp,offset] of result.values)add(row.samples,t+offset,temp,now);
    }
    // A report from just before HH:00 may become eligible on this cycle.
    for(const source of [previous?.stations,stations])for(const s of rows(source))
        if(measured(s,now))add(site(s).samples,s.time,s.values.temp,now);
    const snowAir=[];
    for(const {samples,...s} of sites.values())if(samples.size||s.retryAt)
        snowAir.push({...s,values:[...samples.values()].sort((a,b)=>a[0]-b[0])});
    return {snowAir,snowAirPause};
}

// Only publish stations which passed the final quality check. Never expose
// the stored offsets, failed requests, or identifiers of rejected sensors.
export function publicSnowAir(cache,now,current,hours=24){
    const active=new Map(rows(current).filter(s=>s?.tempUse==='reference'&&measured(s,now)).map(s=>[s.id,s]));
    const output=[];
    for(const s of rows(cache?.snowAir)){
        if(!validSite(s)||!same(active.get(s.id),s))continue;
        const values=[...savedSamples(s,now).values()].filter(([time])=>time>now-(hours===48?48:24)*hour)
            .sort((a,b)=>a[0]-b[0]).map(([time,temp])=>[time,temp]);
        if(values.length){
            output.push({id:s.id,lat:s.lat,lon:s.lon,alt:s.alt,values});
            active.delete(s.id);
        }
    }
    return output;
}
