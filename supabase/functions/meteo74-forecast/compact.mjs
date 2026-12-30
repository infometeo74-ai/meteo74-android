// Adapted from MET Norway Locationforecast 2.0, https://api.met.no/
// CC BY 4.0, https://creativecommons.org/licenses/by/4.0/
// Each water total belongs to the interval BEGINNING at the timestamp.
const finite = Number.isFinite;
const bounded = (x,lo,hi) => finite(x) && x>=lo && x<=hi;
export const key = p => [p.lat,p.lon,p.z].join(',');
export function url({lat,lon,z}){
    return 'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat='+lat.toFixed(4)+'&lon='+lon.toFixed(4)+'&altitude='+z;
}
export function unpack(raw,site,now){
    const {meta,timeseries}=raw?.properties??{};
    const u=meta?.units, coords=raw?.geometry?.coordinates;
    if(!Array.isArray(coords)||!coords.slice(0,3).every(finite)||coords.length!==3||
       Math.abs(coords[0]-site.lon)>.00055||Math.abs(coords[1]-site.lat)>.00055||coords[2]!==site.z||
       u?.air_temperature!=='celsius'||u.precipitation_amount!=='mm'||u.wind_speed!=='m/s'||
       u.relative_humidity!=='%'||!Array.isArray(timeseries)||timeseries.length>300)return null;
    const updated=Date.parse(meta.updated_at);
    if(!bounded(updated,now-86400000,now+300000))return null;
    const slots=[];
    let last=-Infinity,previous=null;
    for(const entry of timeseries){
        const t=Date.parse(entry?.time)/1000, d=entry?.data?.instant?.details;
        if(!finite(t)||t%3600||t<=last||t*1000>now+11*86400000)return null;
        last=t;
        if(!bounded(d?.air_temperature,-80,60)||!bounded(d.wind_speed,0,120)||
           !bounded(d.relative_humidity,0,100)){
            previous=null;
            continue;
        }
        // Never substitute a six-hour total for a missing hourly value.
        // Leave the previous slot terminal across gaps and at the end.
        const prev=slots.at(-1);
        if(previous&&prev){
            const hours=(t-prev[0])/3600;
            const mm=previous['next_'+hours+'_hours']?.details?.precipitation_amount;
            if((hours===1||hours===6)&&bounded(mm,0,400*hours)){
                prev[2]=mm;
                prev[5]=hours;
            }
        }
        slots.push([t,d.air_temperature,null,Math.round(d.wind_speed*360)/100,d.relative_humidity,null]);
        previous=entry.data;
    }
    if(!slots.some(([t,,, , ,h])=>h&&(t+h*3600)*1000>now))return null;
    return {...site,updated,slots};
}
