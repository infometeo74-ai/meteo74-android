/* Small regional views of Carte. The worker only receives the same validated
   observations as the full map, never URLs, coordinates of the user or DOM. */
(function(root){
'use strict';
const choices=[
 ['temp','Températures','Température actuelle en °C'],
 ['rain','Précipitations','Cumul sur 1 h en mm'],
 ['snow','Neige au sol','Hauteur estimée en cm'],
 ['fresh','Neige fraîche','Neige des dernières 24 h après fonte en cm'],
 ['wind','Vent moyen','Vitesse en km/h'],
 ['gust','Rafales','Vitesse en km/h'],
 ['humidity','Humidité','Humidité relative en %'],
 ['pressure','Pression','Au niveau de la mer en hPa']
].map(([id,name,sub])=>({id,name,sub}));
const snow=k=>k==='snow'||k==='fresh';
const merc=lat=>Math.asinh(Math.tan(lat*Math.PI/180));
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi));
const towns=[['Annecy',6.1294,45.8993],['Chamonix',6.8693,45.9237],
 ['Thonon',6.4777,46.3733],['Annemasse',6.2341,46.1933],
 ['Cluses',6.5808,46.0603],['Bonneville',6.409,46.0778]];
// Preserve Web Mercator distances for both the weather image and vector
// outlines, including when a tile switches from one column to two.
function viewport(g,width,height){
 const top=merc(g.north),dy=top-merc(g.south),dx=(g.east-g.west)*Math.PI/180;
 const w=dx/dy*g.height,h=g.height;
 const x=lon=>(lon-g.west)/(g.east-g.west)*w;
 const y=lat=>(top-merc(lat))/dy*h;
 const scale=Math.min((width-10)/(x(7.05)-x(5.80)),(height-33)/(y(45.67)-y(46.42)));
 const left=width/2-x(6.425)*scale;
 const start=height/2+5-y(46.045)*scale;
 return {left,top:start,width:w*scale,height:h*scale,
  point:(lon,lat)=>[left+x(lon)*scale,start+y(lat)*scale]};
}
async function raster(key,data,R,fade,terrain){
 const {model,records,radar,now,bytes}=data;
 const {width:w,height:h}=R.grid,n=w*h;
 if(bytes.byteLength!==4*n||key==='fresh'&&!model?.fresh24)return null;
 const dem=R.terrain(bytes.slice(0,n*2)),distance=new Int16Array(bytes,n*2);
 for(let i=0;i<n;i++)if(fade(distance[i]/10,i)>0)dem[i]|=32768;
 let field;
 if(snow(key)){
  const sample=terrain&&await terrain.load()?terrain.sample:null;
  const args=[bytes,model,records,now,sample,fade];
  field=R.regionalSnow(...args)||R.localSnow(...args);
 }else field=R.regionalSurface(key,dem,records,model,radar,now);
 if(!field?.values)return null;
 const pixels=new Uint8ClampedArray(n*4);
 let covered=0;
 for(let i=0;i<n;i++){
  const x=i%w,y=Math.floor(i/w),z=dem[i]&32767;
  const dx=(dem[x?i-1:i]&32767)-(dem[x<w-1?i+1:i]&32767);
  const dy=(dem[y?i-w:i]&32767)-(dem[y<h-1?i+w:i]&32767);
  const light=clamp((dx+dy)*.082,-62,52);
  const altitude=clamp((z-420)/1800,0,1);
  // A dry cell retains its topography. Unavailable cells are hatched,
  // never encoded as 0 mm or 0 cm.
  const v=field.values[i],valid=Number.isFinite(v),alpha=fade(distance[i]/10,i);
  const value=key==='snow'?Math.round(v):key==='fresh'?Math.round(v*10)/10:v;
  const c=valid&&R.rgb(key,value);
  const trace=field.trace&&v<1.25?field.trace(R.cols[x],R.rows[y],z):0;
  const amount=snow(key)?R.snowAlpha(trace||key==='fresh'?v:value,key==='fresh',undefined,trace):(field.confidence?.[i]??(key==='temp'?218:194));
  const opacity=c?alpha*amount/255:0;
  if(valid&&distance[i]<=0)covered++;
  const shade=(!valid&&alpha&&(x+y)%8<2)?-35:light;
  const base=[113+altitude*90,152+altitude*54,143+altitude*74];
  for(let j=0;j<3;j++){
   const tone=opacity?base[j]*(1-opacity)+c[j]*opacity:base[j];
   pixels[i*4+j]=tone+shade*(1-opacity*.58);
  }
  pixels[i*4+3]=255;
 }
 return covered?pixels:null;
}
if(typeof importScripts==='function'&&!root.document){
 importScripts('radar-colors.js','observations-field.js','forecast-temperature.js');
 const R=root.ObservationField.regional();
 root.onmessage=async({data:{key,data}})=>{
  try{
   if(snow(key)&&!root.MeteoTerrain)importScripts('terrain-grid.js','valley-grid.js');
   const pixels=await raster(key,data,R,root.ForecastTemperature.fade,root.MeteoTerrain);
   root.postMessage({pixels},pixels?[pixels.buffer]:[]);
  }catch{root.postMessage({pixels:null});}
 };
 return;
}
const date=new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'numeric',timeZone:'Europe/Paris'});
const time=new Intl.DateTimeFormat('fr-FR',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Paris'});
function stamp(ms){
 if(!ms)return '';
 return (root.ObservationField.parisDay(ms)!==root.ObservationField.parisDay(Date.now())?date.format(ms)+' ':'')+time.format(ms);
}
function draw(entry,frame,place,g){
 const {canvas,node}=entry;
 const w=node.clientWidth,h=node.clientHeight;
 if(!w||!h||!frame)return;
 const scale=Math.min(2,root.devicePixelRatio||1);
 canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
 const ctx=canvas.getContext('2d'),v=viewport(g,w,h);
 ctx.scale(scale,scale);
 ctx.imageSmoothingEnabled=entry.key!=='rain';
 ctx.drawImage(frame.image,v.left,v.top,v.width,v.height);
 if(v.left>0||v.left+v.width<w){
  const edge=ctx.createLinearGradient(v.left,0,v.left+v.width,0);
  edge.addColorStop(0,'#1d4056');edge.addColorStop(.10,'#1d405600');
  edge.addColorStop(.90,'#1d405600');edge.addColorStop(1,'#1d4056');
  ctx.fillStyle=edge;ctx.fillRect(0,0,w,h);
 }
 const rings=frame.outline.geometry.coordinates;
 ctx.beginPath();
 for(const ring of rings){
  for(let i=0;i<ring.length;i++){
   const p=v.point(...ring[i]);
   if(i)ctx.lineTo(...p);else ctx.moveTo(...p);
  }
  ctx.closePath();
 }
 ctx.lineJoin='round';ctx.lineWidth=2.3;ctx.strokeStyle='#0c24397a';ctx.stroke();
 ctx.lineWidth=1;ctx.strokeStyle='#e7f8fff0';ctx.stroke();
 const occupied=[];
 function pin(x,y,r,c){
  ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);
  ctx.fillStyle=c;ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.5;ctx.stroke();
 }
 if(place&&Number.isFinite(place.longitude)&&Number.isFinite(place.latitude)){
  const [x,y]=v.point(place.longitude,place.latitude);
  if(x>=7&&x<=w-7&&y>31&&y<h-25){
   pin(x,y,4,'#007ce0');occupied.push([x-7,y-7,x+7,y+7]);
  }
 }
 const dark=document.documentElement.dataset.theme==='dark';
 const ink=dark?'#fff':'#000',halo=dark?'#061523':'#fff';
 const size=w<220?10:10.5,limit=Math.max(1,Math.ceil(w*h/23500));
 ctx.font='400 '+size+'px system-ui, sans-serif';ctx.textBaseline='middle';
 ctx.shadowColor=halo;ctx.shadowBlur=2*scale;
 let count=0;
 for(const [name,lon,lat] of towns){
  if(count>=limit)break;
  const [x,y]=v.point(lon,lat),width=ctx.measureText(name).width;
  if(x<6||x>w-6||y<31||y>h-25)continue;
  const offsets=x>w/2?[-width-5,5]:[5,-width-5];
  for(const off of offsets){
   const b=[Math.min(x-4,x+off-2),y-size*.8,Math.max(x+4,x+off+width+2),y+size*.8];
   if(b[0]<5||b[1]<27||b[2]>w-5||b[3]>h-23||occupied.some(a=>
    b[0]<a[2]&&b[1]<a[3]&&b[2]>a[0]&&b[3]>a[1]))continue;
   occupied.push(b);count++;
   ctx.fillStyle=ink;ctx.beginPath();ctx.arc(x,y,1.6,0,2*Math.PI);ctx.fill();
   ctx.lineWidth=.85;ctx.strokeStyle=halo;ctx.strokeText(name,x+off,y);
   ctx.fillText(name,x+off,y);
   break;
  }
 }
}
function create({observations,switchView,primary}){
 const F=root.ObservationField||require('./observations-field.js'),g=F.regional().grid;
 const entries=new Map(),frames=new Map(),queue=new Map();
 let worker,busy,deadline,idle,timer,paused=false,revision=0,checked=0,lastKeys='',manual=false;
 function repaint(entry){
  const frame=frames.get(entry.key);
  entry.canvas.hidden=!frame;
  entry.text.textContent=frame?(entry.base.classList.contains('compact-map')?frame.caption:frame.description):entry.pending?'Chargement…':'Indisponible';
  if(frame)draw(entry,frame,primary(),g);
 }
 const resize=root.ResizeObserver&&new ResizeObserver(rows=>{
  for(const {target} of rows){const e=entries.get(target);if(e)repaint(e);}
 });
 function receive(key,result){
  if(result)frames.set(key,result);else frames.delete(key);
  for(const e of entries.values())if(e.key===key){e.pending=false;repaint(e);}
 }
 function stopWorker(){
  clearTimeout(deadline);clearTimeout(idle);
  worker?.terminate();worker=null;busy=null;
 }
 function pump(){
  clearTimeout(idle);
  if(paused||busy)return;
  if(!queue.size){idle=setTimeout(stopWorker,3000);return;}
  const [key,task]=queue.entries().next().value;
  queue.delete(key);
  const {data}=task;
  busy=task;
  function failed(){
   if(busy!==task)return;
   stopWorker();receive(key,null);pump();
  }
  try{
   worker??=new Worker('dashboard-maps.js');
   worker.onerror=worker.onmessageerror=failed;
   deadline=setTimeout(failed,35000);
   worker.onmessage=({data:{pixels}})=>{
    if(busy!==task)return;
    clearTimeout(deadline);busy=null;
    if(pixels&&pixels.length===g.width*g.height*4){
     const image=document.createElement('canvas');
     image.width=g.width;image.height=g.height;
     image.getContext('2d').putImageData(new ImageData(pixels,g.width,g.height),0,0);
     const detail=key==='fresh'?'24 h':key==='rain'?'1 h':'';
     const caption=[detail,stamp(data.time)].filter(Boolean).join(' · ');
     const note=key==='rain'&&data.radar?'Radar':key==='fresh'&&data.model?.radarHours?
      'Radar '+data.model.radarHours+'/24 h':!data.model?'Relevés':data.model.reserve?'Secours':snow(key)?'Estimation':'';
     const description=[note,caption].filter(Boolean).join(' · ');
     const compact=note==='Secours'?'Secours · '+stamp(data.time):caption;
     receive(key,{image,caption:compact,description,outline:data.outline,signature:task.signature,at:data.now});
    }else receive(key,null);
    pump();
   };
   worker.postMessage({key,data});
  }catch{failed();}
 }
 function enqueue(key,data){
  if(!data){queue.delete(key);if(busy?.key===key)stopWorker();receive(key,null);pump();return;}
  const signature=[key,data.time,data.modelVersion,data.model?.time,data.model?.reserve,data.model?.cycle,data.model?.partial,
   data.model?.region?.partial,data.model?.radarHours,data.radar?.time,data.airTime,
   data.records.map(s=>s.id+':'+s.time+':'+s.values[key]).join('/'),Math.floor(data.now/300000)].join('|');
  if(frames.get(key)?.signature===signature||busy?.signature===signature||queue.get(key)?.signature===signature)return;
  queue.set(key,{key,data,signature});
  pump();
 }
 function run(){
  timer=null;
  if(paused||document.hidden)return;
  const keys=[...new Set([...entries.values()].filter(e=>e.visible).map(e=>e.key))].sort();
  const force=manual;manual=false;
  const now=Date.now();
  if(!keys.length){cancel();return;}
  for(const key of keys){
   const drawn=frames.get(key)?.at;
   if(drawn&&(drawn>now||now-drawn>600000||Math.floor(now/3600000)!==Math.floor(drawn/3600000))){
    frames.delete(key);
    for(const entry of entries.values())if(entry.key===key){entry.pending=true;repaint(entry);}
   }
  }
  if(!force&&keys.join()===lastKeys&&now>=checked&&now-checked<180000&&Math.floor(now/3600000)===Math.floor(checked/3600000))return;
  lastKeys=keys.join();checked=now;
  const id=++revision;
  for(const key of queue.keys())if(!keys.includes(key))queue.delete(key);
  if(busy&&!keys.includes(busy.key)){stopWorker();pump();}
  observations.previews(keys,force,(key,data)=>{
   if(!paused&&id===revision)enqueue(key,data);
  }).catch(()=>{if(id===revision)for(const key of keys)receive(key,null);});
 }
 function schedule(){
  if(!paused&&timer==null)timer=setTimeout(run,65);
 }
 const observer=root.IntersectionObserver&&new IntersectionObserver(rows=>{
  for(const {target,isIntersecting} of rows){
   const e=entries.get(target);if(e)e.visible=isIntersecting;
  }
  schedule();
 },{rootMargin:'100px'});
 function cancel(){
  ++revision;lastKeys='';manual=false;
  clearTimeout(timer);timer=null;queue.clear();stopWorker();
  observations.stopPreviews();
 }
 // Canvas labels cannot inherit a changed theme. Repaint cached images
 // without restarting the weather worker or the network requests.
 if(root.MutationObserver)new root.MutationObserver(()=>{
  for(const entry of entries.values())if(frames.has(entry.key))repaint(entry);
 }).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
 function remove(node){
  const e=entries.get(node);
  if(!e)return;
  observer?.unobserve(node);resize?.unobserve(node);entries.delete(node);
  e.base.remove();
  if(!entries.size){cancel();frames.clear();}else schedule();
 }
 function render(node,tile){
  const key=tile.ref,choice=choices.find(c=>c.id===key);
  let e=entries.get(node);
  if(!choice){remove(node);return;}
  if(e?.key!==key||e.base.parentNode!==node){
   remove(node);
   const base=document.createElement('div'),canvas=document.createElement('canvas');
   base.className='dash-map';canvas.hidden=true;canvas.setAttribute('aria-hidden','true');
   const title=document.createElement('strong'),text=document.createElement('span'),legend=document.createElement('small');
   title.textContent=choice.name;
   const metric=F.metrics[key];
   const bar=document.createElement('i');
   const colors=metric.colors;
   const stops=key==='rain'?colors.map((c,i)=>c+' '+100*i/colors.length+'% '+100*(i+1)/colors.length+'%'):colors;
   bar.style.background='linear-gradient(to right,'+stops.join(',')+')';
   legend.append(bar,metric.unit);
   base.append(canvas,title,text,legend);node.appendChild(base);
   e={node,base,canvas,text,key,visible:!observer,pending:true};
   entries.set(node,e);observer?.observe(node);resize?.observe(node);
  }
  e.base.classList.toggle('compact-map',tile.size==='s');
  repaint(e);schedule();
 }
 return {
  choices:()=>choices.map(c=>({...c})),render,remove,
  open(tile){
   if(!choices.some(c=>c.id===tile.ref))return;
   observations.selectMap(tile.ref);switchView('map');
  },
  refresh(force=false){
   paused=false;manual=manual||force;
   if(entries.size)schedule();
  },
  suspend(){paused=true;cancel();}
 };
}
if(typeof module==='object'&&module.exports)module.exports={choices,viewport,raster,create};
else root.DashboardMaps={create};
})(globalThis);
