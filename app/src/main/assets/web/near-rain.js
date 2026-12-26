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
function outlook(radar,model,now){
 const series=model?.minutely_15;
 const fresh=valid(radar?.time)&&radar.time<=now+60&&now-radar.time<=720;
 const eta=fresh&&valid(radar.lead)?radar.time+radar.lead:null;
 const detected=eta!==null&&eta<=now+1800&&(!radar.lead||eta>=now-180);
 const periods=(Array.isArray(series?.time)?series.time:[]).map((t,i)=>{
  const code=series.weather_code?.[i],mm=series.precipitation?.[i];
  const ice=[56,57,66,67].includes(code);
  const snow=[71,73,75,77,85,86].includes(code)||series.snowfall?.[i]>0;
  const rain=series.rain?.[i]>0||[51,53,55,61,63,65,80,81,82].includes(code);
  const kind=ice?'Pluie verglaçante':snow&&rain?'Pluie et neige mêlées':snow?'Neige':rain?'Pluie':'Précipitations';
  return {t,kind,ice,wet:ice||mm>=.1||series.snowfall?.[i]>=.05};
 }).filter(x=>valid(x.t)&&x.t>now&&x.t<=now+1800);
 const freeze=periods.find(p=>p.ice);
 const first=freeze||periods.find(p=>p.wet);
 if(!detected&&!first)return null;
 const phase=freeze||(detected?periods.find(p=>p.t>=eta&&p.t-eta<=900):first);
 const kind=phase?.kind||'Précipitations';
 const useRadar=detected&&(!freeze||freeze.t>=eta&&freeze.t-eta<=900);
 const minutes=useRadar?Math.max(0,Math.ceil((eta-now)/300)*5):null;
 const when=useRadar?(minutes===0?'à proximité':minutes<=5?'sous 5 min':'dans '+minutes+' min'):'dans les 30 min';
 return {title:freeze?'Risque de pluie verglaçante':kind+' '+(useRadar&&minutes===0?'à proximité':(useRadar?'imminente':'possible')+(kind==='Précipitations'||kind==='Pluie et neige mêlées'?'s':'')),
  detail:(useRadar?(kind==='Précipitations'?'Radar':'Radar + prévision'):'Prévision')+' · '+(useRadar&&minutes===0&&!freeze?'écho récent':when),
  ice:!!freeze,kind,radar:useRadar};
}
function create({fetchJSON,show}){
 let key='',job=null,worker=null,at=0,model,radar;
 const paint=()=>show(outlook(radar,model,Date.now()/1000));
 function stop(){
  job?.abort();job=null;worker?.terminate();worker=null;key='';at=0;model=radar=null;show(null);
 }
 function update(p,force=false){
  if(root.navigator?.onLine===false||!p||!valid(p.latitude)||!valid(p.longitude)){stop();return;}
  const id=p.latitude.toFixed(3)+','+p.longitude.toFixed(3);
  if(id!==key){stop();key=id;}
  paint();
  if(job||!force&&Date.now()-at<300000)return;
  at=Date.now();
  const controller=job=new AbortController(),signal=controller.signal;
  const params=new URLSearchParams({latitude:p.latitude,longitude:p.longitude,minutely_15:'precipitation,weather_code,rain,snowfall',timeformat:'unixtime',forecast_minutely_15:5});
  const prediction=fetchJSON('https://api.open-meteo.com/v1/forecast?'+params,signal,12000)
   .then(data=>{if(!signal.aborted){model=data;paint();}}).catch(()=>{});
  const scans=new Promise(resolve=>{
   if(!root.Worker||p.longitude<4.7||p.longitude>11||p.latitude<45||p.latitude>48.3)return resolve();
   try{
    const w=worker||(worker=new Worker('near-worker.js'));
    const timer=setTimeout(()=>{w.terminate();if(worker===w)worker=null;resolve();},25000);
    const finish=data=>{clearTimeout(timer);if(!signal.aborted&&data){radar=data;paint();}resolve();};
    signal.addEventListener('abort',()=>finish(null),{once:true});
    w.onmessage=e=>finish(e.data);
    w.onerror=()=>{w.terminate();if(worker===w)worker=null;finish(null);};
    w.postMessage({longitude:p.longitude,latitude:p.latitude});
   }catch{resolve();}
  });
  Promise.all([prediction,scans]).finally(()=>{if(job===controller)job=null;});
 }
 return {update,stop};
}
const api={track,outlook,create};
if(typeof module==='object'&&module.exports)module.exports=api;else root.NearRain=api;
})(globalThis);
