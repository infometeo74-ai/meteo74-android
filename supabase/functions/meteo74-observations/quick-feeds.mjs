import {aviation, sensors, recent} from './normalize.mjs';

const minute=60000;
const sensorBox='https://data.sensor.community/airrohr/v1/filter/box=45.1,5,47,7.73';
const sensorCache='https://data.sensor.community/static/v2/data.json';
const metarBox='https://aviationweather.gov/api/data/metar?format=json&bbox=45.10,5.00,47.00,7.73&hours=2';
const metarCache='https://aviationweather.gov/data/cache/metars.cache.csv.gz';

async function read(url,timeout,fetcher){
    const res=await fetcher(url,{headers:{'User-Agent':'Meteo74/0.10.72 (Haute-Savoie observations)'},signal:AbortSignal.timeout(timeout)});
    if(!res.ok){
        await res.body?.cancel();
        throw Object.assign(Error('Relevés indisponibles'),{status:res.status});
    }
    return res;
}
function requireRows(rows){
    if(!rows.length)throw Error('Aucun relevé récent');
    return rows;
}
async function firstOrCache(url,parse,backup,fetcher){
    try{return requireRows(parse(await (await read(url,4000,fetcher)).json()));}
    catch(e){
        if([401,403,429].includes(e.status))throw e;
        return requireRows(await backup());
    }
}

export function outdoorSensors(area,fetcher=fetch,now=Date.now,prior){
    function parse(rows){
        // The static mirror covers the whole world. Only process the local box.
        return sensors(rows.filter(({location:p})=>{
            // An indoor, relocated or rejected sensor is not an omitted report.
            if(prior?.size&&p?.id!=null)prior.delete('sc-'+p.id);
            return p&&p.latitude>=45.1&&p.latitude<=47&&p.longitude>=5&&p.longitude<=7.73&&
                p.id!=null&&p.indoor!=null;
        }),area,now());
    }
    return firstOrCache(sensorBox,parse,async()=>{
        const response=await read(sensorCache,8500,fetcher);
        return parse(await response.json());
    },fetcher);
}

// NOAA publishes a separate, once-a-minute bulk file. Select stations by
// coordinates, not by airport name. Keep the report time, not the file time.
export function metarRows(csv){
    const [head,...lines]=csv.trim().split(/\r?\n/),cols=head.split(',');
    const fields=['station_id','observation_time','latitude','longitude','temp_c','wind_dir_degrees',
        'wind_speed_kt','wind_gust_kt','altim_in_hg','elevation_m'];
    if(cols[0]!=='raw_text'||fields.some(k=>!cols.includes(k)))throw Error('Format METAR inconnu');
    const reports=[];
    for(const line of lines){
        // Raw METAR is quoted and may contain a comma or an escaped quote.
        const first=/^(?:"(?:[^"]|"")*"|[^,]*),/.exec(line);
        if(!first)continue;
        const cells=line.slice(first[0].length).split(',');
        if(cells.length!==cols.length-1)continue;
        const get=k=>cells[cols.indexOf(k)-1].trim();
        const lat=+get('latitude'),lon=+get('longitude');
        if(!(lat>=45.1&&lat<=47&&lon>=5&&lon<=7.73))continue;
        const icaoId=get('station_id'),stamp=get('observation_time');
        if(!/^[A-Z0-9]{4}$/.test(icaoId)||!stamp.endsWith('Z'))continue;
        const altim=Number(get('altim_in_hg'))*33.8638867;
        reports.push({icaoId,lat,lon,obsTime:Date.parse(stamp)/1000,elev:get('elevation_m'),
            temp:get('temp_c'),wspd:get('wind_speed_kt'),wgst:get('wind_gust_kt'),wdir:get('wind_dir_degrees'),altim});
    }
    return reports;
}
export function airports(area,fetcher=fetch,now=Date.now){
    const parse=records=>aviation(records,area,now());
    return firstOrCache(metarBox,parse,async()=>{
        const res=await read(metarCache,6500,fetcher);
        const bytes=new Uint8Array(await res.arrayBuffer());
        const text=bytes[0]===31&&bytes[1]===139?
            await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text():
            new TextDecoder().decode(bytes);
        return parse(metarRows(text));
    },fetcher);
}

// A feed can omit a site for one or two refreshes even on HTTP 200.
// Bound retention both by time since the last complete report and by
// observation age. Keep this deadline across retries and cache round trips.
const retention=new Map([['FFVL',30],['CREA Mont-Blanc',75],['Sensor.Community',15]]);
function fallback(name,old,at){
    const minutes=retention.get(name),prior=new Map();
    if(!minutes||!Number.isFinite(old?.next))return prior;
    for(const s of old.stations||[]){
        if(!s.id||!recent(s.time,at))continue;
        const until=Math.min(s.time+minutes*minute,s.heldUntil??old.next+6*minute);
        if(at<until)prior.set(s.id,{...s,heldUntil:until});
    }
    return prior;
}

// One small regional snapshot across workers. On a partial retry, only
// contact networks whose own next check is due. Store no worldwide data.
export async function collectFeeds(feeds,previous,at){
    const pairs=await Promise.all(feeds.map(async([name,load])=>{
        const old=previous?.feeds?.[name];
        if(old?.next>at&&old.next<=at+10*minute)return [name,old];
        const prior=fallback(name,old,at);
        try{
            // Loaders can veto individual fallbacks, e.g. a maintenance flag.
            const rows=await load(prior);
            for(const s of rows)prior.delete(s.id);
            const stations=requireRows(rows.filter(s=>recent(s.time,at)));
            stations.push(...prior.values());
            return [name,{stations,next:at+3*minute}];
        }catch(error){
            const denied=error?.status===401||error?.status===403;
            const stations=denied?[]:retention.has(name)?[...prior.values()]:(old?.stations||[]).filter(s=>recent(s.time,at));
            // Leave a full minute after a failed OpenWindMap request,
            // including the time spent loading the station catalogue.
            const delay=denied||error?.status===429?10:name==='OpenWindMap'?2:1;
            return [name,{stations,missing:true,next:at+delay*minute}];
        }
    }));
    return {checkedAt:at,feeds:Object.fromEntries(pairs)};
}
export function readFeeds(feeds,payload,now){
    const stations=[],missing=[];
    for(const [name] of feeds){
        const row=payload?.feeds?.[name];
        const rows=(row?.stations||[]).filter(s=>recent(s.time,now)&&(s.heldUntil==null||s.heldUntil>now));
        if(!rows.length||row.missing||now>row.next+minute)missing.push(name);
        for(const {heldUntil,...s} of rows)stations.push(s);
    }
    return {stations,missing};
}
