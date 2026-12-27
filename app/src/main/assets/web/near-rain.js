/* Local precipitation outlook. Times in UTC seconds. Radar measures intensity,
   never the precipitation phase. */
(function(root){
'use strict';
const valid=Number.isFinite;
function track(old,now,width,center){
 // RZC 1 km cells. Ignore isolated returns, match compact shapes within 34 km.
 const wet=(a,i)=>valid(a[i])&&a[i]>=.12;
 function cluster(a,i){
  if(!wet(a,i))return false;
  let n=0;
  for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++)if(wet(a,i+y*width+x))n++;
  return n>=4;
 }
 if(!valid(now[center]))return null;
 const near=(a,i)=>cluster(a,i)||cluster(a,i-1)||cluster(a,i+1)||cluster(a,i-width)||cluster(a,i+width);
 if(near(now,center))return 0;
 if(!old)return null;
 const dots=[];
 let energy=0;
 const weight=v=>valid(v)&&v>=.12?Math.min(3,Math.sqrt(v)):0;
 for(let y=-34;y<=34;y++)for(let x=-34;x<=34;x++){
  const i=center+y*width+x,w=weight(now[i]);
  if(w&&cluster(now,i)){dots.push([i,w]);energy+=w*w;}
 }
 if(dots.length<9)return null;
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
  if(near(now,i)&&near(old,i-shift))return seconds;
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
 return {title,kind,detail:'Radar · '+delay};
}
function create({show,classify}){
 let key='',worker=null,at=0,radar=null,timer=null,place=null,clock=null;
 function paint(){
  clearTimeout(clock);
  const now=Date.now()/1000;
  const info=outlook(radar,now,(time,eta)=>classify?.(place,time,eta));
  show(info,valid(radar?.time)&&radar.time<=now+60&&now-radar.time<=720?{time:radar.time,available:radar.covered!==false}:null);
  if(info||valid(radar?.lead)&&radar.time+radar.lead>now+1800&&now-radar.time<=720)
   clock=setTimeout(paint,10000);
 }
 function stop(){
  clearTimeout(clock);place=null;clearTimeout(timer);timer=null;worker?.terminate();worker=null;key='';at=0;radar=null;show(null);
 }
 function update(p,force=false){
  if(root.navigator?.onLine===false||!root.Worker||!valid(p?.latitude)||!valid(p.longitude)||
     p.longitude<4.7||p.longitude>11||p.latitude<45||p.latitude>48.3){stop();return;}
  const id=p.latitude.toFixed(3)+','+p.longitude.toFixed(3);
  if(id!==key){stop();key=id;}
  place=p;paint();
  if(timer!==null||(!force&&Date.now()-at<300000))return;
  at=Date.now();
  try{
   const w=worker||(worker=new Worker('near-worker.js'));
   const fail=()=>{if(worker===w)stop();};
   timer=setTimeout(fail,25000);
   w.onmessage=e=>{
    if(worker!==w)return;
    clearTimeout(timer);timer=null;radar=e.data;paint();
   };
   w.onerror=fail;
   w.postMessage({longitude:p.longitude,latitude:p.latitude});
  }catch{stop();}
 }
 return {update,stop,repaint:paint};
}
const api={track,outlook,phase,create};
if(typeof module==='object'&&module.exports)module.exports=api;else root.NearRain=api;
})(globalThis);
