import {contains, frenchLive, frenchLiveSites, recent} from './normalize.mjs';
import {borderDistance} from './border.mjs';

// Météo-France via LiveStation. The registry uses numeric IDs, including
// seven digits for Ain. Keep the eight-digit identifier used by observations.
const siteId=value=>/^\d{7,8}$/.test(String(value))?String(value).padStart(8,'0'):'';
const neighbor=id=>/^(01|39|73)\d{6}$/.test(id);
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
export function frenchRegionalSites(registry,area){
    if(!Array.isArray(registry?.stations))throw Error('Catalogue Météo-France absent');
    const stations=registry.stations.filter(validSite);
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
    const name=site.Nom_usuel.replaceAll('_',' ').trim().toLocaleLowerCase('fr')
        .replace(/(^|[ -])\p{L}/gu,x=>x.toUpperCase()).replace(/\bSapc$/,'SAPC');
    return {id:'mf-'+id,name,lon:site.Longitude,lat:site.Latitude,alt:site.Altitude,
        time,source:'Météo-France · LiveStation',outside:true,borderKm:Math.round(km*10)/10,
        values:{temp:Math.round(t*10)/10}};
}
