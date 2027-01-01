// Separate from obs-v3-model. An hourly map must never change its validity
// time to survive an upgrade, an offline restart or a change of model cycle.
(function(root,factory){
 const node=typeof module==='object'&&module.exports;
 const api=factory((node?require('./radar-phase.js'):root.RadarPhase)?.wetBulb);
 if(node)module.exports=api;else root.MeteoMapReserve=api;
})(globalThis,function(wetBulb){
'use strict';
const hour=3600000,horizon=12,lookback=hours=>hours===48?47:23;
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
function url(time,hours){
 const q=new URLSearchParams({latitude:points.map(p=>p[0].toFixed(4)).join(','),
  longitude:points.map(p=>p[1].toFixed(4)).join(','),elevation:points.map(()=>'nan').join(','),
  models:'meteoswiss_icon_ch1',cell_selection:'nearest',timezone:'GMT',wind_speed_unit:'kmh',
  start_hour:format(time-lookback(hours)*hour),end_hour:format(time+(horizon-1)*hour),
  hourly:Object.values(fields).map(([name])=>name).join(',')});
 return 'https://api.open-meteo.com/v1/forecast?'+q;
}
const height=z=>Number.isFinite(z)&&z>=-100&&z<=5000;
const density=(t,w)=>Math.max(50,109+6*t+26*Math.sqrt(w/3.6));
// Same local transition as the main grid, retaining the temperature and
// total water of dry and rainy hours too. A missing hour is not a dry hour.
function profile(p,i,z){
 const t=p.temp?.[i],rh=p.humidity?.[i],mm=p.rain?.[i],cm=p.cm?.[i],w=p.wind?.[i],line=p.line?.[i];
 if(!wetBulb||![t,rh,mm,cm].every(Number.isFinite)||t< -60||t>50||rh<1||mm>350)return null;
 const tw=wetBulb(t,rh,z),base=z+(tw-1)/.006;
 const limit=cm>0&&Number.isFinite(line)?base+.55*Math.max(-250,Math.min(250,line-base)):base;
 const ratio=Number.isFinite(w)?100/density(t,w):.7;
 return [Math.round(limit),Math.round(ratio*1000)/1000,mm,Math.round(cm*10000)/10000,t,Math.round(tw*100)/100];
}
// Each location must refer to the requested native cell and UTC series.
// A missing variable never poisons e.g. a valid temperature grid.
function batch(data,time,hours){
 if(!Array.isArray(data)||data.length!==points.length)throw Error('Grille de secours incomplète');
 const back=lookback(hours);
 const times=Array.from({length:back+horizon},(_,i)=>format(time+(i-back)*hour));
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
  site.cm=site.fall?.map((cm,k)=>{
   const t=site.temp?.[k],w=site.wind?.[k];
   return cm>0&&Number.isFinite(t)&&Number.isFinite(w)?100*(cm/.7)/density(t,w):cm;
  });
  return site;
 });
 const elevation=data.map(p=>p.elevation);
 const frames=offset=>Array.from({length:horizon},(_,i)=>{
  const j=i+back+offset,values={};
  for(const k of keys)values[k]=sites.map(p=>{
   const v=p[k]?.[j];
   return !Number.isFinite(v)?null:k==='snow'?Math.round(v*100):v;
  });
  // Same ICON solid-water conversion and density as the main model.
  // Never substitute snow depth, zero or a shorter interval for a full day.
  const fresh={hours:24,schema:2,values:[],levels:[]};
  for(const p of sites){
   let total=0;const levels=[];
   for(let h=j-23;h<=j;h++){
    const cm=p.cm?.[h];
    if(!Number.isFinite(cm)){total=null;break;}
    if(!cm)continue;
    const z=p.line?.[h];
    total+=cm;
    if(Number.isFinite(z))levels.push([z,Math.round(cm*10000)/10000]);
   }
   fresh.values.push(total===null?null:Math.round(total*100)/100);
   fresh.levels.push(total&&levels.length?levels:null);
  }
  return {...compact,time:time+(i+offset)*hour,source:'MétéoSuisse ICON-CH1',elevation,values,fresh};
 });
 // Save each hourly profile only once for all twelve overlapping windows.
 const rows=sites.map((p,k)=>times.map((_,i)=>profile(p,i,elevation[k])));
 return {start:time,frames:frames(0),profiles:{start:time-back*hour,rows},
  previous:hours===48?{start:time-24*hour,frames:frames(-24)}:undefined};
}
const decode=(data,time,hours)=>batch(data,time,hours).frames;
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
 // Rebuild raw, non-overlapping days only on demand. Leave the legacy
 // 'fresh' layer and other map variables independent of the melt inputs.
 function raw(day,time,p=direct?.profiles){
  const g=frame(day,time,true);
  if(!g||g.fresh?.hours!==24||!Array.isArray(g.fresh.values)||g.fresh.values.length!==points.length||
     !Array.isArray(p?.rows)||p.rows.length!==points.length)return null;
  const first=(time-p.start)/hour-23;
  if(!Number.isInteger(first)||first<0)return null;
  const rows=p.rows.map(row=>Array.isArray(row)&&row.length>=first+24?row.slice(first,first+24):null);
  if(!rows.some((row,i)=>Number.isFinite(g.fresh.values[i])&&row?.every(h=>Array.isArray(h)&&h.length===6&&h.every(Number.isFinite))))return null;
  return {...g,fresh:{...g.fresh,context:{time,rows}}};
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
  // The earlier window uses the same gross-snow totals and altitude
  // profiles as 'fresh'. No humidity or post-fall temperature is required.
  if(key==='previousFresh'&&!('previousFresh' in choices)){
   const earlier=Field.freshSnowFrame(frame(direct?.previous,time-24*hour,true));
   if(earlier)earlier.reserve=true;
   choices.previousFresh=earlier;
  }
  if((key==='retained24'||key==='retained48')&&!('retained24' in choices)){
   const current=raw(direct,time),previousFresh=current&&raw(direct?.previous,time-24*hour);
   choices.retained24=current;
   choices.retained48=previousFresh?{...current,previousFresh}:null;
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
 async function request(time,signal,now,hours){
  // An older cache can still serve ordinary maps while snow upgrades it.
  function ready(){
   if(!frame(direct,time,true))return false;
   if(hours===48)return !!get('fresh',time)&&!!get('previousFresh',time);
   if(hours!==24)return true;
   return !!get('retained'+hours,time);
  }
  if(signal.aborted||(retry>now&&retry<=now+10*60000)||ready())return false;
  try{
   // One fixed regional request shared across all layers, without service
   // credentials or the user's location. Keep primary and reserve separate.
   const data=await fetchJSON(url(time,hours),signal,15000);
   if(signal.aborted||ready())return false;
   const next=batch(data,time,hours);
   if(!next.frames.some(g=>keys.some(k=>g.values[k].some(Number.isFinite))))throw Error('Grille vide');
   // A gap at the very beginning may affect only the first 48 h
   // window. Keep its useful later slots and retry after the cooldown.
   const incomplete=(hours===24||hours===48)&&(!raw(next,time,next.profiles)||
     (hours===48&&!raw(next.previous,time-24*hour,next.profiles)));
   if(incomplete&&get('retained24',time)&&!raw(next,time,next.profiles))throw Error('Historique neige incomplet');
   direct=next;cachedTime=null;storage.set(keyDirect,direct);
   retry=incomplete?now+10*60000:0;storage.set('obs-reserve-retry',retry);return true;
  }catch(error){
   if(!signal.aborted){retry=Date.now()+10*60000;storage.set('obs-reserve-retry',retry);}
   throw error;
  }
 }
 return {get,remember,request};
}
return {create,url,decode};
});
