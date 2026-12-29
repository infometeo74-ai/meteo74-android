/* A clear MSG mask cannot by itself rule out fog or shallow valley stratus.
   Apply this check to the current pictogram only, never to forecast series. */
(function(root){
'use strict';
const C=typeof module==='object'&&module.exports?require('./core.js'):root.MeteoCore;
const minute=60,step=15*minute;
const area={bbox:'450000.00,5500000.00,994000.00,6044000.00',width:640,height:640};
const [west,south,east,north]=area.bbox.split(',').map(Number);
const percent=v=>Number.isFinite(v)&&v>=0&&v<=100;
function candidate(c,lat,lon,now){
 if(!c||!Number.isFinite(lat)||!Number.isFinite(lon)||lat<45.1||lat>47||lon<5||lon>7.73)return false;
 if(!Number.isFinite(c.time)||now<c.time||now-c.time>=2*step||![0,1].includes(c.is_day))return false;
 if(![0,1,2,3,45].includes(c.weather_code)||[c.precipitation,c.rain,c.showers,c.snowfall].some(v=>v!==0))return false;
 if(![c.cloud_cover,c.cloud_cover_low,c.cloud_cover_mid,c.cloud_cover_high,c.relative_humidity_2m].every(percent))return false;
 // Sunshine and the initial low-cloud fraction must not decide whether
 // we even look at the remote sensing data, especially after sunset.
 if(c.cloud_cover_low>c.cloud_cover+8||c.cloud_cover-c.cloud_cover_low>15||
    Math.max(c.cloud_cover_mid,c.cloud_cover_high)>15||c.relative_humidity_2m>=98||
    !Number.isFinite(c.visibility)||c.visibility<2000)return false;
 return c.weather_code===45||c.cloud_cover_low>=20||
  ([1,2].includes(c.weather_code)&&c.cloud_cover<=12);
}
// Backup for a missing FCI scene. Still requires two consecutive clear MSG
// masks. A valid cloudy or ambiguous FCI scene always vetoes this fallback.
function sunSupport(c){
 if(c.cloud_cover>=85||c.relative_humidity_2m>=97)return false;
 if(!Number.isFinite(c.sunHour)||c.sunHour<=0||c.sunHour>3600)return false;
 // Never clear a fog code without 20 minutes of sunshine in the last hour.
 if(c.weather_code===45)return c.sunHour>=1200;
 if(c.cloud_cover_low<20)return false;
 if(c.sunHour>=600)return true;
 // Allow just one more quarter at dusk for a dry, high-visibility sky.
 // Neither the prior window alone nor yesterday's sunshine can clear fog.
 return !c.is_day&&c.visibility>=5000&&c.relative_humidity_2m<90&&
  Number.isFinite(c.sunPrior)&&c.sunPrior>=600&&c.sunPrior<=3600;
}
function decode(rgba){
 if(rgba?.length!==4*area.width*area.height)throw Error('Masque Meteosat incomplet');
 const clear=new Uint8Array(area.width*area.height);
 for(let i=0,k=0;i<clear.length;i++,k+=4){
  // Green land and blue water are the two explicit clear classes.
  // Transparent pixels and any unexpected palette are not evidence.
  clear[i]=rgba[k+3]===255&&rgba[k]===0&&
   ((rgba[k+1]===192&&rgba[k+2]===0)||(rgba[k+1]===0&&rgba[k+2]===255))?1:0;
 }
 return clear;
}
function pixel(lat,lon){
 const x=Math.floor((6378137*lon*Math.PI/180-west)*area.width/(east-west));
 const y=Math.floor((north-6378137*Math.asinh(Math.tan(lat*Math.PI/180)))*area.height/(north-south));
 return y*area.width+x;
}
function clearAround(mask,lat,lon){
 const center=pixel(lat,lon);
 // Five display pixels span about 3 km here. This is a conservative spatial
 // buffer around a coarse observation, not a count of independent votes.
 for(let dy=-5;dy<=5;dy++)for(let dx=-5;dx<=5;dx++){
  if(dx*dx+dy*dy<=25&&mask[center+dy*area.width+dx]!==1)return false;
 }
 return true;
}
const recent=(t,now)=>Number.isInteger(t)&&t%step===0&&now>=t&&now-t<35*minute;
const timely=(s,now)=>Number.isInteger(s?.time)&&s.time%600===0&&s.time<=now&&now-s.time<40*minute&&
 ['rgb_fog','rgb_cloudtype'].includes(s.layer);
// FCI Night Microphysics highlights low water clouds through its green
// channel. Require a clear-land spectrum across the whole neighbourhood,
// not just one dark pixel. Reject missing imagery, high clouds and ambiguous
// colours. The visible product needs adequate illumination and a dark
// surface. Neither RGB composite alone is a measurement of visibility.
function sceneClear(scene,lat,lon){
 const {rgba,layer}=scene;
 if(rgba?.length!==4*area.width*area.height)return false;
 const night=layer==='rgb_fog',center=pixel(lat,lon);
 let support=0,count=0;
 for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){
  if(dx*dx+dy*dy>9)continue;
  const k=4*(center+dy*area.width+dx),r=rgba[k],g=rgba[k+1],b=rgba[k+2];
  if(rgba[k+3]!==255||Math.max(r,g,b)<15)return false;
  const clear=night?r>=65&&r<=195&&b>=85&&b<=220&&g<Math.min(r,b)*.65:
   g>=12&&g<88&&r<85&&b<130;
  if(clear)support++;
  else if(!dx&&!dy||night&&g>=Math.max(r,b)||!night&&g>140)return false;
  count++;
 }
 return support>=count*.8;
}
function resolve(c,lat,lon,pair,now,scene){
 if(!candidate(c,lat,lon,now)||!pair?.latest?.clear||!recent(pair.latest.time,now)||
    pair.latest.time>c.time||c.time-pair.latest.time>2*step||!clearAround(pair.latest.clear,lat,lon))return c;
 const previous=pair.previous;
 if(previous&&(!previous.clear||pair.latest.time-previous.time!==step||
   !clearAround(previous.clear,lat,lon)))return c;
 const fci=timely(scene,now)&&Math.abs(scene.time-pair.latest.time)<=20*minute&&
  Math.abs(scene.time-c.time)<=2*step;
 if(fci){
  if(!sceneClear(scene,lat,lon))return c;
  // Do not discard a modelled fog bank near saturation on imagery alone.
  if(c.weather_code===45&&c.relative_humidity_2m>=97&&!(c.sunHour>=1200))return c;
 }else if(!previous||!sunSupport(c))return c;
 const upper=Math.max(c.cloud_cover_mid,c.cloud_cover_high,c.cloud_cover-c.cloud_cover_low);
 return {...c,weather_code:C.drySkyCode(upper,true),cloud_cover:upper,cloud_cover_low:0,lowAllowed:false,
  clearMaskTime:pair.latest.time,...(fci?{fciTime:scene.time,fciNight:scene.layer==='rgb_fog'}:{})};
}
function create({source=root.RadarClouds,changed,now=()=>Date.now()/1000,online=()=>navigator.onLine!==false}){
 let pair,scene,job,checked=-Infinity,started=false;
 async function restore(){
  started=true;
  if(!source?.restoreSky)return;
  try{
   const saved=await source.restoreSky(area,now());
   if(pair||scene)return; // A live request already won the race.
   const [latest,previous]=saved.filter(s=>s.layer==='clm');
   if(!recent(latest?.time,now()))return;
   const frame=s=>({time:s.time,clear:decode(s.rgba)});
   pair={latest:frame(latest),previous:latest.time-previous?.time===step?frame(previous):null};
   scene=saved.find(s=>timely(s,now()));
  }catch{return;}
  changed?.();
 }
 async function masks(signal){
  const t=await source.lastMask(signal);
  if(signal.aborted||!recent(t,now())||pair&&pair.latest.time>t)return;
  const frame=async time=>{
   for(const cached of [pair?.latest,pair?.previous])if(cached?.time===time)return cached;
   return {time,clear:decode(await source.readMask(area,time,signal))};
  };
  const [latest,previous]=await Promise.all([frame(t),frame(t-step).catch(()=>null)]);
  return {latest,previous};
 }
 async function detail(signal){
  const next=await source.lastScene?.(area,signal);
  if(signal.aborted||!timely(next,now())||scene&&scene.time>=next.time)return;
  const rgba=await source.readScene(area,next,signal);
  if(rgba?.length===4*area.width*area.height)return {...next,rgba};
 }
 async function check(){
  const time=now();
  if(job||!source||!online()||time>=checked&&time-checked<3*minute)return;
  checked=time;
  const controller=job=new AbortController(),signal=controller.signal;
  try{
   // Fetch both catalogues concurrently. A failed secondary request must
   // not lose a successful observation or poison the next manual refresh.
   const [frames,scan]=await Promise.all([masks(signal).catch(()=>null),detail(signal).catch(()=>null)]);
   if(signal.aborted)return;
   if(frames&&recent(frames.latest.time,now()))pair=frames;
   if(timely(scan,now()))scene=scan;
   if(!frames&&!scan)return;
  }finally{if(job===controller)job=null;}
  changed?.();
 }
 function at(c,lat,lon){
  const time=now();
  if(!candidate(c,lat,lon,time))return c;
  if(!started)restore();
  check();
  return resolve(c,lat,lon,pair,time,scene);
 }
 function retry(){checked=-Infinity;}
 function suspend(){
  if(job){job.abort();job=null;retry();}
 }
 return {at,suspend,retry};
}
const api={create,decode,candidate,resolve,clearAround,sceneClear};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.MeteoCurrentSky=api;
})(globalThis);
