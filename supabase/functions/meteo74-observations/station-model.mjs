// One short series per fixed Météo-France site, shared across phones. Compare
// with the forecast at the station's own elevation and at its observation time.
// Sensor readings remain usable even when the modelling service is offline.
const step=900,variable='temperature_2m';
export async function stationForecasts(sites,previous,now,fetcher=fetch){
    const hour=Math.floor(now/3600000)*3600;
    if(previous?.start===hour-3600||previous?.start===hour-7200)return previous;
    const points=sites.filter(s=>!s.outside).slice(0,48);
    if(!points.length)return null;
    const start=hour-3600,end=hour+7200;
    const stamp=t=>new Date(t*1000).toISOString().slice(0,16);
    const params=new URLSearchParams({
        latitude:points.map(p=>p.Latitude).join(','),longitude:points.map(p=>p.Longitude).join(','),
        elevation:points.map(p=>p.Altitude).join(','),minutely_15:variable,
        timezone:'GMT',timeformat:'unixtime',start_minutely_15:stamp(start),end_minutely_15:stamp(end)
    });
    const res=await fetcher('https://api.open-meteo.com/v1/forecast?'+params,{signal:AbortSignal.timeout(8500)});
    if(!res.ok){await res.body?.cancel();throw Error('Modèle de comparaison indisponible');}
    const data=await res.json(),rows=Array.isArray(data)?data:[data],byId={};
    if(rows.length!==points.length)throw Error('Comparaison incomplète');
    rows.forEach((row,i)=>{
        const p=points[i],series=row?.minutely_15;
        if(![row?.latitude,row?.longitude,row?.elevation].every(Number.isFinite)||
           Math.abs(row.latitude-p.Latitude)>.08||Math.abs(row.longitude-p.Longitude)>.1||
           Math.abs(row.elevation-p.Altitude)>2||row.minutely_15_units?.[variable]!=='°C')return;
        if(series?.time?.length!==13||series?.[variable]?.length!==13||
            !series.time.every((t,index)=>t===start+index*step))return;
        byId['mf-'+p.Id_station]=series[variable];
    });
    return {start,byId};
}
export function attachModel(s,forecast){
    const series=forecast?.byId?.[s.id];
    const clean={...s};
    delete clean.modelTemp;
    if(!series||!Number.isFinite(s.values.temp))return clean;
    const pos=(s.time/1000-forecast.start)/step;
    const lo=Math.floor(pos),hi=Math.ceil(pos);
    if(!Number.isFinite(series[lo])||!Number.isFinite(series[hi]))return clean;
    const t=series[lo]+(pos-lo)*(series[hi]-series[lo]);
    if(Math.abs(t)<=55)clean.modelTemp=Math.round(t*10)/10;
    return clean;
}
