// Separate from obs-v3-model. An hourly map must never change its validity
// time to survive an upgrade, an offline restart or a change of model cycle.
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;else root.MeteoMapReserve=api;
})(globalThis,function(){
'use strict';
const hour=3600000,lookback=23,horizon=12;
const box={west:5,east:7.73,south:45.1,north:47},compact={...box,nx:7,ny:6};
const fields={
 temp:['temperature_2m','°C',-90,65],humidity:['relative_humidity_2m','%',0,100],
 rain:['precipitation','mm',0,600],wind:['wind_speed_10m','km/h',0,500],
 gust:['wind_gusts_10m','km/h',0,550],pressure:['pressure_msl','hPa',800,1150],
 snow:['snow_depth','m',0,60],fall:['snowfall','cm',0,300],line:['snowfall_height','m',-3000,8000]
};
const keys=Object.keys(fields).filter(k=>k!=='fall'&&k!=='line');
const format=t=>new Date(t).toISOString().slice(0,16);
const points=Array.from({length:compact.nx*compact.ny},(_,i)=>[
 box.south+Math.floor(i/compact.nx)*(box.north-box.south)/(compact.ny-1),
 box.west+(i%compact.nx)*(box.east-box.west)/(compact.nx-1)]);
function url(time){
 const q=new URLSearchParams({latitude:points.map(p=>p[0].toFixed(4)).join(','),
  longitude:points.map(p=>p[1].toFixed(4)).join(','),elevation:points.map(()=>'nan').join(','),
  models:'meteoswiss_icon_ch1',cell_selection:'nearest',timezone:'GMT',wind_speed_unit:'kmh',
  start_hour:format(time-lookback*hour),end_hour:format(time+(horizon-1)*hour),
  hourly:Object.values(fields).map(([name])=>name).join(',')});
 return 'https://api.open-meteo.com/v1/forecast?'+q;
}
const height=z=>Number.isFinite(z)&&z>=-100&&z<=5000;
// Each location must refer to the requested native cell and UTC series.
// A missing variable never poisons e.g. a valid temperature grid.
function decode(data,time){
 if(!Array.isArray(data)||data.length!==points.length)throw Error('Grille de secours incomplète');
 const times=Array.from({length:lookback+horizon},(_,i)=>format(time+(i-lookback)*hour));
 const sites=data.map((p,i)=>{
  const h=p?.hourly;
  if(!height(p?.elevation)||!Number.isFinite(p.latitude)||!Number.isFinite(p.longitude)||
    Math.abs(p.latitude-points[i][0])>.04||Math.abs(p.longitude-points[i][1])>.06||
    p.utc_offset_seconds!==0||!Array.isArray(h?.time)||h.time.length!==times.length||
    times.some((t,j)=>h.time[j]!==t))throw Error('Maille de secours invalide');
  const site={};
  for(const [key,[name,unit,min,max]] of Object.entries(fields)){
   const a=h[name];
   if(p.hourly_units?.[name]===unit&&Array.isArray(a)&&a.length===times.length)
    site[key]=a.map(v=>Number.isFinite(v)&&v>=min&&v<=max?v:null);
  }
  return site;
 });
 const elevation=data.map(p=>p.elevation);
 return Array.from({length:horizon},(_,i)=>{
  const j=i+lookback,values={};
  for(const k of keys)values[k]=sites.map(p=>{
   const v=p[k]?.[j];
   return !Number.isFinite(v)?null:k==='snow'?Math.round(v*100):v;
  });
  // Same ICON solid-water conversion and density as the main model.
  // Never substitute snow depth, zero or a shorter interval for a full day.
  const fresh={hours:24,schema:2,values:[],levels:[]};
  for(const p of sites){
   let total=0;const levels=[];
   for(let h=i;h<=j;h++){
    let cm=p.fall?.[h];
    if(!Number.isFinite(cm)){total=null;break;}
    if(!cm)continue;
    const t=p.temp?.[h],w=p.wind?.[h],z=p.line?.[h];
    if(Number.isFinite(t)&&Number.isFinite(w))cm=100*(cm/.7)/Math.max(50,109+6*t+26*Math.sqrt(w/3.6));
    total+=cm;
    if(Number.isFinite(z))levels.push([z,Math.round(cm*10000)/10000]);
   }
   fresh.values.push(total===null?null:Math.round(total*100)/100);
   fresh.levels.push(total&&levels.length?levels:null);
  }
  return {...compact,time:time+i*hour,source:'MétéoSuisse ICON-CH1',elevation,values,fresh};
 });
}
const keyDirect='obs-reserve-v1',keyAhead='obs-upcoming-v1';
function create({storage,fetchJSON,Field}){
 let direct=storage.get(keyDirect,null),ahead=storage.get(keyAhead,null),retry=storage.get('obs-reserve-retry',0);
 // Store only the regional fields needed by the phone, never raw replies.
 function frame(batch,time,local){
  const i=(time-batch?.start)/hour;
  if(!Number.isInteger(i)||i<(local?0:-1)||i>=(local?horizon:5))return null;
  const g=i===-1?batch.current:batch.frames?.[i];
  if(g?.time!==time||!Array.isArray(g.elevation)||g.elevation.length!==g.nx*g.ny||
   !g.elevation.every(height)||Object.keys(box).some(k=>g[k]!==box[k])||
   !(g.nx===7&&g.ny===6||!local&&g.nx===18&&g.ny===17))return null;
  const values={};
  for(const k of keys){
   const a=g.values?.[k],[,,min,max]=fields[k];
   if(Array.isArray(a)&&a.length===g.elevation.length&&a.every(v=>v===null||
    Number.isFinite(v)&&v>=min&&v<=max*(k==='snow'?100:1)))values[k]=a;
  }
  return {mode:'field',time,...box,nx:g.nx,ny:g.ny,elevation:g.elevation,snowElevation:g.elevation,
   values,fresh:local?g.fresh:undefined,source:g.source,reserve:true};
 }
 let cachedTime,choices;
 function get(key,time){
  if(time!==cachedTime){
   cachedTime=time;
   const main=frame(ahead,time,false),alternative=frame(direct,time,true);
   const fresh=Field.freshSnowFrame(alternative);
   if(fresh)fresh.reserve=true;
   choices={fresh};
   for(const k of keys){
    const usable=[main,alternative].filter(m=>Field.hasModel(k,m));
    choices[k]=usable.find(m=>m.values[k].every(Number.isFinite))||usable[0];
   }
  }
  return choices[key]||null;
 }
 function remember(time,upcoming){
  if(!Array.isArray(upcoming)||!upcoming.length||upcoming.length>5)return;
  // A shorter download cannot erase later slots from the previous run.
  // Keep the frame valid now as well, in case only the central grid arrived.
  const next={start:time+hour,current:frame(ahead,time,false),frames:[]};
  for(const g of upcoming){
   const i=(g?.time-next.start)/hour;
   if(!Number.isInteger(i)||i<0||i>=5)continue;
   next.frames[i]={...g,fresh:undefined,snowElevation:undefined};
   if(!frame(next,g.time,false))next.frames[i]=null;
  }
  if(!next.frames.some(Boolean))return;
  for(let i=0;i<5;i++){
   const at=next.start+i*hour,old=frame(ahead,at,false);
   if(!old)continue;
   const candidate=frame(next,at,false);
   if(!candidate)next.frames[i]=old;
   else if(old.source===candidate.source&&old.nx===candidate.nx&&old.ny===candidate.ny&&old.elevation.every((v,k)=>v===candidate.elevation[k])){
    // No blending across model grids or elevations. Preserve a whole
    // valid variable if the corresponding new one did not arrive.
    const values={...candidate.values};
    for(const k of keys)if(!Field.hasModel(k,candidate)&&Field.hasModel(k,old))values[k]=old.values[k];
    next.frames[i]={...candidate,values};
   }
  }
  ahead=next;cachedTime=null;storage.set(keyAhead,next);
 }
 async function request(time,signal,now){
  if(signal.aborted||(retry>now&&retry<=now+10*60000)||frame(direct,time,true))return false;
  try{
   // One fixed regional request shared across all layers, without service
   // credentials or the user's location. Keep primary and reserve separate.
   const data=await fetchJSON(url(time),signal,15000);
   if(signal.aborted)return false;
   const frames=decode(data,time);
   if(!frames.some(g=>keys.some(k=>g.values[k].some(Number.isFinite))))throw Error('Grille vide');
   direct={start:time,frames};cachedTime=null;storage.set(keyDirect,direct);
   retry=0;storage.set('obs-reserve-retry',0);return true;
  }catch(error){
   if(!signal.aborted){retry=Date.now()+10*60000;storage.set('obs-reserve-retry',retry);}
   throw error;
  }
 }
 return {get,remember,request};
}
return {create,url,decode};
});
