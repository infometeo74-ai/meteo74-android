/* Local precipitation outlook. Times in UTC seconds. Radar measures intensity,
   never the precipitation phase. */
(function(root){
'use strict';
const valid=Number.isFinite;
// RZC is decoded to Float32 mm/h. Compare in that same precision.
const trace=Math.fround(.12),clearEcho=Math.fround(.30);
function track(old,now,width,center){
 // RZC 1 km cells. Ignore isolated returns, match compact shapes within 34 km.
 const wet=(v,min)=>valid(v)&&v>=min;
 function cluster(a,i,min=trace){
  if(!wet(a[i],min))return false;
  let n=0;
  for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++)if(wet(a[i+y*width+x],min)&&++n>=4)return true;
  return false;
 }
 if(!valid(now[center]))return null;
 const near=(a,i,min)=>cluster(a,i,min)||cluster(a,i-1,min)||cluster(a,i+1,min)||cluster(a,i-width,min)||cluster(a,i+width,min);
 // Only a clear cluster warrants an immediate proximity alert on one scan.
 // A weak patch must cover the place itself on two scans five minutes apart.
 if(near(now,center,clearEcho))return 0;
 if(!old)return null;
 if(cluster(now,center)&&cluster(old,center))return 0;
 const dots=[];
 let energy=0;
 const weight=v=>wet(v,trace)?Math.min(3,Math.sqrt(v)):0;
 for(let y=-34;y<=34;y++)for(let x=-34;x<=34;x++){
  const i=center+y*width+x,w=weight(now[i]);
  if(w&&cluster(now,i)){dots.push([i,w]);energy+=w*w;}
 }
 if(dots.length<9)return null;
 // Skip the displacement search when a broad weak return appears over a
 // previously dry area. No candidate can reach beyond 34 + 10 km.
 let prior=false;
 for(let y=-44;y<=44&&!prior;y++){
  const row=center+y*width;
  for(let i=row-44;i<=row+44;i++)if(wet(old[i],trace)){prior=true;break;}
 }
 if(!prior)return null;
 let best=0,shift=0,still=0;
 for(let y=-10;y<=10;y++)for(let x=-10;x<=10;x++){
  if(x*x+y*y>100)continue;
  const delta=y*width+x;
  let sum=0,power=0;
  for(const [i,w] of dots){
   const b=weight(old[i-delta]);
   sum+=w*b;power+=b*b;
  }
  const score=2*sum/(energy+power);
  if(!delta)still=score;
  if(score>best){best=score;shift=delta;}
 }
 if(best<.68||best-still<.06||!shift)return null;
 const dy=Math.round(shift/width),dx=shift-dy*width;
 // Trace the path backwards from the town. Both scans must see the same cell.
 for(let seconds=10;seconds<=2520;seconds+=10){
  const m=seconds/60;
  if(Math.max(Math.abs(dx),Math.abs(dy))*m/5>34)break;
  const i=center-Math.round(dy*m/5)*width-Math.round(dx*m/5);
  // For weak echoes the track must cross the town, not just its neighbour.
  if(cluster(now,i)&&cluster(old,i-shift)||
     near(now,i,clearEcho)&&near(old,i-shift,trace))return seconds;
 }
 return null;
}
// Called only after radar detection. Use the model interval containing the ETA.
function phase(data,temp,now,eta,wetBulb){
 const c=data?.current,h=data?.hourly;
 if(!valid(c?.time)||now-c.time>1800||c.time>now+60||!valid(temp))return null;
 const i=h?.time?.findIndex(t=>valid(t)&&eta<=t&&eta>t-3600)??-1;
 const code=i>=0?h.weather_code?.[i]:null;
 const snow=h?.snowfall?.[i]>0||[71,73,75,77,85,86].includes(code);
 const rain=h?.rain?.[i]>0||h?.showers?.[i]>0||[51,53,55,61,63,65,80,81,82].includes(code);
 if(temp<=.5&&[56,57,66,67].includes(code))return 'ice';
 const rh=c.relative_humidity_2m;
 const tw=valid(rh)&&rh>0&&rh<=100&&valid(data.elevation)&&wetBulb?
  wetBulb(temp,rh,data.elevation):temp;
 // Allow some evaporative cooling, but avoid assuming full saturation on dry days.
 const t=Math.max(temp-1.5,tw);
 if(t>=2.5)return 'rain';
 if(t<=0&&!rain)return 'snow';
 if(snow&&rain)return 'mix';
 if(snow&&t<=1)return 'snow';
 if(rain&&t>=1)return 'rain';
 if(!snow&&!rain&&t>=1.8)return 'rain';
 if(rain&&temp<0)return null;
 return 'mix';
}
function outlook(radar,now,classify){
 if(!valid(radar?.time)||radar.time>now+60||now-radar.time>720||
    !valid(radar.lead)||radar.lead<0)return null;
 const remaining=radar.time+radar.lead-now;
 if(remaining>1800||(radar.lead>0&&remaining< -180))return null;
 const minutes=radar.lead===0?0:Math.max(0,Math.round(remaining/60));
 const eta=now+Math.max(0,remaining);
 let kind=null;
 try{kind=classify?.(now,eta);}catch{ /* Keep the radar alert if weather data fail. */ }
 const label={rain:'Pluie',snow:'Neige',mix:'Pluie et neige mêlées',ice:'Risque de pluie verglaçante'}[kind];
 const title=label?(kind==='ice'?label:label+(kind==='mix'?' probables':' probable')):
  (remaining>0&&radar.lead?'Précipitations imminentes':'Précipitations à proximité');
 const clock=new Date(eta*1000).toLocaleTimeString('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'});
 const delay=!radar.lead?'écho à proximité':remaining<=0?'arrivée estimée maintenant':
  (remaining<60?'moins de 1 min':'≈ '+minutes+' min')+' · vers '+clock;
 const what=kind==='mix'?'Pluie et neige':label||'Précipitations';
 const when=!radar.lead?' à proximité':remaining<=0?' maintenant':
  remaining<60?' dans moins de 1 min':' dans '+minutes+' min';
 return {title,kind,detail:'Radar · '+delay,short:what+when,minutes:radar.lead?minutes:null};
}
function locationId(p){
 if(!valid(p?.latitude)||!valid(p.longitude)||p.longitude<4.7||p.longitude>11||
    p.latitude<45||p.latitude>48.3)return null;
 return p.latitude.toFixed(3)+','+p.longitude.toFixed(3);
}
function create({show,showPlace,classify}){
 // Keep radar data by coordinates, never by tile position. Even two places in
 // one radar cell need independent classification (altitude, observations).
 const readings=new Map();
 let rows=[],points=new Map(),many=false,worker=null,at=0,timer=null,clock=null;
 function emit(row,now){
  const {key,place,id}=row,radar=readings.get(id);
  const info=outlook(radar,now,(time,eta)=>classify?.(place,time,eta));
  const status=valid(radar?.time)&&radar.time<=now+60&&now-radar.time<=720?
   {time:radar.time,available:radar.covered!==false}:null;
  if(many)showPlace?.(key,info,status,place);
  if(row===rows[0])show?.(info,status);
  if(!status)return Infinity;
  const expiry=radar.time+721-now;
  return info||valid(radar.lead)&&radar.time+radar.lead>now+1800?Math.min(10,expiry):expiry;
 }
 function paint(key){
  const now=Date.now()/1000;
  if(many&&key!==undefined){
   const row=rows.find(r=>r.key===key);
   if(row)emit(row,now);
   return;
  }
  clearTimeout(clock);
  let delay=Infinity;
  for(const row of rows)delay=Math.min(delay,emit(row,now));
  if(valid(delay))clock=setTimeout(paint,delay*1000);
 }
 function stop(){
  clearTimeout(clock);clearTimeout(timer);timer=null;worker?.terminate();worker=null;at=0;
  if(many)for(const {key,place} of rows)showPlace?.(key,null,null,place);
  rows=[];points.clear();readings.clear();show?.(null,null);
 }
 function refresh(force){
  if(timer!==null)return;
  const ids=[...points.keys()],batch=many;
  if(!force&&Date.now()-at<300000&&ids.every(id=>readings.has(id)))return;
  at=Date.now();
  try{
   const w=worker||(worker=new Worker('near-worker.js'));
   const fail=()=>{if(worker===w&&w.onerror===fail)stop();};
   timer=setTimeout(fail,25000);
   w.onmessage=function receive(e){
    if(worker!==w||w.onmessage!==receive||timer===null)return;
    clearTimeout(timer);timer=null;
    const results=batch?e.data:[e.data];
    ids.forEach((id,i)=>{if(points.has(id))readings.set(id,results?.[i]??null);});
    paint();
    // A GPS change or tile addition during loading may need a second pass.
    // Reuse the worker's decoded scans rather than starting competing loads.
    if([...points.keys()].some(id=>!readings.has(id)))refresh(false);
   };
   w.onerror=fail;
   const wanted=[...points.values()];
   w.postMessage(batch?wanted:wanted[0]);
  }catch{stop();}
 }
 function watch(entries,batch,force){
  if(many){
   const keep=new Set(batch?entries.map(e=>e.key):[]);
   for(const {key,place} of rows)if(!keep.has(key))showPlace?.(key,null,null,place);
  }
  many=batch;
  rows=entries.map(({key,place})=>({key,place,id:locationId(place)}));
  points=new Map();
  for(const {id,place} of rows)if(id)points.set(id,{longitude:place.longitude,latitude:place.latitude});
  if(root.navigator?.onLine===false||!root.Worker||!points.size){stop();return;}
  for(const id of readings.keys())if(!points.has(id))readings.delete(id);
  paint();
  refresh(force);
 }
 function update(place,force=false){watch([{place}],false,force);}
 function updateMany(entries,force=false){watch(entries,true,force);}
 return {update,updateMany,stop,repaint:paint};
}
const api={track,outlook,phase,create};
if(typeof module==='object'&&module.exports)module.exports=api;else root.NearRain=api;
})(globalThis);
