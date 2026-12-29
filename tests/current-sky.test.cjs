'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const S=require('../app/src/main/assets/web/current-sky.js');
const C=require('../app/src/main/assets/web/core.js');
const time=Date.UTC(2026,11,29,15,45)/1000,now=time+600;
const frame=time=>({time,clear:new Uint8Array(640*640).fill(1)});
const frames=()=>({latest:frame(time-900),previous:frame(time-1800)});
const meg=[45.8569,6.6177],sal=[45.9366,6.6305],mag=[46.0211,6.6212];
const fog=Object.freeze({time,is_day:1,weather_code:45,cloud_cover:43,cloud_cover_low:43,cloud_cover_mid:0,
 cloud_cover_high:0,relative_humidity_2m:95,visibility:2160,precipitation:0,rain:0,snowfall:0,showers:0});
function row(current,seconds){
 return {current,current_units:{visibility:'m'},minutely_15_units:{sunshine_duration:'s'},
  minutely_15:{time:[-4,-3,-2,-1,0].map(k=>current.time+k*900),sunshine_duration:seconds}};
}
const label=c=>C.condition(c.weather_code,!!c.is_day,c.cloud_cover,c.precipitation,c).label;
const current=C.skyNow(row(fog,[900,900,900,518.77,52.56]));
test('Only the four completed quarter hours in seconds count, with a separate preceding window',()=>{
 assert.ok(Math.abs(current.sunHour-2371.33)<1e-6);
 assert.ok(Math.abs(current.sunPrior-3218.77)<1e-6);
 assert.equal(fog.sunHour,undefined);
 const data=()=>row(fog,[900,900,900,518.77,52.56]);
 for(const invalidate of [d=>d.minutely_15.time[3]+=60,d=>d.minutely_15.time.pop(),
    d=>d.minutely_15.sunshine_duration[3]=null,d=>d.minutely_15.sunshine_duration[2]=901,
    d=>d.minutely_15_units.sunshine_duration='min',d=>d.current_units.visibility='km']){
  const d=data();invalidate(d);assert.equal(C.skyNow(d),fog);
 }
 const d=data();d.minutely_15.time.push(time+900);d.minutely_15.sunshine_duration.push(900);
 assert.deepEqual(C.skyNow(d),current);
 d.minutely_15.time[0]++;assert.equal(C.skyNow(d).sunPrior,null);
});
test('29 Dec 16:45 CET · clear masks reconcile Megève, Sallanches and Magland without mutating the model',()=>{
 const pair=frames();
 for(const [coords,code,low,rh,vis,sun,expected] of [
  [meg,45,43,95,2160,[900,900,900,518.77,52.56],'Brouillard'],
  [sal,2,20,82,6080,[900,900,807.95,331.45,7.99],'Éclaircies'],
  [mag,2,70,87,6080,[900,619.02,70.83,0,0],'Nuages bas']]){
  const c=C.skyNow(row({...fog,weather_code:code,cloud_cover:low,cloud_cover_low:low,
   relative_humidity_2m:rh,visibility:vis,direct_normal_irradiance:0},sun));
  const result=S.resolve(Object.freeze(c),...coords,pair,now);
  assert.equal(label(result),'Ciel dégagé');
  assert.equal(result.clearMaskTime,time-900);
  assert.equal(label(c),expected);
  assert.equal(c.cloud_cover_low,low);
  assert.equal(c.clearMaskTime,undefined);
 }
});
test('Dusk stays a night pictogram. An old sunny interval alone cannot rule out new fog',()=>{
 const pair=frames();
 for(const [coords,code,low,rh,vis,sun] of [
  [meg,45,42,96,2040,[900,900,518.77,52.56,0]],
  [sal,2,27,84,5120,[900,807.95,331.45,7.99,0]],
  [mag,2,76,88,5120,[619.02,70.83,0,0,0]]]){
  const c=C.skyNow(row({...fog,is_day:0,weather_code:code,cloud_cover:low,cloud_cover_low:low,
   relative_humidity_2m:rh,visibility:vis},sun));
  assert.equal(label(S.resolve(c,...coords,pair,now)),'Nuit dégagée');
  for(const delta of [{sunHour:0},{sunHour:80,sunPrior:0},{sunHour:80,weather_code:45},
    {sunHour:80,visibility:4100},{sunHour:80,relative_humidity_2m:95}]){
   const later={...c,...delta};assert.equal(S.resolve(later,...coords,pair,now),later);
  }
 }
});
test('Fog, low visibility, saturation, other cloud decks and all precipitation remain protected',()=>{
 const pair=frames();
 for(const delta of [{visibility:999},{visibility:1999},{visibility:null},{relative_humidity_2m:97},
   {weather_code:3,cloud_cover:88,cloud_cover_low:88,relative_humidity_2m:70,visibility:2100,sunHour:0},
   {cloud_cover:86,cloud_cover_low:86},{cloud_cover_mid:20},{cloud_cover_high:25},
   {precipitation:0.1},{rain:0.01},{showers:1},{snowfall:0.1},{precipitation:null},
   {sunHour:1199},{sunHour:undefined},{weather_code:48},{weather_code:51},{weather_code:85},
   {time:now+1},{time:now-1800}]){
  const c={...current,...delta};
  assert.equal(S.resolve(c,...meg,pair,now),c);
 }
 assert.equal(S.resolve(current,48,6,pair,now),current);
});
test('One missing, off-time, cloudy or unknown scan vetoes the correction, including a cloud 3 km away',()=>{
 for(const mask of [null,{}, {latest:frame(time)}, {latest:frame(time),previous:frame(time-1800)},
  {latest:frame(time+900),previous:frame(time)}, {latest:frame(time-1800),previous:frame(time-2700)}])
  assert.equal(S.resolve(current,...meg,mask,now),current);
 for(const id of ['latest','previous']){
  const pair=frames();
  pair[id].clear[337*640+342]=0;
  assert.equal(S.resolve(current,...meg,pair,now),current);
  assert.equal(label(S.resolve(current,...sal,pair,now)),'Ciel dégagé');
 }
 const p=frames();
 assert.equal(S.resolve(current,...meg,p,time+1200),current);
 const data=new Uint8Array(640*640*4);
 data.set([0,192,0,255,0,0,255,255,255,255,255,255,0,192,0,0,0,196,0,255]);
 assert.deepEqual(Array.from(S.decode(data).slice(0,5)),[1,1,0,0,0]);
 assert.throws(()=>S.decode(data.subarray(0,4)));
});
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('All points share the same two regional masks and reuse the newest one next quarter',async()=>{
 let redraws=0,clock=now,checks=0;
 const calls=[],rgba=new Uint8Array(640*640*4);
 for(let i=0;i<rgba.length;i+=4){rgba[i+1]=192;rgba[i+3]=255;}
 const service=S.create({now:()=>clock,online:()=>true,changed(){redraws++;},
  source:{async lastMask(){checks++;return clock-1500;},async readMask(area,t){calls.push(t);return rgba;}}});
 const freezing={...fog,weather_code:48};assert.equal(service.at(freezing,...meg),freezing);
 assert.equal(checks,0);
 for(const point of [meg,sal,mag])assert.equal(service.at(current,...point),current);
 await settle();
 assert.deepEqual(calls,[time-900,time-1800]);assert.equal(checks,1);assert.equal(redraws,1);
 assert.equal(label(service.at(current,...meg)),'Ciel dégagé');
 clock+=900;
 service.at({...current,time:time+900},...meg);await settle();
 assert.deepEqual(calls,[time-900,time-1800,time]);assert.equal(redraws,2);
});
test('Offline, unavailable satellite and cancellation all preserve original data',async()=>{
 let online=false,queries=0,redraws=0,signal;
 const service=S.create({now:()=>now,online:()=>online,changed(){redraws++;},source:{
  async lastMask(s){queries++;signal=s;return time-900;},async readMask(){throw Error('offline');}}});
 assert.equal(service.at(current,...meg),current);assert.equal(queries,0);
 online=true;service.at(current,...meg);service.suspend();assert.ok(signal.aborted);
 await settle();service.at(current,...meg);await settle();
 assert.equal(service.at(current,...meg),current);assert.equal(queries,2);assert.equal(redraws,0);
});
function pixels(r,g,b){
 const rgba=new Uint8Array(4*640*640);
 for(let i=0;i<rgba.length;i+=4){rgba[i]=r;rgba[i+1]=g;rgba[i+2]=b;rgba[i+3]=255;}
 return rgba;
}
const slot=time+1800,clock=slot+340;
const scans=()=>({latest:frame(slot-900),previous:frame(slot-1800)});
const fci=(r=114,g=13,b=151)=>({time:slot-1500,layer:'rgb_fog',rgba:pixels(r,g,b)});
const afterSunset={...fog,time:slot,is_day:0,relative_humidity_2m:87,weather_code:1,
 cloud_cover:88,cloud_cover_low:88,visibility:4700,sunHour:0,sunPrior:145.23};
test('17:15 CET · no minimum sunshine, model cloud ceiling, or specific town required for the infrared check',()=>{
 const pair=scans(),scene=fci();
 for(const [coords,delta] of [[meg,{visibility:2060,relative_humidity_2m:97,cloud_cover:46,cloud_cover_low:46,sunHour:477.19}],
   [sal,{cloud_cover:22,cloud_cover_low:21,cloud_cover_mid:2,weather_code:2,relative_humidity_2m:85,sunHour:228.07}],
   [mag,{}],[[45.91,6.52],{cloud_cover:94,cloud_cover_low:92}]]){
  const c=Object.freeze({...afterSunset,...delta});
  assert.ok(S.candidate(c,...coords,clock));
  assert.equal(S.resolve(c,...coords,pair,clock),c);
  const next=S.resolve(c,...coords,pair,clock,scene);
  assert.equal(label(next),'Nuit dégagée');
  assert.equal(next.fciTime,slot-1500);assert.equal(next.fciNight,true);
  assert.equal(next.clearMaskTime,slot-900);
  assert.equal(next.cloud_cover,delta.cloud_cover_mid??(delta.cloud_cover===94?2:0));
  assert.equal(c.fciTime,undefined);
 }
});
test('MTG independently rejects stratus even if the two coarser masks and sunshine favour clearing',()=>{
 const c={...afterSunset,weather_code:2,cloud_cover:66,cloud_cover_low:66,sunHour:1600};
 const pair=scans();
 assert.equal(label(S.resolve(c,...mag,pair,clock)),'Nuit dégagée');
 for(const scene of [fci(149,152,126),fci(148,185,130),fci(0,0,0),fci(255,255,255),fci(211,20,0)]){
  assert.equal(S.resolve(c,...mag,pair,clock,scene),c);
 }
 const edge=fci();edge.rgba[4*(640*306+339)+1]=185;
 assert.equal(S.resolve(c,...mag,pair,clock,edge),c);
 assert.equal(label(S.resolve(c,...sal,pair,clock,edge)),'Nuit dégagée');
});
test('A clear infrared neighbourhood never overrules recent cloud, protected weather or incomplete visibility',()=>{
 const pair=scans(),scene=fci();
 for(const delta of [{visibility:null},{visibility:1000},{visibility:1999},{weather_code:48},{weather_code:45,relative_humidity_2m:97},
   {weather_code:71},{weather_code:95},{relative_humidity_2m:98},{precipitation:.1},{rain:.01},{showers:.1},{snowfall:.1},
   {cloud_cover_mid:23},{cloud_cover_high:50}]){
  const c={...afterSunset,...delta};
  assert.equal(S.resolve(c,...mag,pair,clock,scene),c);
 }
 assert.equal(S.resolve(afterSunset,...mag,null,clock,scene),afterSunset);
 pair.previous.clear[640*306+337]=0;
 assert.equal(S.resolve(afterSunset,...mag,pair,clock,scene),afterSunset);
 pair.previous=null;
 assert.equal(label(S.resolve(afterSunset,...mag,pair,clock,scene)),'Nuit dégagée');
 pair.latest.clear[640*306+337]=0;
 assert.equal(S.resolve(afterSunset,...mag,pair,clock,scene),afterSunset);
});
test('No forecast, invalid timestamp or missing image can substitute for a fresh FCI scan',()=>{
 const pair=scans(),scene=fci();
 for(const delta of [{time:slot+900},{time:slot-1},{time:slot-2700},{layer:'ir108'},{rgba:new Uint8Array(8)}]){
  assert.equal(S.resolve(afterSunset,...mag,pair,clock,{...scene,...delta}),afterSunset);
 }
 assert.equal(S.resolve(afterSunset,...mag,pair,slot+900,scene),afterSunset);
 assert.equal(S.resolve(afterSunset,...mag,pair,slot+899,scene).fciTime,scene.time);
});
test('Daytime uses the visible scene and retains the sun symbol without assigning it after sunset',()=>{
 const day={...afterSunset,is_day:1};
 const pair=scans();
 const visible={...fci(41,49,85),layer:'rgb_cloudtype'};
 const yes=S.resolve(day,...mag,pair,clock,visible);
 assert.equal(label(yes),'Ciel dégagé');assert.equal(yes.fciNight,false);
 for(const rgba of [pixels(51,168,173),pixels(10,4,0),pixels(12,180,13)]){
  assert.equal(S.resolve(day,...mag,pair,clock,{...visible,rgba}),day);
 }
});
test('Current screen can retry immediately and refresh the FCI image while MSG times are unchanged',async()=>{
 let timeNow=clock,scan=slot-1500,queries=0,images=0,redraws=0;
 const green=pixels(0,192,0);
 const service=S.create({now:()=>timeNow,online:()=>true,changed(){redraws++;},source:{
  async lastMask(){return slot-900;},async readMask(){images++;return green;},
  async lastScene(){queries++;return {time:scan,layer:'rgb_fog'};},
  async readScene(){if(queries===1)throw Error('timeout');return queries===2?fci().rgba:pixels(141,199,127);}
 }});
 const read=()=>service.at(afterSunset,...mag);
 read();await settle();assert.equal(read(),afterSunset);
 service.retry();read();await settle();
 assert.equal(label(read()),'Nuit dégagée');assert.equal(images,2);assert.equal(queries,2);
 timeNow+=190;scan+=600;read();await settle();
 assert.equal(read(),afterSunset);assert.equal(images,2);assert.equal(redraws,3);
});
test('A restart can reuse a recent regional scan with no network. A later cloud or expiry cancels the effect',async()=>{
 const mask=pixels(0,192,0),archive=[{time:slot-900,layer:'clm',rgba:mask},fci(),{time:slot-1800,layer:'clm',rgba:mask}];
 let instant=clock,online=false;
 const service=S.create({now:()=>instant,online:()=>online,source:{
  async restoreSky(){return archive;},async lastMask(){return slot;},async readMask(){return pixels(255,255,255);}
 }});
 const read=()=>service.at(afterSunset,...mag);
 read();await settle();assert.equal(label(read()),'Nuit dégagée');
 instant=slot+910;assert.equal(read(),afterSunset);
 instant=clock;online=true;read();await settle();assert.equal(read(),afterSunset);
});
