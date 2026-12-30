import {contains,creaSites as localSites,creaReadings as localReadings} from './normalize.mjs';
import {borderDistance} from './border.mjs';

const numeric=v=>typeof v==='number'||typeof v==='string'&&v.trim()!==''?Number(v):NaN;
// Keep the 74 catalogue and extend the same FROST request with nearby air
// thermometers. Soil, near-ground and internal probes never qualify.
export function creaSites(streams,area){
    const sites=localSites(streams,area);
    for(const s of streams){
        if(!/^[^:]+:temperature_200cm$/.test(s.name)||s.unitOfMeasurement?.symbol!=='degC')continue;
        const loc=s.Thing?.Locations?.[0],coords=loc?.location?.coordinates;
        const id=s['@iot.id'],stationId=s.Thing?.['@iot.id'];
        if(!Array.isArray(coords)||!loc.name||!Number.isSafeInteger(id)||!Number.isSafeInteger(stationId))continue;
        const [lon,lat,alt]=coords.map(numeric);
        if(![lon,lat,alt].every(Number.isFinite)||alt<0||alt>5000||contains(lon,lat,area))continue;
        const km=borderDistance(lon,lat,area.rings);
        if(km<=50)sites.push({id,stationId,name:loc.name,lon,lat,alt,outside:true,borderKm:Math.round(km*10)/10});
    }
    return sites;
}

export function creaReadings(sites,streams,area,start,end,prior){
    if(prior?.size){
        const known=new Map(sites.map(s=>['crea-'+s.stationId,s]));
        const present=new Set(streams.filter(s=>s.Observations?.length).map(s=>s['@iot.id']));
        for(const [id,old] of prior){
            const s=known.get(id);
            if(!s||present.has(s.id)||s.lat!==old.lat||s.lon!==old.lon||s.alt!==old.alt)prior.delete(id);
        }
    }
    const local=localReadings(sites.filter(s=>!s.outside),streams,area,start,end);
    const extra=new Map(sites.filter(s=>s.outside).map(s=>[s.id,s]));
    const latest=new Map();
    for(const stream of streams){
        const s=extra.get(stream['@iot.id']);
        if(!s)continue;
        for(const obs of stream.Observations||[]){
            const time=Date.parse(obs.phenomenonTime),temp=numeric(obs.result);
            if(!(time>=start&&time<=end&&temp>=-55&&temp<=55)||latest.get(s.stationId)?.time>=time)continue;
            latest.set(s.stationId,{id:'crea-'+s.stationId,name:s.name,lon:s.lon,lat:s.lat,alt:s.alt,
                outside:true,borderKm:s.borderKm,time,source:'CREA Mont-Blanc · Phénoclim',values:{temp:Math.round(temp*10)/10}});
        }
    }
    return local.concat([...latest.values()]);
}
