/* Current conditions at visible towns. Keep the 15-minute estimates separate
   from both the daily forecast summaries and the hourly observation rasters. */
(function(root){
'use strict';
const C=root.MeteoCore,F=root.MeteoForecastModel;
const minute=60000,step=15*minute;
const keyOf=p=>p.lat+','+p.lon;
const timeslot=now=>Math.floor(now/step)*step;
const current=c=>[c.weather_code,c.is_day===1,c.cloud_cover,c.precipitation,c];
function usable(c,now){
 return Number.isFinite(c?.time)&&c.time*1000<=now+minute&&now-c.time*1000<2*step&&
  (c.is_day===0||c.is_day===1)&&Number.isInteger(c.weather_code)&&!!C.weatherSymbol(...current(c));
}
function url(points){
 const q=new URLSearchParams({latitude:points.map(p=>p.lat).join(','),longitude:points.map(p=>p.lon).join(','),
  minutely_15:'sunshine_duration',past_minutely_15:4,forecast_minutely_15:1,
  timeformat:'unixtime',forecast_days:1,temperature_unit:'celsius',wind_speed_unit:'kmh',precipitation_unit:'mm',current:C.currentFields});
 return 'https://api.open-meteo.com/v1/forecast?'+C.elevationQuery(q,points);
}
// Pack town names and their symbols together. Keep the symbol fixed at the
// actual coordinates and allow only the text to slide inwards near an edge.
function layout(map,rows,occupied,touches,measure,local){
 const size=map.getSize(),sites=[],width=Math.max(35,Math.min(49,Math.round(size.x*.108)));
 const font=size.x<360?10:size.x<600?11:12;
 measure.font='600 '+font+'px system-ui, sans-serif';
 // Retain the gazetteer's population order within each area. A neighbouring
 // town must not displace a main town inside Haute-Savoie at the same scale.
 const inside=[],outside=[];
 for(const row of rows){
  const [,y,x,,,kind]=row;
  if(kind)continue;
  (local(y/10000,x/10000)?inside:outside).push(row);
 }
 for(const [name,y,x] of inside.concat(outside)){
  const lat=y/10000,lon=x/10000;
  if(lat<45.1||lat>47||lon<5||lon>7.73)continue;
  const p=map.latLngToContainerPoint([lat,lon]),r=width/2;
  const caption=shortNames.get(name)||name;
  const w=Math.min(118,Math.max(width,Math.ceil(measure.measureText(caption).width)+4));
  const left=Math.round(Math.max(5,Math.min(size.x-w-5,p.x-w/2)));
  const icon=[p.x-r-2,p.y-r-2,p.x+r+2,p.y+r],text=[left-3,p.y+r-4,left+w+3,p.y+r+font+3];
  if(icon[1]<1||text[3]>size.y-1||icon[0]<1||icon[2]>size.x-1||occupied.some(b=>touches(b,icon)||touches(b,text)))continue;
  occupied.push(icon,text);
  sites.push({lat,lon,name,caption,width,font,w,offset:left-p.x});
  if(sites.length===24)break;
 }
 return sites;
}
const shortNames=new Map([['Chamonix-Mont-Blanc','Chamonix'],['Thonon-les-Bains','Thonon'],['Évian-les-Bains','Évian'],
 ['La Roche-sur-Foron','La Roche'],['Saint-Julien-en-Genevois','Saint-Julien'],['Saint-Gervais-les-Bains','Saint-Gervais'],
 ['Faverges-Seythenex','Faverges'],['Les Contamines-Montjoie','Les Contamines']]);
function create({map,$,storage,fetchJSON,rememberMap,currentSkies=()=>new Map(),stamp,escape,changed,local,skyAt=c=>c}){
 const saved=storage.get('obs-current-v2',[]);
 const cache=new Map((Array.isArray(saved)?saved:[]).filter(pair=>Array.isArray(pair)&&typeof pair[0]==='string'&&usable(pair[1],Date.now())));
 const measure=document.createElement('canvas').getContext('2d');
 let sites=[],timer,job,active=false,laidOut=false,forceNext=false,retryAt=0;
 const retry=new Map();
 function keep(key,c){
  const prior=cache.get(key);
  if(!usable(c,Date.now())||prior?.time>c.time)return;
  // A short map batch omits the hourly model comparison available on
  // the card. Only retain it if this is still the identical sky estimate.
  if(c.lowAllowed===undefined&&typeof prior?.lowAllowed==='boolean'&&
     ['time','weather_code','cloud_cover','cloud_cover_low','cloud_cover_mid','cloud_cover_high','precipitation']
      .every(k=>prior[k]===c[k]))c={...c,lowAllowed:prior.lowAllowed};
  cache.delete(key);cache.set(key,c);
  while(cache.size>96)cache.delete(cache.keys().next().value);
 }
 function label(lat,lon){
  const c=skyAt(cache.get(lat+','+lon),lat,lon);
  if(!usable(c,Date.now()))return job||timer?'Chargement…':'Temps indisponible';
  return '<b>'+escape(C.condition(...current(c)).label)+'</b><small>Estimation Open-Meteo · '+escape(stamp(c.time*1000))+'</small>'+
   (c.clearMaskTime?'<small>Meteosat · '+C.clock(c.clearMaskTime,'Europe/Paris')+'</small>':'')+
   (c.fciTime?'<small>'+(c.fciNight?'Infrarouge':'Visible')+' MTG · '+C.clock(c.fciTime,'Europe/Paris')+'</small>':'');
 }
 function paint(){
  if(!active)return;
  const now=Date.now(),times=[],busy=!!timer||!!job||!laidOut;
  for(const s of sites){
   const c=skyAt(cache.get(keyOf(s)),s.lat,s.lon),ok=usable(c,now);
   const id=ok?C.weatherSymbol(...current(c)):null;
   const title=s.name+' · '+(ok?C.condition(...current(c)).label:busy?'Chargement…':'Temps indisponible');
   const el=s.marker.getElement();
   if(el){el.title=title;el.setAttribute('aria-label',title);}
   if(ok)times.push(c.time*1000);
   if(id&&s.image.dataset.symbol!==id){
    const img=document.createElement('img');
    img.src='assets/weather/hd/'+id+'.webp';img.alt='';img.draggable=false;
    s.image.replaceChildren(img);
   }else if(!id)s.image.textContent=busy?'…':'—';
   s.image.dataset.symbol=id||'';
  }
  const first=Math.min(...times),last=Math.max(...times);
  $('obs-key-name').textContent='Temps actuel';
  $('obs-key-unit').textContent=times.length?(first===last?stamp(first):'De '+C.clock(first/1000,'Europe/Paris')+' à '+C.clock(last/1000,'Europe/Paris')):'';
  $('obs-caption').textContent=times.length?'Touchez une icône pour voir le détail.':busy?'Chargement du temps actuel…':
   sites.length?'Temps actuel indisponible.':'Dézoomez ou recentrez la carte pour voir les communes.';
  $('obs-method').textContent=times.length?'Estimations Open-Meteo · toutes les 15 min':'';
  const notice=[];
  if(navigator.onLine===false)notice.push('Hors connexion.');
  if(times.length&&first<timeslot(now))notice.push('Dernières données disponibles.');
  if(!busy&&times.length&&times.length<sites.length)notice.push('Certaines communes sont indisponibles.');
  $('obs-alert').textContent=notice.join(' ');$('obs-alert').hidden=!notice.length;
  changed();
 }
 function abort(){
  clearTimeout(timer);timer=null;
  job?.controller.abort();job=null;
 }
 function queue(){
  const now=Date.now();
  if(navigator.onLine===false||now<retryAt)return [];
  return sites.filter(s=>{
   const key=keyOf(s),c=cache.get(key);
   return forceNext||(!(usable(c,now)&&c.time*1000>=timeslot(now))&&now>=(retry.get(key)||0));
  });
 }
 async function load(){
  timer=null;
  if(!active||job)return;
  const wanted=queue();forceNext=false;
  if(!wanted.length){paint();return;}
  const token=job={controller:new AbortController()};
  const signal=token.controller.signal;
  // Never send an empty elevation or zero in place of unknown terrain.
  const groups=[[],[]];
  for(const p of wanted)groups[Number(C.finite(C.forecastAltitude(p)))].push(p);
  await Promise.all(groups.map(async group=>{
   while(group.length&&!signal.aborted&&Date.now()>=retryAt){
    const batch=group.splice(0,12);
    try{
     const response=await fetchJSON(url(batch),signal,15000);
     if(signal.aborted)return;
     for(const [i,c] of F.batch(response,batch,data=>{
      const current=C.skyNow(data);
      return current&&{...current,mapElevation:data.elevation};
     })){
      const key=keyOf(batch[i]);
      keep(key,c);
      const accepted=cache.get(key);
      if(accepted?.time===c.time)rememberMap?.(key,accepted);
     }
    }catch(error){
     if(signal.aborted)return;
     if(error.status===429)retryAt=Date.now()+3*minute;
    }
    for(const town of batch)retry.set(keyOf(town),Date.now()+minute);
    paint();
   }
  }));
  if(job!==token)return;
  job=null;
  storage.set('obs-current-v2',[...cache]);paint();
 }
 function refresh(force=false){
  active=true;forceNext=forceNext||force;
  const now=Date.now();
  for(const [key,until] of retry)if(until<=now)retry.delete(key);
  const cards=currentSkies();
  for(const town of sites){
   const key=keyOf(town);
   if(cards.has(key))keep(key,cards.get(key));
  }
  if(force&&sites.length&&!job){
   clearTimeout(timer);
   return load();
  }
  if(!job&&!timer&&queue().length)timer=setTimeout(load,140);
  paint();
 }
 function draw(labels,rows,occupied,touches){
  if(!active)return false;
  const next=layout(map,rows,occupied,touches,measure,local);
  if(next.length!==sites.length||next.some((s,i)=>keyOf(s)!==keyOf(sites[i])))abort();
  sites=next;laidOut=true;
  for(const s of sites){
   const wrap=document.createElement('div'),image=s.image=document.createElement('span'),name=document.createElement('b');
   name.textContent=s.caption;
   Object.assign(name.style,{width:s.w+'px',left:s.offset+s.width/2+'px',fontSize:s.font+'px'});
   wrap.append(image,name);
   const icon=L.divIcon({className:'obs-sky-pin',html:wrap,iconSize:[s.width,s.width],iconAnchor:[s.width/2,s.width/2]});
   const pos=[s.lat,s.lon];
   s.marker=L.marker(pos,{pane:'townNames',icon,keyboard:true,bubblingMouseEvents:false,alt:s.name}).addTo(labels);
   s.marker.on('click',()=>map.fire('click',{latlng:L.latLng(pos),place:s.name}));
  }
  refresh();
  return sites.length>0;
 }
 function stop(){
  abort();active=laidOut=forceNext=false;sites=[];
 }
 return {draw,refresh,stop,label,paint};
}
root.MeteoCurrentMap={create,layout,usable,url};
})(globalThis);
