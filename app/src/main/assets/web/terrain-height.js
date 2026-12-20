/* Point heights in the Alps. Grid spacing indicates horizontal sampling only. */
(function(root,factory){
    const api=factory();
    if(typeof module==='object'&&module.exports)module.exports=api;
    else root.TerrainHeight=api;
})(globalThis,function(){
'use strict';
const IGN='https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json';
const SWISS='https://api3.geo.admin.ch/rest/services/height';
const LV95='+proj=somerc +lat_0=46.95240555555556 +lon_0=7.439583333333333 +k_0=1 +x_0=2600000 +y_0=1200000 +ellps=bessel +towgs84=674.374,15.056,405.346,0,0,0,0 +units=m +no_defs';
const degrees=180/Math.PI;
const valid=z=>Number.isFinite(z)&&z>0&&z<5000;
const average=p=>[p?.acc,p?.source_measure].some(v=>typeof v==='string'&&/average value/i.test(v));
const averaged=p=>average(p)||Array.isArray(p?.measures)&&p.measures.some(average);

// Centre, north, east, south, west. Use the meridional and transverse
// radii of WGS84 at this latitude to measure two 10 m ground baselines.
function cross(lat,lon){
    const a=6378137,e2=.00669437999014,phi=lat/degrees;
    const d=1-e2*Math.sin(phi)**2,scale=5*degrees*Math.sqrt(d)/a;
    const dx=scale/Math.cos(phi),dy=scale*d/(1-e2);
    return [[lon,lat],[lon,lat+dy],[lon+dx,lat],[lon,lat-dy],[lon-dx,lat]];
}
function ignReading(data,points,lidar){
    if(!Array.isArray(data?.elevations))return null;
    const [z,n,e,s,w]=points.map(([lon,lat],i)=>{
        const p=data.elevations[i];
        if(!valid(p?.z))return null;
        if(p.lon!==undefined&&(!Number.isFinite(p.lon)||Math.abs(p.lon-lon)>1e-6))return null;
        if(p.lat!==undefined&&(!Number.isFinite(p.lat)||Math.abs(p.lat-lat)>1e-6))return null;
        return p.z;
    });
    if(z===null)return null;
    let slope=null,aspect=null;
    // Never combine neighbours from different models or substitute a
    // missing height with zero. A nearly level patch has no reliable aspect.
    const coarse=data.elevations.some(averaged);
    if(!coarse&&[n,e,s,w].every(valid)){
        const east=(w-e)/10,north=(s-n)/10;
        slope=Math.atan(Math.hypot(east,north))*degrees;
        if(slope>=1)aspect=(Math.atan2(east,north)*degrees+360)%360;
    }
    return {z,source:lidar?'IGN LiDAR HD':'IGN RGE ALTI',step:lidar&&!coarse ? 0.5 : null,slope,aspect};
}
function wait(ms,signal){
    return new Promise(resolve=>{
        const finish=()=>{clearTimeout(timer);signal.removeEventListener('abort',finish);resolve();};
        const timer=setTimeout(finish,ms);
        signal.addEventListener('abort',finish,{once:true});
    });
}
function create({fetchJSON,proj4}){
    const cache=new Map();
    let projection,active,nextIGN=0;
    async function french(points,lidar,signal){
        // Keep taps and fallbacks below IGN's five calls per second.
        const ms=nextIGN-Date.now();
        if(ms>0)await wait(Math.min(ms,260),signal);
        if(signal.aborted)return null;
        const axis=i=>points.map(p=>p[i].toFixed(7)).join('|');
        const q=new URLSearchParams({resource:lidar?'ign_lidar_hd_mnt_multi_wld':'ign_rge_alti_wld',lon:axis(0),lat:axis(1),measures:'true'});
        nextIGN=Date.now()+260;
        const data=await fetchJSON(IGN+'?'+q,signal,6000);
        const value=ignReading(data,points,lidar);
        // IGN can aggregate a batch. In that case explicitly request the
        // centre alone and never derive a gradient from the coarse values.
        if(value&&points.length>1&&averaged(data.elevations[0])&&!signal.aborted){
            return french([points[0]],lidar,signal);
        }
        return value;
    }
    async function swiss(lat,lon,signal){
        if(!proj4||signal.aborted)return null;
        projection??=proj4('EPSG:4326',LV95);
        const [e,n]=projection.forward([lon,lat]);
        // Documented swisstopo coverage, including the surrounding countries.
        if(!(e>=2385000&&e<=2935000&&n>=974000&&n<=1404000))return null;
        const q=new URLSearchParams({sr:'2056',easting:e.toFixed(2),northing:n.toFixed(2)});
        const data=await fetchJSON(SWISS+'?'+q,signal,6000);
        const h=data?.height;
        const z=typeof h==='string'&&/^\d+(?:\.\d+)?$/.test(h.trim())?Number(h):h;
        // Outside Switzerland the model has a 10 m grid. The endpoint does
        // not identify the model used for an individual sample.
        return valid(z)?{z,source:'swisstopo',step:null,slope:null,aspect:null}:null;
    }
    async function read(lat,lon,signal){
        active?.abort();
        if(signal?.aborted||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>=90||Math.abs(lon)>180)return null;
        const key=lat+','+lon,cached=cache.get(key);
        if(cached&&cached.until>Date.now())return cached.value;
        const ctl=new AbortController(),cancel=()=>ctl.abort();
        active=ctl;
        signal?.addEventListener('abort',cancel,{once:true});
        try{
            const points=cross(lat,lon);
            let value=await french(points,true,ctl.signal).catch(()=>null);
            // The older worldwide RGE layer also contains border overlap.
            // Avoid using that overlap for Geneva, Valais or the Aosta Valley.
            const geneva=lat>=46.15&&lat<46.32&&lon>=6.01&&lon<=6.21;
            const tryRGE=!geneva&&(lon<5.96||lat<46.45&&lon<7.05);
            if(!value&&!ctl.signal.aborted&&tryRGE)value=await french(points,false,ctl.signal).catch(()=>null);
            if(!value&&!ctl.signal.aborted)value=await swiss(lat,lon,ctl.signal).catch(()=>null);
            if(ctl.signal.aborted||!value)return null;
            if(cache.size>=128)cache.delete(cache.keys().next().value);
            cache.set(key,{value:Object.freeze(value),until:Date.now()+(value.step===.5?300000:30000)});
            return value;
        }finally{
            signal?.removeEventListener('abort',cancel);
            if(active===ctl)active=null;
        }
    }
    return {read};
}
return {create};
});
