// Météo-France, Licence Ouverte 2.0. Only called under the shared six-minute lease.
// https://www.data.gouv.fr/datasets/donnees-dobservation-du-reseau-sol
// https://portail-api.meteofrance.fr/api/am/devportal/v3/apis/225b5f88-0df0-4b20-9261-74ded7beac54/swagger
import {frenchRegionalLive} from './france-extra.mjs';
import {collectGauge} from './normalize.mjs';

const endpoint='https://public-api.meteofrance.fr/public/DPPaquetObs/v2/paquet/';
const step=360000;
const scaled=(v,f)=>Number.isFinite(v)?v*f:null;

function observations(data,sites,now,expected){
    const records=Array.isArray(data)?data:data?.type==='FeatureCollection'?data.features:null;
    const groups=new Map();
    if(!Array.isArray(records))return groups;
    for(const item of records){
        const p=item?.properties,id=p?.geo_id_insee,site=sites.get(id);
        if(!site||item.type!=='Feature'||item.geometry?.type!=='Point')continue;
        const coords=item.geometry.coordinates;
        if(!Array.isArray(coords)||!Number.isFinite(coords[0])||!Number.isFinite(coords[1])||
            Math.hypot((coords[0]-site.Longitude)*77.25,(coords[1]-site.Latitude)*111.2)>.3)continue;
        // Production and insertion times can repeat. The six-minute grid is UTC.
        const stamp=p.validity_time;
        if(typeof stamp!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:00(?:\.000)?Z$/.test(stamp))continue;
        const t=Date.parse(stamp);
        if(!Number.isFinite(t)||t%step||t>now||now-t>24*step||(expected!==undefined&&t!==expected)||
            new Date(t).toISOString().slice(0,19)!==stamp.slice(0,19))continue;
        if(!groups.has(id))groups.set(id,new Map());
        const samples=groups.get(id);
        // Never count two reports for the same slot or arbitrate conflicting revisions.
        samples.set(t,samples.has(t)?null:p);
    }
    return groups;
}

function direct(site,p,area,now){
    const row=frenchRegionalLive(site,{
        location:{inseeId:p.geo_id_insee},timestamps:{validityTime:p.validity_time},
        temperature:{unit:'°C',air:Number.isFinite(p.t)?p.t-273.15:null},
        humidity:{unit:'%',relative:Number.isFinite(p.u)?p.u:null},
        wind:{unit:'km/h',averageSpeed:scaled(p.ff,3.6),directionDegrees:Number.isFinite(p.dd)?p.dd:null,
            gustInstant10Min:scaled(p.raf10??p.fxi10,3.6)},
        pressure:{unit:'hPa',station:scaled(p.pres,.01),seaLevel:scaled(p.pmer,.01)}
    },area,now);
    if(row&&Number.isFinite(row.values.temp))return {...row,source:'Météo-France · API Paquet'};
}

function rainHour(id,station,samples,now,relay,cache){
    const last=station.time,current=samples.get(last);
    if(!current)return;
    if(relay&&(String(relay.location?.inseeId)!==id||Date.parse(relay.timestamps?.validityTime)!==last||
        relay.rain?.unit!=='mm'||relay.rain.amount6Min!==current.rr_per))return;
    const previous=cache??Array.from({length:9},(_,i)=>{
        const time=last-(9-i)*step;
        return [time,samples.get(time)?.rr_per];
    });
    const gauge=collectGauge(id,{location:{inseeId:id},timestamps:{validityTime:current.validity_time},
        rain:{amount6Min:current.rr_per,unit:'mm'}},previous,now);
    if(cache||Number.isFinite(gauge?.total))return gauge;
}

export async function recoverPaquet({key,sites,stations,gauges,readings,area,
    signal=AbortSignal.timeout(5500),fetcher=fetch,now=Date.now()}){
    const result={added:0,repaired:0};
    if(typeof key!=='string'||!key.trim()||signal.aborted)return result;
    const allowed=new Map(sites.filter(s=>!s.outside&&/^74\d{6}$/.test(s.Id_station))
        .map(s=>[String(s.Id_station),s]));
    const present=new Set(stations.map(s=>s.id));
    const absent=new Map([...allowed].filter(([id])=>!present.has('mf-'+id)));
    const gaps=new Map();
    for(const {id,station,report} of gauges){
        if(allowed.has(String(id))&&present.has(station.id)&&station.id==='mf-'+id&&!Number.isFinite(station.values.rain)&&report)
            gaps.set(String(id),{station,report});
    }
    let stop=false;
    async function read(path,targets,expected){
        const token=key.trim();
        const headers=token.startsWith('Bearer ')?{Authorization:token}:{apikey:token};
        const response=await fetcher(endpoint+path+'&format=geojson',{signal,headers,redirect:'error'});
        if([401,403,429].includes(response.status))stop=true;
        if(!response.ok||response.status===204||Number(response.headers?.get('content-length'))>5000000){
            await response.body?.cancel();
            return [];
        }
        return observations(await response.json(),targets,now,expected);
    }
    function apply(id,samples,expected){
        const gap=gaps.get(id);
        const latest=expected??Math.max(...samples.keys());
        const p=samples.get(latest);
        const station=gap?.station||(p&&direct(allowed.get(id),p,area,now));
        if(!station)return;
        // A national snapshot contains a single six-minute sample. It can only
        // complete an hour when the nine preceding slots are in the shared cache.
        const gauge=rainHour(id,station,samples,now,gap?.report,expected?(readings[id]||[]):null);
        if(gauge)readings[id]=gauge.readings;
        if(Number.isFinite(gauge?.total)){
            station.values.rain=gauge.total;
            if(gap){
                station.source='Météo-France · LiveStation et API Paquet';
                result.repaired++;
            }
        }
        if(!gap){stations.push(station);result.added++;}
    }
    // A broad outage costs one national snapshot. Give publication nine minutes.
    // For individual gaps, request the actual series rather than filling with zero.
    const bulk=absent.size>4;
    if(bulk){
        const expected=Math.floor((now-9*60000)/step)*step;
        const date=new Date(expected).toISOString().replace('.000Z','Z');
        try{
            const groups=await read('stations/infrahoraire-6m?date='+date,absent,expected);
            for(const [id,samples] of groups)apply(id,samples,expected);
        }catch{/* Preserve the relay's results. Never return transport errors or credentials. */}
    }
    const ids=[...gaps.keys()].sort();
    // Rotate large queues so the same gauges don't always get the last places.
    if(ids.length)ids.push(...ids.splice(0,Math.floor(now/step)%ids.length));
    const queue=[...(bulk?[]:absent.keys()),...ids].slice(0,bulk?7:8);
    async function worker(){
        while(queue.length&&!stop&&!signal.aborted){
            const id=queue.shift();
            try{
                const groups=await read('infrahoraire-6m?id_station='+id,new Map([[id,allowed.get(id)]]));
                for(const [stationId,samples] of groups)apply(stationId,samples);
            }catch{/* A broken history must not cancel the other stations. */}
        }
    }
    await Promise.all([worker(),worker()]);
    return result;
}
