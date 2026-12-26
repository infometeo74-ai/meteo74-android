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
function colored(metric,values,confidence){
 return raster(px=>{
  for(let i=0;i<values.length;i++)if(Number.isFinite(values[i])){
   const value=metric==='snow'?Math.round(values[i]):values[i];
   const c=Field.rgb(metric,value),j=i*4;
   if(!c)continue;
   px[j]=c[0];px[j+1]=c[1];px[j+2]=c[2];px[j+3]=metric==='snow'?Field.snowAlpha(value):confidence?confidence[i]:metric==='temp'?232:values[i]===0?145:220;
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
function expandRain(encoded){
 const bytes=atob(encoded);
 if(bytes.length!==grid.width*grid.height*2)throw Error('Cumul incomplet');
 return Float32Array.from({length:bytes.length/2},(_,i)=>{const n=bytes.charCodeAt(i*2)+256*bytes.charCodeAt(i*2+1);return n===65535?NaN:n/100;});
}
function rainWorker(bytes,dem,signal){
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(Error('Annulé'));return;}
  const worker=new Worker('observations-rain-worker.js');
  const done=(error,result)=>{clearTimeout(timeout);signal.removeEventListener('abort',cancel);worker.terminate();error?reject(error):resolve(result);};
  const cancel=()=>done(Error('Annulé')),timeout=setTimeout(()=>done(Error('Délai dépassé')),20000);
  signal.addEventListener('abort',cancel,{once:true});
  worker.onmessage=e=>e.data.values?done(null,{values:new Float32Array(e.data.values),outer:e.data.outer?new Float32Array(e.data.outer):null}):done(Error('Cumul illisible'));
  worker.onerror=()=>done(Error('Cumul illisible'));
  worker.postMessage({bytes,terrain:dem.buffer},[bytes]);
 });
}
function create({$,icon,escape,fetchJSON,storage,service,liveStations}){
 let active=false,map,terrain,shape,demPromise,geometryError=false,layer,refreshNames,field=null,fieldKey='',popup;
 let metric='temp',resortStations=null,onStation=null,markers=null,lastQuery='',lastPanel=null;
 let selectedSite=null,thermometer=null;
 let reliefLayer,reading,outline,snowSample,loadingSnowRelief;
 const bank={};
 const pending={},failed={};
 let lastModelAttempt=0,modelHour=null,interval;
 let snowSnapshot=storage.get('obs-snow-surface',null);
 const inSnow=()=>metric==='snow';
 const depthToggle=$('obs-depth-values');
 let showDepth=storage.get('obs-depth-values',false)===true;
 depthToggle.onclick=()=>{
  if(!inSnow())return;
  showDepth=!showDepth;
  storage.set('obs-depth-values',showDepth);
  depthToggle.setAttribute('aria-pressed',String(showDepth));
  (refreshNames?.repaint??refreshNames)?.();
 };
 let frame=storage.get('obs-v3-model',null);
 const R=Field.regional?.();
 let regionalBytes,regionalDem,outer,outerValues,outerWorker,outerKey='',outerMetric;
 function outerValue(lng,lat){
  if(!outerValues||outerMetric!==metric)return NaN;
  return outerValues[R.indexAt(lng,lat)];
 }
 function regionalLayer(model,records,acc,now,signature){
  if(!R||!regionalBytes||typeof Worker==='undefined')return;
  const region=R.hasModel(metric,model?.region)?model.region:null;
  const key=!inSnow()&&field&&(region||records.length||acc?.outer)?signature+(region?'|model':'|stations'):'';
  if(key===outerKey)return;
  outerWorker?.terminate();outerWorker=null;
  outerKey=key;
  if(!key||outerMetric!==metric||!region){
   if(outer)map.removeLayer(outer);
   outer=null;outerValues=null;
  }
  if(!key)return;
  let worker;
  try{worker=outerWorker=new Worker('observations-region-worker.js');}
  catch{outerKey='';return;}
  worker.onerror=()=>{worker.terminate();if(worker===outerWorker){outerKey='';outerWorker=null;}};
  worker.onmessage=({data})=>{
   worker.terminate();
   if(worker!==outerWorker||key!==outerKey)return;
   outerWorker=null;
   const g=R.grid,canvas=document.createElement('canvas');
   canvas.width=g.width;canvas.height=g.height;
   const ctx=canvas.getContext('2d'),image=ctx.createImageData(g.width,g.height);
   image.data.set(data.pixels);ctx.putImageData(image,0,0);
   if(outer)map.removeLayer(outer);
   outerValues=data.values;outerMetric=metric;
   outer=L.imageOverlay(canvas.toDataURL('image/png'),[[g.south,g.west],[g.north,g.east]],
    {pane:'obsRegion',interactive:false,alt:metrics[metric].label+' · alentours'}).addTo(map);
   refreshNames?.();
   if(reading&&popup?.isOpen())popup.setContent(pointContent());
  };
  worker.postMessage({metric,bytes:regionalBytes,model:region?{...region,levels:model.levels}:null,records,now,central:field.values,heights:terrain,
   radar:acc?.outer?{time:acc.time,values:acc.outer}:null});
 }
 let rain=null,rainChecked=0;
 let snapshot=liveStations?liveStations.peek():storage.get('obs-v1-live',null);
 if(!Array.isArray(snapshot?.stations))snapshot=null;
 if(!Array.isArray(snowSnapshot?.stations)||snowSnapshot.stations.some(s=>s?.source==='Météo-France · LiveStation'))snowSnapshot=null;
 const inRain=()=>metric==='rain';
 const currentRain=()=>recent(rain?.time,45*minute)?rain:null;
 const currentModel=()=>frame?.time===fieldTime()&&Field.hasModel(metric,frame)?frame:null;
 function complete(model){
  return model?.values[metric].every(Number.isFinite)&&(!inSnow()||
   (model.snowElevation.every(Number.isFinite)&&!model.snowValleys?.some(point=>!Number.isFinite(point?.[3]))));
 }
 function fit(){if(map){map.invalidateSize({pan:false});map.fitBounds(domain,{padding:[12,12],animate:false});}}
 function regionalReading(lng,lat,z){
  if(!regionalDem||!snapshot?.stations||metric==='snow')return;
  const k=R.indexAt(lng,lat);
  if(k<0)return;
  const h=Number.isFinite(z)?z:regionalDem[k]&32767;
  if(metric==='temp')return R.nearbyTemperature(lng,lat,regionalDem,snapshot.stations,Date.now(),h);
  let nearest;
  for(const site of visibleRecords()){
   const distance=Math.hypot((site.lat-lat)*111.2,(site.lon-lng)*77.25);
   if(distance>5||(nearest&&distance>=nearest.distance))continue;
   if(metrics[metric].vertical&&Number.isFinite(site.alt)&&Math.abs(h-site.alt)>metrics[metric].vertical)continue;
   nearest={site,distance};
  }
  return nearest;
 }
 function townReading(lng,lat,z){
  if(!field?.stations||!terrain||!Number.isFinite(z))return;
  const k=Field.indexAt(lng,lat);
  const near=k<0||!(terrain[k]&32768)?regionalReading(lng,lat,z):
   Field.nearbyTemperature(lng,lat,terrain,field.stations,Date.now(),z);
  if(near&&near.distance<=.3&&Math.abs(z-near.site.alt)<=50&&
     Field.tempUse(near.site)==='reference'&&recent(near.site.time,60*minute))return near.site;
 }
 function townTemperature([lat,lng]){
  if(metric!=='temp'||!field||!terrain)return;
  const k=Field.indexAt(lng,lat);
  if(k<0||!(terrain[k]&32768)){
   const z=root.MeteoTerrain?.sample(lat,lng)?.z??regionalDem?.[R?.indexAt(lng,lat)];
   const site=townReading(lng,lat,z);
   if(site)return formatter.format(site.values.temp)+'°';
   const value=outerValue(lng,lat);
   return Number.isFinite(value)?formatter.format(Math.abs(value)<1?value:Math.round(value)||0)+'°':undefined;
  }
  if(!Number.isFinite(field.values[k]))return;
  const z=root.MeteoTerrain?.sample(lat,lng)?.z??(terrain[k]&32767);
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
  refreshNames=root.MeteoMapPlaces.attach(map,'tilePane',depthLabels,townTemperature);
  map.createPane('obsTerrain').style.zIndex=310;map.createPane('obsField').style.zIndex=325;
  map.createPane('obsRegion').style.zIndex=320;
  map.createPane('obsLine').style.zIndex=335;
  map.createPane('obsHD').style.zIndex=330;
  fit();
  reliefLayer=root.MeteoTerrain?.attach(map,{pane:'obsHD'});
  L.control?.scale?.({position:'bottomleft',imperial:false,maxWidth:78}).addTo(map);
  map.on('click',inspect);
 }
 // Sample the same relief level as the visible layer. The lattice is
 // anchored in map coordinates so panning doesn't move a reading downhill.
 function depthLabels(labels,occupied,touches){
  if(!active||!inSnow()||!showDepth||!field?.inside||!terrain)return;
  const {min,max}=map.getPixelBounds(),points=[],placed=[],boxes=[];
  const level=Number(layer?.getElement?.()?.dataset?.level)||9;
  function candidate(pos,priority){
   const {lat,lng}=pos;
   if(!field.inside(lng,lat))return;
   const z=root.MeteoTerrain?.sample(lat,lng,level)?.z??((field.dem||terrain)[(field.spatial||Field).indexAt(lng,lat)]&32767);
   const cm=Math.round(field.at(lng,lat,z));
   if(Number.isFinite(cm)&&(cm>0||priority<2))points.push({pos,cm,z,priority:priority+(cm===0?4:0)});
  }
  // Prefer a location with a report to compare against on tap. Sort by
  // stable ID rather than the order in which the reports were fetched.
  for(const s of [...field.stations].sort((a,b)=>String(a.id).localeCompare(String(b.id)))){
   if(s.approxLevel)continue;
   const pos=L.latLng(s.lat,s.lon),p=map.project(pos);
   if(p.x>min.x+20&&p.x<max.x-20&&p.y>min.y+16&&p.y<max.y-16)candidate(pos,s.bulletinDay?1:0);
  }
  const step=40;
  for(let j=Math.ceil((min.y+16)/step);j*step<max.y-16;j++){
   for(let i=Math.ceil((min.x+20)/step);i*step<max.x-20;i++){
    candidate(map.unproject([i*step,j*step]),(i+2*j)%5===0?2:3);
   }
  }
  points.sort((a,b)=>a.priority-b.priority);
  function place({pos,cm,z}){
   const point=map.latLngToContainerPoint(pos),{x,y}=point,w=Math.max(26,String(cm).length*8+11);
   if(placed.some(p=>point.distanceTo(p)<(cm?72:120)))return;
   const box=[x-w/2-4,y-15,x+w/2+4,y+15];
   if(occupied.some(b=>touches(box,b)))return;
   const badge=document.createElement('b');
   badge.textContent=String(cm);
   const title='Neige au sol estimée · '+cm+' cm';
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
  const {pos,height,place,pending,mapHeight}=reading,weather=pointLabel(pos,mapHeight??height?.z);
  if(!height&&!pending&&!place)return weather||'Donnée indisponible ici';
  const name=place?'<strong>'+escape(place)+'</strong>':'';
  let title=pending?'Lecture de l’altitude…':'Altitude indisponible',detail='';
  if(Number.isFinite(height?.z)){
   title='Altitude ≈ '+formatter.format(Math.round(height.z))+' m';
   detail=escape(height.source)+(height.step?' · maille '+formatter.format(height.step)+' m':'');
   if(Number.isFinite(height.slope)){
    const aspect=Number.isFinite(height.aspect)?['N','NE','E','SE','S','SO','O','NO'][Math.round(height.aspect/45)%8]:'';
    detail+='<br>Pente ≈ '+Math.round(height.slope)+'° '+aspect;
   }
  }
  if(inSnow()&&weather){
   // Keep the exact legend value the user tapped. The finer point DEM can
   // differ appreciably from the overview pixel on a steep slope.
   const refined=Number.isFinite(mapHeight)&&Number.isFinite(height?.z)&&field?.at(pos.lng,pos.lat,height.z);
   const changed=Number.isFinite(refined)&&Math.round(refined)!==Math.round(field.at(pos.lng,pos.lat,mapHeight));
   if(changed)title='Point affiné · '+Math.round(refined)+' cm à '+formatter.format(Math.round(height.z))+' m';
   return '<div class="depth-reading" role="status">'+name+weather+
    '<div class="depth-height">'+title+'<small>'+detail+'</small></div></div>';
  }
  return '<div class="terrain-reading" role="status">'+name+'<b>'+title+'</b><small>'+detail+'</small></div>'+
   (weather?'<div class="terrain-weather">'+weather+'</div>':'');
 }
 async function inspect({latlng:pos,place,mapHeight}){
  const t=root.MeteoTerrain,{lat,lng}=pos,local=t?.inArea(lat,lng);
  if(!local&&!pointLabel(pos))return;
  map.closePopup();
  const level=inSnow()?Number(layer?.getElement?.()?.dataset?.level)||9:undefined;
  const ctl=new AbortController(),first=Number.isFinite(mapHeight)?{z:mapHeight}:t?.sample(lat,lng,level);
  const state=reading={pos,place,mapHeight,ctl,pending:local,height:first&&{z:first.z,source:'Mapterhorn · estimation'}};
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
 function pointLabel({lng,lat},altitude){
   if(metric==='temp'){
    const cell=Field.indexAt(lng,lat);
    const reading=townReading(lng,lat,altitude??(cell>=0&&terrain?.[cell]&32768?terrain[cell]&32767:regionalDem?.[R?.indexAt(lng,lat)]));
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
   if(!field||k<0||!(inSnow()?field.inside(lng,lat):terrain?.[k]&32768)){
    if(inSnow())return;
    const value=outerValue(lng,lat),m=metrics[metric],point=regionalReading(lng,lat,altitude);
    const model=currentModel();
    const origin=R?.hasModel(metric,model?.region)?escape(model.region.source||'Modèle régional')+' · '+clock.format(model.time):'Stations proches';
    const estimate=Number.isFinite(value)?m.label+' · estimation régionale<br><b>≈ '+formatter.format(value)+' '+m.unit+'</b><br><small>'+origin+(inRain()&&rain?.outer?' · radar si disponible':'')+'</small>':'';
    if(!point)return estimate;
    const {site,distance}=point;
    const label=metric==='temp'?stationLabel(site):'<strong>'+escape(site.name||site.id)+'</strong><br><b>'+
     formatter.format(site.values[metric])+' '+m.unit+'</b> · '+readingTime(site)+'<br>'+escape(site.source||'Station météo');
    return (estimate?estimate+'<br>':'')+'<small>Relevé à '+formatter.format(distance)+' km<br>'+label+'</small>';
   }
   const elevation=altitude??(field.dem?field.dem[k]&32767:undefined);
   const v=Number.isFinite(elevation)&&field.at?field.at(lng,lat,elevation):field.values?.[k],m=metrics[metric];
   if(inRain()){
    if(!Number.isFinite(v)||v<0)return 'Cumul indisponible ici';
    const mm=v>0&&v<=Math.fround(.01)?'≤ 0,01':amountFormatter.format(rainHundredths(v)/100);
    return m.label+'<br><b>'+mm+' '+m.unit+'</b>';
   }
   if(metric==='temp'){
    const point=Field.nearbyTemperature(lng,lat,terrain,field.stations,Date.now(),altitude);
    const estimated=Number.isFinite(v)?'Température estimée<br><b>≈ '+formatter.format(v)+' °C</b>':'Estimation indisponible ici';
    if(!point)return estimated;
    const {site,distance}=point;
    return estimated+'<br><small>Relevé à '+formatter.format(distance)+' km<br>'+stationLabel(site)+'</small>';
   }
   if(!inSnow())return Number.isFinite(v)?m.label+'<br><b>'+formatter.format(v)+' '+m.unit+'</b>':'Donnée indisponible ici';
   const label=Number.isFinite(v)?'<b>'+formatter.format(Math.round(v))+' cm</b> '+(Number.isFinite(reading?.mapHeight)?
    'sur la carte à '+formatter.format(Math.round(altitude))+' m':'au sol · estimation'):'Hauteur inconnue ici';
   const h=altitude??((field.dem||terrain)[k]&32767);
   // Compare like elevations. Stations almost sharing coordinates can
   // also have different observation days, notably at a resort base.
   let nearby;
   const now=Date.now();
   for(const s of field.stations){
    const dz=Math.abs(h-s.alt),d=Math.hypot((lat-s.lat)*111.2,(lng-s.lon)*77.25);
    if(dz>220||d>5||s.approxLevel)continue;
    const age=s.bulletinDay?24*Field.bulletinAge(s.bulletinDay,now):(now-s.time)/hour;
    const score=(s.bulletinDay ? .15 : 0)+(d/5)**2+(dz/220)**2+.1*(Math.max(0,age)/36)**2;
    if(!nearby||score<nearby.score)nearby={s,d,score};
   }
   if(!nearby)return Number.isFinite(v)?label+'<small>Aucun relevé proche à cette altitude</small>':label;
   const {s,d}=nearby,source=s.bulletinDay?
    (s.source==='Estimation du domaine skiable'?'Estimation du domaine · ':'Domaine skiable · bulletin du ')+dayLabel(s.bulletinDay):escape(s.source||'Météo-France')+' · '+readingTime(s);
   return label+'<small>'+escape(s.name||s.id)+' · '+(d<.1?'à proximité':formatter.format(d)+' km')+
    '<br><strong>'+formatter.format(s.values.snow)+' cm à '+formatter.format(s.alt)+' m</strong><br>'+source+'</small>';
 }
 function readingTime(s){
  return s.windowEnd?'entre '+clock.format(s.time)+' et '+clock.format(s.windowEnd):stamp(s.time);
 }
 function stationLabel(site){
  const alt=Number.isFinite(site.alt)?' · '+formatter.format(site.alt)+' m':'';
  const use=Field.tempUse(site);
  const note=use==='local'?' · capteur local':use==='reference'?'':' · indicatif';
  return '<strong>'+escape(site.name||site.id)+'</strong>'+alt+'<br><b>'+formatter.format(site.values.temp)+' °C</b> · '+readingTime(site)+'<br>'+escape(site.source||'Station météo')+note;
 }
 function clearStation(){
  if(thermometer)map.removeLayer(thermometer);
  thermometer=null;selectedSite=null;
 }
 function readable(site){
  return Number.isFinite(site?.lat)&&Math.abs(site.lat)<=90&&Number.isFinite(site.lon)&&Math.abs(site.lon)<=180&&Number.isFinite(site.values?.temp)&&
   Math.abs(site.values.temp)<=55&&Field.tempUse(site)!=='excluded'&&recent(site.time,90*minute);
 }
 function updateStation(){
  if(!thermometer)return;
  const next=snapshot?.stations?.find(s=>s.id===selectedSite.id);
  if(next&&next.time>=selectedSite.time)selectedSite=next;
  const label=readable(selectedSite)?stationLabel(selectedSite):escape(selectedSite.name||selectedSite.id)+'<br>Relevé récent indisponible';
  if(thermometer.getPopup()?.getContent()!==label)thermometer.setPopupContent(label);
 }
 function focusStation(site){
  if(!active||!map||resortStations||!readable(site))return false;
  clearStation();map.closePopup();
  if(metric!=='temp'){
   cancel('rain');metric='temp';storage.set('obs-metric',metric);filterBar();
  }
  refresh();
  $('obs-filters').scrollLeft=0;
  const pos=[site.lat,site.lon];
  map.setView(pos,11,{animate:false});
  selectedSite=site;
  thermometer=L.circleMarker(pos,{pane:'markerPane',radius:8,color:'#fff',weight:3,fillColor:'#14547e',fillOpacity:1,bubblingMouseEvents:false})
    .addTo(map).bindPopup(stationLabel(site),{maxWidth:215,offset:[0,-4]}).openPopup();
  return true;
 }
 async function geometry(){
  if(terrain&&shape)return;
  if(demPromise)return demPromise;
  demPromise=(async()=>{
   const [heights,line,regional]=await Promise.all([
    terrain?null:fetch('assets/observations-terrain.bin').then(r=>{if(!r.ok)throw Error('Relief indisponible');return r.arrayBuffer();}),
    shape?null:fetchJSON('assets/haute-savoie.geojson'),
    R&&!regionalBytes?fetch('assets/forecast/altitudes.bin').then(r=>r.arrayBuffer()).catch(()=>null):null
   ]);
   if(regional?.byteLength===R?.grid.width*R?.grid.height*4){
    regionalBytes=regional;
    regionalDem=R.terrain(regional.slice(0,regional.byteLength/2));
   }
   if(heights){terrain=Field.terrain(heights);if(!reliefLayer)L.imageOverlay(relief(terrain),bounds,{pane:'obsTerrain',opacity:.5,interactive:false,alt:''}).addTo(map);}
   if(line){outline=line;shape=L.geoJSON(line,{pane:'obsLine',interactive:false,style:{color:'#345b66',weight:1.7,opacity:.85,fill:false}}).addTo(map);}
   geometryError=false;
  })().catch(()=>{geometryError=true;}).finally(()=>{demPromise=null;if(active)render();});
  return demPromise;
 }
 function filterBar(){
  $('obs-filters').innerHTML=filters.map(key=>[key,metrics[key]]).map(([key,m])=>
   '<button data-metric="'+key+'" aria-pressed="'+(metric===key)+'">'+icon(m.icon)+(m.brief||m.label)+'</button>').join('');

 }
 function key(){
  const m=metrics[metric],ticks=m.ticks;
  $('obs-key-name').textContent=m.label;$('obs-key-unit').textContent=m.unit;
  $('obs-panel').classList?.toggle('depth-map',inSnow());
  $('obs-panel').classList?.toggle('temperature-map',metric==='temp');
  depthToggle.hidden=!inSnow();
  if(inSnow())depthToggle.setAttribute?.('aria-pressed',String(showDepth));
  if(inSnow()){
   $('obs-key-name').textContent='Hauteur estimée (cm)';
   $('obs-key-unit').textContent='';
   // Keep the 300+ cap wide enough to see the black endpoint on a phone.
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
 function visibleRecords(){
  const snow=inSnow(),input=(snow?snowSnapshot:snapshot)?.stations||[];
  return input.filter(s=>{
   if(!Number.isFinite(s?.values?.[metric])||!Number.isFinite(s.lat)||!Number.isFinite(s.lon))return false;
   if(snow&&s.bulletinDay)return [0,1].includes(Field.bulletinAge(s.bulletinDay,Date.now()));
   return recent(s.time,snow?36*hour:90*minute);
  });
 }
 function render(){
  if(!active||!map)return;
  const records=visibleRecords();
  const model=currentModel(),acc=inRain()?currentRain():null;
  const now=Date.now();
  const signature=[metric,inSnow()?0:snapshot?.retrievedAt,inSnow()?snowSnapshot?.retrievedAt:0,records.map(s=>s.id).join('.'),model?.time,acc?.time,!!terrain,!!regionalBytes,metric==='temp'?Math.floor(now/minute):0].join('/');
  updateStation();
  if(terrain&&signature!==fieldKey){
   if(layer){map.removeLayer(layer);layer=null;}
   fieldKey=signature;
   const wide=inSnow()&&root.MeteoSnowLayer&&root.MeteoTerrain&&root.ForecastTemperature&&
    R?.regionalSnow(regionalBytes,model,records,now,snowSample,root.ForecastTemperature.fade);
   field=wide||(model||acc||records.length?Field.analyze(metric,terrain,records,model,acc,now,outline,snowSample):null);
   if(inSnow()&&field&&root.MeteoSnowLayer&&root.MeteoTerrain){
    if(!wide&&regionalBytes&&root.ForecastTemperature&&R?.localSnow)
     field=R.localSnow(regionalBytes,field,records,now,snowSample,root.ForecastTemperature.fade)||field;
    layer=root.MeteoSnowLayer.attach(map,{pane:'obsField',field,dem:field.dem||terrain,onDraw:refreshNames?.repaint??refreshNames});
   }else if(field&&field.values.some(Number.isFinite))layer=L.imageOverlay(colored(metric,field.values,field.confidence),bounds,{pane:'obsField',opacity:inSnow()?1:metric==='temp' ? .94 : .88,interactive:false,alt:'Carte en couleurs · '+metrics[metric].label}).addTo(map);
   refreshNames?.();
   if(inRain()&&layer)layer.getElement().style.imageRendering='pixelated';
   if(reading&&popup?.isOpen())popup.setContent(pointContent());
  }
  regionalLayer(model,records,acc,now,signature);
  key();
  const n=field?.used||0,stationText=n+' station'+(n>1?'s':'');
  let caption,method;
  {
   const busy=pending.field||(inSnow()?pending.snow:pending.live)||(inRain()&&pending.rain);
   const valid=acc?.time??model?.time??Math.max(0,...(field?.stations||records).map(s=>s.time||0));
   const days=[...new Set(records.map(s=>s.bulletinDay).filter(Boolean))].sort();
   const date=valid?stamp(valid):days.length?dayLabel(days.at(-1)):'';
   caption=date?(inRain()?'Cumul sur 1 h':metrics[metric].label)+' · '+date:busy?'Chargement de la carte…':'Données indisponibles';
   const origin=field?.radar?'Radar et pluviomètres MétéoSuisse':field?.model?(metric==='snow'?(model.snowSource||'Modèle de neige')+' via Open-Meteo':'Modèle Météo-France via Open-Meteo'):n?'Estimation entre les stations':'';
   method=origin+(n&&origin?(field.model||field.radar?' · corrigé localement avec ':' · ')+stationText:'')+'.';
   if(metric==='temp'&&field?.stations?.length){
    const last=Math.max(...field.stations.map(s=>s.time));
    caption='Température · dernier relevé à '+clock.format(last);
    method=field.model?'Estimation à partir du modèle Météo-France de '+clock.format(model.time)+' via Open-Meteo et de '+stationText+'.':'Estimation à partir de '+stationText+'.';
   }
   if(metric==='temp'&&model?.airPoints?.length&&model.airSource){
    method='Météo-France + '+model.airSource+' à '+clock.format(model.time)+' via Open-Meteo'+
     (n?' · '+stationText:'')+'. Touchez une commune pour voir la source et l’heure du relevé disponible.';
   }
   if(inSnow()&&origin){
    const points=field.stations.filter(s=>!s.approxLevel).length;
    method=origin+(points?' · '+points+' relevé'+(points>1?'s':'')+' par secteur et altitude':'')+'. '+
     (resortStations?'Touchez la carte pour lire la hauteur ou un flocon pour ouvrir la station.':'Touchez un point pour lire la hauteur et les relevés proches.');
    if(!model?.region||!complete(model))method+=' Hachures = hauteur inconnue.';
   }
   if(!origin)method=busy?'Les données sont en cours de chargement.':'Aucune donnée pour ce filtre à cette heure.';
   else if(inRain())method+=' Ici, le cumul sur 1 h est en mm. Le radar indique l’intensité en mm/h.';
  }
  if(model?.region)method+=' Alentours · '+(model.region.source||'Modèle régional')+'.';
  const outside=records.filter(s=>s.outside).length;
  if(!inSnow()&&outside)method+=' '+outside+' relevé'+(outside>1?'s':'')+' disponible'+(outside>1?'s':'')+' hors Haute-Savoie.';
  if(metric==='temp'&&model?.levels?.length)method+=' Altitude · ICON-EU.';
  $('obs-caption').textContent=caption;$('obs-method').textContent=method;
  const warnings=[];
  if(model?.region===null)warnings.push('Modèle des alentours indisponible.');
  if(geometryError)warnings.push('Fond départemental indisponible.');
  if(!navigator.onLine)warnings.push('Hors connexion.');
  if(inRain()&&failed.rain)warnings.push(acc?'Dernier cumul radar enregistré.':model?'Radar indisponible. Cumul estimé par le modèle.':'Cumul radar indisponible.');
  if(previousCycle(model))warnings.push('Modèle du cycle précédent. Mise à jour en attente.');
  else if(model&&!complete(model))warnings.push('Grille Open-Meteo partielle.');
  else if(!acc&&!pending.field&&(failed.field||!model))warnings.push(model?'Dernière grille enregistrée.':'Grille Open-Meteo indisponible.');
  if(inSnow()&&(failed.snow||snowSnapshot?.missing?.length))warnings.push('Certains relevés de neige sont indisponibles.');
  if(!inSnow()&&failed.live)warnings.push(records.length?'Derniers relevés enregistrés.':'Les relevés des stations sont momentanément indisponibles.');
  if(!inSnow()&&snapshot?.missing?.length)warnings.push('Réception partielle · '+snapshot.missing.join(', ')+'.');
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
 function loadField(force){
  const t=fieldTime();
  if(pending.field&&modelHour!==t)cancel('field');
  if(!force){
   // Keep the old 54-point valley supplement visible during an upgrade,
   // but request the extra high-elevation samples even in the same hour.
   const oldSnowGrid=inSnow()&&frame?.snowValleys?.length===54;
   const oldAirGrid=metric==='temp'&&frame&&!Array.isArray(frame.airPoints)&&modelHour!==t;
   const oldRegion=frame&&!frame.region;
   if(!oldRegion&&!oldSnowGrid&&!oldAirGrid&&complete(currentModel())&&!previousCycle(frame))return;
   if(modelHour===t&&recent(lastModelAttempt,3*minute))return pending.field?.done;
  }
  return load('field',async signal=>{
   modelHour=t;lastModelAttempt=Date.now();
   const next=await fetchJSON(service.base+'meteo74-observations?mode=field&time='+t,signal,42000,service.headers);
   if(signal.aborted)return;
   if(t!==fieldTime())return;
   if(next.mode!=='field'||next.time!==t||!filters.some(key=>Field.hasModel(key,next)))throw Error('Grille illisible');
   // A valid temperature field can arrive before the snow model becomes available.
   if(frame?.time===t&&((Field.hasModel(metric,frame)&&!Field.hasModel(metric,next))||
      (Number.isFinite(frame.cycle)&&next.cycle<frame.cycle)))throw Error('Grille incomplète');
   if(frame?.time===t&&frame.region?.time===t&&!next.region)next.region=frame.region;
   frame=next;storage.set('obs-v3-model',next);fieldKey='';
  });
 }
 function loadStations(force){
  const snow=inSnow(),key=snow?'snow':'live';
  if(!snow&&liveStations){
   const saved=liveStations.peek();
   if(saved!==snapshot&&Array.isArray(saved?.stations)&&(!snapshot||saved.retrievedAt>=snapshot.retrievedAt)){
    snapshot=saved;fieldKey='';failed.live=false;
   }
  }
  const old=snow?snowSnapshot:snapshot;
  const age=snow?10*minute:3*minute;
  if(!force&&recent(old?.retrievedAt,age)&&(!snow||Field.parisDay(old.retrievedAt)===Field.parisDay(Date.now())))return;
  return load(key,async signal=>{
   const shared=!snow&&liveStations;
   const next=shared?await liveStations.get(force):await fetchJSON(service.base+'meteo74-observations?mode='+key,signal,40000,service.headers);
   if(signal.aborted)return;
   if(next.mode!==key||!Array.isArray(next.stations)||!recent(next.retrievedAt,age+minute)||
      (recent(old?.retrievedAt,age+minute)&&next.retrievedAt<old.retrievedAt))throw Error('Relevés invalides');
   if(snow)snowSnapshot=next;else snapshot=next;
   if(!shared)storage.set(snow?'obs-snow-surface':'obs-v1-live',next);
   if(snow===inSnow())fieldKey='';
  });
 }
 function loadRain(force){
  if(!rain){
   try{const saved=storage.get('obs-rain-v1',null);if(recent(saved?.time,45*minute))rain={time:saved.time,values:expandRain(saved.encoded)};}catch{}
  }
  if(!force&&currentRain()&&recent(rainChecked,3*minute))return;
  return load('rain',async signal=>{
   const ctl=pending.rain.controller,timeout=setTimeout(()=>ctl.abort(),45000);
   try{
    await geometry();if(!terrain||signal.aborted)throw Error('Relief indisponible');
    const frames=await SwissRadar.loadFrames(fetchJSON,signal,'CPC');
    const frame=frames.at(-1),t=frame.time*1000;
    if(signal.aborted||!recent(t,45*minute)||t<currentRain()?.time)throw Error('Cumul ancien');
    if(t!==rain?.time||!rain?.outer){
     const res=await fetch(frame.url,{signal,credentials:'omit'});if(!res.ok)throw Error('Cumul indisponible');
     const {values,outer}=await rainWorker(await res.arrayBuffer(),terrain,signal);
     if(signal.aborted||!values.some(Number.isFinite))throw Error('Couverture indisponible');
     rain={time:t,values,outer};storage.set('obs-rain-v1',{time:t,encoded:compactRain(values)});
    }
    rainChecked=Date.now();
   }finally{clearTimeout(timeout);}
  });
 }
 async function refresh(force=false){
  if(!active||document.hidden)return;
  if(force){reliefLayer?.refresh();layer?.refresh?.();}
  const started=fieldTime();
  const jobs=[geometry(),loadField(force),loadStations(force)];
  // Share the relief layer's local overview. If its decoder fails, the
  // snow analysis still works on the smaller observations terrain grid.
  const t=root.MeteoTerrain;
  if(inSnow()&&t?.load&&t.sample&&!snowSample){
   loadingSnowRelief??=t.load().then(ok=>{
    if(!ok)return;
    snowSample=t.sample;
    if(active&&inSnow()){fieldKey='';render();}
   }).finally(()=>{loadingSnowRelief=null;});
   jobs.push(loadingSnowRelief);
  }
  if(inRain())jobs.push(loadRain(force));
  render();
  await Promise.all(jobs);
  // All callers also wait for the new grid if the response crossed the hour.
  if(active&&modelHour!==null&&started!==fieldTime())await refresh();
 }
 function stop(){
  if(outerWorker){outerWorker.terminate();outerWorker=null;outerKey='';}
  reliefLayer?.suspend();layer?.suspend?.();
  for(const key of Object.keys(pending))cancel(key);
  modelHour=null;clearInterval(interval);
 }
 function schedule(){reliefLayer?.resume();layer?.resume?.();clearInterval(interval);interval=setInterval(()=>refresh(),minute);}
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
  const moved=lastPanel!==target;
  $(target).appendChild($('obs-panel'));active=true;initMap();map.invalidateSize({pan:false});
  if(moved){
   map.closePopup();
   if(bank[target])map.setView(bank[target].center,bank[target].zoom,{animate:false});else fit();
   lastPanel=target;fieldKey='';
  }
  geometry();schedule();refresh();
 }
 function enter(){
  resortStations=null;onStation=null;lastQuery='';
  const saved=storage.get('obs-metric','temp');metric=filters.includes(saved)?saved:'temp';
  mount('weather-map-host');filterBar();drawFlakes();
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
  if(active&&map&&lastPanel)bank[lastPanel]={center:map.getCenter(),zoom:map.getZoom()};
  active=false;stop();map?.closePopup();clearStation();markers?.clearLayers();
 }
 $('obs-center').onclick=()=>{clearStation();map?.closePopup();fit();};
 $('obs-filters').onclick=e=>{
  const b=e.target.closest('[data-metric]');if(!b||b.dataset.metric===metric)return;
  cancel('rain');clearStation();metric=b.dataset.metric;storage.set('obs-metric',metric);map.closePopup();
  for(const item of $('obs-filters').children)item.setAttribute('aria-pressed',String(item===b));
  b.scrollIntoView({block:'nearest',inline:'nearest'});refresh();
 };
 return {enter,resorts,focusStation,leave,suspend:stop,refresh(force=false){if(active)schedule();return refresh(force);}};
}
root.MeteoObservations={create};
})(globalThis);
