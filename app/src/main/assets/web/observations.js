(function(root){
'use strict';
const Field=root.ObservationField,{grid,metrics}=Field;
const bounds=[[grid.south,grid.west],[grid.north,grid.east]];
const domain=[[45.679,5.802],[46.411,7.048]];
const formatter=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:1});
const amountFormatter=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:2});
const when=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const clock=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'});
const stamp=t=>when.format(t).replace(' à ',' · ');
const minute=60000,hour=60*minute;
const recent=(time,age)=>Number.isFinite(time)&&time>Date.now()-age&&time<=Date.now()+minute;
const fieldTime=()=>Math.floor(Date.now()/hour)*hour;
const previousCycle=frame=>Number.isFinite(frame?.cycle)&&frame.cycle<Math.floor(fieldTime()/(3*hour))*3*hour;
const dayName=new Intl.DateTimeFormat('fr-FR',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'});
const dayLabel=day=>dayName.format(Date.parse(day+'T00:00:00Z'));
const filters=['temp','rain','wind','gust','humidity','pressure','snow'];
const views=['weather',...filters];
// A delayed rain series, snow post or indicative thermometer must not
// make an unrelated map look stale. Details stay in the station list.
function missingNetworks(snapshot,key){
 const missing=new Set(snapshot?.missing||[]);
 if(key==='rain')for(const name of snapshot?.rainMissing||[])missing.add(name);
 return [...missing].filter(name=>{
  if(key==='temp'&&name==='Météo-France · LiveStation'&&Array.isArray(snapshot?.thermometerGaps))return false;
  if(name==='SLF manuel'||name==='MétéoSuisse neige')return false;
  if(name==='Sensor.Community')return key==='pressure'||key==='humidity';
  if(name==='CREA Mont-Blanc'||name==='Vallée d’Aoste'||name==='Datalakes')return key==='temp';
  if(name==='FFVL'||name==='SLF IMIS')return key==='temp'||key==='wind'||key==='gust'||(key==='humidity'&&name==='SLF IMIS');
  if(name==='METAR')return key==='temp'||key==='wind'||key==='gust';
  return true;
 }).map(name=>String(name).split(' · ')[0]);
}
function raster(draw){
 const canvas=document.createElement('canvas');canvas.width=grid.width;canvas.height=grid.height;
 const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(canvas.width,canvas.height);
 draw(pixels.data);ctx.putImageData(pixels,0,0);return canvas.toDataURL('image/png');
}
function relief(dem){
 return raster(px=>{
  for(let i=0;i<dem.length;i++){
   const x=i%grid.width,y=Math.floor(i/grid.width),z=dem[i]&32767;
   const left=dem[x>0?i-1:i]&32767,above=dem[y>0?i-grid.width:i]&32767;
   const light=Math.max(-54,Math.min(44,(left-z)*.22+(above-z)*.28));
   const mountain=Math.min(1,z/3600);
   px[i*4]=203+mountain*18+light;px[i*4+1]=218+mountain*8+light;px[i*4+2]=208+mountain*17+light;px[i*4+3]=225;
  }
 });
}
function colored(metric,values,confidence,trace,dem){
 return raster(px=>{
  for(let i=0;i<values.length;i++)if(Number.isFinite(values[i])){
   const value=metric==='snow'?Math.round(values[i]):metric==='fresh'?Math.round(values[i]*10)/10:values[i];
   const c=Field.rgb(metric,value),j=i*4;
   if(!c)continue;
   px[j]=c[0];px[j+1]=c[1];px[j+2]=c[2];
   const thin=trace&&values[i]<1.25?trace(Field.cols[i%grid.width],Field.rows[Math.floor(i/grid.width)],dem[i]&32767):0;
   px[j+3]=metric==='fresh'?Field.snowAlpha(values[i],true):metric==='snow'?Field.snowAlpha(values[i],false,undefined,thin):
    confidence?confidence[i]:metric==='temp'?232:values[i]===0?145:220;
  }
 });
}
// Keep traces wet and avoid rounding a value into the next colour band,
// both in the popup and when reloading a cached accumulation.
function rainHundredths(mm){
 if(!Number.isFinite(mm)||mm<0)return 65535;
 if(mm===0)return 0;
 const n=Math.max(1,Math.min(65534,Math.round(mm*100)));
 return mm<n/100&&metrics.rain.stops.includes(n/100)?n-1:n;
}
function compactRain(values){
 const bytes=new Uint8Array(values.length*2),view=new DataView(bytes.buffer);
 for(let i=0;i<values.length;i++)view.setUint16(i*2,rainHundredths(values[i]),true);
 let raw='';for(let i=0;i<bytes.length;i+=4096)raw+=String.fromCharCode(...bytes.subarray(i,i+4096));
 return btoa(raw);
}
function expandRain(encoded,size){
 const bytes=atob(encoded);
 if(bytes.length!==size*2)throw Error('Cumul incomplet');
 return Float32Array.from({length:bytes.length/2},(_,i)=>{const n=bytes.charCodeAt(i*2)+256*bytes.charCodeAt(i*2+1);return n===65535?NaN:n/100;});
}
function rainWorker(bytes,dem,signal){
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(Error('Annulé'));return;}
  const worker=new Worker('observations-rain-worker.js');
  const done=(error,result)=>{clearTimeout(timeout);signal.removeEventListener('abort',cancel);worker.terminate();error?reject(error):resolve(result);};
  const cancel=()=>done(Error('Annulé')),timeout=setTimeout(()=>done(Error('Délai dépassé')),20000);
  signal.addEventListener('abort',cancel,{once:true});
  worker.onmessage=e=>e.data.values?done(null,new Float32Array(e.data.values)):done(Error('Cumul illisible'));
  worker.onerror=()=>done(Error('Cumul illisible'));
  worker.postMessage({bytes,terrain:dem.buffer},[bytes]);
 });
}
function create({$,icon,escape,fetchJSON,storage,service,liveStations,currentSkies,skyAt,rememberMap}){
 let active=false,suspended=false,map,terrain,shape,demPromise,geometryError=false,layer,refreshNames,field=null,fieldKey='',popup;
 let metric='temp',resortStations=null,onStation=null,markers=null,lastQuery='',lastPanel=null;
 let selectedSite=null,thermometer=null;
 let sky,showingSky=false;
 let reliefLayer,reading,outline,snowSample,loadingSnowRelief;
 const bank={};
 const pending={},failed={};
 let lastModelAttempt=0,modelHour=null,interval;
 let snowSnapshot=storage.get('obs-snow-surface',null);
 let gauges=storage.get('obs-fresh-gauges',null);
 if(!Array.isArray(gauges?.stations))gauges=null;
 const inSnow=()=>metric==='snow';
 const inWind=()=>metric==='wind'||metric==='gust';
 const windCredit='© <a href="https://openwindmap.org" rel="noreferrer">contributeurs OpenWindMap</a>';
 function windSites(){
  return (liveStations?.peekWind?.()?.stations||[]).filter(s=>readable(s,metric)&&recent(s.time,30*minute));
 }
 let fresh=storage.get('obs-snow-fresh',false)===true;
 let duration=storage.get('obs-fresh-hours',24)===48?48:24;
 const inFresh=()=>inSnow()&&fresh;
 const snowCm=(v,x,y,h)=>(fresh||v<3&&(v>=.5||field?.trace?.(x,y,h)>=.05))?Math.round(v*10)/10:Math.round(v);
 const displayMetric=()=>inFresh()?'fresh':metric;
 function selectSnow(next,hours=24){
  if(!active||!inSnow()||fresh===next&&(!next||hours===duration))return;
  if(next){duration=hours;storage.set('obs-fresh-hours',duration);}
  fresh=next;storage.set('obs-snow-fresh',fresh);
  if(!fresh)cancel('daily');
  if(!twoDays())cancel('earlier');
  stopWorker();map.closePopup();clearLayer();fieldKey='';
  return refresh();
 }
 $('obs-snow-depth').onclick=()=>selectSnow(false);
 $('obs-snow-fresh').onclick=()=>selectSnow(true);
 $('obs-snow-fresh48').onclick=()=>selectSnow(true,48);
 const depthToggle=$('obs-depth-values');
 let showDepth=storage.get('obs-depth-values',false)===true;
 depthToggle.onclick=()=>{
  if(!inSnow())return;
  showDepth=!showDepth;
  storage.set('obs-depth-values',showDepth);
  depthToggle.setAttribute('aria-pressed',String(showDepth));
  (refreshNames?.repaint??refreshNames)?.();
 };
 const depths=root.MeteoSnowDepths?.create({catalog:root.SnowStations,posts:root.MeteoSnowPosts,storage,fetchJSON,Field});
 const reserve=root.MeteoMapReserve?.create({storage,fetchJSON,Field});
 let previewUpdate,backupHour;
 let frame=storage.get('obs-v3-model',null),freshFrame=Field.freshSnowFrame(frame);
 let extendedFresh;
 function correctedFresh(input,radar){
  const next=Field.freshSnowFrame(input,radar);
  // A refresh for another layer may have depth but no 24-hour total.
  // Retain a valid outer snowfall field only for this exact window.
  if(next&&!next.region&&freshFrame?.region?.time===next.time)next.region=freshFrame.region;
  return next;
 }
 let daily=null,dailyGrid='',dailyChecked=0,dailyHour=0,profileHour=0,modelVersion=0;
 const hasDepth=f=>Array.isArray(f?.fresh?.context?.depths);
 const dailyEnabled=()=>inSnow()&&!!root.SwissRadar?.dailyCPC&&(inFresh()||hasDepth(frame));
 const hasContext=f=>f?.fresh?.context?.time===f?.time&&Array.isArray(f?.fresh?.context?.rows);
 // Keep the gross frames intact for station reports and the depth
 // estimate. Only map views and their home previews request retention.
 let historyHour=0,previousRadar=null,previousGrid='',previousChecked=0,paired;
 const twoDays=()=>active&&inFresh()&&duration===48;
 function earlierFrame(){
  const t=fieldTime(),day=frame?.previousFresh;
  return frame?.time===t&&day?.time===t-24*hour&&day.fresh?.hours===24?day:null;
 }
 function snowMap(){
  const recent=currentModel('fresh');
  if(!recent||!twoDays())return recent;
  const prior=earlierFrame(),backup=reserve?.get('previousFresh',recent.time);
  if(paired&&paired.recent===recent&&paired.prior===prior&&paired.backup===backup&&paired.radar===previousRadar)
   return paired.model;
  const cpc=prior&&previousRadar?.time===prior.time&&previousGrid===JSON.stringify(Field.snowPoints(prior))?previousRadar:null;
  let earlier=Field.freshSnowFrame(prior,cpc);
  if(!earlier?.region&&backup?.time===recent.time-24*hour){
   if(R?.hasModel('snow',backup))earlier=earlier?{...earlier,region:backup}:backup;
  }
  const model=Field.twoDaySnowFrame(recent,earlier);
  paired={recent,prior,backup,radar:previousRadar,model};
  return model;
 }
 let meltCache;
 function freshForMap(gross){
  if(!gross)return gross;
  const now=Date.now(),end=gross.time,period=gross.previousDay?48:24;
  const backup=reserve?.get('retained'+period,end);
  if(meltCache?.gross===gross&&meltCache.frame===frame&&meltCache.live===snapshot&&
     meltCache.dem===terrain&&meltCache.backup===backup&&meltCache.radar===daily&&
     meltCache.prior===previousRadar)return meltCache.model;
  const radar=frame?.time===end&&daily?.time===end&&dailyGrid===JSON.stringify(Field.snowPoints(frame))?daily:null;
  const day=earlierFrame(),prior=day&&previousRadar?.time===day.time&&
   previousGrid===JSON.stringify(Field.snowPoints(day))?previousRadar:null;
  const model=Field.retainedFreshFrame(gross,frame,radar,snapshot?.stations,now,terrain,
   snapshot?.snowAir,liveStations?.radarStations?.(),prior,backup);
  meltCache={gross,frame,live:snapshot,dem:terrain,backup,radar:daily,prior:previousRadar,model};
  return model;
 }
 function loadPreviousRadar(force){
  const day=earlierFrame();
  if(!twoDays()||!day||!root.SwissRadar?.dailyCPC||!hasContext(day))return;
  const points=Field.snowPoints(day),key=JSON.stringify(points);
  if(previousGrid!==key||previousRadar?.time!==day.time){
   cancel('earlier');previousGrid=key;previousChecked=0;
   previousRadar={time:day.time,count:0};
  }
  if(previousRadar.count===24||!force&&recent(previousChecked,3*minute))return pending.earlier?.done;
  return load('earlier',async signal=>{
   const next=await root.SwissRadar.dailyCPC(fetchJSON,signal,day.time,points,storage,true);
   const current=earlierFrame();
   if(signal.aborted||!twoDays()||next?.time!==day.time||current?.time!==day.time||
      JSON.stringify(Field.snowPoints(current))!==key)return;
   previousChecked=Date.now();
   if(next.count>previousRadar.count){previousRadar=next;++modelVersion;fieldKey='';}
  });
 }
 function loadDaily(force,preview=false){
  if((!preview&&!dailyEnabled())||!freshFrame||!hasContext(frame)||frame.time!==fieldTime())return;
  const t=frame.time,points=Field.snowPoints(frame),gridKey=JSON.stringify(points);
  if(dailyGrid!==gridKey||dailyHour!==t){
   cancel('daily');daily=null;dailyGrid=gridKey;dailyHour=t;dailyChecked=0;
  }
  if(daily?.count===24||!force&&recent(dailyChecked,3*minute))return pending.daily?.done;
  return load('daily',async signal=>{
   render();
   const next=await root.SwissRadar.dailyCPC(fetchJSON,signal,t,points,storage);
   if(signal.aborted||(!preview&&!dailyEnabled())||next?.time!==fieldTime()||next.time!==frame.time||
      JSON.stringify(Field.snowPoints(frame))!==gridKey)return;
   dailyChecked=Date.now();
   if(!next.count||next.count<=(daily?.count||0))return;
   daily=next;freshFrame=correctedFresh(frame,daily);++modelVersion;fieldKey='';
  });
 }
 const R=Field.regional?.();
 let regionalBytes,regionalDem,regionalDistance,worker,workerTimer,layerMetric;
 function stopWorker(){
  if(worker){clearTimeout(workerTimer);worker.terminate();worker=null;fieldKey='';}
 }
 function compute(payload,done,cardSignal){
  let job;
  try{job=worker=new Worker('observations-region-worker.js');}catch{done(null);return;}
  const cancelCard=()=>{if(worker===job)stopWorker();};
  cardSignal?.addEventListener('abort',cancelCard,{once:true});
  const finish=data=>{
   cardSignal?.removeEventListener('abort',cancelCard);
   if(worker!==job)return;
   clearTimeout(workerTimer);job.terminate();worker=null;
   if(cardSignal){if(!active&&!cardSignal.aborted)done(data);}
   else if(active&&!suspended){done(data);render();}
  };
  workerTimer=setTimeout(()=>finish(null),30000);
  job.onmessage=({data})=>finish(data?.error?null:data);
  job.onerror=job.onmessageerror=()=>finish(null);
  try{job.postMessage(payload);}catch{finish(null);}
 }
 function clearLayer(){
  if(layer)map.removeLayer(layer);
  const old=layerMetric;
  layer=null;field=null;layerMetric=null;
  if(old)refreshNames?.();
 }
 function regionalLayer(model,records,acc,now,signature){
  // One model and one set of terrain-aware corrections for the entire viewport.
  const source=model?.region&&model.region.time===model.time&&R.hasModel(metric,model.region)?{...model.region,levels:model.levels,airPoints:model.airPoints}:model;
  const radar=acc?.values?.length===regionalDem.length?acc:null;
  if(layerMetric!==metric||(!source&&!radar&&!records.length))clearLayer();
  if(!source&&!radar&&!records.length)return;
  const g=R.grid;
  function paint({pixels,values,stations}){
   if(!active||fieldKey!==signature)return;
   const canvas=document.createElement('canvas');
   canvas.width=g.width;canvas.height=g.height;
   const ctx=canvas.getContext('2d'),image=ctx.createImageData(g.width,g.height);
   image.data.set(pixels);ctx.putImageData(image,0,0);
   clearLayer();
   field={values,stations:stations||records,spatial:R,dem:regionalDem};
   if(metric==='temp'){
    const query=R.temperatureQuery(regionalDem,records,source,now,field.stations);
    field.at=(lon,lat,z)=>{
     const v=query(lon,lat,z);
     return Number.isFinite(v)?v:values[R.indexAt(lon,lat)];
    };
   }
   layerMetric=metric;
   // Leaflet can position a canvas directly, without PNG encoding and a
   // second asynchronous image decode between two consecutive frames.
   const Canvas=L.ImageOverlay.extend({_initImage(){
    this._image=canvas;
    canvas.className='leaflet-image-layer'+(this._zoomAnimated?' leaflet-zoom-animated':'');
    canvas.style.pointerEvents='none';
    canvas.setAttribute('aria-label',metrics[metric].label);
   }});
   layer=new Canvas('',[[g.south,g.west],[g.north,g.east]],{pane:'obsField',interactive:false}).addTo(map);
   if(inRain())layer.getElement().style.imageRendering='pixelated';
   refreshNames?.();
   if(reading&&popup?.isOpen())popup.setContent(pointContent());
  }
  function fallback(){
   const {values,stations,confidence}=R.regionalSurface(metric,regionalDem,records,source,radar,now);
   const pixels=new Uint8ClampedArray(values.length*4);
   for(let i=0;i<values.length;i++){
    const alpha=root.ForecastTemperature.fade(regionalDistance[i]/10,i);
    if(!alpha||!Number.isFinite(values[i])){values[i]=NaN;continue;}
    const c=R.rgb(metric,values[i]);
    if(c)pixels.set([...c,alpha*(confidence?confidence[i]:metric==='temp'?218:values[i]===0?128:194)],i*4);
   }
   paint({pixels,values,stations});
  }
  compute({metric,bytes:regionalBytes,model:source,records,now,radar},data=>{
   if(data?.pixels&&data.values)paint(data);else fallback();
  });
 }
 // Keep at most one terrain solution per mode while the map is open.
 // Switching periods must not evict the ground snow profile.
 const savedSnow={};
 function snowLayer(model,records,now,signature){
  if(layerMetric!==metric)clearLayer();
  if(!model&&!records.length){clearLayer();return;}
  if(loadingSnowRelief&&!snowSample){fieldKey='';return;}
  const sample=snowSample;
  function paint(next){
   if(fieldKey!==signature||!active||suspended)return;
   clearLayer();layerMetric=metric;field=next;
   savedSnow[displayMetric()]={signature,model,field};
   if(!inFresh()&&(!model||model.time===fieldTime())&&depths&&field)depths.capture(field);
   layer=root.MeteoSnowLayer.attach(map,{pane:'obsField',field,fresh:inFresh(),dem:field.dem,onDraw:refreshNames?.repaint??refreshNames});
   refreshNames?.();
   if(reading&&popup?.isOpen())popup.setContent(pointContent());
  }
  const saved=savedSnow[displayMetric()];
  if(saved?.signature===signature&&saved.model===model){paint(saved.field);return;}
  delete savedSnow[displayMetric()];
  compute({metric,bytes:regionalBytes,model,records,now,prepareSnow:true,fine:!!sample,overview:true},data=>{
   if(fieldKey!==signature)return;
   const args=[regionalBytes,model,records,now,sample,root.ForecastTemperature.fade,
    {queryOnly:true,prepared:data?.snow}];
   const next=R.regionalSnow(...args)||R.localSnow(...args);
   if(next&&data?.background)next.overview=data.background;
   paint(next);
  });
 }
 let rain=null,rainChecked=0;
 let snapshot=liveStations?liveStations.peek():storage.get('obs-v1-live',null);
 if(!Array.isArray(snapshot?.stations))snapshot=null;
 if(!Array.isArray(snowSnapshot?.stations)||snowSnapshot.stations.some(s=>s?.source==='Météo-France · LiveStation'))snowSnapshot=null;
 const inRain=()=>metric==='rain';
 const currentRain=()=>recent(rain?.time,45*minute)?rain:null;
 function primaryModel(key){
  if(frame?.time!==fieldTime())return null;
  if(key==='fresh')return freshFrame;
  return Field.hasModel(key,frame)||(frame.region?.time===frame.time&&R?.hasModel(key,frame.region))?frame:null;
 }
 let groundCache;
 function groundModel(primary){
  if(!hasDepth(primary))return primary;
  const now=Date.now(),slot=Math.floor(now/(5*minute));
  if(groundCache?.primary!==primary||groundCache.radar!==daily||groundCache.live!==snapshot||
     groundCache.dem!==terrain||groundCache.slot!==slot){
   const radar=daily?.time===primary.time&&dailyGrid===JSON.stringify(Field.snowPoints(primary))?daily:null;
   const model=Field.groundSnowFrame(primary,radar,snapshot?.stations,now,terrain,
    snapshot?.snowAir,liveStations?.radarStations?.());
   groundCache={primary,radar:daily,live:snapshot,slot,dem:terrain,model};
  }
  return groundCache.model;
 }
 function currentModel(key=displayMetric()){
  if(key==='fresh'&&pending.field?.waitingForProfile)return null;
  const primary=primaryModel(key);
  if(!primary)return reserve?.get(key,fieldTime())||null;
  if(key==='snow')return groundModel(primary);
  if(!R||primary.region===undefined)return primary;
  if(key==='fresh'){
   if(primary.region)return primary;
   // The reserve has already been decoded as snowfall. Attach it only
   // after the central hourly radar samples have been matched in order.
   const outer=reserve?.get('fresh',primary.time);
   if(!outer?.fresh24||outer.time!==primary.time||!R.hasModel('snow',outer))return primary;
   if(extendedFresh?.primary!==primary||extendedFresh.model.region!==outer)
    extendedFresh={primary,model:{...primary,region:outer}};
   return extendedFresh.model;
  }
  const region=primary.region;
  if(region?.time===primary.time&&R.hasModel(key,region)&&region.values[key].every(Number.isFinite))return primary;
  // A valid central field must not prevent recovery of a missing outer layer.
  const backup=reserve?.get(key,primary.time);
  if(backup&&backup.time===primary.time&&backup.values[key]?.every(Number.isFinite))return {...primary,region:backup};
  return primary;
 }
 function complete(model,key=displayMetric()){
  if(key==='fresh'&&(!Field.hasModel('snow',model)||model.region?.values?.snow?.some(v=>!Number.isFinite(v))))return false;
  const snow=key==='snow'||key==='fresh';
  return model?.values?.[snow?'snow':key]?.every(Number.isFinite)&&(!snow||
   (model.snowElevation?.every(Number.isFinite)&&!model.snowValleys?.some(point=>!Number.isFinite(point?.[3]))));
 }
 function fit(){if(map){map.invalidateSize({pan:false});map.fitBounds(domain,{padding:[12,12],animate:false});}}
 function townReading(lng,lat,z){
  if(!field?.stations||!terrain||!Number.isFinite(z))return;
  const near=(field.spatial||Field).nearbyTemperature(lng,lat,field.dem||terrain,field.stations,Date.now(),z);
  if(near&&near.distance<=.3&&Math.abs(z-near.site.alt)<=50&&
     Field.tempUse(near.site)==='reference'&&recent(near.site.time,60*minute))return near.site;
 }
 function townTemperature([lat,lng]){
  if(metric!=='temp'||!field||!terrain)return;
  const k=(field.spatial||Field).indexAt(lng,lat);
  if(!Number.isFinite(field.values[k]))return;
  const z=root.MeteoTerrain?.sample(lat,lng)?.z??((field.dem||terrain)[k]&32767);
  const reading=townReading(lng,lat,z);
  if(reading)return formatter.format(reading.values.temp)+'°';
  const value=Number.isFinite(z)&&field.at?field.at(lng,lat,z):field.values[k];
  if(!Number.isFinite(value))return;
  // Keep the sign of a light frost even when rounding to whole degrees.
  const rounded=Math.abs(value)<1 ? Math.sign(value)*Math.max(.1,Math.round(Math.abs(value)*10)/10) : Math.round(value);
  return formatter.format(rounded||0)+'°';
 }
 function initMap(){
  if(map)return;
  map=L.map('obs-map',{attributionControl:true,zoomSnap:.25,zoomDelta:1,minZoom:7,maxZoom:19,scrollWheelZoom:false});
  map.attributionControl.setPrefix(false);
  markers=L.layerGroup().addTo(map);map.on('zoomend',drawFlakes);
  sky=root.MeteoCurrentMap?.create({map,$,storage,fetchJSON,currentSkies,stamp,escape,skyAt,rememberMap,
   local:(lat,lon)=>!!(terrain?.[Field.indexAt(lon,lat)]&32768),
   changed(){
    if(!reading||!popup?.isOpen())return;
    const next=pointContent();
    if(popup.getContent()!==next)popup.setContent(next);
  }});
  refreshNames=root.MeteoMapPlaces.attach(map,'tilePane',depthLabels,townTemperature,inSnow,
   ()=>active&&!suspended&&metric==='weather'?sky.draw:null);
  map.createPane('obsTerrain').style.zIndex=310;map.createPane('obsField').style.zIndex=325;
  map.createPane('obsLine').style.zIndex=335;
  map.createPane('obsHD').style.zIndex=330;
  fit();
  reliefLayer=root.MeteoTerrain?.attach(map,{pane:'obsHD'});
  L.control?.scale?.({position:'bottomleft',imperial:false,maxWidth:78}).addTo(map);
  map.on('click',inspect);
 }
 // Use the surface actually drawn, even where detailed terrain meets
 // the preview. A station label always keeps its published elevation.
 function snowHeight(lng,lat,level){
  const drawn=layer?.heightAt?.(lng,lat);
  if(Number.isFinite(drawn))return drawn;
  const spatial=field?.spatial||Field;
  return root.MeteoTerrain?.sample(lat,lng,level)?.z??spatial.snowTerrain?.(field?.dem||terrain,lng,lat);
 }
 // Anchor labels in map coordinates so a pan never moves them downhill.
 // Four-minute wind readings are drawn at their actual coordinates.
 // Never interpolate a ridge gust into the model field for an entire valley.
 function windLabels(labels,occupied,touches){
  const boxes=[],size=map.getSize(),key=metric;
  const sites=windSites().sort((a,b)=>a.id.localeCompare(b.id));
  for(const s of sites){
   const pos=L.latLng(s.lat,s.lon),{x,y}=map.latLngToContainerPoint(pos);
   const v=s.values[key],txt=formatter.format(Math.round(v*10)/10);
   const dir=s.values.dir,arrow=Number.isFinite(dir)&&dir>=0&&dir<=360&&v>0;
   const width=Math.max(26,txt.length*7+10+(arrow?12:0));
   const box=[x-width/2-2,y-13,x+width/2+2,y+13];
   if(box[0]<0||box[1]<0||box[2]>size.x||box[3]>size.y||occupied.some(b=>touches(box,b)))continue;
   const tag=document.createElement('b');
   if(arrow){
    // Wind direction describes its origin. Point downwind.
    const tip=document.createElement('i');tip.style.transform='rotate('+dir+'deg)';tag.append(tip);
   }
   tag.append(txt);
   const title=s.name+' · '+metrics[key].label+' '+txt+' km/h';
   const glyph=L.divIcon({className:'wind-reading',iconSize:[width,22],html:tag});
   L.marker(pos,{pane:'townNames',icon:glyph,title,alt:title,bubblingMouseEvents:false})
    .addTo(labels).on('click',()=>{if(metric===key)focusStation(s,key,false);});
   boxes.push(box);occupied.push(box);
  }
  return {boxes};
 }
 function depthLabels(labels,occupied,touches){
  if(active&&!suspended&&inWind())return windLabels(labels,occupied,touches);
  if(!active||!inSnow()||!showDepth||!field?.inside||!terrain)return;
  const {min,max}=map.getPixelBounds(),points=[],placed=[],boxes=[];
  const level=Number(layer?.getElement?.()?.dataset?.level)||9;
  function candidate(pos,priority,alt){
   const {lat,lng}=pos;
   if(!field.inside(lng,lat))return;
   const z=alt??snowHeight(lng,lat,level);
   const cm=snowCm(field.at(lng,lat,z),lng,lat,z);
   if(Number.isFinite(cm)&&(cm>0||priority<2||(inFresh()&&priority===2)))points.push({pos,cm,z,priority:priority+(cm===0?4:0)});
  }
  // Prefer a location with a report to compare against on tap. Sort by
  // stable ID rather than the order in which the reports were fetched.
  for(const s of [...field.stations].sort((a,b)=>String(a.id).localeCompare(String(b.id)))){
   if(s.approxLevel)continue;
   const pos=L.latLng(s.lat,s.lon),p=map.project(pos);
   if(p.x>min.x+20&&p.x<max.x-20&&p.y>min.y+16&&p.y<max.y-16)candidate(pos,s.bulletinDay?1:0,s.alt);
  }
  // Sample more possible locations between ski markers. Keep the same
  // spacing and collision checks for the numbers that actually get drawn.
  const step=resortStations&&inFresh()?16:40;
  for(let j=Math.ceil((min.y+16)/step);j*step<max.y-16;j++){
   for(let i=Math.ceil((min.x+20)/step);i*step<max.x-20;i++){
    candidate(map.unproject([i*step,j*step]),(i+2*j)%5===0?2:3);
   }
  }
  points.sort((a,b)=>a.priority-b.priority);
  function place({pos,cm,z}){
   const point=map.latLngToContainerPoint(pos),{x,y}=point,w=Math.max(26,String(cm).length*8+11);
   if(placed.some(p=>point.distanceTo(p)<(cm?72:120)))return;
   const box=[x-w/2-2,y-13,x+w/2+2,y+13];
   if(occupied.some(b=>touches(box,b)))return;
   const badge=document.createElement('b');
   badge.textContent=formatter.format(cm);
   const title=metrics[displayMetric()].label+' · '+badge.textContent+' cm';
   const icon=L.divIcon({className:'depth-value',iconSize:[w,22],html:badge});
   L.marker(pos,{pane:'townNames',icon,title,alt:title,bubblingMouseEvents:false})
    .addTo(labels).on('click',()=>inspect({latlng:pos,mapHeight:z}));
   occupied.push(box);boxes.push(box);placed.push(point);
  }
  // Keep the reading on its own terrain sample. Town names can move around
  // station values before the regular grid fills the remaining space.
  for(const p of points)if(p.priority<2)place(p);
  return {boxes,fillGaps(){for(const p of points)if(p.priority>=2)place(p);}};
 }
 function pointContent(){
  const {pos,height,place,pending,mapHeight}=reading,weather=pointLabel(pos,mapHeight??height?.z,place);
  if(!height&&!pending&&!place)return weather||'Donnée indisponible ici';
  const name=place?'<strong>'+escape(place)+'</strong>':'';
  let title=pending?'Lecture de l’altitude…':'Altitude indisponible',detail='';
  if(Number.isFinite(height?.z)){
   title='Altitude '+formatter.format(Math.round(height.z))+' m';
   detail=escape(height.source)+(height.step?' · maille '+formatter.format(height.step)+' m':'');
   if(Number.isFinite(height.slope)){
    const aspect=Number.isFinite(height.aspect)?['N','NE','E','SE','S','SO','O','NO'][Math.round(height.aspect/45)%8]:'';
    detail+='<br>Pente '+Math.round(height.slope)+'° '+aspect;
   }
  }
  if(inSnow()&&weather){
   // Keep the exact legend value the user tapped. The finer point DEM can
   // differ appreciably from the overview pixel on a steep slope.
   const refined=Number.isFinite(mapHeight)&&Number.isFinite(height?.z)&&field?.at(pos.lng,pos.lat,height.z);
   const precise=Number.isFinite(refined)?snowCm(refined,pos.lng,pos.lat,height.z):null;
   const changed=precise!=null&&precise!==snowCm(field.at(pos.lng,pos.lat,mapHeight),pos.lng,pos.lat,mapHeight);
   if(changed)title=(inFresh()?'Carte à '+formatter.format(Math.round(mapHeight))+' m<br>':'')+
    'Point affiné · '+formatter.format(precise)+' cm à '+formatter.format(Math.round(height.z))+'&nbsp;m';
   return '<div class="depth-reading" role="status">'+name+weather+
    '<div class="depth-height">'+title+'<small>'+detail+'</small></div></div>';
  }
  if(metric==='weather'&&weather)return '<div class="obs-sky-tip" role="status">'+name+weather+
   '<div class="depth-height">'+title+'<small>'+detail+'</small></div></div>';
  return '<div class="terrain-reading" role="status">'+name+'<b>'+title+'</b><small>'+detail+'</small></div>'+
   (weather?'<div class="terrain-weather">'+weather+'</div>':'');
 }
 async function inspect({latlng:pos,place,mapHeight}){
  const t=root.MeteoTerrain,{lat,lng}=pos,local=t?.inArea(lat,lng);
  if(!local&&!pointLabel(pos))return;
  map.closePopup();
  const level=inSnow()?Number(layer?.getElement?.()?.dataset?.level)||9:undefined;
  if(inSnow()&&field&&terrain&&!Number.isFinite(mapHeight)){
   const z=snowHeight(lng,lat,level);
   if(Number.isFinite(z))mapHeight=z;
  }
  const ctl=new AbortController(),first=Number.isFinite(mapHeight)?{z:mapHeight}:t?.sample(lat,lng,level);
  const state=reading={pos,place,mapHeight,ctl,pending:local,height:first&&{z:first.z,source:'Mapterhorn'}};
  const pin=L.circleMarker(pos,{radius:4.5,weight:2,color:'#fff',fillColor:'#14547e',fillOpacity:1,interactive:false}).addTo(map);
  popup=L.popup({maxWidth:Math.min(215,map.getSize().x-65),maxHeight:Math.max(135,map.getSize().y-116),
   autoPanPaddingTopLeft:[5,52],autoPanPaddingBottomRight:[5,5]}).setLatLng(pos).setContent(pointContent()).openOn(map);
  popup.once('remove',()=>{
   ctl.abort();pin.remove();
   if(reading===state)reading=null;
  });
  if(!local)return;
  const height=await t.read(lat,lng,ctl.signal).catch(()=>null);
  if(ctl.signal.aborted||reading!==state||!active)return;
  state.pending=false;state.height=height||state.height;
  popup.setContent(pointContent());
 }
 function pointLabel({lng,lat},altitude,place){
   if(metric==='weather')return place?sky.label(lat,lng):'';
   if(metric==='temp'){
    const cell=(field?.spatial||Field).indexAt(lng,lat);
    const reading=townReading(lng,lat,altitude??(cell>=0?(field?.dem||terrain)?.[cell]&32767:undefined));
    if(reading)return 'Relevé de proximité<br>'+stationLabel(reading);
    let atSite=null,closest=.08;
    for(const s of snapshot?.stations||[]){
     if(!readable(s))continue;
     const distance=Math.hypot((s.lat-lat)*111.2,(s.lon-lng)*77.25);
     if(distance<closest&&(!Number.isFinite(altitude)||!Number.isFinite(s.alt)||Math.abs(altitude-s.alt)<=40)){atSite=s;closest=distance;}
    }
    if(atSite)return stationLabel(atSite);
   }
   const k=(field?.spatial||Field).indexAt(lng,lat);
   if(!field||k<0||!(inSnow()?field.inside(lng,lat):(field.dem||terrain)?.[k]&32768))return;
   const elevation=altitude??(field.dem?field.dem[k]&32767:undefined);
   const v=Number.isFinite(elevation)&&field.at?field.at(lng,lat,elevation):field.values?.[k],m=metrics[metric];
   if(inRain()){
    if(!Number.isFinite(v)||v<0)return 'Cumul indisponible ici';
    const mm=v>0&&v<=Math.fround(.01)?'≤ 0,01':amountFormatter.format(rainHundredths(v)/100);
    return m.label+'<br><b>'+mm+' '+m.unit+'</b>';
   }
   if(metric==='temp'){
    const point=(field.spatial||Field).nearbyTemperature(lng,lat,field.dem||terrain,field.stations,Date.now(),altitude);
    const estimated=Number.isFinite(v)?'Température<br><b>'+formatter.format(v)+' °C</b>':'Donnée indisponible ici';
    if(!point)return estimated;
    const {site,distance}=point;
    return estimated+'<br><small>Relevé à '+formatter.format(distance)+' km<br>'+stationLabel(site)+'</small>';
   }
   if(!inSnow())return Number.isFinite(v)?m.label+'<br><b>'+formatter.format(v)+' '+m.unit+'</b>':'Donnée indisponible ici';
   if(inFresh()){
    if(!Number.isFinite(v))return 'Cumul indisponible ici';
    const label='<b>'+formatter.format(snowCm(v))+' cm</b> de neige fraîche';
    const note='Cumul estimé sur '+duration+' h'+(field.retention==='complete'?' après fonte':
     field.retention==='partial'?' · fonte partiellement estimée':' · fonte inconnue');
    const near=Field.nearbySnow(field.stations,lng,lat,elevation,place,Date.now());
    if(duration===48||!near||near.d>2)return label+'<small>'+note+'</small>';
    const s=near.s;
    return label+'<small>'+note+'<br>'+escape(s.name||s.id)+' · '+formatter.format(s.alt)+' m'+
     '<br>Relevé à '+clock.format(s.time)+' · <strong>'+formatter.format(s.values.fresh)+' cm</strong></small>';
   }
   const label=Number.isFinite(v)?'<b>'+formatter.format(snowCm(v,lng,lat,elevation))+' cm</b> '+(Number.isFinite(reading?.mapHeight)?
    'à '+formatter.format(Math.round(altitude))+' m':'au sol'):'Hauteur inconnue ici';
   const h=altitude??((field.dem||terrain)[k]&32767);
   // Compare like elevations. Stations almost sharing coordinates can
   // also have different observation days, notably at a resort base.
   const nearby=Field.nearbySnow(field.stations,lng,lat,h,place,Date.now(),field.connected)||
    Field.nearbySnow(field.priors||[],lng,lat,h,place,Date.now(),field.connected);
   if(!nearby)return Number.isFinite(v)?label+'<small>Estimation sans relevé sur place</small>':label;
   if(nearby.s.priorDay){
    const {s}=nearby;
    return (Number.isFinite(v)?'Estimation · ':'')+label+'<small>'+escape(s.name||s.id)+' · '+formatter.format(s.alt)+
     ' m<br>Relevé du '+dayLabel(s.priorDay)+' · <strong>'+formatter.format(s.values.snow)+' cm</strong></small>';
   }
   const {s,d}=nearby,source=s.bulletinDay?
    (s.source==='Estimation du domaine skiable'?'Domaine skiable · ':'Domaine skiable · bulletin du ')+dayLabel(s.bulletinDay):escape(s.source||'Météo-France')+' · '+readingTime(s);
   const projected=s.depthEstimate&&!s.pointOnly;
   const date=projected&&s.bulletinDay?source+' · '+clock.format(s.depthEstimate.from):source;
   return (projected?'Estimation · ':'')+label+'<small>'+escape(s.name||s.id)+' · '+(d<.1?'à proximité':formatter.format(d)+' km')+
    '<br><strong>'+formatter.format(s.values.snow)+' cm à '+formatter.format(s.alt)+' m</strong><br>'+date+'</small>';
 }
 function readingTime(s){
  return s.windowEnd?'entre '+clock.format(s.time)+' et '+clock.format(s.windowEnd):stamp(s.time);
 }
 function stationLabel(site){
  const alt=Number.isFinite(site.alt)?' · '+formatter.format(site.alt)+' m':'';
  if(inWind()){
   const w=root.MeteoStationsPanel.windText(site.values),owm=site.source==='OpenWindMap';
   const town=site.town&&!site.name.includes(site.town)?'<br>'+escape(site.town):'';
   return '<strong>'+escape(site.name||site.id)+'</strong>'+town+alt+'<br>Vent moyen <b>'+w.mean+'</b>'+
    (w.from?' · '+w.from:'')+(w.peak?'<br>'+w.peak:'')+(owm?' · sur 4 min':'')+
    '<br>'+readingTime(site)+'<br>'+(owm?windCredit:escape(site.source))+
    (site.positionSource==='FFVL'?'<br>Position FFVL':'');
  }
  const use=Field.tempUse(site);
  const note=use==='local'?' · capteur local':use==='reference'?'':' · indicatif';
  const {humidity,wind,rain}=site.values,details=[];
  if(Number.isFinite(humidity))details.push('Humidité '+formatter.format(humidity)+' %');
  if(Number.isFinite(wind))details.push('Vent '+formatter.format(wind)+' km/h');
  const hourly=snapshot?.rainReports?.find?.(s=>s.id===site.id&&recent(s.time,40*minute));
  if(Number.isFinite(rain))details.push('Pluie sur 1 h · '+amountFormatter.format(rain)+' mm'+(site.rainSource?' (via Météo NPDC)':''));
  else if(Number.isFinite(hourly?.values?.rain))details.push('Pluie sur 1 h à '+clock.format(hourly.time)+' · '+amountFormatter.format(hourly.values.rain)+' mm · '+escape(hourly.source));
  return '<strong>'+escape(site.name||site.id)+'</strong>'+alt+'<br><b>'+formatter.format(site.values.temp)+' °C</b> · '+readingTime(site)+
   (details.length?'<br>'+details.join('<br>'):'')+'<br>'+escape(site.source||'Station météo')+note;
 }
 function clearStation(){
  if(thermometer)map.removeLayer(thermometer);
  thermometer=null;selectedSite=null;
 }
 function readable(site,key='temp'){
  if(!Number.isFinite(site?.lat)||Math.abs(site.lat)>90||!Number.isFinite(site.lon)||Math.abs(site.lon)>180||
     !Number.isFinite(site.values?.[key])||!recent(site.time,90*minute))return false;
  if(key==='wind'||key==='gust')return site.values[key]>=0&&site.values[key]<=400&&Number.isFinite(site.values.wind);
  return key==='temp'&&Math.abs(site.values.temp)<=55&&Field.tempUse(site)!=='excluded';
 }
 function updateStation(){
  if(!thermometer)return;
  const data=selectedSite.source==='OpenWindMap'?liveStations?.peekWind?.():snapshot;
  const next=data?.stations?.find(s=>s.id===selectedSite.id);
  if(next&&next.time>=selectedSite.time)selectedSite=next;
  const label=readable(selectedSite,metric)?stationLabel(selectedSite):escape(selectedSite.name||selectedSite.id)+'<br>Relevé récent indisponible';
  if(thermometer.getPopup()?.getContent()!==label)thermometer.setPopupContent(label);
 }
 function focusStation(site,key='temp',zoom=true){
  if(!active||!map||resortStations||!readable(site,key))return false;
  clearStation();map.closePopup();
  if(metric!==key){
   cancel('rain');metric=key;storage.set('obs-metric',metric);filterBar();
  }
  refresh();
  if(key==='temp')$('obs-filters').scrollLeft=0;
  else $('obs-filters').querySelector?.('[aria-pressed=true]')?.scrollIntoView?.({block:'nearest',inline:'nearest'});
  const pos=[site.lat,site.lon];
  if(zoom)map.setView(pos,11,{animate:false});
  selectedSite=site;
  thermometer=L.circleMarker(pos,{pane:'markerPane',radius:8,color:'#fff',weight:3,fillColor:'#14547e',fillOpacity:1,bubblingMouseEvents:false})
    .addTo(map).bindPopup(stationLabel(site),{maxWidth:215,offset:[0,-4],autoPanPaddingTopLeft:[6,66],autoPanPaddingBottomRight:[6,16]}).openPopup();
  return true;
 }
 // Home previews share the buffers, but never instantiate a second Leaflet map.
 let reliefFallback;
 function attachGeometry(){
  if(!map)return;
  if(terrain&&!reliefLayer&&!reliefFallback)
   reliefFallback=L.imageOverlay(relief(terrain),bounds,{pane:'obsTerrain',opacity:.5,interactive:false,alt:''}).addTo(map);
  if(outline&&!shape)shape=L.geoJSON(outline,{pane:'obsLine',interactive:false,style:{color:'#345b66',weight:1.7,opacity:.85,fill:false}}).addTo(map);
 }
 async function geometry(){
  if(terrain&&outline&&(!R||!root.ForecastTemperature||regionalBytes)){attachGeometry();return;}
  if(demPromise)return demPromise;
  demPromise=(async()=>{
   const [heights,line,regional]=await Promise.all([
    terrain?null:fetch('assets/observations-terrain.bin').then(r=>{if(!r.ok)throw Error('Relief indisponible');return r.arrayBuffer();}),
    outline?null:Promise.resolve(fetchJSON('assets/haute-savoie.geojson')).catch(()=>null),
    R&&root.ForecastTemperature&&!regionalBytes?fetch('assets/forecast/altitudes.bin').then(r=>r.ok?r.arrayBuffer():null).catch(()=>null):null
   ]);
   if(regional?.byteLength===R?.grid.width*R?.grid.height*4){
    regionalBytes=regional;
    regionalDem=R.terrain(regional.slice(0,regional.byteLength/2));
    regionalDistance=new Int16Array(regional,regional.byteLength/2);
    for(let i=0;i<regionalDem.length;i++)if(root.ForecastTemperature.fade(regionalDistance[i]/10,i)>0)regionalDem[i]|=32768;
   }
   if(heights){
    terrain=Field.terrain(heights);
    if(showingSky)refreshNames?.();
   }
   if(line)outline=line;
   attachGeometry();
   geometryError=!outline;
  })().catch(()=>{geometryError=true;}).finally(()=>{demPromise=null;if(active)render();});
  return demPromise;
 }
 function filterBar(){
  $('obs-filters').innerHTML=views.map(key=>{
   const m=key==='weather'?{icon:'sun',label:'Temps actuel'}:metrics[key];
   const title=key==='temp'?'Températures':m.brief||m.label;
   return '<button data-metric="'+key+'" aria-pressed="'+(metric===key)+'" aria-controls="obs-map">'+icon(m.icon)+title+'</button>';
  }).join('');
 }
 function key(){
  $('obs-panel').classList?.toggle('current-map',metric==='weather');
  $('obs-map').setAttribute?.('aria-label',metric==='weather'?'Temps actuel en Haute-Savoie et aux alentours':'Carte en couleurs de la Haute-Savoie et des alentours');
  $('obs-panel').classList?.toggle('depth-map',inSnow());
  $('obs-panel').classList?.toggle('temperature-map',metric==='temp');
  $('obs-snow-kind').hidden=!inSnow();
  depthToggle.hidden=!inSnow();
  if(metric==='weather')return;
  const m=metrics[displayMetric()],ticks=m.ticks;
  $('obs-key-name').textContent=m.label;$('obs-key-unit').textContent=m.unit;
  if(inSnow()){
   depthToggle.setAttribute?.('aria-pressed',String(showDepth));
   $('obs-snow-depth').setAttribute?.('aria-pressed',String(!fresh));
   $('obs-snow-fresh').setAttribute?.('aria-pressed',String(fresh&&duration===24));
   $('obs-snow-fresh48').setAttribute?.('aria-pressed',String(fresh&&duration===48));
   depthToggle.setAttribute?.('aria-label',fresh?'Afficher les cumuls sur la carte':'Afficher les hauteurs sur la carte');
   $('obs-key-name').textContent=fresh?'Neige fraîche '+duration+' h (cm)':'Hauteur (cm)';
   $('obs-key-unit').textContent='';
   // Keep the upper cap wide enough to see the black endpoint on a phone.
   // Labels use the same positions as the interpolated colours.
   const tickPosition=i=>2.5+91.5*i/(ticks.length-1);
   const position=cm=>{
    const i=Math.max(1,ticks.findIndex(t=>t>=cm));
    return tickPosition(i-1+(cm-ticks[i-1])/(ticks[i]-ticks[i-1]));
   };
   $('obs-scale').style.background='linear-gradient(to right,'+m.colors.map((c,i)=>c+' '+position(m.stops[i])+'%').join(',')+')';
   $('obs-ticks').innerHTML=ticks.map((n,i)=>'<span style="left:'+tickPosition(i)+'%">'+formatter.format(n)+(i===ticks.length-1?'+':'')+'</span>').join('');
   return;
  }
  if(inRain()){
   const edge=i=>100*i/ticks.length+'%';
   $('obs-scale').style.background='linear-gradient(to right,'+m.colors.map((c,i)=>c+' '+edge(i)+' '+edge(i+1)).join(',')+')';
   $('obs-ticks').innerHTML=ticks.map((n,i)=>'<span style="flex:1;text-align:center">'+
    (i===0?'&lt;'+formatter.format(ticks[1]):formatter.format(n)+(i===ticks.length-1?'+':''))+'</span>').join('');
   return;
  }
  if(metric==='temp'){
   // Align every tick with the centre of its column, including the two ends.
   const column=100/ticks.length;
   const position=v=>{
    const i=Math.max(1,ticks.findIndex(t=>t>=v));
    return column*(i-.5+(v-ticks[i-1])/(ticks[i]-ticks[i-1]));
   };
   $('obs-scale').style.background='linear-gradient(to right,'+m.colors.map((c,i)=>c+' '+position(m.stops[i])+'%').join(',')+')';
   $('obs-ticks').innerHTML=ticks.map(n=>'<span>'+formatter.format(n)+'</span>').join('');
   return;
  }
  const position=v=>{for(let i=1;i<ticks.length;i++)if(v<=ticks[i])return 100*(i-1+(v-ticks[i-1])/(ticks[i]-ticks[i-1]))/(ticks.length-1);return 100;};
  $('obs-scale').style.background='linear-gradient(to right,'+m.colors.map((c,i)=>c+' '+position(m.stops[i])+'%').join(',')+')';
  $('obs-ticks').innerHTML=ticks.map(n=>'<span>'+formatter.format(n)+'</span>').join('');
 }
 function visibleRecords(key=displayMetric()){
  if(key==='fresh')return currentModel(key)?(gauges?.stations||[]).filter(s=>
   Number.isFinite(s?.values?.fresh)&&Number.isFinite(s.time)&&s.time<=Date.now()&&Math.abs(s.time-fieldTime())<hour):[];
  const snow=key==='snow',input=(snow?snowSnapshot:snapshot)?.stations||[];
  const rows=input.filter(s=>{
   if(!Number.isFinite(s?.values?.[key])||!Number.isFinite(s.lat)||!Number.isFinite(s.lon))return false;
   if(snow&&s.bulletinDay)return [0,1].includes(Field.bulletinAge(s.bulletinDay,Date.now()));
   return recent(s.time,snow?(s.indicative?45*minute:36*hour):90*minute);
  });
  if(key==='rain'&&Array.isArray(snapshot?.rainReports)){
   const seen=new Set(rows.map(s=>s.id));
   for(const s of snapshot.rainReports){
    if(!s?.id||seen.has(s.id)||!Number.isFinite(s.lat)||!Number.isFinite(s.lon)||
       !Number.isFinite(s.values?.rain)||s.values.rain<0||s.values.rain>400||!recent(s.time,40*minute))continue;
    rows.push(s);seen.add(s.id);
   }
  }
  if(!snow)return rows;
  const now=Date.now(),posts=depths?depths.records(rows,now,snowSnapshot?.retrievedAt):rows;
  if(!hasDepth(frame)||frame.time!==fieldTime())return posts;
  const radar=daily?.time===frame.time&&dailyGrid===JSON.stringify(Field.snowPoints(frame))?daily:null;
  return Field.evolveDepths(posts,frame,radar,now);
 }
 function render(){
  if(!active||suspended||!map)return;
  if(metric==='weather')return;
  let records=visibleRecords();
  const model=inFresh()?freshForMap(snowMap()):currentModel(),acc=inRain()?currentRain():null;
  if(inFresh()&&!model)records=[];
  const now=Date.now();
  const signature=[displayMetric(),inFresh()?duration:0,inFresh()?gauges?.retrievedAt:0,modelVersion,inSnow()&&!inFresh()?depths?.revision:0,snapshot?.retrievedAt,
   metric==='snow'&&!fresh&&(model?.recentCover||model?.thaw)?groundCache?.slot:0,inSnow()&&!inFresh()?snowSnapshot?.retrievedAt:0,records.map(s=>inFresh()?[s.id,s.time,s.values.fresh].join(':'):
   inSnow()?[s.id,s.time,s.bulletinDay,s.observedAt,s.issuedAt,s.values.snow,s.depthEstimate?.cm].join(':'):s.id).join('.'),model?.time,model?.reserve,model?.region?.source,model?.region?.partial,acc?.time,!!acc?.values,!!terrain,!!regionalBytes,inSnow()&&!!snowSample,metric==='temp'?Math.floor(now/minute):0].join('/');
  updateStation();
  if(terrain&&signature!==fieldKey){
   stopWorker();
   fieldKey=signature;
   if(!inSnow()&&regionalBytes&&root.ForecastTemperature){
    regionalLayer(model,records,acc,now,signature);
   }else if(inSnow()&&regionalBytes&&root.MeteoSnowLayer&&root.MeteoTerrain&&root.ForecastTemperature){
    if(inFresh()&&!model)map.closePopup();
    snowLayer(model,records,now,signature);
   }else{
    clearLayer();layerMetric=metric;
    field=model||acc||records.length?Field.analyze(metric,terrain,records,model,acc,now,outline,snowSample):null;
    if(inSnow()&&field&&root.MeteoSnowLayer&&root.MeteoTerrain){
     layer=root.MeteoSnowLayer.attach(map,{pane:'obsField',field,fresh:inFresh(),dem:field.dem||terrain,onDraw:refreshNames?.repaint??refreshNames});
    }else if(field&&field.values.some(Number.isFinite))layer=L.imageOverlay(colored(displayMetric(),field.values,field.confidence,field.trace,terrain),bounds,{pane:'obsField',opacity:inSnow()?1:metric==='temp' ? .94 : .88,interactive:false,alt:'Carte en couleurs · '+metrics[displayMetric()].label}).addTo(map);
    refreshNames?.();
    if(inRain()&&layer)layer.getElement().style.imageRendering='pixelated';
    if(reading&&popup?.isOpen())popup.setContent(pointContent());
   }
  }
  key();
  let caption;
  {
   const busy=pending.field||(!inFresh()&&(inSnow()?pending.snow:pending.live))||(inRain()&&pending.rain);
   const valid=acc?.time??model?.time??Math.max(0,...(field?.stations||records).map(s=>s.time||0));
   const days=[...new Set(records.map(s=>s.bulletinDay).filter(Boolean))].sort();
   const date=valid?stamp(valid):days.length?dayLabel(days.at(-1)):'';
   caption=date?(inRain()?'Cumul sur 1 h':metrics[metric].label)+' · '+date:busy?'Chargement…':'Données indisponibles';
   if(inFresh())caption=model?'Du '+stamp(model.time-duration*hour)+' au '+stamp(model.time):
    busy||pending.backup?'Chargement du cumul…':'Cumul sur '+duration+' h indisponible';
   if(metric==='temp'&&field?.stations?.length){
    const local=field.stations.filter(s=>!s.outside);
    const latest=Math.max(...(local.length?local:field.stations).map(s=>s.time));
    caption='Température · '+stamp(latest);
   }
  }
  if(worker||inSnow()&&loadingSnowRelief)caption=layer?'Actualisation…':'Calcul…';
  $('obs-caption').textContent=caption;
  const partialSnow=inSnow()&&(!model?.region&&!model?.reserve||!complete(model)||
   !!model?.previousDay&&(!model.previousDay.region&&!model.previousDay.reserve||!complete(model.previousDay)));
  $('obs-method').textContent=inFresh()?
   (model?(model.radarHours?'Radar '+model.radarHours+'/'+duration+' h':pending.daily||pending.earlier?'Analyse radar…':'Cumul estimé')+
    (field?.stations?.length?' · Relevés locaux':'')+(partialSnow?' · Hachures = cumul inconnu':''):''):
   (partialSnow?'Hachures = hauteur inconnue':'');
  if(metric==='temp'&&field?.stations?.length&&!worker){
   const count=field.stations.length;
   $('obs-method').textContent=count+(count===1?' station utilisée':' stations utilisées')+
    (pending.live?' · Actualisation…':'');
  }
  if(inWind()){
   const count=windSites().length;
   $('obs-method').innerHTML=count+' balise'+(count===1?'':'s')+' · '+windCredit+
    (count?' · '+(metric==='gust'?'maximum':'moyenne')+' sur 4 min':pending.wind?' · Actualisation…':'');
  }
  const warnings=[];
  if(inWind()&&(failed.wind||liveStations?.peekWind?.()?.missing?.length))warnings.push('Certaines balises manquent.');
  if(model?.previousDay?.region?.reserve||model?.previousDay?.reserve)warnings.push('Maillage moins précis en périphérie.');
  else if(model?.region?.reserve)warnings.push('Grille régionale de secours.');
  else if(!model?.reserve&&(model?.region===null||(model?.region&&R&&!R.hasModel(metric,model.region))))warnings.push('Couverture régionale partielle.');
  if(geometryError)warnings.push('Fond départemental indisponible.');
  if(!navigator.onLine)warnings.push('Hors connexion.');
  if(inRain()&&failed.rain)warnings.push(acc?'Dernier cumul radar enregistré.':model?'Radar indisponible. Cumul du modèle.':'Cumul radar indisponible.');
  if(model?.reserve)warnings.push(complete(model)?'Grille de secours.':'Grille de secours partielle.');
  else if(previousCycle(model))warnings.push('Modèle du cycle précédent.');
  else if(model&&!complete(model))warnings.push('Grille Open-Meteo partielle.');
  else if(!acc&&!pending.field&&(failed.field||!model))warnings.push(model?'Dernière grille enregistrée.':'Grille Open-Meteo indisponible.');
  if(inSnow()&&!inFresh()&&(failed.snow||snowSnapshot?.missing?.length))warnings.push('Relevés de neige partiels.');
  if(!inSnow()&&failed.live)warnings.push(records.length?'Derniers relevés enregistrés.':'Relevés indisponibles.');
  if(!inSnow()&&!failed.live){
   const networks=missingNetworks(snapshot,metric);
   const gaps=metric==='temp'?snapshot?.thermometerGaps:metric==='rain'?snapshot?.rainGaps:null;
   if(Array.isArray(gaps)&&gaps.length){
    const label=metric==='temp'?'Température indisponible':'Cumul sur 1 h indisponible';
    warnings.push(label+' · '+gaps.slice(0,3).join(', ')+(gaps.length>3?' et '+(gaps.length-3)+' autres':'')+'.');
   }
   const other=[...new Set(networks)].filter(n=>n!=='Météo-France'||!gaps?.length);
   if(other.length)warnings.push('Relevés incomplets · '+other.join(', ')+'.');
   else if(metric==='temp'&&snapshot?.stations?.length&&!pending.live&&!worker&&field&&!field.stations?.length)
    warnings.push(model?'Modèle seul · aucun relevé récent utilisable.':'Aucun relevé récent utilisable.');
  }
  $('obs-alert').textContent=warnings.join(' ');$('obs-alert').hidden=!warnings.length;
 }
 // The map and ski directory share these requests. A cancelled request must
 // neither prevent a new one on resume nor overwrite a newer response.
 function cancel(key){
  pending[key]?.controller.abort();
  delete pending[key];
 }
 function load(key,run){
  if(pending[key])return pending[key].done;
  const job=pending[key]={controller:new AbortController()};
  failed[key]=false;
  job.done=run(job.controller.signal).catch(()=>{
   if(pending[key]===job)failed[key]=true;
  }).finally(()=>{
   if(pending[key]===job){delete pending[key];render();}
  });
  return job.done;
 }
 // A slow shared refresh must not stall the map, the other layers or
 // the home tiles. All three use a single regional backup per request.
 function loadBackup(t,keys){
  const period=keys.includes('fresh')?(active&&inFresh()?duration:24):0;
  if(!reserve||t!==fieldTime()||navigator.onLine===false||keys.every(k=>{
   const m=currentModel(k);
   if(k==='fresh'){
    if(period!==48)return m&&(!R||m.region&&!m.region.reserve||reserve.get('retained24',t));
    const shown=snowMap();
    return !R||(shown?.reserve||shown?.region)&&(shown.previousDay.reserve||shown.previousDay.region)&&
     (!(shown.reserve||shown.region?.reserve||shown.previousDay.reserve||shown.previousDay.region?.reserve)||reserve.get('retained48',t));
   }
   return m&&(m.reserve||!R||k==='snow'||m.region===undefined||
    (m.region?.time===t&&R.hasModel(k,m.region)&&m.region.values[k].every(Number.isFinite)));
  }))return;
  if(pending.backup&&(backupHour!==t||period>pending.backup.period))cancel('backup');
  return load('backup',async signal=>{
   backupHour=t;pending.backup.period=period;
   if(await reserve.request(t,signal,Date.now(),period||undefined)&&!signal.aborted&&t===fieldTime()){
    ++modelVersion;fieldKey='';previewUpdate?.();
   }
  });
 }
 function loadField(force,keys=[displayMetric()],forCard=false){
  const t=fieldTime();
  const wantFresh=keys.includes('fresh'),ground=keys.includes('snow'),detailed=ground||wantFresh;
  // Request the hourly air/wet-bulb fields for ground snow as well.
  // Never feed the earlier 24 h into the surface calculation.
  const history=ground||wantFresh&&!forCard;
  const thermal=hasContext(frame)&&frame.fresh.context.rows.some(row=>Array.isArray(row)&&row.some(h=>h?.length>=6));
  const needProfile=detailed&&(!hasContext(frame)||ground&&!hasDepth(frame))&&profileHour!==t||
   history&&historyHour!==t&&(!thermal||wantFresh&&twoDays()&&!earlierFrame());
  if(pending.field&&(modelHour!==t||needProfile))cancel('field');
  if(!force){
   // Keep the old 54-point valley supplement visible during an upgrade,
   // but request the extra high-elevation samples even in the same hour.
   const oldSnowGrid=(wantFresh||keys.includes('snow'))&&frame?.snowValleys?.length===54;
   const oldDensity=wantFresh&&(frame?.fresh?.schema!==2||frame?.region?.fresh?.schema!==2);
   const oldAirGrid=keys.includes('temp')&&frame&&!Array.isArray(frame.airPoints)&&modelHour!==t;
   const oldRegion=frame&&(!frame.region||frame.region.partial||(wantFresh&&!freshFrame?.region)||
    (R&&keys.some(k=>k!=='fresh'&&(!R.hasModel(k,frame.region)||!frame.region.values[k].every(Number.isFinite)))));
   if(!failed.field&&!needProfile&&!oldRegion&&!oldDensity&&!oldSnowGrid&&!oldAirGrid&&keys.every(k=>complete(primaryModel(k),k))&&!previousCycle(frame))return pending.field?.done??(wantFresh?loadBackup(t,keys):null);
   if(!needProfile&&modelHour===t&&recent(lastModelAttempt,failed.field?minute:3*minute))return pending.field?.done??loadBackup(t,keys);
  }
  return load('field',async signal=>{
   modelHour=t;lastModelAttempt=Date.now();
   if(detailed)profileHour=t;
   if(history)historyHour=t;
   const fallback=()=>{if(!signal.aborted)return loadBackup(t,keys);};
   // A compact field from another map lacks the hourly phase corrections.
   // Give the detailed field a head start before showing the compact one.
   const job=pending.field;
   job.waitingForProfile=detailed&&frame?.time===t&&!!freshFrame&&(!hasContext(frame)||history&&!thermal);
   const timer=(reserve||job.waitingForProfile)&&setTimeout(()=>{
    if(signal.aborted||pending.field!==job)return;
    if(job.waitingForProfile){job.waitingForProfile=false;render();previewUpdate?.();}
    fallback();
   },3000);
   try{
    const next=await fetchJSON(service.base+'meteo74-observations?mode=field&next=1&time='+t+
     (detailed?'&depth=1':'')+(wantFresh?'&fresh=1':'')+(history?'&retained=1':''),signal,42000,service.headers);
    if(signal.aborted)return;
    if(t!==fieldTime())return;
    if(next.mode!=='field'||next.time!==t||!filters.some(key=>Field.hasModel(key,next)))throw Error('Grille illisible');
    // A valid temperature field can arrive before the snow model becomes available.
    if(frame?.time===t&&(keys.some(k=>{
       const key=k==='fresh'?'snow':k;
       return Field.hasModel(key,frame)&&!Field.hasModel(key,next);
    })||
       (Number.isFinite(frame.cycle)&&next.cycle<frame.cycle)))throw Error('Grille incomplète');
    if(frame?.time===t&&frame.region?.time===t&&(!next.region||keys.some(k=>
     k!=='fresh'&&R?.hasModel(k,frame.region)&&!R.hasModel(k,next.region)))){
     // Keep the other layers' same-hour coverage. Hourly rows belong
     // to their own grid: replace just the regional tail along with it.
     if(hasContext(next)){
      const rows=next.fresh.context.rows,n=frame.region.nx*frame.region.ny;
      const count=next.nx*next.ny+(next.fresh.valleys?.length||0);
      const prior=hasContext(frame)&&frame.fresh.context.rows;
      if(rows.length>=count&&Number.isInteger(n)&&n>0&&n<=306){
       const tail=prior&&prior.length===Field.snowPoints(frame).length?prior.slice(-n):Array(n).fill(null);
       next.fresh.context.rows=rows.slice(0,count).concat(tail);
      }
     }
     next.region=frame.region;
    }
    const {upcoming}=next;
    delete next.upcoming;
    reserve?.remember(t,upcoming);
    // Other maps omit the hourly rows. Preserve a matching detailed
    // snapshot only when the entire compact response is identical.
    if(!detailed&&next.fresh&&!next.fresh.context&&frame?.time===t&&hasContext(frame)){
     const compact={...frame,previousFresh:undefined,fresh:{...frame.fresh,context:undefined}};
     if(JSON.stringify(compact)===JSON.stringify(next))return;
    }
    if(frame?.time===t&&JSON.stringify(frame)===JSON.stringify(next))return;
    if(!detailed)profileHour=0;
    if(!history)historyHour=0;
    const sameGrid=daily?.time===t&&dailyGrid===JSON.stringify(Field.snowPoints(next));
    const nextFresh=correctedFresh(next,sameGrid?daily:null);
    if(wantFresh&&frame?.time===t&&freshFrame&&!nextFresh)throw Error('Cumul absent');
    frame=next;freshFrame=nextFresh;++modelVersion;storage.set('obs-v3-model',next);fieldKey='';
   }finally{
    if(timer)clearTimeout(timer);
    job.waitingForProfile=false;
    // Let the central map render even if the outer request is slow.
    if(!signal.aborted&&wantFresh&&reserve&&freshFrame?.time===t&&(!freshFrame.region||inFresh()&&duration===48)){
     render();previewUpdate?.();
    }
    await fallback();
   }
  });
 }
 // Gauge availability must never block the hourly grid. A report closer
 // to the end of the displayed window wins over a later, more offset one.
 function loadGauges(force){
  if(!force&&!failed.fresh&&recent(gauges?.retrievedAt,10*minute)&&gauges.retrievedAt>=fieldTime())return;
  return load('fresh',async signal=>{
   const next=await fetchJSON(service.base+'meteo74-observations?mode=fresh',signal,10000,service.headers);
   if(signal.aborted)return;
   if(next.mode!=='fresh'||!Array.isArray(next.stations)||!recent(next.retrievedAt,15*minute)||
      next.retrievedAt<gauges?.retrievedAt)throw Error('Relevés de neige fraîche indisponibles');
   const end=fieldTime(),best=new Map();
   for(const s of [...(gauges?.stations||[]),...next.stations]){
    if(!s?.id||!Number.isFinite(s.values?.fresh)||!Number.isFinite(s.time)||s.time>Date.now()||Math.abs(s.time-end)>=hour)continue;
    const old=best.get(s.id);
    if(!old||Math.abs(s.time-end)<=Math.abs(old.time-end))best.set(s.id,s);
   }
   gauges={retrievedAt:next.retrievedAt,stations:[...best.values()]};
   storage.set('obs-fresh-gauges',gauges);
  });
 }
 function snowRelief(){
  // Share the relief layer's local overview. If its decoder fails, the
  // snow analysis still works on the smaller observations terrain grid.
  const t=root.MeteoTerrain;
  if(t?.load&&t.sample&&!snowSample){
   loadingSnowRelief??=t.load().then(ok=>{
    if(ok)snowSample=t.sample;
   }).catch(()=>{}).finally(()=>{
    loadingSnowRelief=null;
    if(active&&inSnow())render();
   });
   return loadingSnowRelief;
  }
 }
 // Use the same hourly grid as the temperature map, including the valid
 // reserve slot. Keep the station correction in the caller, applied once.
 function cardModel(point){
  const {latitude:lat,longitude:lon,elevation:z}=point||{},t=fieldTime();
  if(![lat,lon].every(Number.isFinite)||(R||Field).indexAt(lon,lat)<0)return null;
  const model=currentModel('temp');
  if(model?.time!==t)return null;
  const read=(source,regional)=>{
   if(source?.time!==t)return null;
   const data=regional&&R?R.modelPoint(source,regionalDem,lon,lat,z):Field.modelPoint(source,terrain,lon,lat,z);
   return data?{time:t/1000,...data}:null;
  };
  const outer=model.region?.time===t?{...model.region,levels:model.levels,airPoints:model.airPoints}:null;
  return read(outer,true)||read(model,model.reserve)||read(reserve?.get('temp',t),true);
 }
 async function ensureCardModel(){
  if(document.hidden||active&&suspended)return;
  // loadField coalesces with previews and Carte, handles hour rollover,
  // and shares the same cancellation and retry windows as the map.
  await Promise.all([geometry(),navigator.onLine!==false&&!currentModel('temp')?loadField(false,['temp']):null]);
 }
 // Share the map's snowfall profile across cards without taking over
 // its ground-depth worker. A card left mid-request cannot repaint the next.
 let cardFall,cardProfile,cardChecked;
 async function cardField(end){
  // Changing cards resets the map's timers. A missing distant cell
  // should not trigger another download for each station in the list.
  if(frame?.time===end&&frame===cardProfile&&recent(cardChecked,3*minute))return;
  await loadField(false,['snow','fresh'],true);
  if(frame?.time===end&&freshFrame&&hasDepth(frame)&&hasContext(frame)&&!failed.field&&!pending.field){
   cardProfile=frame;cardChecked=Date.now();
  }
 }
 async function loadCardFall(signal,updated){
  const end=fieldTime(),valid=()=>!active&&!signal.aborted&&!document.hidden&&fieldTime()===end;
  if(!valid())return;
  await Promise.all([geometry(),cardField(end),loadGauges(false)]);
  if(!valid()||!regionalBytes||!R||!freshFrame||frame.time!==end)return;
  async function draw(){
   const model=freshFrame,plots=gauges;
   if(cardFall?.model===model&&cardFall.plots===plots){updated();return;}
   const records=visibleRecords('fresh'),now=Date.now();
   const prepared=await new Promise(resolve=>{
    let task,timer;
    const finish=data=>{
     task?.terminate();clearTimeout(timer);signal.removeEventListener('abort',cancel);
     resolve(data);
    };
    const cancel=()=>finish(null);
    try{
     task=new Worker('observations-region-worker.js');
     timer=setTimeout(cancel,15000);signal.addEventListener('abort',cancel,{once:true});
     task.onmessage=({data})=>finish(data?.snow);
     task.onerror=task.onmessageerror=cancel;
     task.postMessage({prepareSnow:true,bytes:regionalBytes,model,records,now});
    }catch{cancel();}
   });
   if(!valid()||model!==freshFrame||plots!==gauges)return;
   const args=[regionalBytes,model,records,now,null,root.ForecastTemperature.fade,{prepared,queryOnly:true}];
   const surface=R.regionalSnow(...args)||R.localSnow(...args);
   if(!surface)return;
   const radar=daily?.time===end&&dailyGrid===JSON.stringify(Field.snowPoints(frame))?daily:null;
   cardFall={end,model,plots,surface,read:Field.depthWindow(frame,radar,now)};
   updated();
  }
  const previous=freshFrame;
  await draw();
  if(!valid()||!root.SwissRadar?.dailyCPC)return;
  await loadDaily(false,true);
  if(valid()&&freshFrame&&freshFrame!==previous)await draw();
 }
 function cardSnowfall(site){
  if(!site||!cardFall||cardFall.end!==fieldTime()||cardFall.model!==freshFrame)return null;
  const {lat,lon,alt,observedAt,issuedAt}=site;
  const total=cardFall.surface.at(lon,lat,alt);
  if(!Number.isFinite(total)||total<0)return null;
  const period=cardFall.read?.(site,observedAt??issuedAt);
  return {total,end:cardFall.end,start:period?.start,since:period?Math.min(total,period.fall):null};
 }
 // A user may open a station directly from a favourite or the list.
 // Run the same worker once for all cards without mounting a hidden map.
 async function cardDepths(signal,updated){
  const start=fieldTime();
  const valid=()=>!active&&!signal.aborted&&!document.hidden&&start===fieldTime();
  if(!depths||!valid()||depths.mappedNow()||worker)return;
  await Promise.all([geometry(),snowRelief(),cardField(start),loadStations(false,true),loadLevels()]);
  const model=currentModel('snow'),now=Date.now();
  if(!valid()||!regionalBytes||!model||worker||depths.mappedNow())return;
  const records=visibleRecords('snow'),sample=snowSample;
  compute({metric:'snow',bytes:regionalBytes,model,records,now,prepareSnow:true,fine:!!sample},data=>{
   if(!data?.snow||!valid()||currentModel('snow')!==model)return;
   const args=[regionalBytes,model,records,now,sample,root.ForecastTemperature.fade,
    {queryOnly:true,prepared:data.snow}];
   const next=R.regionalSnow(...args)||R.localSnow(...args);
   if(next?.terrainProfile){depths.capture(next,now);updated();}
  },signal);
 }
 function loadLevels(){
  if(!depths||navigator.onLine===false)return;
  return load('levels',signal=>depths.refreshTerrain(signal));
 }
 function loadStations(force,snow=inSnow()){
  const key=snow?'snow':'live';
  if(!snow&&liveStations){
   const saved=liveStations.peek();
   if(saved!==snapshot&&Array.isArray(saved?.stations)&&(!snapshot||saved.retrievedAt>=snapshot.retrievedAt)){
    snapshot=saved;fieldKey='';failed.live=false;
   }
  }
  const old=snow?snowSnapshot:snapshot;
  const age=snow?10*minute:3*minute;
  const retry=snow?(old?.missing?.length?3*minute:age):
   (root.MeteoLiveStations?.refreshAfter?.(old)??(old?.missing?.length||old?.rainMissing?.length?minute:age));
  if(!force&&!failed[key]&&recent(old?.retrievedAt,retry)&&(!snow||Field.parisDay(old.retrievedAt)===Field.parisDay(Date.now())))return;
  return load(key,async signal=>{
   const shared=!snow&&liveStations;
   const next=shared?await liveStations.get(force):await fetchJSON(service.base+'meteo74-observations?mode='+key,signal,40000,service.headers);
   if(signal.aborted)return;
   if(next.mode!==key||!Array.isArray(next.stations)||!recent(next.retrievedAt,age+minute)||
      (recent(old?.retrievedAt,age+minute)&&next.retrievedAt<old.retrievedAt))throw Error('Relevés invalides');
   if(old?.retrievedAt===next.retrievedAt&&JSON.stringify(old)===JSON.stringify(next))return;
   if(snow){snowSnapshot=next;delete savedSnow.snow;}else snapshot=next;
   if(!shared)storage.set(snow?'obs-snow-surface':'obs-v1-live',next);
   if(snow===inSnow()&&!inFresh()||!snow&&inFresh())fieldKey='';
  });
 }
 function loadRain(force){
  if(!force&&!failed.rain&&currentRain()&&recent(rainChecked,3*minute))return;
  return load('rain',async signal=>{
   const ctl=pending.rain.controller,timeout=setTimeout(()=>ctl.abort(),45000);
   try{
    await geometry();if(!terrain||signal.aborted)throw Error('Relief indisponible');
    const dem=regionalDem||terrain,cacheKey=regionalDem?'obs-rain-region-v2':'obs-rain-v1';
    if(!currentRain()||rain.values.length!==dem.length){
     rain=null;
     try{
      const saved=storage.get(cacheKey,null);
      if(recent(saved?.time,45*minute))rain={time:saved.time,values:expandRain(saved.encoded,dem.length)};
     }catch{}
     if(rain)render(); // Show valid cached accumulations while the radar request runs.
    }
    const frames=await SwissRadar.loadFrames(fetchJSON,signal,'CPC');
    const frame=frames.at(-1),t=frame.time*1000;
    if(signal.aborted||!recent(t,45*minute)||t<currentRain()?.time)throw Error('Cumul ancien');
    if(t!==rain?.time||rain?.values.length!==dem.length){
     const res=await fetch(frame.url,{signal,credentials:'omit'});if(!res.ok)throw Error('Cumul indisponible');
     const values=await rainWorker(await res.arrayBuffer(),dem,signal);
     if(signal.aborted||!values.some(Number.isFinite))throw Error('Couverture indisponible');
     rain={time:t,values};storage.set(cacheKey,{time:t,encoded:compactRain(values)});
    }
    rainChecked=Date.now();
   }finally{clearTimeout(timeout);}
  });
 }
 // The dashboard requests a batch of metrics, using exactly the same validated
 // sources and caches as Carte. No layer, selected filter or map position changes.
 let previewRun=0;
 function stopPreviews(){
  ++previewRun;previewUpdate=null;
  if(active)return;
  // A cancelled preview is not a failed model attempt. Entering Carte may
  // need to start that same request straight away.
  if(pending.field){modelHour=null;profileHour=0;historyHour=0;}
  for(const key of Object.keys(pending))cancel(key);
 }
 async function previews(keys,force,emit){
  if(active||document.hidden||!keys.length)return;
  const id=++previewRun,start=fieldTime(),current=()=>id===previewRun&&!active&&!document.hidden;
  if(!keys.includes('fresh')){cancel('fresh');cancel('daily');}
  if(!keys.includes('rain'))cancel('rain');
  if(!keys.includes('snow')){cancel('snow');cancel('levels');}
  const geometryReady=geometry();
  const base=Promise.all([geometryReady,loadField(force,keys)]);
  const jobs={};
  if(keys.some(k=>k!=='fresh'&&k!=='snow'||liveStations))jobs.live=loadStations(force,false);
  if(keys.includes('snow')){jobs.snow=loadStations(force,true);jobs.levels=loadLevels();}
  if(keys.includes('fresh'))jobs.fresh=loadGauges(force);
  if(keys.includes('rain'))jobs.rain=loadRain(force);
  const sent={};
  function publish(key){
   if(!current())return;
   const now=Date.now(),records=visibleRecords(key),model=key==='fresh'?freshForMap(currentModel(key)):currentModel(key);
   const radar=key==='rain'?currentRain():null;
   const source=key!=='snow'&&key!=='fresh'&&model?.region&&model.region.time===model.time&&R.hasModel(key,model.region)
    ?{...model.region,levels:model.levels,airPoints:model.airPoints}:model;
   if(!regionalBytes||!outline||fieldTime()!==start||(!model&&!records.length&&!radar)){
    emit(key,null);return;
   }
   const stations=key==='snow'?snowSnapshot:key==='fresh'?gauges:snapshot;
   const prior=sent[key];
   if(prior&&prior.model===model&&prior.stations===stations&&prior.radar===radar&&prior.revision===depths?.revision&&
      (key!=='snow'||prior.version===modelVersion))return;
   sent[key]={model,stations,radar,revision:depths?.revision,version:modelVersion};
   const usable=key==='temp'?records.filter(s=>Field.temperatureSite(s,now)):records;
   const local=usable.filter(s=>!s.outside);
   const last=Math.max(0,...(local.length?local:usable).map(s=>s.time||0));
   const time=radar?.time??(key==='temp'&&last?last:model?.time??last);
   emit(key,{bytes:regionalBytes,outline,model:source,records,radar,time,now,modelVersion,
    airTime:key==='fresh'?snapshot?.retrievedAt:undefined});
  }
  const update=()=>{if(current()&&regionalBytes&&outline)for(const key of keys)if(currentModel(key))publish(key);};
  previewUpdate=update;
  await Promise.all(keys.map(async key=>{
   const dependency=key==='snow'||key==='fresh'?key:'live';
   // Cached maps, current station readings or a new model can each finish
   // before the other requests. Repeated inputs are coalesced by the worker queue.
   const preview=()=>{
    if(current()&&(currentModel(key)||(key==='rain'&&currentRain())||visibleRecords(key).length))publish(key);
   };
   await geometryReady;
   preview();
   const tasks=[base,jobs[dependency],key==='snow'&&jobs.levels,(key==='snow'||key==='fresh')&&jobs.live,key==='rain'&&jobs.rain].filter(Boolean);
   await Promise.all(tasks.map(task=>task.then(preview)));
   publish(key);
   if((key==='fresh'||key==='snow'&&hasDepth(frame))&&current()&&root.SwissRadar?.dailyCPC){
    const previous=freshFrame;
    await loadDaily(force,true);
    if(freshFrame!==previous)publish(key);
   }
  }));
  if(previewUpdate===update)previewUpdate=null;
 }
 async function refresh(force=false){
  if(!active||suspended||document.hidden)return;
  if(force){reliefLayer?.refresh();layer?.refresh?.();}
  if(metric==='weather'){
   if(!showingSky){
    showingSky=true;
    stopWorker();clearLayer();fieldKey='';
    cancel('levels');cancel('rain');cancel('daily');cancel('earlier');
    key();
    refreshNames?.();
   }
   return Promise.all([geometry(),sky.refresh(force)]);
  }
  if(showingSky){
   showingSky=false;sky.stop();
   refreshNames?.();
  }
  const started=fieldTime();
  const jobs=[geometry(),loadField(force)];
  if(inWind()&&liveStations?.getWind){
   refreshNames?.();
   jobs.push(load('wind',async signal=>{
    await liveStations.getWind(force);
    if(!signal.aborted&&inWind())refreshNames?.();
   }));
  }
  jobs.push(inFresh()?loadGauges(force):loadStations(force));
  // Do not block either snow view on the shared thermometer request.
  if(inSnow()&&liveStations)loadStations(force,false);
  if(inSnow()&&!inFresh()){
   jobs.push(loadLevels());
  }else cancel('levels');
  if(inSnow())jobs.push(snowRelief());
  if(inRain())jobs.push(loadRain(force));
  render();
  await Promise.all(jobs);
  // A fast switch may have joined an in-flight depth or 24 h request.
  // Recheck the selected period even if that first request needed no backup.
  if(active&&!suspended&&inFresh()&&started===fieldTime())await loadBackup(started,['fresh']);
  // Render the weather grid first. A slow or absent radar archive does
  // not prevent using the map, moving it or selecting snow depth.
  if(active&&!suspended&&!document.hidden&&started===fieldTime())await loadDaily(force);
  if(active&&!suspended&&!document.hidden&&started===fieldTime())await loadPreviousRadar(force);
  // All callers also wait for the new grid if the response crossed the hour.
  if(active&&modelHour!==null&&started!==fieldTime())await refresh();
 }
 function stop(){
  suspended=true;stopWorker();
  sky?.stop();showingSky=false;
  reliefLayer?.suspend();layer?.suspend?.();
  for(const key of Object.keys(pending))cancel(key);
  modelHour=null;profileHour=0;historyHour=0;clearInterval(interval);
 }
 function schedule(){suspended=false;reliefLayer?.resume();layer?.resume?.();clearInterval(interval);interval=setInterval(()=>refresh(),minute);}
 function drawFlakes(){
  if(!markers)return;
  markers.clearLayers();
  refreshNames?.();
  if(!resortStations)return;
  const groups=[];
  for(const station of resortStations){
   const pos=station.areas[0].points[0].slice(0,2),point=map.latLngToLayerPoint(pos);
   const group=groups.find(g=>point.distanceTo(g.point)<(map.getZoom()<10?39:28));
   if(group)group.items.push(station);else groups.push({pos,point,items:[station]});
  }
  for(const {pos,items} of groups){
   const group=items.length>1,title=group?items.map(s=>s.name).join(' · '):items[0].name;
   const marker=L.marker(pos,{title,alt:title,icon:L.divIcon({className:'resort-marker',iconSize:[23,23],iconAnchor:[11,11],html:icon('snowflake')+(group?'<b>'+items.length+'</b>':'')})}).addTo(markers);
   if(!group){marker.on('click',()=>onStation?.(items[0]));continue;}
   const menu=document.createElement('div');menu.className='resort-choices';
   for(const station of items){
    const button=document.createElement('button');button.innerHTML=icon('snowflake')+escape(station.name);
    button.onclick=()=>onStation?.(station);menu.appendChild(button);
   }
   marker.bindPopup(menu,{maxHeight:190});
  }
 }
 function mount(target){
  if(!active)stopWorker();
  const moved=lastPanel!==target;
  $(target).appendChild($('obs-panel'));active=true;initMap();map.invalidateSize({pan:false});
  if(moved){
   map.closePopup();
   if(bank[target])map.setView(bank[target].center,bank[target].zoom,{animate:false});else fit();
   lastPanel=target;
  }
  geometry();schedule();refresh();
 }
 let requested;
 function selectMap(key){
  if(key!=='fresh'&&!views.includes(key))return;
  requested=key==='fresh'?'snow':key;
  if(requested==='snow'){
   fresh=key==='fresh';storage.set('obs-snow-fresh',fresh);
   if(fresh){duration=24;storage.set('obs-fresh-hours',24);}
  }
  storage.set('obs-metric',requested);
 }
 function enter(){
  resortStations=null;onStation=null;lastQuery='';
  // Show the new first tab once on upgrade, then remember explicit choices.
  const first=root.MeteoCurrentMap&&!storage.get('obs-current-seen',false);
  const saved=requested||(first?'weather':storage.get('obs-metric','weather'));
  metric=views.includes(saved)?saved:'weather';
  if(first){storage.set('obs-current-seen',true);storage.set('obs-metric',metric);}
  mount('weather-map-host');filterBar();drawFlakes();
  if(metric==='weather')$('obs-filters').scrollLeft=0;
  if(requested){
   requested=null;fit();
   $('obs-filters').querySelector?.('[aria-pressed=true]')?.scrollIntoView?.({block:'nearest',inline:'nearest'});
  }
 }
 function resorts(stations,openStation,query){
  resortStations=stations;onStation=openStation;metric='snow';mount('snow-map-host');
  if(query!==lastQuery){
   if(query&&stations.length)map.fitBounds(stations.map(s=>s.areas[0].points[0].slice(0,2)),{padding:[30,30],maxZoom:11,animate:false});else fit();
   lastQuery=query;
  }
  drawFlakes();
 }
 function leave(){
  delete savedSnow[inFresh()?'snow':'fresh'];
  if(active&&map&&lastPanel)bank[lastPanel]={center:map.getCenter(),zoom:map.getZoom()};
  active=false;stop();map?.closePopup();clearStation();markers?.clearLayers();
 }
 $('obs-center').onclick=()=>{clearStation();map?.closePopup();fit();};
 $('obs-filters').onclick=e=>{
  const b=e.target.closest('[data-metric]');if(!b||b.dataset.metric===metric)return;
  cancel('rain');cancel('daily');cancel('earlier');clearStation();metric=b.dataset.metric;storage.set('obs-metric',metric);map.closePopup();
  for(const item of $('obs-filters').children)item.setAttribute('aria-pressed',String(item===b));
  b.scrollIntoView({block:'nearest',inline:'nearest'});refreshNames?.();refresh();
 };
 return {depths,cardDepths,cardModel,ensureCardModel,loadCardFall,cardSnowfall,enter,resorts,focusStation,inWind,leave,previews,stopPreviews,selectMap,suspend:stop,
  repaintSky(){if(active&&showingSky&&!suspended)sky?.paint();},
  refresh(force=false){if(active)schedule();return refresh(force);}};
}
root.MeteoObservations={create};
})(globalThis);
