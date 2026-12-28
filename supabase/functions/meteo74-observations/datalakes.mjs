import {borderDistance} from './border.mjs';

// Air temperature, rounded to 0.1 °C and filtered using the producer's quality flags.
// UNIL and LéXPLORE via Datalakes/Eawag, data CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
// https://github.com/eawag-surface-waters-research/unil-meteo-soil-station
// https://github.com/LeXPLORE-Platform/Meteostation
const sites=[
    // https://wp.unil.ch/hydrology/unil-meteorological-station/
    {dataset:1437,id:'unil-1437',name:'Lausanne – Mouline',source:'UNIL · Datalakes/Eawag',
        lat:46.52538878,lon:6.57895419,alt:400,tempUse:'local'},
    // Floating platform. The site altitude is the mean lake level. Never
    // spread the temperature measured 5 m above the water onto nearby slopes.
    // https://lexplore.info/fr/une-breve-introduction/   https://www.cipel.org/le-leman/
    {dataset:459,id:'lexplore-459',name:'Pully – Lac Léman',source:'LéXPLORE · Datalakes/Eawag',
        lat:46.5002275,lon:6.6608353,alt:372,tempUse:'indicative'}
];

// The sensor and both masks must come from the same observation. Fetch a
// single daily file rather than querying three independently changing axes.
function latest(file,now){
    if(file?.format_version!==2||file.time_encoding!=='Unix seconds since 1970-01-01T00:00:00Z')return;
    const parameters=Object.entries(file.parameters||{});
    function column(name,unit){
        const matches=parameters.filter(([,p])=>p.netcdf_name===name);
        if(matches.length!==1||unit&&matches[0][1].unit!==unit)return;
        return file.data?.[matches[0][0]];
    }
    const times=column('time'),temps=column('AirTC','°C');
    const clock=column('time_qual'),quality=column('AirTC_qual');
    if(!Array.isArray(times)||![temps,clock,quality].every(a=>Array.isArray(a)&&a.length===times.length))return;
    const readings=new Map();
    for(let i=0;i<times.length;i++){
        if(!Number.isSafeInteger(times[i]))continue;
        const time=times[i]*1000,temp=temps[i];
        if(time>now||now-time>=30*60000)continue;
        if(clock[i]!==0||quality[i]!==0||!Number.isFinite(temp)||Math.abs(temp)>55||
            (readings.has(time)&&readings.get(time)!==temp))readings.set(time,null);
        else readings.set(time,temp);
    }
    let best;
    for(const [time,temp] of readings)if(temp!==null&&(!best||time>best.time))
        best={time,values:{temp:Math.round(temp*10)/10}};
    return best;
}

export async function datalakes(area,fetcher=fetch,now=Date.now){
    const signal=AbortSignal.timeout(16000);
    async function read(path){
        const response=await fetcher('https://api.datalakes-eawag.ch/'+path,{signal,redirect:'error'});
        if(!response.ok){await response.body?.cancel();throw Error('Datalakes indisponible');}
        return response.json();
    }
    const results=await Promise.allSettled(sites.map(async ({dataset,...site})=>{
        const km=borderDistance(site.lon,site.lat,area.rings);
        if(!(km<=50))return;
        const ref=await read('files/recent/'+dataset);
        if(ref?.datasets_id!==dataset||ref.filetype!=='json'||!Number.isSafeInteger(ref.id)||ref.id<=0)return;
        const file=await read('download/'+ref.id);
        if(file?.dataset?.id!==dataset||file.dataset.file_id!==ref.id)return;
        const row=latest(file,now());
        if(row)return {...site,...row,outside:true,borderKm:Math.round(km*10)/10};
    }));
    const stations=results.flatMap(r=>r.status==='fulfilled'&&r.value?[r.value]:[]);
    return {stations,partial:stations.length!==sites.length};
}
