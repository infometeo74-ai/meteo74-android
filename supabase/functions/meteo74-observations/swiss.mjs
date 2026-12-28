import {contains, recent} from './normalize.mjs';
import {borderDistance} from './border.mjs';

// Source: MétéoSuisse, SwissMetNet, CC BY 4.0
// https://opendatadocs.meteoswiss.ch/a-data-groundbased/a1-automatic-weather-stations
const registry='https://data.geo.admin.ch/ch.meteoschweiz.ogd-smn/ogd-smn_meta_stations.csv';
const current='https://data.geo.admin.ch/ch.meteoschweiz.messwerte-aktuell/VQHA80.csv';
const limitKm=50;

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
        if(!(lat>=45.1&&lat<=47&&lon>=5&&lon<=7.73))continue;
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

export async function swissStations(area,memo,{fetcher=fetch,now=Date.now,hourlyRain=false,snow}={}){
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
    const sites=snapshot.filter(s=>recent(s.time,time)).map(s=>({...s,values:{...s.values}}));
    if(hourlyRain)await appendIntervals(sites,read,snow);
    return sites;
}

// rre150z0 contains one ten-minute total in mm. Match the exact end time
// of VQHA80 and require six separate contiguous measurements, including zero.
export function swissHour(csv,code,time){
    const data=new Map();
    for(const row of rows(csv,['station_abbr','reference_timestamp','rre150z0'])){
        if(row.station_abbr!==code)continue;
        const parts=/^(\d\d)\.(\d\d)\.(\d{4}) (\d\d):(\d\d)$/.exec(row.reference_timestamp);
        if(!parts)continue;
        const t=Date.parse(parts[3]+'-'+parts[2]+'-'+parts[1]+'T'+parts[4]+':'+parts[5]+'Z');
        const i=(time-t)/600000;
        if(!Number.isInteger(i)||i<0||i>5)continue;
        const mm=decimal(row.rre150z0);
        if(!(mm>=0&&mm<=100)||data.has(i)&&data.get(i)!==mm)return null;
        data.set(i,mm);
    }
    const total=[...data.values()].reduce((a,b)=>a+b,0);
    return data.size===6&&total<=400?Math.round(total*10)/10:null;
}
// MeteoSwiss htoauts0 is instantaneous total depth (cm), not fresh snow.
// The automatic channel is not manually validated. Require four distinct
// consecutive samples, a stable signal and no ambiguity around zero.
export function swissDepth(csv,code,time){
    if(!Number.isFinite(time)||time%600000!==0)return null;
    const samples=new Map();
    for(const row of rows(csv,['station_abbr','reference_timestamp'])){
        if(row.station_abbr!==code)continue;
        const parts=/^(\d\d)\.(\d\d)\.(\d{4}) (\d\d):(\d\d)$/.exec(row.reference_timestamp);
        if(!parts)continue;
        const stamp=parts[3]+'-'+parts[2]+'-'+parts[1]+'T'+parts[4]+':'+parts[5]+':00Z';
        const t=Date.parse(stamp),i=(time-t)/600000;
        if(!Number.isInteger(i)||i<0||i>3||new Date(t).toISOString().slice(0,16)!==stamp.slice(0,16))continue;
        const cm=decimal(row.htoauts0);
        if(!Number.isInteger(cm)||cm<0||cm>1000||cm===1||samples.has(i)&&samples.get(i)!==cm)return null;
        samples.set(i,cm);
    }
    if(samples.size!==4)return null;
    const low=Math.min(...samples.values()),high=Math.max(...samples.values());
    if(high-low>2||low===0&&high!==0)return null;
    return samples.get(0);
}
// Only supplement missing sites, never displace a co-located manual plot.
// The regional cache may be considerably older than the last ten-minute CSV.
export function supplementSnow(stations,automatic,now){
    const out=stations.slice();
    for(const s of automatic){
        if(!s.indicative||![s.lat,s.lon,s.alt,s.time,s.values?.snow].every(Number.isFinite)||
           s.time>now||now-s.time>=45*60000||s.alt<0||s.alt>5000||s.values.snow<0||s.values.snow>1000)continue;
        if(out.some(p=>p.id===s.id||Math.abs(p.alt-s.alt)<35&&Math.hypot((s.lat-p.lat)*111.2,(s.lon-p.lon)*77.25)<.2))continue;
        out.push(s);
    }
    return out;
}
async function appendIntervals(sites,read,snow){
    let pos=0;
    const deadline=Date.now()+10000;
    async function worker(){
        while(pos<sites.length&&Date.now()<deadline){
            const site=sites[pos++],code=site.id.slice(4),key=code.toLowerCase();
            try{
                const csv=await read('https://data.geo.admin.ch/ch.meteoschweiz.ogd-smn/'+key+'/ogd-smn_'+key+'_t_now.csv');
                if(snow){
                    const cm=swissDepth(csv,code,site.time);
                    if(cm!==null)snow.push({...site,source:'MétéoSuisse · neige automatique indicative',indicative:true,values:{snow:cm}});
                }
                const mm=swissHour(csv,code,site.time);
                if(mm!==null)site.values.rain=mm;
            }catch{/* Leave the hour absent without losing the weather station. */}
        }
    }
    await Promise.all(Array.from({length:5},worker));
}
