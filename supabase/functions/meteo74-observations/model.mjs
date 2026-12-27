const hour=3600000;
const layout={nx:12,ny:11,west:5.77,east:7.09,south:45.65,north:46.45};
const vars={temp:'temperature_2m',humidity:'relative_humidity_2m',rain:'precipitation',wind:'wind_speed_10m',gust:'wind_gusts_10m',pressure:'pressure_msl'};
// Additional terrain samples. The wire key "snowValleys" is retained for
// older clients. 132 + 54 + 34 samples still fit in five batches of 44.
const terrainLocations=[
 [46.133,6.267],[46.191,6.230],[46.142,6.303],[46.116,6.342],[46.078,6.404],
 [46.078,6.466],[46.062,6.504],[46.057,6.536],[46.063,6.580],[46.049,6.584],
 [46.023,6.604],[46.003,6.616],[45.982,6.621],[45.960,6.633],[45.936,6.632],
 [45.918,6.649],[45.910,6.699],[45.918,6.748],[45.895,6.802],[45.923,6.868],
 [45.941,6.886],[45.982,6.926],[46.003,6.948],[46.035,6.932],[45.873,6.720],
 [46.060,6.614],[46.079,6.680],[46.082,6.722],[46.086,6.351],[46.052,6.315],
 [45.904,6.127],[45.942,6.114],[45.868,6.148],[45.840,6.176],[45.783,6.224],
 [45.747,6.294],[45.760,6.407],[45.863,5.945],[45.901,6.328],[45.888,6.411],
 [46.372,6.478],[46.398,6.590],[46.305,6.320],[46.331,6.424],[46.196,6.570],
 [46.184,6.688],[46.276,6.720],[46.289,6.787],[46.269,6.839],[46.209,6.404],
 [46.057,5.828],[46.013,5.845],[46.071,5.954],[46.112,6.085],
 // High elevations and slopes with no nearby cell of comparable elevation.
 [45.8461,6.8559],[46.0259,6.8455],[45.8684,6.9408],[45.9399,6.9944],
 [45.8244,6.7997],[45.951,7.0369],[45.8453,6.8272],[45.9096,6.9817],
 [45.7941,6.7871],[45.9743,6.7909],[45.9671,6.5466],[45.9918,6.7034],
 [45.8107,6.6713],[46.0271,6.8887],[46.1346,6.7959],[45.8641,6.4525],
 [45.9698,6.3159],[45.7923,6.0983],[46.011,6.6735],[46.1521,6.7081],
 [46.0939,6.1343],[45.8476,6.2523],[46.2333,6.7466],[45.7916,6.7012],
 [45.8581,6.5822],[46.1674,6.5482],[45.9445,6.4616],[46.0651,6.8143],
 [46.033,6.4126],[46.3328,6.7261],[46.2911,6.6707],[45.7068,6.2333],
 [45.9962,6.5159],[45.8736,6.7681]
];
const format=t=>new Date(t).toISOString().slice(0,16);
export const modelCycle=now=>Math.floor(now/(3*hour))*3*hour;
// The SQL lease accepts increasing identifiers only. Retry an incomplete cycle
// once per ten-minute window without redownloading a complete three-hour model.
export const modelAttempt=now=>modelCycle(now)+405+Math.floor((now-modelCycle(now))/600000);
const cycleIndices=[48,49,50]; // The regional series starts 48 hours before the cycle.
const validSnow=(p,i)=>Number.isFinite(p.hourly.snow_depth[i])&&p.hourly.snow_depth[i]>=0;
const freshSchema=2,freshHours=24,lookback=freshHours-1;
// ICON on Open-Meteo uses 0.7 cm/mm. Recover only the *solid* water
// equivalent and vary density by hour (Crocus, Vionnet et al. 2012, Eq. 1,
// https://doi.org/10.5194/gmd-5-773-2012). Keep the original estimate
// whenever the local temperature or wind cannot be used.
function hourlyFresh(p){
    const h=p.hourly,u=p.hourly_units,cm=h.snowfall;
    if(u?.snowfall!=='cm'||!Array.isArray(cm)||cm.length!==h.time.length)return null;
    const valid=(key,unit)=>u[key]===unit&&Array.isArray(h[key])&&h[key].length===cm.length;
    const windScale=valid('wind_speed_10m','km/h')?1/3.6:valid('wind_speed_10m','m/s')?1:0;
    if(!windScale||!valid('temperature_2m','°C'))return cm;
    const water=valid('snowfall_water_equivalent','mm')?h.snowfall_water_equivalent:null;
    return cm.map((v,i)=>{
        const t=h.temperature_2m[i],wind=h.wind_speed_10m[i];
        if(!Number.isFinite(v)||v<=0||!Number.isFinite(t)||!Number.isFinite(wind)||wind<0)return v;
        // The API rounds water to 0.1 mm and snow to 0.01 cm.
        const mm=water?.[i];
        const solid=Number.isFinite(mm)&&mm>0&&Math.abs(.7*mm-v)<=.040001?mm:v/.7;
        const density=Math.max(50,109+6*t+26*Math.sqrt(wind*windScale));
        return 100*solid/density;
    });
}
// Open-Meteo timestamps end the preceding hour. Sum (T-24h,T] in UTC,
// independently of depth, melting and settling. Store only complete windows.
function freshTotals(p){
    const cm=hourlyFresh(p);
    if(!cm)return null;
    return Array.from({length:cm.length-lookback},(_,i)=>{
        let sum=0;
        for(let j=i;j<i+freshHours;j++){
            if(!Number.isFinite(cm[j])||cm[j]<0)return null;
            sum+=cm[j];
        }
        return Math.round(sum*100)/100;
    });
}
function freshFrame(sites,index,time,schema=1,valleys){
    const usable=index>=0&&time<=Date.now();
    const read=p=>usable&&Number.isFinite(p.fresh?.[index])?p.fresh[index]:null;
    const fresh={schema,hours:freshHours,values:sites.map(read)};
    if(valleys)fresh.valleys=valleys.map(p=>[p.lat,p.lon,p.z,read(p)]);
    return fresh;
}
// A local gap stays unknown. If an entire hour is missing, let the next
// lease retry only the affected grid without dropping the other layers.
const freshAvailable=(sites,first=0)=>[first,first+1,first+2].every(i=>
    sites.some(p=>Number.isFinite(p.fresh?.[i])));
export function completeModel(m,cycle){
    if(m?.airSchema!==1||m.freshSchema!==freshSchema||m?.cycle!==cycle||!m.snowSource||m.sites?.length!==layout.nx*layout.ny||m.valleys?.length!==terrainLocations.length)return false;
    const start=(cycle-m.start)/hour;
    return freshAvailable(m.sites,start-lookback)&&[start,start+1,start+2].every(i=>
        m.sites.every(s=>Number.isFinite(s.snow?.[i])&&s.v.every(v=>Number.isFinite(v[i])))&&
        m.valleys.every(p=>Number.isFinite(p.cm?.[i])));
}
// One shared extended mesh per cycle. Keep only the six time slots used by
// the live map, including the three slots available during a rollover.
const region={nx:18,ny:17,west:5,east:7.73,south:45.1,north:47};
// Free-air levels help where the smoothed model terrain misses high peaks.
// Retain each native grid height to reject pressure levels below ground.
export async function pressureLevels(cycle,json){
 const levels=[850,800,700,600,500],points=[];
 for(let y=0;y<5;y++)for(let x=0;x<5;x++)points.push([45.22+.41*y,5.15+.61*x]);
 const names=levels.flatMap(p=>['temperature_'+p+'hPa','geopotential_height_'+p+'hPa']);
 const query=new URLSearchParams({latitude:points.map(p=>p[0].toFixed(3)).join(','),longitude:points.map(p=>p[1].toFixed(3)).join(','),
    elevation:points.map(()=>'nan').join(','),models:'icon_eu',hourly:names.join(','),timezone:'GMT',
    start_hour:format(cycle),end_hour:format(cycle+5*hour)});
 const list=await json('https://api.open-meteo.com/v1/forecast?'+query);
 if(list.length!==points.length)throw Error('Profil régional incomplet');
 return list.map((p,j)=>{
  const h=p.hourly;
  if(!Number.isFinite(p.elevation)||Math.abs(p.latitude-points[j][0])>.15||Math.abs(p.longitude-points[j][1])>.15||
     p.utc_offset_seconds!==0||h.time.length!==6||h.time.some((v,i)=>v!==format(cycle+i*hour)))throw Error('Profil mal positionné');
  return h.time.map((_,i)=>[p.latitude,p.longitude,...levels.map(level=>{
   const t='temperature_'+level+'hPa',z='geopotential_height_'+level+'hPa';
   if(p.hourly_units[t]!=='°C'||p.hourly_units[z]!=='m'||!Number.isFinite(h[t]?.[i])||!Number.isFinite(h[z]?.[i])||h[z][i]<=p.elevation)return null;
   return [h[z][i],h[t][i]];
  }).filter(Boolean)]);
 });
}
// Single-request reserve for a failed multi-batch download.
const compact={...region,nx:7,ny:6};
async function regionalMesh(cycle,json,model,grid=region){
    const {nx,ny,west,east,south,north}=grid;
    const points=Array.from({length:nx*ny},(_,i)=>[
        south+Math.floor(i/nx)*(north-south)/(ny-1),west+(i%nx)*(east-west)/(nx-1)]);
    const names=[...Object.values(vars),'snow_depth'];
    const tasks=[];
    for(let n=0;n<points.length;n+=44){
        const part=points.slice(n,n+44);
        const q=new URLSearchParams({latitude:part.map(p=>p[0].toFixed(4)).join(','),
            longitude:part.map(p=>p[1].toFixed(4)).join(','),elevation:part.map(()=>'nan').join(','),
            models:model,cell_selection:'nearest',hourly:names.join(','),
            start_hour:format(cycle),end_hour:format(cycle+5*hour),timezone:'GMT',wind_speed_unit:'kmh'});
        async function read(offset,includeWater=true){
            const params=new URLSearchParams(q);
            if(offset){
                params.set('start_hour',format(cycle-offset*hour));
                params.set('hourly',[...names,'snowfall',...(includeWater?['snowfall_water_equivalent']:[])].join(','));
            }
            const data=await json('https://api.open-meteo.com/v1/forecast?'+params);
            if(data.length!==part.length)throw Error('Grille régionale incomplète');
            return data.map((p,i)=>{
                const h=p.hourly;
                if(![p.elevation,p.latitude,p.longitude].every(Number.isFinite)||Math.abs(p.latitude-part[i][0])>.08||
                    Math.abs(p.longitude-part[i][1])>.11||p.utc_offset_seconds!==0||
                    h.time.length!==offset+6||h.time.some((v,j)=>v!==format(cycle+(j-offset)*hour)))throw Error('Maille régionale invalide');
                const v=names.map(key=>{
                    const unit=p.hourly_units?.[key];
                    if(h[key]?.length!==offset+6||(key==='snow_depth'&&unit!=='m')||
                       (key==='temperature_2m'&&unit!=='°C'))return Array(6).fill(null);
                    return h[key].slice(offset).map(x=>Number.isFinite(x)&&(key!=='snow_depth'||x>=0)?x:null);
                });
                return {z:p.elevation,v,fresh:offset?freshTotals(p):null};
            });
        }
        // The previous snowfall-only API and the live grid are fallbacks.
        tasks.push(()=>read(lookback).catch(()=>read(lookback,false)).catch(()=>read(0)));
    }
    const chunks=[];
    for(let i=0;i<tasks.length;i+=4){
        chunks.push(...await Promise.all(tasks.slice(i,i+4).map(read=>read())));
    }
    return chunks.flat();
}
function regionalFrame(model,time){
    const i=(time-model.cycle)/hour,sites=model.mesh;
    if(!sites||i<0||i>5||!Number.isInteger(i))return null;
    const values={},elevation=sites.map(p=>p.z);
    Object.keys(vars).forEach((key,j)=>values[key]=sites.map(p=>p.v[j][i]));
    values.snow=sites.map(p=>{const m=p.v[6][i];return Number.isFinite(m)&&m>=0?Math.round(m*100):null;});
    return {...(sites.length===compact.nx*compact.ny?compact:region),partial:!!model.partialMesh,time,values,
        fresh:freshFrame(sites,i,time,model.meshFreshSchema??model.freshSchema),elevation,snowElevation:elevation,source:model.meshSource||'MétéoSuisse ICON-CH1'};
}
export async function loadModel(cycle,request,previous,extend=false) {
    // All models share the same service quota. A 429 must not fan out
    // into retries of other variables and models on the same origin.
    let limited,first;
    async function fetchBatch(url){
        try{return await request(url);}
        catch(error){if(error?.status===429)limited=error;throw error;}
    }
    async function json(url){
        // When the previous grid is still usable, let the first real batch
        // test availability before sending the rest of the parallel requests.
        if(previous?.end>=cycle){
            if(!first){
                const result=fetchBatch(url);
                first=result.then(()=>{},()=>{});
                return result;
            }
            await first;
        }
        if(limited)throw limited;
        return fetchBatch(url);
    }
    const pressure=extend?(previous?.cycle===cycle&&previous.pressure||pressureLevels(cycle,json).catch(()=>null)):null;
    // Keep a single model across the entire surrounding grid. An unavailable
    // Swiss batch must not truncate all seven layers at the department line.
    const mesh=extend?(async()=>{
        const oldSchema=previous?.meshFreshSchema??previous?.freshSchema??1;
        if(previous?.cycle===cycle&&oldSchema===freshSchema&&previous.mesh&&previous.meshSource&&!previous.carry&&!previous.partialMesh)
            return {mesh:previous.mesh,meshSource:previous.meshSource,meshFreshSchema:freshSchema,partialMesh:false};
        // Compare whole grids. Mixing native elevations between models would
        // introduce false temperature steps. A missing variable stays null.
        let best=null,score=0;
        function consider(mesh,meshSource,reserve=false,meshFreshSchema=freshSchema){
            let available=0;
            for(const p of mesh)for(const series of p.v)
                for(let h=0;h<3;h++)if(Number.isFinite(series[h]))available++;
            const quality=available/(mesh.length*7*3);
            if(quality>score){
                best={mesh,meshSource,meshFreshSchema,partialMesh:reserve||quality<1||meshFreshSchema!==freshSchema||!freshAvailable(mesh)};
                score=quality;
            }
        }
        if(previous?.cycle===cycle&&previous.mesh)
            consider(previous.mesh,previous.meshSource,previous.carry||previous.mesh.length!==region.nx*region.ny,oldSchema);
        for(const [id,source] of [['meteoswiss_icon_ch1','MétéoSuisse ICON-CH1'],['icon_d2','DWD ICON-D2']]){
            try{
                const mesh=await regionalMesh(cycle,json,id);
                const candidate=mesh.every(p=>p.v.every(v=>v.slice(0,3).every(Number.isFinite)));
                if(candidate){
                    const complete=freshAvailable(mesh);
                    if(!complete&&score===1&&best.mesh.length===mesh.length&&freshAvailable(best.mesh))return best;
                    return {mesh,meshSource:source,meshFreshSchema:freshSchema,partialMesh:!complete};
                }
                consider(mesh,source);
            }catch(e){console.warn("Grille régionale",id,String(e).slice(0,100));}
        }
        // The previous run covers three hours of the new cycle. Use only
        // samples valid at the exact requested hour and retry on the next lease.
        if(previous?.cycle===cycle-3*hour&&previous.mesh&&!previous.carry){
            const shift=series=>series.slice(3).concat([null,null,null]);
            const shifted=previous.mesh.map(p=>({z:p.z,v:p.v.map(shift),fresh:p.fresh?shift(p.fresh):null}));
            if(previous.mesh.length===region.nx*region.ny&&shifted.every(p=>p.v.every(series=>series.slice(0,3).every(Number.isFinite))))
                return {mesh:shifted,meshSource:previous.meshSource||'MétéoSuisse ICON-CH1',meshFreshSchema:oldSchema,carry:true,partialMesh:true};
            consider(shifted,previous.meshSource,true,oldSchema);
        }
        if(score<.99){
            try{consider(await regionalMesh(cycle,json,'icon_eu',compact),'DWD ICON-EU',true);}
            catch(e){console.warn('Grille de secours',String(e).slice(0,100));}
        }
        return best||{mesh:null};
    })():null;
    // A missing outer mesh alone must not trigger another download
    // of the 54-hour central weather and snow series.
    if(extend&&completeModel(previous,cycle)){
        return {...previous,carry:false,...await mesh,pressure:await pressure};
    }
    const start=cycle-48*hour,end=cycle+5*hour,count=layout.nx*layout.ny;
    const times=Array.from({length:(end-start)/hour+1},(_,j)=>format(start+j*hour));
    const coords=Array.from({length:count},(_,i)=>[
        layout.south+Math.floor(i/layout.nx)*(layout.north-layout.south)/(layout.ny-1),
        layout.west+(i%layout.nx)*(layout.east-layout.west)/(layout.nx-1)
    ]);
    async function series(endpoint,variables,locations=coords,model=''){
        const batches=[];
        for(let i=0;i<locations.length;i+=44){
            const batch=locations.slice(i,i+44);
            const params=new URLSearchParams({latitude:batch.map(a=>a[0].toFixed(4)).join(','),longitude:batch.map(a=>a[1].toFixed(4)).join(','),
                start_hour:format(start),end_hour:format(end),timezone:'GMT',hourly:variables.join(','),wind_speed_unit:'kmh'});
            if(model){
                params.set('models',model);params.set('cell_selection','nearest');
                params.set('elevation',batch.map(()=>'nan').join(','));
            }
            batches.push(json('https://api.open-meteo.com/v1/'+endpoint+'?'+params).then(body=>{
                if(!Array.isArray(body)||body.length!==batch.length)throw Error('Grille incomplète');
                return body.map((p,k)=>{
                    if(Math.abs(p.latitude-batch[k][0])>.08||Math.abs(p.longitude-batch[k][1])>.11||p.utc_offset_seconds!==0)throw Error('Coordonnées incohérentes');
                    if(p.hourly?.time?.length!==times.length||p.hourly.time.some((t,j)=>t!==times[j]))throw Error('Heures incomplètes');
                    // The native snow series can still provide the old cm
                    // values if the extra variables for density are absent.
                    const required=model?['snow_depth']:variables;
                    for(const v of required)if(p.hourly[v]?.length!==times.length)throw Error('Variable absente');
                    return p;
                });
            }));
        }
        return (await Promise.all(batches)).flat();
    }
    const reuse=previous?.schema===3&&previous.start===start&&previous.end===end&&previous.sites?.length===count&&
        previous.sites.every(s=>s.v.every(v=>cycleIndices.every(i=>Number.isFinite(v[i]))));
    const sites=reuse?previous.sites.map(s=>({...s})):(await series('meteofrance',Object.values(vars))).map(p=>({z:p.elevation,v:Object.values(vars).map(v=>p.hourly[v])}));
    let snowSource='',valleys=[],best=null,air=[];
    for(const [model,label] of [['meteoswiss_icon_ch1','MétéoSuisse ICON-CH1'],['icon_d2','DWD ICON-D2']]){
        try{
            const points=[...coords,...terrainLocations];
            // Same native cells for depth and fresh snow, with the original
            // request as fallback for models that reject the extra variable.
            const snow=await series('forecast',['snow_depth','temperature_2m','snowfall','snowfall_water_equivalent','wind_speed_10m'],points,model)
                .catch(()=>series('forecast',['snow_depth','temperature_2m','snowfall','wind_speed_10m'],points,model))
                .catch(()=>series('forecast',['snow_depth','temperature_2m','snowfall'],points,model))
                .catch(()=>series('forecast',['snow_depth','temperature_2m'],points,model))
                .catch(()=>series('forecast',['snow_depth'],points,model));
            if(!snow.every(p=>p.hourly_units.snow_depth==='m'&&Number.isFinite(p.elevation)))continue;
            // Prefer a complete grid. A single missing point must not discard all other measurements.
            const coverage=Math.min(...cycleIndices.map(i=>snow.filter(p=>validSnow(p,i)).length));
            if(coverage>0&&(!best||coverage>best.coverage))best={coverage,snow,label};
            if(coverage===snow.length)break;
        }catch(e){console.warn(label,String(e));}
    }
    if(best){
        const {snow,label}=best;
        air=snow.filter(p=>p.hourly_units.temperature_2m==='°C'&&Array.isArray(p.hourly.temperature_2m)&&p.hourly.temperature_2m.length===times.length)
            .map(p=>({lat:p.latitude,lon:p.longitude,z:p.elevation,t:p.hourly.temperature_2m}));
        const depths=p=>p.hourly.snow_depth.map(m=>Number.isFinite(m)&&m>=0?Math.round(m*100):null);
        sites.forEach((s,i)=>{s.sz=snow[i].elevation;s.snow=depths(snow[i]);s.fresh=freshTotals(snow[i]);});
        valleys=snow.slice(count).map(p=>({lat:p.latitude,lon:p.longitude,z:p.elevation,cm:depths(p),fresh:freshTotals(p)}));
        snowSource=label;
    }else if(reuse){air=previous.air||[];snowSource=previous.snowSource||'';valleys=previous.valleys||[];}
    // On a failed migration, keep the same-hour native cells together
    // (including their elevations) and retry on the next ten-minute lease.
    const regionResult=await mesh||{mesh:null};
    // The last run still covers these exact three hours. A missing native
    // snow grid during rollover must not erase the valid data, or advance
    // their timestamps. The original cycle keeps the next lease eligible.
    if(!best&&previous?.cycle===cycle-3*hour&&previous.end>=cycle+2*hour&&previous.snowSource&&
       previous.sites?.length===count&&previous.valleys?.length===terrainLocations.length&&
       freshAvailable(previous.sites,(cycle-previous.start)/hour-lookback)&&
       (!extend||previous.mesh?.length))return previous;
    if(reuse&&previous.freshSchema!==freshSchema&&freshAvailable(previous.sites,48-lookback)&&
       (!best||!freshAvailable(sites,48-lookback)))
        return {...previous,carry:false,...regionResult,pressure:await pressure};
    return {schema:3,...regionResult,pressure:await pressure,airSchema:1,freshSchema,air,cycle,start,end,sites,snowSource,valleys};

}
export function modelFrame(model,time) {
    const index=(time-model.start)/hour;
    if(!Number.isInteger(index)||index<0||time>model.end||model.sites.length!==layout.nx*layout.ny)throw Error('Heure hors grille');
    const values={};
    for(const [i,key] of Object.keys(vars).entries())values[key]=model.sites.map(s=>s.v[i][index]);
    values.snow=model.sites.map(s=>s.snow?.[index]??null);
    const airPoints=(model.air||[]).filter(p=>Number.isFinite(p.t[index])&&Math.abs(p.t[index])<=55)
        .map(p=>[p.lat,p.lon,p.z,p.t[index]]);
    const levels=(model.pressure||[]).map(p=>p[(time-model.cycle)/hour]).filter(p=>p?.length>=4);
    const region=regionalFrame(model,time);
    const fresh=freshFrame(model.sites,index-lookback,time,model.freshSchema,model.valleys||[]);
    return {mode:'field',levels,region,fresh,airPoints,airSource:airPoints.length?model.snowSource:'',time,cycle:model.cycle,...layout,snowElevation:model.sites.map(s=>s.sz??null),elevation:model.sites.map(s=>s.z),values,source:'Météo-France via Open-Meteo',snowSource:model.snowSource||'',snowValleys:(model.valleys||[]).map(p=>[p.lat,p.lon,p.z,p.cm[index]])};
}
