import {contains, frenchLive, frenchLiveSites, recent} from './normalize.mjs';
import {borderDistance} from './border.mjs';

// Météo-France via LiveStation. The registry uses numeric IDs, including
// seven digits for Ain. Keep the eight-digit identifier used by observations.
const siteId=value=>/^\d{7,8}$/.test(String(value))?String(value).padStart(8,'0'):'';
const neighbor=id=>/^(01|39|73|38|25)\d{6}$/.test(id);
function validSite(s){
    return s&&siteId(s.Id_station)&&typeof s.Nom_usuel==='string'&&s.Nom_usuel.trim()&&
        Number.isFinite(s.Longitude)&&Number.isFinite(s.Latitude)&&
        s.Longitude>=5&&s.Longitude<=7.73&&s.Latitude>=45.1&&s.Latitude<=47&&
        Number.isFinite(s.Altitude)&&s.Altitude>=0&&s.Altitude<=5000;
}
function distance(s,area){
    if(contains(s.Longitude,s.Latitude,area))return Infinity;
    return borderDistance(s.Longitude,s.Latitude,area.rings);
}
// LiveStation's registry includes closed sites and hourly networks. Only
// filter the six-minute request list. The hourly and snow feeds use their
// own catalogues. Never infer closure or frequency from an HTTP error.
// Météo-France, 2026-12-28: dateDebut/dateFin and active parametres in
// https://meteofrance.s3.sbg.io.cloud.ovh.net/data/synchro_ftp/BASE/METADONNEES_STATION/fiches.json
const closedSites={
    '74105002':['2009-03-18','2026-12-08'], // Douvaine SA
    '74135001':['2008-06-01','2026-12-08'], // Giez
    '74191003':['1995-10-01','2026-10-09']  // Le Pleney
};
// These specific sites have hourly observations, no six-minute series.
// Nivôse: https://www.ecrins-parcnational.fr/sites/ecrins-parcnational.com/files/article/19578/presentationedfisabellegouttevin.pdf#page=7
// INRAE: https://agroclim.inrae.fr/climatik/help/donnees/frequence-maj-donnees/
// Type 3 alone is inconclusive (e.g. 01384003 has six-minute rain).
const hourlySites={
    '74056405':['1983-01-25','AIGUILLES ROUGES-NIVOSE'],
    '74056421':['2023-05-24','COUVERCLE-NIVOSE'],
    '73139401':['2008-10-01','ALLANT-NIVOSE'],
    '73093001':['2011-09-27','GRANDE PAREI-NIVOSE'],
    '73071403':['1982-01-26','BELLECOTE-NIVOSE'],
    '73296406':['1996-11-07','LE CHEVRIL-NIVOSE'],
    '73040402':['1996-01-08','BONNEVAL-NIVOSE'],
    '38395403':['1982-01-26','ST HILAIRE-NIVOSE'],
    '74281001':['1935-09-01','THONON-INRAE'],
    '39130002':['2014-07-28','CHAUX-DES-PRES-INRAE']
};
function sixMinuteCandidate(site,now){
    const id=siteId(site.Id_station),closed=closedSites[id],hourly=hourlySites[id];
    // Reopened, reassigned or incomplete records must be probed again.
    if(closed&&site.Date_ouverture===closed[0]&&now>=Date.parse(closed[1]))return false;
    return !hourly||site.Date_ouverture!==hourly[0]||site.Nom_usuel!==hourly[1]||site.Pack!=='ETENDU';
}
export function frenchRegionalSites(registry,area,now=Date.now()){
    if(!Array.isArray(registry?.stations))throw Error('Catalogue Météo-France absent');
    const stations=registry.stations.filter(s=>validSite(s)&&sixMinuteCandidate(s,now));
    const local=frenchLiveSites({stations},area);
    // Serve the department first if the relay is slow. Sort extra stations
    // by distance to the boundary, rather than by their administrative ID.
    const extra=[];
    for(const s of stations){
        const id=siteId(s.Id_station);
        if(!neighbor(id))continue;
        const km=distance(s,area);
        if(km<=50)extra.push({...s,Id_station:id,borderKm:km,outside:true});
    }
    extra.sort((a,b)=>a.borderKm-b.borderKm);
    const unique=new Map();
    for(const s of [...local,...extra]){
        const id=siteId(s.Id_station);
        if(!unique.has(id))unique.set(id,s);
    }
    return [...unique.values()];
}
export function frenchRegionalLive(site,report,area,now){
    if(!validSite(site))return null;
    const id=siteId(site.Id_station),where=report?.location;
    if(siteId(where?.inseeId)!==id)return null;
    // Small rounding differences in the two published coordinates are normal.
    // Avoid joining a relocated station's temperature to an obsolete elevation.
    if(where.lat!==undefined||where.lon!==undefined){
        if(!Number.isFinite(where.lat)||!Number.isFinite(where.lon)||
            Math.hypot((where.lon-site.Longitude)*77.25,(where.lat-site.Latitude)*111.2)>.3)return null;
    }
    const stamp=report.timestamps?.validityTime;
    if(typeof stamp!=='string'||!/(?:Z|[+-]\d\d:\d\d)$/.test(stamp))return null;
    if(id.startsWith('74'))return frenchLive(site,report,area,now);
    if(!neighbor(id))return null;
    const time=Date.parse(stamp),t=report.temperature?.air;
    if(!recent(time,now)||report.temperature?.unit!=='°C'||!Number.isFinite(t)||Math.abs(t)>55)return null;
    const km=distance(site,area);
    if(!(km<=50))return null;
    return frenchLive({...site,Id_station:id},report,area,now,true);
}

// Météo-France via the Deutscher Wetterdienst international SYNOP feed.
// The WMO and national IDs identify the *same* instruments as LiveStation.
// Keep this crosswalk independent of that relay and reject relocated sites.
const synopUrl='https://opendata.dwd.de/weather/weather_reports/synoptic/international/';
const synopSites=[
    [7482,'01089001','Ambérieu',45.97650,5.32933,250],
    [7490,'74182001','Annecy–Meythet',45.92817,6.09400,455],
    [7491,'73329001','Chambéry-Aix',45.64133,5.87783,235],
    [7497,'73054001','Bourg-Saint-Maurice',45.61267,6.76333,865]
];
const uint24=(a,i)=>a[i]*65536+a[i+1]*256+a[i+2];
// Only parse uncompressed French land observations in BUFR edition 4,
// Table D sequence 3-07-096 (standard SYNOP). Its first 592 bits per
// station have fixed widths. The subsequent weather groups have variable
// repetition counts. Locate each header by WMO ID, then cross-check the
// national ID, time, coordinates, ground height and thermometer height.
// https://vocabulary-manager.eumetsat.int/vocabularies/BUFR/WMO/38/TABLE_D/307096
function synopReadings(data,area,time){
    const date=new Date(time),observed=new Map();
    for(let i=0;i+58<data.length;i++){
        if(data[i]!==66||data[i+1]!==85||data[i+2]!==70||data[i+3]!==82)continue; // BUFR
        const end=i+uint24(data,i+4);
        if(end>data.length||end<i+132||data[i+7]!==4||!data.subarray(end-4,end).every(b=>b===55))continue;
        const block=data.subarray(i,end);
        // Origin 85 = France, no optional section, no local code table.
        if(uint24(block,8)!==22||block[11]!==0||block[12]!==0||block[13]!==85||
           block[17]!==0||block[18]!==0||block[21]!==38||block[22]!==0||
           block[23]*256+block[24]!==date.getUTCFullYear()||block[25]!==date.getUTCMonth()+1||
           block[26]!==date.getUTCDate()||block[27]!==date.getUTCHours()||block[28]||block[29])continue;
        const section=30+uint24(block,30);
        if(section<39||section+82>block.length||!(block[34]||block[35])||block[36]!==128||block[37]!==0xc7||block[38]!==0x60||
           section+uint24(block,section)!==block.length-4)continue;
        const bits=Array.from(block.subarray(section+4,-4),v=>v.toString(2).padStart(8,'0')).join('');
        for(const [wmo,id,name,lat,lon,alt] of synopSites){
            const header=(7*1024+wmo%1000).toString(2).padStart(17,'0');
            for(let p=bits.indexOf(header);p>=0&&p+592<=bits.length;p=bits.indexOf(header,p+1)){
                const read=(offset,length)=>parseInt(bits.slice(p+offset,p+offset+length),2);
                if(read(297,10)!==614||read(307,30)!==Number(id)||read(179,12)!==date.getUTCFullYear()||
                   read(191,4)!==date.getUTCMonth()+1||read(195,6)!==date.getUTCDate()||
                   read(201,5)!==date.getUTCHours()||read(206,6)!==0)continue;
                if(Math.abs((read(212,25)-9000000)/1e5-lat)>.001||
                   Math.abs((read(237,26)-18000000)/1e5-lon)>.001||
                   Math.abs((read(263,17)-4000)/10-alt)>2)continue;
                // 007032 = height above ground in cm. 012101 = air
                // temperature in hundredths of kelvins. No soil/dew point.
                const height=read(548,16),temp=Math.round((read(576,16)-27315)/10)/10;
                if(height<125||height>200||Math.abs(temp)>55)continue;
                const station={id:'mf-'+id,name,lat,lon,alt,time,values:{temp},source:'Météo-France · SYNOP via DWD'};
                if(!contains(lon,lat,area)){
                    const km=borderDistance(lon,lat,area.rings);
                    if(!(km<=50))continue;
                    station.outside=true;
                    station.borderKm=Math.round(km*10)/10;
                }
                if(observed.has(id)&&observed.get(id)?.values.temp!==temp)observed.set(id,null);
                else observed.set(id,station);
            }
        }
        i=end-1;
    }
    return [...observed.values()].filter(Boolean);
}

// One directory and one bulletin for the whole region, shared by phones.
// The first five-minute bulletin of each UTC hour arrives by about HH:10.
export async function frenchSynop(area,now,fetcher=fetch){
    const time=Math.floor((now-600000)/3600000)*3600000;
    const signal=AbortSignal.timeout(16000);
    async function read(file,limit){
        const r=await fetcher(synopUrl+file,{signal,redirect:'error'});
        if(!r.ok||Number(r.headers?.get('content-length'))>limit){
            await r.body?.cancel();
            throw Error('Bulletin SYNOP indisponible');
        }
        const bytes=new Uint8Array(await r.arrayBuffer());
        if(bytes.length>limit)throw Error('Bulletin SYNOP trop volumineux');
        return bytes;
    }
    try{
        const hour=new Date(time).toISOString().slice(0,13).replace(/[-T]/g,'');
        const listing=new TextDecoder().decode(await read('',300000));
        const files=listing.matchAll(/href="(Z__C_EDZW_(\d{10})0[0-4]\d{2}_bda01(?:%2C|,)synop_bufr_999999_999999__MW_\d+\.bin)"/gi);
        for(const [,file,stamp] of files){
            if(stamp===hour)return synopReadings(await read(file,1500000),area,time);
        }
    }catch{/* The six-minute observations are independent of this backup. */}
    return [];
}
