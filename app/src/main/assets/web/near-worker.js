'use strict';
importScripts('vendor/hdf5.js','vendor/proj4.js','swiss-radar.js','near-rain.js');
const cache=new Map();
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
async function read(p){
 const list=await SwissRadar.loadFrames(async url=>(await request(url)).json());
 const last=list.at(-1),time=last.time;
 if(Date.now()/1000-time>720)return null;
 for(const t of cache.keys())if(t<time-300)cache.delete(t);
 const [b,a]=await Promise.all([scan(last),scan(list.find(f=>f.time===time-300)).catch(()=>null)]);
 const i=SwissRadar.cell(b,p.longitude,p.latitude),w=b.width,x=i%w,y=Math.floor(i/w);
 if(Math.min(x,y,w-1-x,b.height-1-y)<46||b.dx!==1000||b.dy!==1000)return null;
 return {time,covered:a?.key===b.key&&Number.isFinite(b.values[i]),lead:NearRain.track(a?.key===b.key?a.values:null,b.values,w,i)};
}
self.onmessage=e=>read(e.data).then(data=>postMessage(data)).catch(()=>postMessage(null));
