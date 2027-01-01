/* Radar RZC de MétéoSuisse (CC BY). Projection et couleurs propres à Météo74. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SwissRadar=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const COLLECTION='https://data.geo.admin.ch/api/stac/v1/collections/ch.meteoschweiz.ogd-radar-precip';
const clean=s=>String(s??'').replace(/\\x00/g,'').replace(/\0/g,'');
function timestamp(name,product="RZC"){
 const pattern=product==='CPC'?/^cpc(\d{2})(\d{3})(\d{2})(\d{2})[a-z0-9]*_00060\.001\.h5$/i:/^rzc(\d{2})(\d{3})(\d{2})(\d{2})[a-z0-9]*\.[a-z0-9]+\.h5$/i;
 const m=pattern.exec(name);
 if(!m||+m[2]<1||+m[2]>366||+m[3]>23||+m[4]>59)return null;
 const year=2000+Number(m[1]),ms=Date.UTC(year,0,Number(m[2]),Number(m[3]),Number(m[4]));
 return new Date(ms).getUTCFullYear()===year?ms/1000:null;
}
function framesFromItems(items,now=Date.now()/1000,product="RZC"){
 const found=new Map();
 for(const item of items)for(const [name,asset] of Object.entries(item?.assets||{})){
  const time=timestamp(name,product);if(time===null||time>now+60||time<now-24*3600)continue;
  let url;try{url=new URL(asset.href);}catch{continue;}
  if(url.protocol!=='https:'||url.hostname!=='data.geo.admin.ch'||!url.pathname.startsWith('/ch.meteoschweiz.ogd-radar-precip/'))continue;
  found.set(time,{time,url:url.href});
 }
 const all=[...found.values()].sort((a,b)=>a.time-b.time),latest=all.at(-1)?.time;
 return all.filter(f=>f.time>=latest-2*3600).slice(-25);
}
async function loadFrames(fetchJSON,signal,product="RZC"){
 const now=Date.now(),day=ms=>new Date(ms).toISOString().slice(0,10).replaceAll('-','');
 const today=await fetchJSON(COLLECTION+'/items/'+day(now)+'-ch',signal,25000).catch(e=>{if(signal?.aborted)throw e;return null;});
 let items=[today];
 if(new Date(now).getUTCHours()<3||!framesFromItems(items,now/1000,product).length){
  try {items.push(await fetchJSON(COLLECTION+'/items/'+day(now-86400000)+'-ch',signal,25000));}
  catch(error){if(signal?.aborted||!framesFromItems(items,now/1000,product).length)throw error;}
 }
 const frames=framesFromItems(items,now/1000,product);if(!frames.length)throw Error('Aucune image suisse disponible');return frames;
}
const hour=3600000,cacheKey='obs-daily-cpc-v1';
function utcDay(ms){return new Date(ms).toISOString().slice(0,10).replaceAll('-','');}
// CPC is a rolling hour. Select just the 24 disjoint windows ending at
// exact UTC hours, independently of the two-hour animation catalogue.
async function dailyFiles(fetchJSON,signal,times){
 const files=new Map(),days=new Set(times.map(utcDay));
 await Promise.all([...days].map(async day=>{
  const id=day+'-ch';
  let item;
  try{item=await fetchJSON(COLLECTION+'/items/'+id,signal,12000);}catch{return;}
  if(item?.id&&item.id!==id)return;
  for(const [name,asset] of Object.entries(item?.assets||{})){
   const time=timestamp(name,'CPC');
   if(time===null||time%3600||!times.includes(time*1000)||utcDay(time*1000)!==day)continue;
   const href='https://data.geo.admin.ch/ch.meteoschweiz.ogd-radar-precip/'+id+'/'+name;
   if(asset?.href===href)files.set(time*1000,href);
  }
 }));
 return files;
}
function checkWindow(f,end){
 const data=f.get('dataset1/what').attrs;
 function check(day,time,expected){
  if(day==null&&time==null)return;
  const iso=new Date(expected).toISOString();
  if(clean(day)!==utcDay(expected)||clean(time)!==iso.slice(11,19).replaceAll(':',''))throw Error('Heure du cumul incohérente');
 }
 check(data.startdate,data.starttime,end-hour);
 check(data.enddate,data.endtime,end);
 let root;
 try{root=f.get('what')?.attrs;}catch{/* Optional ODIM metadata. */}
 check(root?.date,root?.time,end);
}
function decode(buffer,hdf5,proj4,product="RZC",end){
 const f=new hdf5.File(buffer),where=f.get('where').attrs,what=f.get('dataset1/data1/what').attrs;
 const dataset=f.get('dataset1/data1/data'),shape=dataset.shape;
 const width=Number(where.xsize),height=Number(where.ysize),dx=Number(where.xscale),dy=Number(where.yscale);
 const matches=product==='CPC'?clean(what.quantity)==='ACRR'&&clean(f.get('dataset1/what').attrs.prodname)==='CHCPC_00060':clean(what.quantity)==='RATE'&&clean(what.unit)==='mm/h';
 if(!matches||shape[0]!==height||shape[1]!==width||width*height>2000000||width<1||height<1||dx<=0||dy<=0)throw Error('Format radar non reconnu');
 if(product==='CPC'&&end!==undefined)checkWindow(f,end);
 const projection=proj4('EPSG:4326',clean(where.projdef));
 const ul=projection.forward([where.UL_lon,where.UL_lat]),lr=projection.forward([where.LR_lon,where.LR_lat]);
 // The ODIM corner coordinates are rounded WGS84 values (a few metres).
 // The Swiss grid is anchored to whole kilometre coordinates in LV95.
 const x0=Math.round(ul[0]/dx)*dx,y0=Math.round(ul[1]/dy)*dy;
 if(Math.abs(lr[0]-(x0+width*dx))>dx/20||Math.abs(lr[1]-(y0-height*dy))>dy/20)throw Error('Projection radar incohérente');
 const raw=dataset.value,values=new Float32Array(raw.length),gain=Number(what.gain),offset=Number(what.offset);
 if(!Number.isFinite(gain)||!Number.isFinite(offset))throw Error('Échelle radar invalide');
 for(let i=0;i<raw.length;i++)values[i]=raw[i]===what.undetect?0:!Number.isFinite(raw[i])||raw[i]===what.nodata?NaN:raw[i]*gain+offset;
 return {width,height,dx,dy,x0,y0,projection,values,key:[width,height,dx,dy,x0,y0,clean(where.projdef)].join('|')};
}
function cell(frame,longitude,latitude){const [e,n]=frame.projection.forward([longitude,latitude]);const col=Math.floor((e-frame.x0)/frame.dx),row=Math.floor((frame.y0-n)/frame.dy);return col<0||row<0||col>=frame.width||row>=frame.height?-1:row*frame.width+col;}
function valueAt(frame,longitude,latitude){const i=cell(frame,longitude,latitude);return i<0?NaN:frame.values[i];}
// Interpolate between pixel centres without inventing a measurement
// inside a gap. A missing neighbour is omitted, a dry one counts as zero.
function sampleCPC(frame,points){
 const {width,height,x0,y0,dx,dy,projection,values}=frame;
 const samples=new Uint16Array(points.length).fill(65535);
 for(let i=0;i<points.length;i++){
  const [lat,lon]=points[i];
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)continue;
  const [e,n]=projection.forward([lon,lat]),x=(e-x0)/dx,y=(y0-n)/dy;
  if(!(x>=0&&y>=0&&x<width&&y<height))continue;
  const center=values[Math.floor(y)*width+Math.floor(x)];
  if(!Number.isFinite(center)||center<0)continue;
  const left=Math.floor(x-.5),top=Math.floor(y-.5);
  let sum=0,mass=0;
  for(let r=top;r<=top+1;r++)for(let c=left;c<=left+1;c++){
   if(r<0||r>=height||c<0||c>=width)continue;
   const v=values[r*width+c];
   if(!Number.isFinite(v)||v<0)continue;
   const w=(1-Math.abs(x-c-.5))*(1-Math.abs(y-r-.5));
   sum+=v*w;mass+=w;
  }
  if(mass>0)samples[i]=Math.min(65534,Math.round(100*sum/mass));
 }
 return samples;
}
// Store only the point samples, in hundredths of a millimetre. The point
// coordinates and ordering must still match when a grid is renewed.
function expandCPC(encoded,length){
 if(typeof encoded!=='string'||encoded.length!==4*Math.ceil(length*2/3))return null;
 const raw=atob(encoded);
 if(raw.length!==2*length)return null;
 const row=Array.from({length},(_,i)=>{
  const v=raw.charCodeAt(2*i)+256*raw.charCodeAt(2*i+1);
  return v===65535?null:v/100;
 });
 return row.some(Number.isFinite)?row:null;
}
async function readCPC(worker,url,time,points,signal){
 const response=await fetch(url,{signal,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
 if(!response.ok||Number(response.headers?.get?.('Content-Length'))>4000000){
  await response.body?.cancel();throw Error('Cumul indisponible');
 }
 const bytes=await response.arrayBuffer();
 if(signal.aborted||bytes.byteLength>4000000)throw Error('Cumul indisponible');
 return new Promise((resolve,reject)=>{
  const fail=()=>reject(Error('Cumul illisible'));
  signal.addEventListener('abort',fail,{once:true});
  worker.onerror=worker.onmessageerror=fail;
  worker.onmessage=({data})=>{
   if(data?.time!==time||data.samples?.byteLength!==2*points.length)return fail();
   resolve(btoa(String.fromCharCode(...new Uint8Array(data.samples))));
  };
  worker.postMessage({bytes,time,points},[bytes]);
 });
}
async function dailyCPC(fetchJSON,signal,end,points,storage,previous=false){
 // Do not evict today's samples when requesting the previous UTC window.
 const key=previous?cacheKey+'-previous':cacheKey;
 if(!Number.isSafeInteger(end)||end%hour||end>Date.now()||end<24*hour||
    !Array.isArray(points)||!points.length||points.length>4096||!points.every(p=>Array.isArray(p)&&p.length===2))
  throw Error('Fenêtre radar invalide');
 const times=Array.from({length:24},(_,i)=>end-(23-i)*hour);
 const hours=Array(24).fill(null),rows=Array(24).fill(null),grid=JSON.stringify(points);
 let saved;
 try{saved=storage?.get(key,null);}catch{/* Cache optional. */}
 if(saved?.grid===grid&&Number.isSafeInteger(saved.time)&&saved.time%hour===0&&Array.isArray(saved.rows)){
  const shift=(end-saved.time)/hour;
  for(let i=0;i<24;i++)try{
   const encoded=saved.rows[i+shift];
   hours[i]=expandCPC(encoded,points.length);
   if(hours[i])rows[i]=encoded;
  }catch{/* Fetch this hour again. */}
 }
 const restored=hours.filter(Boolean).length;
 const ctl=new AbortController(),cancel=()=>ctl.abort(),limit=setTimeout(cancel,45000);
 if(signal?.aborted)cancel();else signal?.addEventListener('abort',cancel,{once:true});
 try{
  const missing=times.filter((t,i)=>!hours[i]);
  if(!ctl.signal.aborted&&missing.length&&typeof Worker!=='undefined'){
   const files=await dailyFiles(fetchJSON,ctl.signal,missing);
   const queue=missing.filter(t=>files.has(t));
   async function lane(){
    let worker;
    try{
     while(!ctl.signal.aborted&&queue.length){
      if(!worker)try{worker=new Worker('observations-rain-worker.js');}catch{return;}
      const time=queue.pop(),index=times.indexOf(time),request=new AbortController();
      const abort=()=>request.abort(),timeout=setTimeout(abort,12000);
      ctl.signal.addEventListener('abort',abort,{once:true});
      try{
       const encoded=await readCPC(worker,files.get(time),time,points,request.signal);
       hours[index]=expandCPC(encoded,points.length);
       if(hours[index])rows[index]=encoded;
      }catch{worker.terminate();worker=null;}
      finally{clearTimeout(timeout);ctl.signal.removeEventListener('abort',abort);}
     }
    }finally{worker?.terminate();}
   }
   await Promise.all(Array.from({length:Math.min(3,queue.length)},lane));
  }
 }finally{
  clearTimeout(limit);signal?.removeEventListener('abort',cancel);
 }
 if(signal?.aborted)throw signal.reason||Error('Annulé');
 const count=hours.filter(Boolean).length;
 if(count>restored)
  try{storage?.set(key,{grid,time:end,rows});}catch{/* Local storage may be full. */}
 return {time:end,hours,count};
}
return {timestamp,framesFromItems,loadFrames,decode,cell,valueAt,dailyCPC,sampleCPC};
});
