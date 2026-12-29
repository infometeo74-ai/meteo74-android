// Wind data © contributors of the OpenWindMap wind network https://openwindmap.org
// https://doc-v1.openwindmap.org/data-licensing/
// https://doc-v1.openwindmap.org/api/live/
import {contains} from './normalize.mjs';

const endpoint='https://api.openwindmap.org/v1/live/all';
const valid=(value,max)=>Number.isFinite(value)&&value>=0&&value<=max;
const clean=name=>typeof name==='string'&&!/[<>\x00-\x1f]/.test(name)?
    name.trim().replace(/\s+/g,' ').slice(0,100):'';

// Geolocated against the official communal boundaries of Haute-Savoie
// (API Découpage administratif, Etalab, 29 Dec 2026). Never infer a town
// from a mountaintop name, nor carry it along with a relocated sensor.
const towns=new Map([
    [69,[46.14845,6.18886,"Bossey"]],
    [70,[46.15464,6.19460,"Monnetier-Mornex"]],
    [184,[46.13121,6.52601,"Mieussy"]],
    [213,[45.91893,6.64797,"Domancy"]],
    [309,[46.12970,6.17114,"Collonges-sous-Salève"]],
    [326,[45.75144,6.32178,"Val de Chaise"]],
    [521,[45.88445,6.74825,"Saint-Gervais-les-Bains"]],
    [1470,[45.89098,6.45177,"La Clusaz"]],
    [1476,[45.88776,6.17199,"Veyrier-du-Lac"]],
    [1479,[46.33835,6.71678,"Vacheresse"]],
    [1482,[45.91287,6.57083,"Cordon"]],
    [1567,[46.31081,6.82538,"La Chapelle-d'Abondance"]],
    [1623,[45.92562,6.87288,"Chamonix-Mont-Blanc"]],
    [1702,[46.03005,6.96180,"Chamonix-Mont-Blanc"]],
    [1708,[45.96036,6.24098,"Villaz"]],
    [1710,[45.91468,6.70611,"Passy"]],
    [1724,[45.93640,6.85296,"Chamonix-Mont-Blanc"]],
    [1741,[45.94479,6.68222,"Passy"]],
    [1749,[46.03020,6.66934,"Arâches-la-Frasse"]],
    [2026,[46.08004,6.61926,"Saint-Sigismond"]],
    [2041,[46.16719,6.44470,"Viuz-en-Sallaz"]],
    [2136,[46.08083,6.71498,"Samoëns"]],
    [2183,[45.90271,6.88374,"Chamonix-Mont-Blanc"]],
    [2190,[45.82821,6.19548,"Duingt"]],
    [2390,[45.85558,6.24732,"Talloires-Montmin"]]
]);
function townFor(id,{lat,lon}){
    const fixed=towns.get(id);
    if(!fixed)return;
    const [y,x,town]=fixed;
    const radians=Math.PI/180;
    const north=(lat-y)*radians,east=(lon-x)*radians*Math.cos((lat+y)*radians/2);
    if(6371000*Math.hypot(north,east)<100)return town;
}

function ffvlLookup(registry){
    const sites=new Map();
    for(const s of registry){
        if(s?.station_type!=='OPENWINDMAP'||!/^\d+$/.test(s.external_device_id))continue;
        const id=Number(s.external_device_id);
        // A maintenance notice takes priority over a duplicate active entry.
        if(!sites.has(id)||![0,'0',false].includes(s.en_maintenance))sites.set(id,s);
    }
    return sites;
}

function location(row,site,area){
    const {latitude:lat,longitude:lon,success}=row.location||{};
    if(![lat,lon].every(Number.isFinite)||!contains(lon,lat,area))return;
    if(site&&![0,'0',false].includes(site.en_maintenance))return;
    const fixed=site&&[site.latitude,site.longitude].every(Number.isFinite)&&
        contains(site.longitude,site.latitude,area);
    const distance=fixed?Math.hypot((site.latitude-lat)*111200,(site.longitude-lon)*77250):Infinity;
    // A failed GPS fix is not a valid position. An independently registered
    // fixed site can stand in only for the same device within 100 metres.
    const fallback=success===false&&distance<=100;
    if(success!==true&&!fallback)return;
    const nearby=distance<=200;
    const label=clean(row.meta?.name);
    const registered=nearby?clean(site.nom):'';
    const height=label.match(/\b(\d{3,4})\s*m$/i);
    const short=height?label.slice(0,height.index).trim():label;
    const generic=/^(?:pioupiou|windbird|openwindmap)\s+\d+$/i.test(short);
    const name=(generic&&registered)||short||registered||'OpenWindMap '+row.id;
    // The live API has no altitude. Avoid giving an altitude to a moved
    // station or one whose title disagrees with the registry.
    const alt=nearby&&valid(site.altitude,4900)&&site.altitude>0&&
        (!height||Number(height[1])===site.altitude)?site.altitude:null;
    return fallback?{lat:site.latitude,lon:site.longitude,alt,name,positionSource:'FFVL'}:{lat,lon,alt,name};
}

export function windStations(payload,registry,area,now){
    if(!Array.isArray(payload?.data)||!Array.isArray(registry))throw Error('Catalogue des balises indisponible');
    const sites=ffvlLookup(registry),latest=new Map();
    for(const row of payload.data){
        if(!Number.isSafeInteger(row?.id)||row.id<=0)continue;
        const m=row.measurements,date=m?.date;
        if(typeof date!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(date))continue;
        const time=Date.parse(date);
        if(!Number.isFinite(time)||time>now+60000||now-time>=90*60000||
            new Date(time).toISOString().slice(0,10)!==date.slice(0,10))continue;
        const id='owm-'+row.id;
        if(latest.get(id)?.time>=time)continue;
        const position=location(row,sites.get(row.id),area);
        if(!position||row.status?.state!=='on')continue;
        // Native km/h over the last four minutes, direction in degrees.
        // Keep quarter-km/h resolution and distinguish calm from missing.
        if(!valid(m.wind_speed_avg,350))continue;
        const values={wind:m.wind_speed_avg};
        if(valid(m.wind_speed_max,400)&&m.wind_speed_max>=values.wind)values.gust=m.wind_speed_max;
        if(valid(m.wind_heading,360)&&values.wind>0)values.dir=m.wind_heading;
        const town=townFor(row.id,position);
        latest.set(id,{id,...position,...(town?{town}:{}),time,source:'OpenWindMap',values});
    }
    return [...latest.values()];
}

// Called only by the shared live-feeds collector, once for all phones.
// Only the filtered departmental measurements enter the server cache.
async function measurements(fetcher){
    const res=await fetcher(endpoint,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(6000)});
    if(!res.ok){
        await res.body?.cancel();
        throw Object.assign(Error('OpenWindMap indisponible'),{status:res.status});
    }
    return res.json();
}
export async function openWindMap(area,registry,fetcher=fetch,now=Date.now){
    const [payload,sites]=await Promise.all([measurements(fetcher),registry]);
    return windStations(payload,sites,area,now());
}
