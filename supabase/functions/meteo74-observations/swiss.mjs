import {contains, recent} from './normalize.mjs';
import {borderDistance} from './border.mjs';

// Source: MétéoSuisse, SwissMetNet, CC BY 4.0
// https://opendatadocs.meteoswiss.ch/a-data-groundbased/a1-automatic-weather-stations
const registry='https://data.geo.admin.ch/ch.meteoschweiz.ogd-smn/ogd-smn_meta_stations.csv';
const current='https://data.geo.admin.ch/ch.meteoschweiz.messwerte-aktuell/VQHA80.csv';
const limitKm=15;

function rows(text,required){
    const [header,...lines]=text.replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/);
    const names=header.split(';');
    if(!required.every(k=>names.includes(k)))throw Error('Colonnes SwissMetNet absentes');
    return lines.map(line=>line.split(';')).filter(cols=>cols.length===names.length)
        .map(cols=>Object.fromEntries(names.map((k,i)=>[k,cols[i].trim()])));
}
const decimal=s=>/^-?\d+(?:\.\d+)?$/.test(s)?Number(s):NaN;
function locations(text,area){
    const sites=new Map();
    const required=['station_abbr','station_name','station_coordinates_wgs84_lat','station_coordinates_wgs84_lon','station_height_masl'];
    for(const row of rows(text,required)){
        const code=row.station_abbr,name=row.station_name;
        const lat=decimal(row.station_coordinates_wgs84_lat),lon=decimal(row.station_coordinates_wgs84_lon);
        const alt=decimal(row.station_height_masl);
        if(!/^[A-Z]{3}$/.test(code)||!name||!(alt>=0&&alt<=5000))continue;
        if(!(lat>=45.5&&lat<=46.6&&lon>=5.5&&lon<=7.3))continue;
        const distance=borderDistance(lon,lat,area.rings);
        if(distance>limitKm)continue;
        sites.set(code,{id:'smn-'+code,name,lon,lat,alt,source:'MétéoSuisse · SwissMetNet',
            outside:!contains(lon,lat,area),borderKm:Math.round(distance*10)/10});
    }
    if(!sites.size)throw Error('Catalogue SwissMetNet incomplet');
    return sites;
}

// tre200s0 is the 2 m air temperature. Never substitute tower or dew-point
// readings. The ten-minute rainfall total cannot stand in for a rolling hour.
const fields=[
    ['tre200s0','temp',-55,55],['ure200s0','humidity',0,100],
    ['dkl010z0','dir',0,360],['fu3010z0','wind',0,350],['fu3010z1','gust',0,400],
    ['prestas0','stationPressure',450,1100],['pp0qffs0','pressure',850,1100],['pp0qnhs0','qnh',850,1100]
];
function readings(text,sites,now){
    const latest=new Map();
    for(const row of rows(text,['Station/Location','Date','tre200s0'])){
        const site=sites.get(row['Station/Location']),stamp=row.Date;
        if(!site||!/^\d{12}$/.test(stamp))continue;
        const iso=stamp.slice(0,4)+'-'+stamp.slice(4,6)+'-'+stamp.slice(6,8)+'T'+stamp.slice(8,10)+':'+stamp.slice(10)+'Z';
        const time=Date.parse(iso);
        if(!recent(time,now)||new Date(time).toISOString().slice(0,16)+'Z'!==iso||latest.get(site.id)?.time>=time)continue;
        const values={};
        for(const [column,key,min,max] of fields){
            const v=decimal(row[column]);
            if(v>=min&&v<=max)values[key]=Math.round(v*10)/10;
        }
        if(Object.keys(values).length)latest.set(site.id,{...site,time,values});
    }
    if(!latest.size)throw Error('Aucun relevé récent de MétéoSuisse');
    return [...latest.values()];
}

export async function swissStations(area,memo,{fetcher=fetch,now=Date.now}={}){
    async function read(url){
        const r=await fetcher(url,{signal:AbortSignal.timeout(8500),redirect:'error'});
        if(!r.ok){await r.body?.cancel();throw Error('SwissMetNet indisponible');}
        const bytes=await r.arrayBuffer();
        // The current registry uses Latin-1, the observations use ASCII.
        try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
        catch{return new TextDecoder('windows-1252').decode(bytes);}
    }
    const snapshot=await memo('smn-vqha80',8*60000,async()=>{
        const [sites,text]=await Promise.all([
            memo('smn-sites',86400000,async()=>locations(await read(registry),area)),
            read(current)
        ]);
        return readings(text,sites,now());
    });
    const time=now();
    return snapshot.filter(s=>recent(s.time,time));
}
