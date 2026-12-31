// One set of ground-depth references for the ski directory, the maps and
// their previews. Model samples are never gauges or 24-hour accumulations.
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.MeteoSnowDepths=api;
})(globalThis,function(){
'use strict';
const hour=3600000,ttl=10*60000;
const slot=t=>Math.floor(t/hour)*hour;
const key=p=>p.join(',');
const normalized=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const valid=cm=>Number.isFinite(cm)&&cm>=0&&cm<=1000;
const convert=v=>Number.isFinite(v)&&v>=0&&v<=10?Math.round(v*100):null;
const distance=(p,s)=>Math.hypot((p[0]-s.lat)*111.2,(p[1]-s.lon)*77.25);
const date=r=>r?.snowDate||r?.date;
function pointURL(points){
 const q=new URLSearchParams({timezone:'Europe/Paris',timeformat:'unixtime',forecast_hours:'6',
  current:'snow_depth',hourly:'snow_depth',latitude:points.map(p=>p[0]).join(','),
  longitude:points.map(p=>p[1]).join(','),elevation:points.map(p=>p[2]).join(',')});
 return 'https://api.open-meteo.com/v1/forecast?'+q;
}
function decode(points,result,now){
 const rows=Array.isArray(result)?result:[result],out={};
 for(const [j,row] of rows.entries()){
  const i=row?.location_id??j,p=points[i],c=row?.current,h=row?.hourly;
  if(!row||!Number.isInteger(i)||!p||out[key(p)]||(!Number.isInteger(row.location_id)&&rows.length!==points.length)||
   ![row.latitude,row.longitude,row.elevation].every(Number.isFinite)||distance(p,{lat:row.latitude,lon:row.longitude})>8||
   Math.abs(row.elevation-p[2])>1||row.current_units?.snow_depth!=='m'||!Number.isFinite(c?.time)||
   c.time*1000>now+900000||slot(c.time*1000)!==slot(now))continue;
  const values=[convert(c.snow_depth)];
  if(row.hourly_units?.snow_depth==='m'&&Array.isArray(h?.time)&&Array.isArray(h.snow_depth)){
   for(let n=1;n<6;n++){
    const ix=h.time.indexOf((slot(now)+n*hour)/1000);
    values.push(ix<0?null:convert(h.snow_depth[ix]));
   }
  }
  if(values.some(valid))out[key(p)]={start:slot(now),time:c.time*1000,values};
 }
 return out;
}
// Request the *model* orography. Passing the lift height instead makes
// several lifts in the same model cell look like independent measurements.
const models=['meteoswiss_icon_ch1','icon_d2'];
const location=p=>p[0]+','+p[1];
function terrainURL(points,models){
 const q=new URLSearchParams({timezone:'Europe/Paris',timeformat:'unixtime',forecast_hours:'6',
  hourly:'snow_depth',latitude:points.map(p=>p[0]).join(','),longitude:points.map(p=>p[1]).join(','),
  elevation:points.map(()=>'nan').join(','),models,cell_selection:'nearest'});
 return 'https://api.open-meteo.com/v1/forecast?'+q;
}
function cellAt(p,row,now){
 const i=(slot(now)-row?.start)/hour;
 if(!Number.isInteger(i)||i<0||i>=6||!valid(row.values?.[i])||
  ![row.lat,row.lon,row.alt].every(Number.isFinite)||row.alt<0||row.alt>5000||distance(p,row)>3)return null;
 return row.values[i];
}
function decodeTerrain(points,result,now){
 const rows=Array.isArray(result)?result:[result],out={};
 for(const [j,row] of rows.entries()){
  const i=row?.location_id??j,p=points[i],h=row?.hourly;
  if(!p||!Number.isInteger(i)||out[location(p)]||(!Number.isInteger(row?.location_id)&&rows.length!==points.length)||
   row?.hourly_units?.snow_depth!=='m'||!Array.isArray(h?.time)||!Array.isArray(h.snow_depth))continue;
  const values=Array.from({length:6},(_,n)=>convert(h.snow_depth[h.time.indexOf((slot(now)+n*hour)/1000)]));
  const cell={lat:row.latitude,lon:row.longitude,alt:row.elevation,start:slot(now),values};
  if(cellAt(p,cell,now)!==null)out[location(p)]=cell;
 }
 return out;
}
// Only locate a bulletin at an identified snow post of the right height.
// "Top of slopes" with no altitude is not the top of a particular lift.
function locate(s,reading,posts){
 const name=normalized(reading?.name),height=reading?.altitude;
 if(!name||!Number.isFinite(height)||!valid(reading.cm))return null;
 const found=posts[s.id]?.find(([label,z,,,meta])=>Math.abs(z-height)<=25&&
  (normalized(label)===name||meta?.aliases?.some(a=>normalized(a)===name)));
 if(found)return found;
 // Some bulletins identify the actual landmark in the station catalogue.
 // Never infer a position from the height alone or from a generic label.
 const matches=[];
 for(const a of s.areas||[])for(const [i,p] of a.points.entries()){
  const label=i?a.summit:a.landmark;
  if(Math.abs(p[2]-height)<=25&&normalized(label)===name&&!/^(station|sommet|bas|haut|depart|arrivee|village)\b/.test(name))
   matches.push([label,p[2],p[0],p[1]]);
 }
 return matches.length===1?matches[0]:null;
}
function create({catalog,posts,storage,fetchJSON,Field}){
 const points=new Map();
 for(const s of catalog.stations)for(const a of s.areas)for(const p of a.points)points.set(key(p),p);
 // An alpine and a Nordic site may share a summit. Look up only exact
 // post coordinates and published altitude, even on a cold directory view.
 const coLocated=new Map();
 for(const s of catalog.stations)for(const post of posts[s.id]||[]){
  const [label,z,lat,lon,meta]=post,k=key([lat,lon,z]);
  if(!points.has(k)||typeof meta==='string'||meta?.regional&&['haut des pistes','bas des pistes'].includes(normalized(label)))continue;
  if(!coLocated.has(k))coLocated.set(k,[]);
  coLocated.get(k).push({s,post});
 }
 const batchKey='snow.levels.v1',mappedKey='snow.mapped.v5',nativeKey='snow.native.v1';
 const saved=storage.get(nativeKey,null),native={...saved},nextTry={};
 let cache=storage.get(batchKey,{})||{},mapped=storage.get(mappedKey,null);
 let provider,revision=0,retry=0;
 const connect=value=>{provider=value;};
 const mappedNow=(now=Date.now())=>mapped?.terrain&&mapped.hour===slot(now)&&mapped.at<=now&&now-mapped.at<ttl;
 function point(p,now){
  const k=key(p),row=cache[k],i=(slot(now)-row?.start)/hour;
  const cur=provider?.getWeather?.(p)?.value?.current,cm=convert(cur?.snow_depth),time=cur?.time*1000;
  const batch=Number.isInteger(i)&&i>=0&&i<6&&valid(row.values?.[i])&&Number.isFinite(row.time)&&
   row.time<=now+900000&&slot(row.time)===row.start?{cm:row.values[i],time:i?slot(now):row.time}:null;
  if(valid(cm)&&slot(time)===slot(now)&&time<=now+900000&&(!batch||batch.time<=time))return {cm,time};
  return batch;
 }
 // Reuse the final, terrain-corrected map value on the card. Do not feed
 // that value back to the interpolation or overwrite the forecast cache.
 function estimate(p,now=Date.now()){
  const sample=point(p,now),entry=mapped?.points?.[key(p)];
  for(const {s,post} of coLocated.get(key(p))||[]){
   const report=provider?.bestReport(s);
   if(Field.bulletinAge(date(report),now)!==0||!Array.isArray(report?.snow))continue;
   const reading=report.snow.find(r=>r?.altitude===p[2]&&locate(s,r,posts)===post);
   if(reading)return {cm:reading.cm,time:Math.min(now,Date.parse(report.snowCheckedAt??report.checked_at)||now)/1000,source:'Bulletin du domaine'};
  }
  if(mapped?.hour===slot(now)&&mapped.at<=now&&valid(entry?.cm)&&
   (mapped.terrain||!sample||entry.supported||sample.cm===entry.input))
   return {cm:entry.cm,time:mapped.hour/1000,source:'Carte Météo74'};
  return sample?{cm:sample.cm,time:sample.time/1000,source:'Open-Meteo'}:null;
 }
 function capture(field,now=Date.now()){
  if(!field?.at)return;
  const rows={};
  for(const [k,p] of points){
   const cm=field.at(p[1],p[0],p[2]);
   if(valid(cm))rows[k]={cm:Math.round(cm),input:point(p,now)?.cm,supported:field.supported?.(p[1],p[0],p[2])};
  }
  if(Object.keys(rows).length){
   mapped={hour:slot(now),at:now,terrain:!!field.terrainProfile,points:rows};storage.set(mappedKey,mapped);
  }
 }
 // One named instrument may be repeated in a neighbouring bulletin.
 // Use the owning resort on both screens for that same day and level.
 function shared(s,report,lookup){
  if(!report?.snow?.length||!posts[s.id]?.some(p=>typeof p[4]==='string'))return report;
  const snow=report.snow.map(reading=>{
   const site=locate(s,reading,posts);
   if(typeof site?.[4]!=='string')return reading;
   const owner=lookup(site[4]);
   if(!owner||!date(owner)||date(owner)!==date(report))return reading;
   const gauge=owner.snow?.find(p=>valid(p?.cm)&&p.altitude===reading.altitude&&normalized(p.name)===normalized(site[0]));
   return gauge?{...reading,cm:gauge.cm}:reading;
  });
  return {...report,snow};
 }
 // Only paired automatic readings date the depth itself. The older
 // freshAtHour sample belongs exclusively to the 24 h accumulation.
 function depthClock(point,day,now,report){
  const at=point.freshEnd;
  if(at!=null)return Number.isSafeInteger(at)&&at>0&&at<=now&&Field.parisDay(at)===day&&
   valid(point.freshCm)&&point.freshCm<=250?{observedAt:at}:null;
  // A dated snow edition gives a conservative start, never a measurement
  // time. Ignore opening reports, fetch times and timezone-less clocks.
  const text=report?.snowPublishedAt;
  if(typeof text!=='string'||report.snowDateKind==='consulted'||!report.snowDate&&report.dateKind==='consulted'||
   !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(text)||
   !Number.isFinite(Field.bulletinAge(text.slice(0,10),now)))return null;
  const issuedAt=Date.parse(text);
  return issuedAt<=now&&Field.parisDay(issuedAt)===day?{issuedAt}:null;
 }
 // Match the exact bulletin row. Its altitude belongs to the gauge,
 // not necessarily to the nearest lift or the resort's map pin.
 function readingSite(station,report,reading,now=Date.now()){
  if(!station?.id||!Array.isArray(report?.snow)||
     report.station_id&&report.station_id!==(station.reportId||station.id))return null;
  const place=locate(station,reading,posts);
  if(!place)return null;
  const [label,,lat,lon,meta]=place,alt=reading.altitude;
  if(meta?.estimated||meta?.regional&&['haut des pistes','bas des pistes'].includes(normalized(label))||
     ![lat,lon].every(Number.isFinite)||Math.abs(lat)>90||Math.abs(lon)>180||alt<0||alt>5000)return null;
  const rows=report.snow.filter(p=>p?.altitude===alt&&normalized(p.name)===normalized(reading.name));
  if(rows.length!==1||rows[0].cm!==reading.cm)return null;
  const day=date(report),age=Field.bulletinAge(day,now);
  let clock=null;
  if(age>=0&&age<=1){
   if(typeof meta!=='string')clock=depthClock(rows[0],day,now,report);
   else{
    // Shared gauges can have a different publication time on the copy.
    const owner=catalog.stations.find(s=>s.id===meta),source=owner&&provider?.bestReport(owner);
    if(date(source)===day&&Array.isArray(source?.snow)){
     const named=source.snow.filter(p=>p?.altitude===alt&&normalized(p.name)===normalized(label));
     if(named.length===1&&named[0].cm===reading.cm)clock=depthClock(named[0],day,now,source);
    }
   }
  }
  return {lat,lon,alt,...clock};
 }
 function references(records,now,retrievedAt=0){
  const sites=new Map(),priority=new Map(),needed=new Map();
  for(const r of records){
   const clock=r.bulletinDay&&!r.approxLevel&&r.freshEnd&&depthClock(r,r.bulletinDay,now);
   sites.set(r.id,clock?{...r,...clock}:r);
  }
  for(const s of catalog.stations){
   const report=provider?.bestReport(s),day=date(report),age=Field.bulletinAge(day,now);
   const readings=age>=0&&age<=3&&Array.isArray(report?.snow)?report.snow.filter(r=>valid(r?.cm)):[];
   const published=Date.parse(report?.snowPublishedAt||(!report?.snowDate&&report?.publishedAt));
   // Keep the bulletin's own day, never the date of the opening report
   // or the last fetch. As on the card, date-only reports expire at noon UTC.
   const issued=Number.isFinite(published)&&Field.parisDay(published)===day?published:Date.parse(day+'T12:00:00Z');
   let located=false;
   for(const reading of readings){
    const place=locate(s,reading,posts);
    if(!place)continue;
    const [label,,lat,lon,meta]=place,owner=typeof meta==='string'?meta:s.id;
    const approxLevel=!!meta?.regional&&['haut des pistes','bas des pistes'].includes(normalized(label));
    if(age>1&&(approxLevel||now-issued>=72*hour))continue;
    if(age<=1)located=true;
    const id='ski-'+owner+'-'+normalized(label).replaceAll(' ','-'),old=sites.get(id);
    const oldDay=old?.bulletinDay||old?.priorDay;
    const rank=(owner===s.id?2:0)+(normalized(label)===normalized(reading.name)?1:0);
    const clock=owner===s.id&&!meta?.estimated&&!approxLevel&&age<=1?depthClock(reading,day,now,report):null;
    if(old?.bulletinDay===day&&old.observedAt&&(!clock?.observedAt||old.observedAt>clock.observedAt))continue;
    const newerReading=old?.observedAt&&clock?.observedAt>old.observedAt;
    // The map's server snapshot can omit edition times. Rejoin only an
    // identical, named reading from the owning resort, never a shared copy.
    if(clock&&old?.bulletinDay===day&&!priority.has(id)&&!old.observedAt&&old.resortId===owner&&
       old.alt===reading.altitude&&old.lat===lat&&old.lon===lon&&old.values?.snow===reading.cm)
     sites.set(id,{...old,...clock});
    if(old&&(oldDay>day||oldDay===day&&!newerReading&&
      (priority.has(id)?priority.get(id)>=rank:owner!==s.id||!(Date.parse(report.snowCheckedAt??report.checked_at)>retrievedAt))))continue;
    priority.set(id,rank);
    const stamp=age>1?{priorDay:day,priorTime:issued}:{bulletinDay:day};
    sites.set(id,{id,lat,lon,alt:reading.altitude,resortId:owner,...stamp,...clock,approxLevel,
     name:meta?.display||reading.name,source:meta?.estimated?'Estimation du domaine skiable':'Bulletin du domaine skiable',
     values:{snow:reading.cm}});
   }
   // Published heights remain attached to their own points. Only forecast
   // levels actually used as fallback by a card are candidates for the map.
   if(!located)for(const a of s.areas)for(const p of a.points)needed.set(key(p),p);
  }
  const all=[...sites.values()];
  // A generic top/bottom entry can describe the very same post as a
  // named report on the other side of a shared ski area. Count it once.
  const real=all.filter(s=>!s.approxLevel||!all.some(p=>{
   if(p.approxLevel||p.indicative||p.priorDay||Math.abs(p.alt-s.alt)>40)return false;
   const d=distance([p.lat,p.lon],s);
   if(p.resortId===s.resortId&&p.bulletinDay>=s.bulletinDay&&d<.35)return true;
   const day=p.bulletinDay||(Number.isFinite(p.time)&&Field.parisDay(p.time));
   return d<.05&&Math.abs(p.alt-s.alt)<=20&&day===s.bulletinDay&&p.values?.snow===s.values.snow;
  }));
  return {real,needed};
 }
 function records(input,now=Date.now(),retrievedAt){
  const {real,needed}=references(input,now,retrievedAt);
  const out=real.slice(),cells=new Set();
  for(const model of models)for(const p of needed.values()){
   const cell=native[model]?.[location(p)],snow=cellAt(p,cell,now);
   if(snow===null)continue;
   const {lat,lon,alt}=cell,id='cell-'+model+'-'+lat+','+lon;
   if(cells.has(id))continue;
   cells.add(id);
   out.push({id,lat,lon,alt,time:slot(now),modelDepth:true,nativeModel:model,values:{snow}});
  }
  // Retain legacy fallback metadata for cached point forecasts only.
  // A station height supplied by the caller is not a model elevation.
  for(const [id,p] of needed){
   const row=point(p,now);
   if(row)out.push({id:'model-'+id,lat:p[0],lon:p[1],alt:p[2],time:row.time,modelDepth:true,gridForecast:true,values:{snow:row.cm}});
  }
  return out;
 }
 async function refreshTerrain(signal,now=Date.now()){
  const active=()=>!signal.aborted&&slot(now)===slot(Date.now());
  if(!provider||!active())return;
  await provider.summary();
  if(!active())return;
  const {needed}=references([],now),sites=new Map();
  for(const p of needed.values())sites.set(location(p),p);
  const updates={};
  await Promise.all(models.map(async model=>{
   if(nextTry[model]>now)return;
   const previous=native[model],cells={};
   const missing=[];
   for(const [k,p] of sites){
    if(cellAt(p,previous?.[k],now)!==null)cells[k]=previous[k];
    else missing.push(p);
   }
   for(let offset=0;offset<missing.length;offset+=42){
    const part=missing.slice(offset,offset+42);
    try{
     const response=await fetchJSON(terrainURL(part,model),signal,12000);
     if(!active())return;
     const entries=decodeTerrain(part,response,now);
     if(Object.keys(entries).length<part.length)nextTry[model]=now+ttl;
     Object.assign(cells,entries);
    }catch{if(active())nextTry[model]=now+ttl;break;}
   }
   if(active()&&missing.length&&Object.keys(cells).length>sites.size-missing.length){
    updates[model]=cells;
   }
  }));
  if(active()&&Object.keys(updates).length){
   Object.assign(native,updates);storage.set(nativeKey,native);revision++;
  }
 }
 async function refresh(signal,now=Date.now()){
  if(signal.aborted||retry>now||!provider)return;
  await provider.summary();
  if(signal.aborted||slot(now)!==slot(Date.now()))return;
  const {needed}=references([],now);
  const missing=[...needed.values()].filter(p=>!point(p,now));
  let changed=false;
  for(let offset=0;offset<missing.length;offset+=42){
   const part=missing.slice(offset,offset+42);
   try{
    const response=await fetchJSON(pointURL(part),signal,12000);
    if(signal.aborted||slot(now)!==slot(Date.now()))break;
    const entries=decode(part,response,now);
    if(!Object.keys(entries).length)throw Error('Points de neige indisponibles');
    if(Object.keys(entries).length<part.length)retry=now+ttl;
    Object.assign(cache,entries);changed=true;
   }catch{if(!signal.aborted)retry=now+ttl;break;}
  }
  if(changed){
   cache=Object.fromEntries(Object.entries(cache).filter(([id,row])=>points.has(id)&&now-row?.start<6*hour));
   storage.set(batchKey,cache);revision++;
  }
 }
 return {connect,estimate,records,readingSite,refresh,refreshTerrain,mappedNow,capture,shared,changed(){revision++;},get revision(){return revision;}};
}
return {create,decode,locate,pointURL};
});
