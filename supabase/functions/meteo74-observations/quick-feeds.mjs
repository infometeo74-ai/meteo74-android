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
        if(e.status===429||e.status===403)throw e;
        return requireRows(await backup());
    }
}

export function outdoorSensors(area,fetcher=fetch,now=Date.now){
    function parse(rows){
        // The static mirror covers the whole world. Only process the local box.
        return sensors(rows.filter(({location:p})=>p&&p.latitude>=45.1&&p.latitude<=47&&
            p.longitude>=5&&p.longitude<=7.73&&p.id!=null&&p.indoor!=null),area,now());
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

// One small regional snapshot across workers. On a partial retry, only
// contact networks whose own next check is due. Store no worldwide data.
export async function collectFeeds(feeds,previous,at){
    const pairs=await Promise.all(feeds.map(async([name,load])=>{
        const old=previous?.feeds?.[name];
        if(old?.next>at&&old.next<=at+10*minute)return [name,old];
        try{
            const stations=requireRows((await load()).filter(s=>recent(s.time,at)));
            return [name,{stations,next:at+3*minute}];
        }catch(error){
            const stations=(old?.stations||[]).filter(s=>recent(s.time,at));
            // Leave a full minute after a failed OpenWindMap request,
            // including the time spent loading the station catalogue.
            const delay=error?.status===429?10:name==='OpenWindMap'?2:1;
            return [name,{stations,missing:true,next:at+delay*minute}];
        }
    }));
    return {checkedAt:at,feeds:Object.fromEntries(pairs)};
}
export function readFeeds(feeds,payload,now){
    const stations=[],missing=[];
    for(const [name] of feeds){
        const row=payload?.feeds?.[name];
        const rows=(row?.stations||[]).filter(s=>recent(s.time,now));
        if(!rows.length||row.missing||now>row.next+minute)missing.push(name);
        stations.push(...rows);
    }
    return {stations,missing};
}
