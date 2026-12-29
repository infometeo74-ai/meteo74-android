// Météo-France hourly air temperatures, Licence Ouverte 2.0.
// https://www.data.gouv.fr/datasets/donnees-dobservation-du-reseau-sol
// Fixed identifiers and locations checked in H_74_latest-2025-2026.csv.gz.
const sites=[
    {id:'74056405',name:'Aiguilles Rouges – Nivôse',lat:45.986333,lon:6.896833,alt:2365},
    {id:'74056421',name:'Couvercle – Nivôse',lat:45.909667,lon:6.958833,alt:2758}
];
const paris=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',weekday:'long',
    day:'numeric',month:'long',year:'numeric',hour:'2-digit',hourCycle:'h23'});
const clean=s=>s?.replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim();

function observation(html,site,now){
    // Verify the station independently of the requested URL. A redirect,
    // another station or a page with only daily statistics is not a reading.
    const scripts=html.matchAll(/<script\b[^>]*\btype="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi);
    const page=Array.from(scripts,m=>JSON.parse(m[1])).find(p=>p?.about?.identifier===site.id);
    const geo=page?.about?.geo;
    if(geo?.latitude!==site.lat||geo.longitude!==site.lon||geo.elevation!==site.alt)return;
    const table=html.match(/<table\b[^>]*\bid="table-main"[^>]*>([\s\S]*?)<\/table>/i)?.[1];
    if(!table||!html.includes('Données via Météo-France'))return;

    // Local date in the caption, local hour in the first hourly row.
    // The explicit offset in the metadata must agree with both in Paris.
    const stamp=page.dateModified;
    if(!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):00:00\+0[12]:00$/.test(stamp))return;
    const time=Date.parse(stamp);
    if(!(now>=time&&now-time<90*60000))return;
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
    const cells=[...rows[0].matchAll(/<td\b[^>]*\bdata-field="t"[^>]*>([\s\S]*?)<\/td>/gi)];
    if(cells.length!==1)return;
    const value=clean(cells[0][1]).match(/^([+-]?\d{1,2}(?:[.,]\d)?)\s*°C$/);
    if(!value)return;
    const temp=Number(value[1].replace(',','.'));
    if(Math.abs(temp)>55)return;
    return {...site,id:'mf-'+site.id,source:'Météo-France · Nivôse via Météo NPDC',time,values:{temp}};
}

export async function nivose(now,fetcher=fetch){
    const stations=await Promise.allSettled(sites.map(async site=>{
        const url='https://www.meteo-npdc.fr/observations-meteo/'+site.id;
        const response=await fetcher(url,{signal:AbortSignal.timeout(6000),redirect:'error'});
        if(!response.ok||Number(response.headers?.get('content-length'))>600000){
            await response.body?.cancel();
            return;
        }
        const html=await response.text();
        if(html.length<=600000)return observation(html,site,now);
    }));
    return stations.flatMap(r=>r.status==='fulfilled'&&r.value?[r.value]:[]);
}
