import {contains,recent} from './normalize.mjs';

// https://www.infoclimat.fr/opendata/ requires a declared use and an API token.
// Configure only StatIC stations explicitly covered by that use, with the
// public attribution supplied by the station. Never harvest the web directory.
function registry(sites,nonCommercial,area){
    const rows=typeof sites==='string'?JSON.parse(sites):sites;
    const allowed=new Map();
    if(!Array.isArray(rows))throw Error('Liste StatIC invalide');
    for(const s of rows){
        if(typeof s?.id!=='string'||!/^(STATIC\d{4}|000[A-Z0-9]{2})$/.test(s.id))continue;
        if(![s.lat,s.lon,s.alt].every(Number.isFinite)||s.alt<0||s.alt>4900||!contains(s.lon,s.lat,area))continue;
        if(![s.author,s.name].every(v=>typeof v==='string'&&v.trim()&&!/[<>\x00-\x1f]/.test(v)))continue;
        if(!['Etalab','CC BY'].includes(s.license)&&!(s.license==='CC BY-NC'&&nonCommercial===true))continue;
        allowed.set(s.id,s);
    }
    return [...allowed.values()];
}

const isoDay=time=>new Date(time).toISOString().slice(0,10);
function latest(rows,site,now){
    if(!Array.isArray(rows))return null;
    let best=null;
    for(const row of rows){
        if((row?.id_station??row?.station_id)!==site.id)continue;
        const stamp=row.dh_utc;
        if(typeof stamp!=='string'||!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}Z?$/.test(stamp))continue;
        const time=Date.parse(stamp.replace(' ','T').replace(/Z?$/,'Z'));
        if(!recent(time,now)||isoDay(time)!==stamp.slice(0,10)||best&&time<=best.time)continue;
        const raw=row.temperature;
        if(typeof raw!=='number'&&!(typeof raw==='string'&&/^-?\d+(?:\.\d+)?$/.test(raw.trim())))continue;
        const temp=Number(raw);
        if(!Number.isFinite(temp)||temp< -55||temp>55)continue;
        const {id,name,lon,lat,alt,author,license}=site;
        best={id:'ic-'+id,name,lon,lat,alt,time,source:'Infoclimat · StatIC · '+author+' · '+license,
            values:{temp:Math.round(temp*10)/10}};
    }
    return best;
}

// Batch the selected sites in one request. The caller shares the response for
// 15 min across clients. Dates and dh_utc are UTC, including around midnight.
export async function sharedInfoclimat({token,sites,nonCommercial=false,area,signal,fetcher=fetch,now=Date.now}){
    if(!token?.trim()||!sites)return {stations:[],partial:false};
    try{
        const selected=registry(sites,nonCommercial,area);
        if(!selected.length)return {stations:[],partial:true};
        const url=new URL('https://www.infoclimat.fr/opendata/');
        const t=now();
        url.search=new URLSearchParams({method:'get',format:'json',start:isoDay(t-90*60000),end:isoDay(t),token:token.trim()}).toString();
        for(const site of selected)url.searchParams.append('stations[]',site.id);
        const response=await fetcher(url,{headers:{Accept:'application/json'},redirect:'error',signal});
        if(!response.ok){
            await response.body?.cancel();
            throw Error('API indisponible');
        }
        const {hourly}=await response.json();
        if(!hourly||typeof hourly!=='object')throw Error('Réponse StatIC invalide');
        const received=now();
        const stations=selected.map(site=>latest(hourly[site.id],site,received)).filter(Boolean);
        return {stations,partial:stations.length!==selected.length};
    }catch{
        // A transport error or a malformed response could echo the token.
        throw Error('Infoclimat indisponible');
    }
}
