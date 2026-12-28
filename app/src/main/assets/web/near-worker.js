'use strict';
importScripts('vendor/hdf5.js','vendor/proj4.js','swiss-radar.js','near-rain.js');
const cache=new Map(),cells=new Map();
let pair;
async function request(url){
 const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer'});
 if(!r.ok)throw Error('Radar indisponible');
 return r;
}
async function scan(frame){
 if(!frame)return null;
 if(!cache.has(frame.time)){
  const bytes=await (await request(frame.url)).arrayBuffer();
  cache.set(frame.time,SwissRadar.decode(bytes,hdf5,proj4));
 }
 return cache.get(frame.time);
}
async function read(points){
 const list=await SwissRadar.loadFrames(async url=>(await request(url)).json());
 const last=list.at(-1),time=last.time;
 const now=Date.now()/1000;
 if(!Number.isFinite(time)||now-time>720||time>now+60)return null;
 for(const t of cache.keys())if(t<time-300)cache.delete(t);
 const [b,a]=await Promise.all([scan(last),scan(list.find(f=>f.time===time-300)).catch(()=>null)]);
 if(b.dx!==1000||b.dy!==1000)return null;
 const old=a&&a.key===b.key?a.values:null;
 // One motion estimate per 1 km cell, even when several towns share it.
 // Invalidate estimates if a previously missing earlier scan becomes available.
 const key=time+':'+!!old;
 if(key!==pair){cells.clear();pair=key;}
 function sample(p){
  const i=SwissRadar.cell(b,p.longitude,p.latitude),w=b.width,x=i%w,y=Math.floor(i/w);
  if(!Number.isInteger(i)||Math.min(x,y,w-1-x,b.height-1-y)<46)return null;
  if(!cells.has(i))cells.set(i,{time,covered:!!old&&Number.isFinite(b.values[i]),
   lead:NearRain.track(old,b.values,w,i)});
  return cells.get(i);
 }
 return Array.isArray(points)?points.map(sample):sample(points);
}
self.onmessage=e=>read(e.data).then(data=>postMessage(data)).catch(()=>postMessage(null));
