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
 for(let m=1;m<=40;m++){
  if(Math.max(Math.abs(dx),Math.abs(dy))*m/5>34)break;
  const i=center-Math.round(dy*m/5)*width-Math.round(dx*m/5);
  if(near(now,i)&&near(old,i-shift))return m*60;
 }
 return null;
}
function outlook(radar,now){
 if(!valid(radar?.time)||radar.time>now+60||now-radar.time>720||
    !valid(radar.lead)||radar.lead<0)return null;
 const remaining=radar.time+radar.lead-now;
 if(remaining>1800||(radar.lead>0&&remaining< -180))return null;
 const minutes=radar.lead===0?0:Math.max(0,Math.ceil(remaining/300)*5);
 return {title:minutes?'Précipitations imminentes':'Précipitations à proximité',
  detail:'Radar · '+(!minutes?'écho récent':minutes===5?'sous 5 min':'dans '+minutes+' min')};
}
function create({show}){
 let key='',worker=null,at=0,radar=null,timer=null;
 const paint=()=>show(outlook(radar,Date.now()/1000));
 function stop(){
  clearTimeout(timer);timer=null;worker?.terminate();worker=null;key='';at=0;radar=null;show(null);
 }
 function update(p,force=false){
  if(root.navigator?.onLine===false||!root.Worker||!valid(p?.latitude)||!valid(p.longitude)||
     p.longitude<4.7||p.longitude>11||p.latitude<45||p.latitude>48.3){stop();return;}
  const id=p.latitude.toFixed(3)+','+p.longitude.toFixed(3);
  if(id!==key){stop();key=id;}
  paint();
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
 return {update,stop};
}
const api={track,outlook,create};
if(typeof module==='object'&&module.exports)module.exports=api;else root.NearRain=api;
})(globalThis);
