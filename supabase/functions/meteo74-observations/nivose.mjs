// Météo-France hourly ground observations, Licence Ouverte 2.0.
// https://www.data.gouv.fr/datasets/donnees-dobservation-du-reseau-sol
// Fixed identifiers and locations checked in H_74_latest-2025-2026.csv.gz.
const sites=[
    {id:'74056405',name:'Aiguilles Rouges – Nivôse',lat:45.986333,lon:6.896833,alt:2365},
    {id:'74056421',name:'Couvercle – Nivôse',lat:45.909667,lon:6.958833,alt:2758}
];
const paris=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',weekday:'long',
    day:'numeric',month:'long',year:'numeric',hour:'2-digit',hourCycle:'h23'});
const clean=s=>s?.replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim();

function observation(html,site,now,backup){
    // Verify the station independently of the requested URL. A redirect,
    // another station or a page with only daily statistics is not a reading.
    const scripts=html.matchAll(/<script\b[^>]*\btype="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi);
    const page=Array.from(scripts,m=>JSON.parse(m[1])).find(p=>p?.about?.identifier===site.id);
    const geo=page?.about?.geo;
    if(!geo||![geo.latitude,geo.longitude,geo.elevation].every(Number.isFinite)||geo.elevation!==site.alt)return;
    const distance=Math.hypot((geo.latitude-site.lat)*111200,(geo.longitude-site.lon)*77250);
    if(!(distance<=(backup?50:0)))return;
    const table=html.match(/<table\b[^>]*\bid="table-main"[^>]*>([\s\S]*?)<\/table>/i)?.[1];
    if(!table||!html.includes('Données via Météo-France'))return;

    // Local date in the caption, local hour in the first hourly row.
    // The explicit offset in the metadata must agree with both in Paris.
    const stamp=page.dateModified;
    if(!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):(?:[0-5]\d):00\+0[12]:00$/.test(stamp))return;
    // The metadata of a six-minute station may be newer than the hourly
    // table. Never attach that publication time to its one-hour total.
    const end=Date.parse(stamp),time=Math.floor(end/3600000)*3600000;
    if((backup?end%360000:end%3600000)!==0||!(now>=end&&now-time<90*60000))return;
    // Date.parse can normalise 30 February. In autumn a local 02:00
    // can denote two rows even if the table only shows one of them.
    if(new Date(stamp.slice(0,10)+'T00:00:00Z').toISOString().slice(0,10)!==stamp.slice(0,10))return;
    if([time-3600000,time+3600000].some(other=>paris.format(other)===paris.format(time)))return;
    const {weekday,day,month,year,hour}=Object.fromEntries(paris.formatToParts(time).map(p=>[p.type,p.value]));
    const caption=clean(table.match(/<caption\b[^>]*>([\s\S]*?)<\/caption>/i)?.[1])?.toLowerCase();
    if(hour!==stamp.slice(11,13)||![day,day.padStart(2,'0')].some(d=>
        caption?.endsWith('pour le '+weekday+' '+d+' '+month+' '+year)))return;
    const rows=Array.from(table.matchAll(/<tr\b[^>]*\bdata-freq="1h"[^>]*>([\s\S]*?)<\/tr>/gi),m=>m[1]);
    const clocks=rows.map(row=>clean(row.match(/<th\b[^>]*\bscope="row"[^>]*>([\s\S]*?)<\/th>/i)?.[1]));
    if(clocks[0]!==hour+':00'||clocks.includes(clocks[0],1))return;
    const cell=field=>{
        const cells=[...rows[0].matchAll(/<td\b[^>]*\bdata-field="([^"]+)"[^>]*>([\s\S]*?)<\/td>/gi)]
            .filter(m=>m[1]===field);
        return cells.length===1?cells[0][2]:'';
    };
    const values={};
    function measure(key,html,pattern,min,max){
        const raw=clean(html)?.match(pattern)?.[1];
        if(!raw)return;
        const n=Number(raw.replace(',','.'));
        if(Number.isFinite(n)&&n>=min&&n<=max)values[key]=n;
    }
    measure('temp',cell('t'),/^([+-]?\d{1,2}(?:[.,]\d)?)\s*°C$/,-55,55);
    if(!Number.isFinite(values.temp))return;
    measure('humidity',cell('u'),/^(\d{1,3})\s*%$/,0,100);
    // ff contains the sustained speed before parentheses. An empty gust
    // is not calm. Do not infer a direction from a rotated page icon.
    measure('wind',cell('ff'),/^(\d{1,3}(?:[.,]\d)?)\s*km\/h(?:\s*\(|$)/,0,350);
    const hourly=[...cell('rr_per').matchAll(/<span\b[^>]*\bdata-per="1h"[^>]*>([\s\S]*?)<\/span>/gi)];
    if(hourly.length===1)measure('rain',hourly[0][1],/^(\d{1,3}(?:[.,]\d{1,2})?)\s*mm$/,0,400);
    const source=backup?'Météo-France · Relevé horaire via Météo NPDC':'Météo-France · Nivôse via Météo NPDC';
    return {...site,id:'mf-'+site.id,source,time,values};
}

export function nivose(now,fetcher=fetch){
    return reports(sites,now,fetcher,false);
}
async function reports(list,now,fetcher,backup){
    const stations=await Promise.allSettled(list.map(async site=>{
        const url='https://www.meteo-npdc.fr/observations-meteo/'+site.id;
        const response=await fetcher(url,{signal:AbortSignal.timeout(backup?4000:6000),redirect:'error'});
        if(!response.ok||Number(response.headers?.get('content-length'))>600000){
            await response.body?.cancel();
            return;
        }
        const html=await response.text();
        if(html.length<=600000)return observation(html,site,now,backup);
    }));
    return stations.flatMap(r=>r.status==='fulfilled'&&r.value?[r.value]:[]);
}

// A small, shared recovery queue for missing reports and hourly totals.
// Keep successful hourly values apart from the six-minute station cache.
// Never give an earlier accumulation the timestamp of a later thermometer.
export async function recoverHourly({sites,stations,gauges,previous,priorStations=[],now,leased,fetcher=fetch}){
    const active=new Map(stations.map(s=>[s.id,s]));
    const targets=new Set(gauges.filter(g=>!g.station.outside&&!Number.isFinite(g.station.values.rain)).map(g=>g.station.id));
    const local=sites.filter(s=>!s.outside&&/^74\d{6}$/.test(s.Id_station)&&String(s.Id_station)!=='74116004');
    const valid=new Map(local.map(s=>['mf-'+s.Id_station,s]));
    const saved=new Map(),attempted={};
    for(const s of previous?.reports||[]){
        const site=valid.get(s.id);
        if(site&&s.lat===site.Latitude&&s.lon===site.Longitude&&s.alt===site.Altitude&&
            s.time<=now&&now-s.time<3600000)saved.set(s.id,s);
    }
    for(const [id,t] of Object.entries(previous?.attempted||{}))
        if(valid.has(id)&&t<=now&&now-t<3600000)attempted[id]=t;
    const rain=new Map();
    for(const s of [...priorStations,...(previous?.rainReports||[])]){
        const site=valid.get(s.id);
        if(!site||!targets.has(s.id)||s.lat!==site.Latitude||s.lon!==site.Longitude||s.alt!==site.Altitude||
            !Number.isFinite(s.values?.rain)||s.values.rain<0||s.values.rain>400||
            !Number.isFinite(s.time)||s.time>now||now-s.time>=20*60000||rain.get(s.id)?.time>=s.time)continue;
        rain.set(s.id,{id:s.id,name:s.name,lat:s.lat,lon:s.lon,alt:s.alt,time:s.time,
            source:s.rainSource||s.source,values:{rain:s.values.rain}});
    }
    const hour=Math.floor(now/3600000)*3600000;
    const candidates=[...valid.keys()].filter(id=>(!Number.isFinite(active.get(id)?.values.temp)||
        (targets.has(id)&&now-hour<=40*60000&&!(rain.get(id)?.time>=hour)))&&
        !(saved.get(id)?.time>=hour)&&!(attempted[id]>now-15*60000));
    candidates.sort((a,b)=>Number(active.has(a))-Number(active.has(b))||(attempted[a]||0)-(attempted[b]||0)||a.localeCompare(b));
    if(leased){
        const ask=candidates.slice(0,4).map(id=>{
            attempted[id]=now;
            const s=valid.get(id);
            return {id:id.slice(3),name:s.Nom_usuel,lat:s.Latitude,lon:s.Longitude,alt:s.Altitude};
        });
        for(const row of await reports(ask,now,fetcher,true)){
            if(now-row.time<3600000)saved.set(row.id,row);
        }
    }
    for(const row of saved.values()){
        const current=active.get(row.id);
        if(!current){stations.push(row);continue;}
        if(!targets.has(row.id)||!Number.isFinite(row.values.rain)||now-row.time>40*60000)continue;
        if(current.time===row.time){
            current.values.rain=row.values.rain;
            current.rainSource=row.source;
            rain.delete(row.id);
        }else{
            if(!(rain.get(row.id)?.time>=row.time))rain.set(row.id,{...row,values:{rain:row.values.rain}});
        }
    }
    return {reports:[...saved.values()],attempted,rainReports:[...rain.values()]};
}

// Distinguish a missing local thermometer from a partial response for
// the whole Alpine area. An unknown catalogue cannot prove completeness.
export function missingLocal(catalogue,stations){
    if(!Array.isArray(catalogue)||!catalogue.some(s=>!s.outside))return null;
    const present=new Set(stations.filter(s=>Number.isFinite(s.values?.temp)).map(s=>s.id));
    const expected=catalogue.filter(s=>!s.outside&&/^74\d{6}$/.test(s.Id_station)&&String(s.Id_station)!=='74116004')
        .map(s=>({id:s.Id_station,name:s.Nom_usuel})).concat(sites);
    return expected.filter(s=>!present.has('mf-'+s.id)).map(s=>s.name);
}
