import { alpineNetworks } from "./alpine-networks.mjs";
import territory from "./territory.json" with { type: "json" };
import skiPoints from "./ski-points.json" with { type: "json" };
import { ffvl, nearbySnow, meteoFrance, validDay, collectGauge, hourlyGauge, resortDepths, resortGauges, freshStations } from "./normalize.mjs";

import { datalakes } from "./datalakes.mjs";
import { airports, outdoorSensors, collectFeeds, readFeeds } from "./quick-feeds.mjs";
import { deferredReports, reportQuery } from "./deferred.mjs";
import { recoverPaquet } from "./paquet.mjs";
import { nivose, recoverHourly, missingLocal } from "./nivose.mjs";
import { openWindMap } from "./openwindmap.mjs";
import { frenchRegionalSites, frenchRegionalLive, frenchSynop } from "./france-extra.mjs";
import { swissStations, supplementSnow } from "./swiss.mjs";
import { sharedInfoclimat, openSites } from "./infoclimat.mjs";
import { stationForecasts, attachModel } from "./station-model.mjs";
import { currentStations, mergeSites } from "./live-quality.mjs";
import { prefillSnowAir, snowAirCache, publicSnowAir } from "./snow-air-history.mjs";
import { sharedCache } from "./shared-cache.ts";
import { loadModel, modelCycle, modelAttempt, completeModel, modelFrame, upcomingFrames } from "./model.mjs";
import { createNetworks } from "./networks.mjs";
import { sharedWeatherLink } from "./weatherlink.mjs";

const davisKey=Deno.env.get("WEATHERLINK_API_KEY");
const davisSecret=Deno.env.get("WEATHERLINK_API_SECRET");
// Sharing credentials alone does not grant open redistribution rights.
const davisIds=Deno.env.get("WEATHERLINK_OPEN_STATION_IDS")?.trim();
const davisHistory=new Map();

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"GET, OPTIONS"};
const author={"Accept":"application/json","User-Agent":"Meteo74/0.10.83 (Haute-Savoie observations)"};
const resource="https://www.data.gouv.fr/api/1/datasets/r/";
const cache=new Map<string,{at:number,value:any}>();
const pending=new Map<string,Promise<any>>();
async function memo(key:string,age:number,load:()=>Promise<any>){
    const hit=cache.get(key);
    if(hit && Date.now()-hit.at<age)return hit.value;
    const active=pending.get(key);if(active)return active;
    const task=load().then(value=>{
        if(cache.size>=96&&!cache.has(key))cache.delete(cache.keys().next().value!);
        cache.set(key,{at:Date.now(),value});return value;
    }).finally(()=>pending.delete(key));
    pending.set(key,task);return task;
}
async function json(url:string){
    const res=await fetch(url,{headers:author,signal:AbortSignal.timeout(11500)});
    if(!res.ok){await res.body?.cancel();throw Object.assign(Error("Source indisponible"),{status:res.status});}
    return res.json();
}
const networks=createNetworks(json,memo,territory);
const ffvlSites=()=>memo("ff-sites",86400000,()=>json(resource+"8d795154-9145-4ab2-99de-6768a36f31ea"));
const feeds=[
    ["CREA Mont-Blanc",(prior:Map<string,any>)=>{const now=Date.now();return networks.thermometers(now-90*60000,now+60000,prior);}],
    ["FFVL",async(prior:Map<string,any>)=>{const [sites,obs]=await Promise.all([
        ffvlSites(),json(resource+"047b2ab9-627f-4e5f-9d68-5b948433c61d")]);
        return ffvl(sites.filter((s:any)=>s?.station_type!=="OPENWINDMAP"),obs,territory,Date.now(),prior);}],
    ["Sensor.Community",(prior:Map<string,any>)=>outdoorSensors(territory,fetch,Date.now,prior)],
    ["METAR",()=>airports(territory)]
] as const;
const windFeeds=[["OpenWindMap",()=>openWindMap(territory,ffvlSites())]] as const;
const allFeeds=[...feeds,...windFeeds] as const;
async function quickStations(windOnly=false){
    const at=Date.now();
    // One shared lease even on simultaneous screen refreshes. If the lease
    // service fails, never let each phone trigger a worldwide wind request.
    const payload=await sharedCache("live-feeds",Math.floor(at/60000)*60000,
        (previous,_,leased)=>collectFeeds(leased?allFeeds:feeds,previous,at),
        p=>p?.feeds&&p.checkedAt>=Date.now()-20*60000,
        p=>allFeeds.every(([name])=>p.feeds?.[name]?.next>at));
    return readFeeds(windOnly?windFeeds:feeds,payload,Date.now());
}
async function wind(){
    const data=await quickStations(true);
    return {mode:"wind",retrievedAt:Date.now(),...data,attribution:"© contributeurs OpenWindMap",url:"https://openwindmap.org"};
}
const staticKey=Deno.env.get("INFOCLIMAT_API_TOKEN");
const staticSites=staticKey?openSites(Deno.env.get("INFOCLIMAT_SITES"),territory):[];
function permitted(s:any){
    if(!s.id.startsWith("ic-"))return true;
    return staticSites.some((p:any)=>s.id==="ic-"+p.id&&s.lat===p.lat&&s.lon===p.lon&&s.alt===p.alt&&
        s.source==="Infoclimat · StatIC · "+p.author+" · "+p.license);
}
async function fetchFrench(previous:any,localOnly:boolean,leased:boolean){
    const started=Date.now();
    const key=leased?Deno.env.get("METEOFRANCE_PAQUET_API_KEY"):undefined;
    const base="https://meteo.kstl.fr/api/weather/";
    // Keep the verified local catalogue for a short relay outage. It is
    // necessary to check IDs and positions even for the official backup.
    const all=await memo("mf-live-sites",86400000,async()=>frenchRegionalSites(await json(base+"stations"),territory))
        .catch(()=>previous?.catalogueAt>started-2*86400000?previous.catalogue:[]);
    const catalogueAt=cache.get("mf-live-sites")?.at??previous?.catalogueAt;
    const sites=localOnly?all.filter((s:any)=>!s.outside):all;
    if(!sites.length)throw Error("Stations Météo-France absentes");
    const forecast=stationForecasts(sites,previous?.forecast,Date.now()).catch(()=>null);
    const stations:any[]=[],gauges:any[]=[],retry:Record<string,number>={};
    const readings:Record<string,number[][]>={};
    for(const [id,samples] of Object.entries(previous?.readings||{})){
        if(!Array.isArray(samples))continue;
        const keep=samples.filter(([t])=>t>Date.now()-75*60000);
        if(keep.length)readings[id]=keep;
    }
    for(const [id,until] of Object.entries(previous?.retry||{}))
        if(typeof until==="number"&&until>Date.now())retry[id]=until;
    const deadline=started+(key?20000:24500);
    let failures=0,rainFailures=0;
    async function batch(list:any[],run:(item:any)=>Promise<void>){
        let index=0;
        async function worker(){
            while(index<list.length&&Date.now()<deadline)await run(list[index++]);
        }
        await Promise.all(Array.from({length:5},worker));
        return Math.max(0,list.length-index);
    }
    // Complete temperatures first, then use the remaining time for rain series.
    const skipped=await batch(sites,async site=>{
        const id=site.Id_station;
        if(retry[id])return;
        try{
            const r=await fetch(base+"latest-observation/"+id,{headers:author,signal:AbortSignal.timeout(3900)});
            if(!r.ok||r.status===204){
                await r.body?.cancel();
                if(r.status===404||r.status===204){retry[id]=Date.now()+60*60000;return;}
                if(r.status===429||r.status>=500)retry[id]=Date.now()+24*60000;
                failures++;return;
            }
            const report=await r.json(),station=frenchRegionalLive(site,report,territory,Date.now());
            if(!station)return;
            stations.push(station);
            const gauge=collectGauge(id,report,readings[id],Date.now());
            if(gauge){
                readings[id]=gauge.readings;
                if(gauge.total!==null)station.values.rain=gauge.total;
                else gauges.push({id,report,station});
            }
        }catch{failures++;}
    });
    gauges.sort((a,b)=>Number(!!a.station.outside)-Number(!!b.station.outside));
    const skippedRain=await batch(gauges,async({id,report,station})=>{
        try{
            const r=await fetch("https://meteo.kstl.fr/api/station/"+id+"/obs-120h?keys=rr_per",{headers:author,signal:AbortSignal.timeout(3900)});
            if(!r.ok){await r.body?.cancel();rainFailures++;return;}
            const mm=hourlyGauge(id,report,await r.json());
            if(mm!==null)station.values.rain=mm;
        }catch{rainFailures++;}
    });
    // Col d’Évires only publishes snow depth. A missing thermometer
    // there must not trigger a retry on each cycle.
    const local=sites.filter((s:any)=>!s.outside&&String(s.Id_station)!=="74116004");
    if(key)await recoverPaquet({key,sites:local,stations,gauges,readings,area:territory,signal:AbortSignal.timeout(5500)});
    const backup=await recoverHourly({sites:local,stations,gauges,previous:previous?.backup,priorStations:previous?.stations,now:Date.now(),leased});
    if(!stations.length)throw Error("Aucun relevé récent");
    const gaps=gauges.filter(g=>!g.station.outside&&!Number.isFinite(g.station.values.rain)).map(g=>g.station.id);
    return {stations,readings,retry,backup,gaps,catalogue:all,catalogueAt,forecast:await forecast,
        partial:failures+skipped>0,rainPartial:rainFailures+skippedRain>0};
}
async function regionalStations(){
    const now=Date.now(),period=6*60000;
    // A single lease across phones, even when several application screens refresh.
    const cycle=Math.floor(now/period)*period+90;
    return sharedCache("stations",cycle,async (previous,_,leased)=>{
        const prior=previous?.schema>=3?previous:null;
        // Six-minute observations in Haute-Savoie, twelve minutes for the
        // larger batch. A missed full run is always made up on next access.
        const localOnly=!!(prior?.fullAt>=Math.floor(now/(2*period))*2*period);
        const eligible=staticSites.length>0;
        const swissSnow:any[]=[];
        const swissOptions={hourlyRain:true,snow:swissSnow};
        const synopHour=Math.floor((now-600000)/3600000)*3600000;
        // The two hourly alpine thermometers have no six-minute feed.
        // Query them once for everyone. Stop after the current hour is covered.
        const hour=Math.floor(now/3600000)*3600000;
        const caughtUp=["mf-74056405","mf-74056421"].every(id=>
            prior?.stations?.some((s:any)=>s.id===id&&s.time>=hour&&Number.isFinite(s.values?.temp)));
        const readNivose=leased&&!caughtUp&&(!prior?.nivoseAt||now-prior.nivoseAt>=15*60000);
        const [extra,fr,ch,lake,synop,ic,mountain,air]=await Promise.allSettled([
            localOnly&&!prior.alps?.missing?.length?prior.alps:alpineNetworks(territory,memo,prior?.alps,now),
            fetchFrench(prior,localOnly,leased),
            localOnly&&!prior.missing?.includes("MétéoSuisse")?null:swissStations(territory,memo,swissOptions),
            datalakes(territory),
            prior?.synopAt===synopHour?[]:frenchSynop(territory,now),
            eligible&&(!prior?.staticAt||now-prior.staticAt>=15*60000)?
                sharedInfoclimat({token:staticKey,sites:staticSites,area:territory,signal:AbortSignal.timeout(11500)}):null,
            readNivose?nivose(now):[],
            prefillSnowAir(prior,now,leased,author)
        ]);
        const alps=extra.status==="fulfilled"?extra.value:{snow:prior?.alps?.snow||[],fresh:prior?.alps?.fresh||[],live:[],missing:["Réseaux alpins"]};
        const missing=[...(alps.liveMissing??alps.missing)];
        if(fr.status==="rejected"||fr.value.partial)missing.push("Météo-France · LiveStation");
        if(ch.status==="rejected")missing.push("MétéoSuisse");
        if(ic.status==="rejected"||ic.value?.partial)missing.push("Infoclimat");
        const old=(prior?.stations||previous?.stations||[]).filter((s:any)=>
            permitted(s)&&(!/^(unil|lexplore)-/.test(s.id)||now-s.time<30*60000));
        const rows=[
            ...alps.live,
            ...(lake.status==="fulfilled"?lake.value.stations:[]),
            ...(fr.status==="fulfilled"?fr.value.stations:[]),
            ...(ch.status==="fulfilled"&&ch.value?ch.value:[]),
            ...(ic.status==="fulfilled"&&ic.value?ic.value.stations:[])
        ];
        // The platform is over the lake and never corrects the snowline or
        // land temperatures. Its status belongs with the station details.
        const supplementalMissing=["UNIL","LéXPLORE"].filter(name=>lake.status==="rejected"||
            !lake.value.stations.some((s:any)=>s.source.startsWith(name)));
        const forecast=fr.status==="fulfilled"?fr.value.forecast:prior?.forecast;
        // Merge on the national station identifier. A duplicate hourly
        // bulletin cannot strip wind or rain from a live report of the same age.
        const hourly=[...(synop.status==="fulfilled"?synop.value:[]),
            ...(mountain.status==="fulfilled"?mountain.value:[])];
        const latest=mergeSites(old,rows,Date.now());
        const stations=mergeSites(hourly,latest,Date.now()).map(s=>attachModel(s,forecast));
        if(!stations.length)throw Error("Aucun réseau disponible");
        const rainMissing=fr.status==="fulfilled"&&fr.value.rainPartial?["Météo-France · LiveStation"]:[];
        return {schema:6,retrievedAt:Date.now(),
            ...snowAirCache(prior,stations,Date.now(),air.status==="fulfilled"?air.value:[]),
            catalogue:fr.status==="fulfilled"?fr.value.catalogue:prior?.catalogue,
            catalogueAt:fr.status==="fulfilled"?fr.value.catalogueAt:prior?.catalogueAt,
            backup:fr.status==="fulfilled"?fr.value.backup:prior?.backup,
            gaps:fr.status==="fulfilled"?fr.value.gaps:prior?.gaps,
            synopAt:synop.status==="fulfilled"&&synop.value.length?synopHour:prior?.synopAt,
            nivoseAt:readNivose?now:prior?.nivoseAt,fullAt:localOnly?prior.fullAt:now,stations,missing,rainMissing,supplementalMissing,forecast,
            readings:fr.status==="fulfilled"?fr.value.readings:prior?.readings||{},
            swissSnow:swissSnow.length?swissSnow:(prior?.swissSnow||[]),alps:{...alps,live:[]},
            retry:fr.status==="fulfilled"?fr.value.retry:prior?.retry||{},staticAt:eligible&&(ic.status==="rejected"||ic.value)?now:prior?.staticAt};
    },v=>v?.schema>=6&&Number.isFinite(v?.retrievedAt)&&v.retrievedAt>Date.now()-80*60000);
}
async function live(){
    const [results,davis,french]=await Promise.all([
        quickStations().catch(()=>({stations:[],missing:feeds.map(([name])=>name)})),
        // Basic records are published on quarter hours. Do not extend an old
        // sample for a further 15 minutes when the first request comes late.
        davisKey&&davisSecret&&davisIds?memo("davis-observations-"+Math.floor((Date.now()-60000)/900000),900000,()=>sharedWeatherLink({
            key:davisKey,secret:davisSecret,ids:davisIds,area:territory,history:davisHistory,signal:AbortSignal.timeout(11500)
        })).catch(()=>({stations:[],partial:true})):null,
        memo("regional-live-"+Math.floor(Date.now()/360000),150000,regionalStations).catch(()=>({stations:[],missing:["Météo-France · LiveStation","MétéoSuisse","Réseaux alpins"],rainMissing:[]}))
    ]);
    const stations:any[]=[...results.stations],missing:string[]=[...results.missing];
    if(davis){
        stations.push(...davis.stations);
        if(davis.partial)missing.push("WeatherLink");
    }
    // Reject restricted records even if a worker returns an older shared snapshot.
    stations.push(...french.stations.filter(permitted));missing.push(...french.missing);
    const now=Date.now(),current=currentStations(stations,now);
    if(!current.length)throw Error("Aucun réseau disponible");
    if(french.retrievedAt<now-15*60000)missing.push("Réseaux régionaux");
    const rainReports=(french.backup?.rainReports||[]).filter((s:any)=>now-s.time<=40*60000&&now>=s.time);
    const rainGaps=current.filter((s:any)=>french.gaps?.includes(s.id)&&!Number.isFinite(s.values.rain)&&
        !rainReports.some((r:any)=>r.id===s.id)).map((s:any)=>s.name);
    const thermometerGaps=missingLocal(french.catalogue,current);
    return {mode:"live",retrievedAt:now,stations:current,snowAir:publicSnowAir(french,now,current,48),missing:[...new Set(missing)],rainMissing:french.rainMissing||[],
        supplementalMissing:french.supplementalMissing||[],rainReports,rainGaps,thermometerGaps};
}
async function latestResource(dept="74"){
    const url="https://www.data.gouv.fr/api/2/datasets/6569b4473bedf2e7abad3b72/resources/?q=HOR_departement_"+dept+"_periode&page_size=25";
    const list=await json(url);
    const item=list.data.filter((x:any)=>x.url.includes("/H_"+dept+"_latest-")&&/\/H_\d{2}_latest-\d{4}-\d{4}\.csv\.gz$/i.test(x.url)).sort((a:any,b:any)=>b.url.localeCompare(a.url))[0];
    if(!item || !/^[\da-f-]{36}$/i.test(item.id))throw Error("Ressource absente");
    return item.id;
}
async function hourlyTable(){
    const id=await memo("mf-resource",86400000,latestResource).catch(()=>cache.get("mf-resource")?.value||"ecc5739f-2e98-4600-a1c4-79e05a7991c9");
    return "https://tabular-api.data.gouv.fr/api/resources/"+id+"/data/?";
}
async function hourlySnow(dept="74",size=200){
    // Not all snow gauges report in the newest departmental hour. Request
    // actual heights only (zero included), then select the latest per site.
    const url=dept==="74"?await hourlyTable():"https://tabular-api.data.gouv.fr/api/resources/"+await memo("snow-resource-"+dept,86400000,()=>latestResource(dept))+"/data/?";
    const body=await json(url+"AAAAMMJJHH__sort=desc&NEIGETOT__greater=-1&page_size="+size+"&columns=NUM_POSTE,NOM_USUEL,LAT,LON,ALTI,AAAAMMJJHH,NEIGETOT,QNEIGETOT");
    const stations=dept==="74"?meteoFrance(body.data,territory):nearbySnow(body.data,territory,dept);
    if(!stations.length)throw Error("Hauteurs horaires indisponibles");
    return {stations};
}
async function deferred(){
    const body=await json(await hourlyTable()+reportQuery);
    if(!Array.isArray(body?.data))throw Error("Table départementale absente");
    const now=Date.now();
    return {mode:"deferred",retrievedAt:now,stations:deferredReports(body.data,territory,now)};
}
async function hourly(){
    const url=await hourlyTable();
    const last=await json(url+"AAAAMMJJHH__sort=desc&page_size=1&columns=AAAAMMJJHH");
    const stamp=String(last.data?.[0]?.AAAAMMJJHH);
    if(!/^\d{10}$/.test(stamp))throw Error("Heure inconnue");
    const fields="NUM_POSTE,NOM_USUEL,LAT,LON,ALTI,AAAAMMJJHH,T,QT,RR1,QRR1,FF,QFF,FXI,QFXI,DD,QDD,U,QU,PMER,QPMER,PSTAT,QPSTAT,NEIGETOT,QNEIGETOT";
    const body=await json(url+"AAAAMMJJHH__exact="+stamp+"&page_size=100&columns="+fields);
    const stations=meteoFrance(body.data,territory);
    if(!stations.length)throw Error("Aucun relevé publié");
    const time=stations[0].time,missing:string[]=[];
    try{stations.push(...await networks.thermometers(time,time));}catch{missing.push("CREA Mont-Blanc");}
    return {mode:"hourly",retrievedAt:Date.now(),time,stations,missing};
}
async function regionalModel(now:number){
    const cycle=modelCycle(now),deadline=Date.now()+55000;
    // Keep twelve hours of central weather in the same three requests. The
    // native snow grid and the regional mesh retain their six-hour horizon.
    return sharedCache("model",modelAttempt(now),(previous,rateLimited)=>loadModel(cycle,async (url:string)=>{
        const remaining=deadline-Date.now();
        if(remaining<=0)throw Error("Délai de calcul dépassé");
        const res=await fetch(url,{headers:author,signal:AbortSignal.timeout(Math.min(20000,remaining))});
        if(!res.ok){
            if(res.status===429){
                rateLimited(res.headers.get("Retry-After"));
                const detail=await res.json().catch(()=>({}));
                const span=/daily|hourly|minutely|minute|hour|day/i.exec(String(detail?.reason))?.[0]||"unknown";
                console.warn("Open-Meteo quota",span,res.headers.get("Retry-After")||"");
            }else await res.body?.cancel();
            throw Object.assign(Error("Open-Meteo HTTP "+res.status),{status:res.status});
        }
        return res.json();
    },previous,true,12),m=>m?.schema===3&&(m.weatherEnd??m.end)>=cycle&&m.sites?.length===132,m=>completeModel(m,cycle)&&!!m.mesh&&!!m.meshSource&&!m.carry&&!m.partialMesh);
}
const parisDay=(t:number)=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"}).format(t);
async function storedDepths(from:string,to:string,forFresh=false){
    const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const url=Deno.env.get("SUPABASE_URL")+"/rest/v1/meteo74_ski_depths?day=gte."+from+"&day=lte."+to+"&select=day,station_id,snow";
    const r=await fetch(url,{headers:{apikey:key,Authorization:"Bearer "+key},signal:AbortSignal.timeout(4000)});
    if(!r.ok)throw Error("Bulletins indisponibles");
    return (forFresh?resortGauges:resortDepths)(await r.json(),skiPoints,territory);
}
// Only the mapped automatic gauges publish explicit rolling measurements.
// Use the shared individual bulletin cache even if a directory refresh
// stopped before reaching the resort. Do not refresh the whole directory.
async function automaticGauges(id:string){
    const key=Deno.env.get("SUPABASE_ANON_KEY");
    if(!key)return [];
    const url=Deno.env.get("SUPABASE_URL")+"/functions/v1/meteo74-neige?station="+encodeURIComponent(id);
    const r=await fetch(url,{headers:{apikey:key,Authorization:"Bearer "+key},redirect:"error",signal:AbortSignal.timeout(8000)});
    if(!r.ok){await r.body?.cancel();throw Error("Balises indisponibles");}
    const data=await r.json();
    return resortDepths([{station_id:id,day:data.snowDate||data.date,snow:data.snow}],skiPoints,territory);
}
async function freshSurface(){
    const now=Date.now();
    async function manualPlots(){
        const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
        const url=Deno.env.get("SUPABASE_URL")+"/rest/v1/meteo74_map_cache?name=eq.stations&select=plots:payload->alps->fresh";
        const r=await fetch(url,{headers:{apikey:key,Authorization:"Bearer "+key},signal:AbortSignal.timeout(4000)});
        if(!r.ok)throw Error("Postes indisponibles");
        const plots=(await r.json())[0]?.plots;
        return Array.isArray(plots)?plots:[];
    }
    const results=await Promise.allSettled([storedDepths(parisDay(now-3600000),parisDay(now),true),
        manualPlots(),automaticGauges("les-contamines-montjoie")]);
    if(results.every(r=>r.status==="rejected"))throw Error("Balises indisponibles");
    const rows=results.flatMap(r=>r.status==="fulfilled"?r.value:[]);
    return {mode:"fresh",retrievedAt:now,stations:freshStations(rows,now)};
}
async function departmentDepths(dept:string){
    const key=dept==="74"?"mf-snow-hour":"snow-hour-"+dept;
    // A slow tabular query must not wipe out the neighbouring valley.
    // Retry once with fewer rows on timeout. snowSurface still checks
    // individual timestamps, including those from the previous batch.
    return memo(key,1800000,async()=>{
        try{return await hourlySnow(dept);}
        catch(error){
            if(error instanceof Error && (error.name==="TimeoutError"||("status" in error&&Number(error.status)>=500)))return hourlySnow(dept,100);
            throw error;
        }
    }).catch(error=>{
        const prior=cache.get(key)?.value;
        if(!prior?.stations?.length){if(dept==="74")return hourly();throw error;}
        return {...prior,partial:true};
    });
}
async function snowSurface(){
    const now=Date.now(),today=parisDay(now),yesterday=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
    const departments=["74","73","01","39"];
    const labels=["Bulletins ski","Réseau nivo","Réseau nivo","Météo-France horaire","Météo-France Savoie","Météo-France Ain","Météo-France Jura","Réseaux alpins"];
    const sources=await Promise.allSettled([storedDepths(yesterday,today),networks.mountainDay(today),networks.mountainDay(yesterday),
        ...departments.map(departmentDepths),
        memo("regional-live-"+Math.floor(Date.now()/360000),150000,regionalStations).then(result=>({
            // LiveStation six-minute snowDepth can be zero even at snowy sites.
            // Use verified hourly NEIGETOT for French snow, including real zeros.
            stations:result.alps?.snow||[],
            automatic:result.swissSnow||[],
            missing:result.alps?.missing||[]
        }))]);
    const stations=new Map(),missing:string[]=[],automatic:any[]=[];
    sources.forEach((r,i)=>{
        if(r.status==="rejected"){missing.push(labels[i]);return;}
        if(r.value.partial)missing.push(labels[i]);
        if(i===sources.length-1){
            missing.push(...(r.value.missing||[]));
            automatic.push(...r.value.automatic);
        }
        const rows=i>=3?r.value.stations:r.value;
        for(const s of rows){
            if((s.windowEnd&&now-s.windowEnd>=30*60000)||!Number.isFinite(s.values.snow)||!Number.isFinite(s.alt)||(!s.bulletinDay&&(!Number.isFinite(s.time)||s.time<now-36*3600000||s.time>now+60000)))continue;
            if(!stations.has(s.id)||(s.time||0)>stations.get(s.id).time)stations.set(s.id,s);
        }
    });
    if(sources.every(s=>s.status==="rejected"))throw Error("Relevés neige indisponibles");
    // Shared manual plots can occur in both national catalogues.
    const all=[...stations.values()].sort((a,b)=>(b.time||0)-(a.time||0)),unique:any[]=[];
    for(const s of all){
        if(!s.bulletinDay&&unique.some(p=>!p.bulletinDay&&Math.abs(p.alt-s.alt)<35&&Math.hypot((s.lat-p.lat)*111.2,(s.lon-p.lon)*77.25)<.2))continue;
        unique.push(s);
    }
    return {mode:"snow",retrievedAt:now,stations:supplementSnow(unique,automatic,now),missing:[...new Set(missing)]};
}
Deno.serve(async req=>{
    if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
    const reply=(body:unknown,status:number,age=0)=>Response.json(body,{status,headers:{...cors,"Cache-Control":age?"public, max-age="+age:"no-store"}});
    if(req.method!=="GET")return reply({error:"Méthode inconnue"},405);
    const params=new URL(req.url).searchParams;
    const mode=params.get("mode")||"live";
    if(mode!=="live"&&mode!=="wind"&&mode!=="deferred"&&mode!=="hourly"&&mode!=="daily"&&mode!=="field"&&mode!=="snow"&&mode!=="fresh")return reply({error:"Mode inconnu"},400);
    try {
        if(mode==="deferred")return reply(await memo("deferred",3600000,deferred),200,1800);
        if(mode==="wind")return reply(await memo("mode-wind",45000,wind),200);
        if(mode==="fresh")return reply(await memo("fresh-24h-"+Math.floor(Date.now()/3600000),300000,freshSurface),200,0);
        if(mode==="snow")return reply(await memo("snow-neighbours-v6-"+parisDay(Date.now()),600000,snowSurface),200,0);
        if(mode==="field"){
            const hour=3600000,now=Date.now(),current=Math.floor(now/hour)*hour;
            const raw=params.get("time"),time=raw===null?current:Number(raw);
            if(!Number.isSafeInteger(time)||time%hour!==0||time<current-48*hour||time>current)return reply({error:"Heure hors période"},400);
            const model=await memo("model-"+modelAttempt(now),180000,()=>regionalModel(now));
            const frame=modelFrame(model,time,params.get("fresh")==="1",params.get("depth")==="1",params.get("retained")==="1");
            return reply(params.get("next")==="1"?{...frame,upcoming:upcomingFrames(model,current)}:frame,200,0);
        }
        if(mode==="daily"){
            const day=params.get("date")??await memo("latest-daily",1800000,networks.latestDaily);
            const now=new Date(),min=(now.getUTCFullYear()-1)+"-01-01",max=now.toISOString().slice(0,10);
            if(!validDay(day)||day<min||day>max)return reply({error:"Date hors période"},400);
            const body=await memo("day-"+day,1800000,async()=>{
                const [regular,resorts]=await Promise.all([networks.dayObservations(day),storedDepths(day,day).catch(()=>null)]);
                if(resorts)regular.stations.push(...resorts);else regular.missing.push("Bulletins ski");
                return regular;
            });
            return reply(body,200,900);
        }
        const body=await memo("mode-"+mode,mode==="live"?45000:1800000,mode==="live"?live:hourly);
        return reply(body,200,mode==="live"?0:900);
    }catch(e){console.warn("Observations",mode,e instanceof Error?e.message:"Source indisponible");return reply({error:"Observations momentanément indisponibles"},503);}
});
