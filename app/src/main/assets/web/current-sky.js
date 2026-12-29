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
 // Avoid treating overcast skies, a second deck or a nearly saturated
 // surface as a clear sky. Visibility here is itself a model estimate.
 if(c.cloud_cover>=85||c.cloud_cover_low>c.cloud_cover+8||c.cloud_cover-c.cloud_cover_low>15||
    Math.max(c.cloud_cover_mid,c.cloud_cover_high)>15||c.relative_humidity_2m>=97||
    !Number.isFinite(c.visibility)||c.visibility<2000)return false;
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
function clearAround(mask,lat,lon){
 const x=Math.floor((6378137*lon*Math.PI/180-west)*area.width/(east-west));
 const y=Math.floor((north-6378137*Math.asinh(Math.tan(lat*Math.PI/180)))*area.height/(north-south));
 // Five display pixels span about 3 km here. This is a conservative spatial
 // buffer around a coarse observation, not a count of independent votes.
 for(let dy=-5;dy<=5;dy++)for(let dx=-5;dx<=5;dx++){
  if(dx*dx+dy*dy<=25&&mask[(y+dy)*area.width+x+dx]!==1)return false;
 }
 return true;
}
const recent=(t,now)=>Number.isInteger(t)&&t%step===0&&now>=t&&now-t<35*minute;
function resolve(c,lat,lon,pair,now){
 if(!candidate(c,lat,lon,now)||!pair?.latest?.clear||!pair.previous?.clear||!recent(pair.latest.time,now)||
    pair.latest.time-pair.previous.time!==step||pair.latest.time>c.time||c.time-pair.latest.time>2*step)return c;
 if(!clearAround(pair.latest.clear,lat,lon)||!clearAround(pair.previous.clear,lat,lon))return c;
 const upper=Math.max(c.cloud_cover_mid,c.cloud_cover_high,c.cloud_cover-c.cloud_cover_low);
 return {...c,weather_code:C.drySkyCode(upper,true),cloud_cover:upper,cloud_cover_low:0,lowAllowed:false,
  clearMaskTime:pair.latest.time};
}
function create({source=root.RadarClouds,changed,now=()=>Date.now()/1000,online=()=>navigator.onLine!==false}){
 let pair,job,checked=-Infinity;
 async function check(){
  const time=now();
  if(job||!source||!online()||time>=checked&&time-checked<3*minute)return;
  checked=time;
  const controller=job=new AbortController(),signal=controller.signal;
  try{
   const t=await source.lastMask(signal);
   if(signal.aborted||!recent(t,now())||pair&&pair.latest.time>=t)return;
   const frame=async stamp=>{
    if(pair?.latest.time===stamp)return pair.latest;
    return {time:stamp,clear:decode(await source.readMask(area,stamp,signal))};
   };
   const [latest,previous]=await Promise.all([frame(t),frame(t-step)]);
   if(signal.aborted||!recent(t,now()))return;
   pair={latest,previous};
  }catch{
   // Leave the original model and its time untouched if either scan fails.
   controller.abort();return;
  }finally{if(job===controller)job=null;}
  changed?.();
 }
 function at(c,lat,lon){
  const time=now();
  if(!candidate(c,lat,lon,time))return c;
  check();
  return resolve(c,lat,lon,pair,time);
 }
 function suspend(){
  if(job){job.abort();job=null;checked=-Infinity;}
 }
 return {at,suspend};
}
const api={create,decode,candidate,resolve,clearAround};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.MeteoCurrentSky=api;
})(globalThis);
