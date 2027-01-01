(function(root,factory){const api=factory();api.regional=()=>factory({width:300,height:300,west:5,south:45.1,east:7.73,north:47});if(typeof module==='object'&&module.exports)module.exports=api;else root.ObservationField=api;})(globalThis,function(region){
'use strict';
// The terrain and mask share this Web Mercator pixel grid with the Leaflet image overlay.
const grid=region||{width:210,height:182,west:5.77,south:45.65,east:7.08,north:46.44};
const localDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'});
const parisDay=time=>localDay.format(time);
// Compare Paris calendar dates, even on a 23- or 25-hour day.
function bulletinAge(day,time){
 const date=Date.parse(day+'T00:00:00Z');
 if(!Number.isFinite(date)||new Date(date).toISOString().slice(0,10)!==day)return NaN;
 return (Date.parse(parisDay(time))-date)/86400000;
}
const merc=lat=>Math.log(Math.tan(Math.PI/4+lat*Math.PI/360));
const northY=merc(grid.north),southY=merc(grid.south);
function atColumn(x){return grid.west+(x+.5)/grid.width*(grid.east-grid.west);}
function atRow(y){return Math.atan(Math.sinh(northY+(y+.5)/grid.height*(southY-northY)))*180/Math.PI;}
const cols=Array.from({length:grid.width},(_,i)=>atColumn(i));
const rows=Array.from({length:grid.height},(_,i)=>atRow(i));
function indexAt(lon,lat){
 const x=Math.floor((lon-grid.west)/(grid.east-grid.west)*grid.width),y=Math.floor((merc(lat)-northY)/(southY-northY)*grid.height);
 return x>=0&&x<grid.width&&y>=0&&y<grid.height?y*grid.width+x:-1;
}
// Reuse the radar's numeric breaks and rain hues. This layer is a 60-minute
// accumulation (mm), distinct from an instantaneous radar intensity (mm/h).
const {intensityBands}=globalThis.RadarColors||require('./radar-colors.js');
const rainStops=intensityBands.map(b=>b.from);
const metrics={
 temp:{label:'Température',unit:'°C',short:'°',icon:'thermometer',radius:12,vertical:250,stops:[-20,-10,-5,-2,0,2,5,10,15,20,25,30,38],
  colors:['#531879','#4838bd','#135cce','#009de6','#bdf5ff','#13c9a7','#16aa54','#93cf2e','#ffe348','#ffa225','#f35b21','#d91a38','#7b104c'],
  ticks:[-20,-10,-5,0,5,10,15,20,25,30,38]},
 rain:{label:'Cumul de précipitations sur 1 h',brief:'Précipitations',unit:'mm',short:'',icon:'drop',radius:18,vertical:0,stops:rainStops,colors:intensityBands.map(b=>b.rain),ticks:rainStops},
 wind:{label:'Vent moyen',unit:'km/h',short:'',icon:'wind',radius:19,vertical:500,stops:[0,5,15,30,45,60,85,120],colors:['#d5e8e2','#acdcd3','#61c5ba','#66ad79','#debe66','#e29148','#c45261','#844c94'],ticks:[0,15,30,45,60,85,120]},
 gust:{label:'Rafales',unit:'km/h',short:'',icon:'wind',radius:19,vertical:500,stops:[0,10,25,45,65,90,120,160],colors:['#d5e8e2','#aadbd5','#63c3b4','#8fba78','#eac466','#e18d50','#b94f73','#72468b'],ticks:[0,25,45,65,90,120,160]},
 humidity:{label:'Humidité',unit:'%',short:'',icon:'drop',radius:22,vertical:750,stops:[0,20,40,60,80,100],colors:['#e4bd7c','#dfcb92','#c1d9af','#8bcab9','#57aaba','#4078a3'],ticks:[0,20,40,60,80,100]},
 pressure:{label:'Pression au niveau de la mer',brief:'Pression',unit:'hPa',short:'',icon:'pressure',radius:16,vertical:0,stops:[970,985,1000,1015,1030,1045],colors:['#8264ae','#7083c0','#73baca','#a6cdb0','#e2ce81','#d69060'],ticks:[970,985,1000,1015,1030,1045]},
 snow:{label:'Neige au sol',brief:'Neige',unit:'cm',short:'',icon:'mountain',radius:10,vertical:150,stops:[0,1,5,10,25,50,100,150,200,250,300],colors:['#f2f5f1','#d7f6fa','#a4e3ef','#69cadd','#379bc9','#286cba','#634dc0','#9b388e','#b51a58','#620e33','#000000'],ticks:[0,1,5,10,25,50,100,200,300]}
};
Object.assign(metrics,{
 fresh:{...metrics.snow,label:'Neige fraîche sur 24 h',stops:[0,.2,1,2,5,10,20,30,40,50,60],ticks:[0,1,2,5,10,20,40,60]},
 forecastSnow:{...metrics.snow,label:'Neige prévue après fonte et tassement',stops:[0,.2,1,2,5,10,20,40,60,100,150],ticks:[0,1,2,5,10,20,40,60,100,150]},
 minTemp:{...metrics.temp,label:'Température minimale',brief:'T° mini'},
 maxTemp:{...metrics.temp,label:'Température maximale',brief:'T° maxi'},
 rainDay:{...metrics.rain,label:'Précipitations sur 24 h',brief:'Pluie 24 h',stops:[0,1,5,10,20,40,70,120],colors:['#e6eeef','#b7e5e6','#78d0d8','#3eadd0','#3a80c6','#5e5cbd','#9146a6','#c33578'],ticks:[0,5,10,20,40,70,120]},
 windDay:{...metrics.wind,label:'Vent moyen quotidien',brief:'Vent moyen'},
 gustDay:{...metrics.gust,label:'Rafale maximale du jour',brief:'Rafale maxi'},
 reportTemp:{...metrics.temp,label:'Température au relevé de neige',brief:'T° au relevé'}
});
for(const m of Object.values(metrics))m.rgb=m.colors.map(c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)));
function rgb(metric,v){
 const {stops,rgb:colors}=metrics[metric];
 if(metric==='rain'){
  if(!Number.isFinite(v)||v<=0)return null;
  for(let i=stops.length-1;i>=0;i--)if(v>=stops[i])return colors[i];
 }
 if(v<=stops[0])return colors[0];
 for(let i=1;i<stops.length;i++)if(v<=stops[i]){
  const f=(v-stops[i-1])/(stops[i]-stops[i-1]);return colors[i].map((c,j)=>Math.round(colors[i-1][j]+(c-colors[i-1][j])*f));
 }
 return colors.at(-1);
}
// Retain the relief beneath the usual snow shades, then fade out the
// underlying map towards the opaque black end of the colour scale.
function snowAlpha(cm,fresh=false,stops=metrics[fresh?'fresh':'snow'].stops,trace=0){
 if(!Number.isFinite(cm)||cm<.05)return 0;
 // Half a millimetre rounds up to the first displayed tenth. Ease in
 // traces on the 24 h map without changing the animated forecast.
 if(fresh&&stops===metrics.fresh.stops&&cm<.8)return Math.round(225*ease((cm-.05)/.75));
 // Fade the thinnest ground cover using the unrounded depth. Keep
 // bare ground transparent and preserve the separate 24 h scale.
 if(!fresh&&cm<1.25){
  // Do not uncover unrelated sub-centimetre interpolation noise.
  const background=cm<.5?0:ease((cm-.4)/.85);
  // Only a supported deposit can light up the first tenth. Keep the
  // ground palette in cm, independent of the opacity used for visibility.
  const layer=Math.min(cm,trace);
  const visible=layer>=.05?Math.sqrt(Math.min(1,(layer-.04)/.76)):0;
  return Math.round(225*Math.max(background,visible));
 }
 // Follow the final colour interval of each layer (24 h, forecast or depth).
 const start=stops.at(-2),end=stops.at(-1);
 return 225+Math.round(30*Math.max(0,Math.min(1,(cm-start)/(end-start))));
}
function terrain(bytes){
 if(bytes.byteLength!==grid.width*grid.height*2)throw Error('Relief incomplet');
 const view=new DataView(bytes);return Uint16Array.from({length:bytes.byteLength/2},(_,i)=>view.getUint16(i*2,true));
}
function interpolate(metric,records,dem,overrideRadius){
 const {vertical}=metrics[metric],radius=overrideRadius||metrics[metric].radius,out=new Float32Array(dem.length).fill(NaN),confidence=new Uint8Array(dem.length);
 const sites=records.filter(s=>Number.isFinite(s.values?.[metric])).map(s=>{
  const k=indexAt(s.lon,s.lat);return {lon:s.lon,lat:s.lat,z:Number.isFinite(s.alt)?s.alt:k>=0?dem[k]&32767:null,v:s.values[metric],freshness:s.freshness??1};
 });
 const limit=radius*radius;
 const neighbours=lat=>sites.map(s=>({s,dy2:((lat-s.lat)*111.2)**2})).filter(p=>p.dy2<limit);
 function at(lon,lat,h,near=neighbours(lat)){
   let weighted=0,total=0,confidenceHere=0;
   for(const {s,dy2} of near){
    const d2=dy2+((lon-s.lon)*77.25)**2;
    if(d2>=limit)continue;
    // A ridge and a valley can be very close on a map. Limit their mutual influence.
    const dz=vertical&&s.z!==null?Math.max(0,Math.abs(h-s.z)-130)/vertical:0;
    const distance=Math.sqrt(d2/limit+dz*dz);
    if(distance>=1)continue;
    const w=s.freshness*(1-distance)**2/(.8+d2+(dz*radius)**2);
    weighted+=w*s.v;total+=w;confidenceHere=Math.max(confidenceHere,s.freshness*Math.min(1,(1-distance)/.4));
   }
   return total>0?{value:weighted/total,weight:Math.round(206*confidenceHere)/206}:null;
 }
 for(let y=0;y<grid.height;y++){
  const lat=rows[y],near=neighbours(lat);
  for(let x=0;x<grid.width;x++){
   const i=y*grid.width+x;if(!(dem[i]&32768))continue;
   const result=at(cols[x],lat,dem[i]&32767,near);
   if(result){out[i]=result.value;confidence[i]=Math.round(206*result.weight);}
  }
 }
 return {values:out,confidence,at};
}
function hasModel(metric,frame){
 const data=frame?.values?.[metric],elev=metric==='snow'?frame?.snowElevation:frame?.elevation;
 if(!Array.isArray(data)||!Array.isArray(elev)||data.length!==frame.nx*frame.ny||elev.length!==data.length)return false;
 const {nx,ny,west,east,south,north}=frame;
 return Number.isInteger(nx)&&nx>1&&Number.isInteger(ny)&&ny>1&&[west,east,south,north].every(Number.isFinite)&&west<east&&south<north&&
  data.some((value,i)=>Number.isFinite(value)&&(metric!=='snow'||(value>=0&&Number.isFinite(elev[i]))));
}
// The same order is used by the server's hourly profiles and the CPC cache:
// regular cells, relief samples, then the surrounding mesh. Times are UTC.
function snowPoints(frame,withSnow=false){
 const points=[];
 function append(g){
  const valid=withSnow&&g.fresh?.hours===24&&Array.isArray(g.fresh.values)&&g.fresh.values.length===g.nx*g.ny;
  for(let i=0;i<g.nx*g.ny;i++){
   const point=[g.south+Math.floor(i/g.nx)*(g.north-g.south)/(g.ny-1),g.west+i%g.nx*(g.east-g.west)/(g.nx-1)];
   if(valid)point.push(g.snowElevation?.[i],g.fresh.values[i]);
   points.push(point);
  }
 }
 append(frame);
 for(const p of frame.fresh?.valleys||[])points.push(withSnow&&frame.fresh.hours===24&&Array.isArray(p)&&p.length===4?p:[p?.[0],p?.[1]]);
 if(frame.region?.time===frame.time)append(frame.region);
 return points;
}
// Hourly tuples contain the local rain/snow transition (m), snow ratio
// (cm/mm), model precipitation (mm), and native hourly snowfall (cm) if
// dated. CPC measures water, including rain. Blend coincident hours only.
function snowEvent(cm,z,hours,radar,index,parts,includeEchoes=false){
 if(!(cm>0)||!Number.isFinite(z)||!Array.isArray(hours)||hours.length!==24||
    !hours.every(h=>Array.isArray(h)&&Number.isFinite(h[0])&&h[0]>=-5000&&h[0]<=9500&&
     Number.isFinite(h[1])&&h[1]>0&&h[1]<=2))return null;
 const sum=hours.reduce((n,h)=>n+(Number.isFinite(h[3])&&h[3]>0?h[3]:0),0);
 const dated=Math.abs(cm-sum)<=.007;
 if(parts&&(!dated||!sum))return null;
 // Older caches provide only a model total. Use the precipitation
 // distribution for that same day, never a dry hour's snow line.
 const weights=hours.map(h=>dated?h[3]||0:Number.isFinite(h[2])&&h[2]>0?h[2]*h[1]:0);
 let total=weights.reduce((a,b)=>a+b,0);
 if(!total){
  // If the archived model has only a total, the radar can still time
  // an entirely cold day. Never infer a missing hour or a mixed phase.
  if(!radar||!hours.every((h,j)=>h[0]<=z-100&&Number.isFinite(radar[j]?.[index])&&
     radar[j][index]>=0&&radar[j][index]<=350))return null;
  for(let j=0;j<24;j++){weights[j]=radar[j][index]*hours[j][1];total+=weights[j];}
  if(!total)return null;
 }
 const pairs=[];
 // A high ridge may be poorly covered by radar. Keep the model primary
 // there. A missing CPC value leaves the corresponding hour untouched.
 const mix=.6-.35*ease((z-1500)/1300);
 let amount=0,used=0,last=-1;
 for(let j=0;j<24;j++){
  const [line,ratio]=hours[j],mm=radar?.[j]?.[index];
  const phase=ease((z-line+100)/200);
  const model=cm*weights[j]/total;
  const hasRadar=Number.isFinite(mm)&&mm>=0&&mm<=350;
  if(hasRadar)used++;
  // Do not turn a dry, warm model hour into snow from a radar echo.
  const part=phase*(hasRadar?model*(1-mix)+mm*ratio*mix:model);
  if(parts)parts[j]=includeEchoes||weights[j]>0?part:0;
  if(part>0){pairs.push([line,part]);amount+=part;last=j;}
 }
 // A single extreme echo cannot replace the event in a distant valley.
 const limit=2*cm+1;
 if(amount>limit){
  if(parts)for(let j=0;j<24;j++)parts[j]*=limit/amount;
  for(const p of pairs)p[1]*=limit/amount;amount=limit;
 }
 // Only challenge a single, marginal hour below the local transition.
 // Keep a cold shower, a sustained event and untimed totals independent.
 const traceHour=dated&&pairs.length===1&&cm<.5&&amount<.5&&pairs[0][0]>z&&
  weights[last]>0&&weights[last]===total?last:-1;
 return {cm:amount,pairs,used,traceHour};
}
// A radar echo measures water, not phase. Require two distinct, rainy
// model cells at a comparable elevation, in that exact hour. A nearby
// snowy cell or evidence of colder, wet air keeps the estimate intact.
function isolatedTrace(points,rows,index,hour,z){
 const [lat,lon]=points[index];
 if(!Number.isFinite(lat)||!Number.isFinite(lon))return false;
 let first,confirmed=false;
 for(let i=0;i<points.length;i++){
  if(i===index)continue;
  const [y,x,height,cm]=points[i],h=rows[i]?.[hour];
  if(![x,y,height,cm,h?.[0],h?.[2]].every(Number.isFinite)||cm<0||h[0]>9500||h[2]>350||
     Math.abs(z-height)>100||((lat-y)*111.2)**2+((lon-x)*77.25)**2>64)continue;
  if(h[3]>0||h[2]>0&&h[0]<=Math.max(z,height))return false;
  if(cm!==0||h[2]<=0||h[0]<Math.max(z,height)+100)continue;
  if(!first)first=[y,x];
  else if(((first[0]-y)*111.2)**2+((first[1]-x)*77.25)**2>=1)confirmed=true;
 }
 return confirmed;
}
// One chronological pass. Keep gross snowfall distinct from net depth.
function depthWindow(frame,radar,now){
 const hour=3600000,end=frame?.time,context=frame?.fresh?.context;
 const {depths,rows}=context||{};
 if(!Number.isSafeInteger(end)||end!==Math.floor(now/hour)*hour||context?.time!==end||
    frame.fresh24||frame.reserve||frame.fresh.hours!==24||!Array.isArray(rows)||!Array.isArray(depths)||
    !hasModel('snow',frame)||depths.length!==frame.nx*frame.ny+(frame.snowValleys?.length||0))return null;
 const points=snowPoints(frame,true);
 if(points.length!==rows.length||depths.length>points.length)return null;
 const cpc=radar?.time===end&&radar.hours?.length===24?radar.hours:null;
 const cells=[];
 for(let i=0;i<depths.length;i++){
  const [lat,lon,z,cm]=points[i]||[],h=rows[i],series=depths[i];
  const j=i-frame.nx*frame.ny,point=j>=0?frame.snowValleys[j]:null;
  if(![lat,lon,z,cm].every(Number.isFinite)||cm<0||cm>250||
     !Array.isArray(series)||series.length!==25||!Array.isArray(h)||h.length!==24||
     (j<0?frame.values.snow[i]!==series[24]:
      !point||lat!==point[0]||lon!==point[1]||z!==point[2]||point[3]!==series[24]))continue;
  const parts=[];
  if(cm){
   if(h.some(v=>!Array.isArray(v)||v[3]!=null&&(!Number.isFinite(v[3])||v[3]<0)))continue;
   const event=snowEvent(cm,z,h,cpc,i,parts);
   if(!event)continue;
   if(event.traceHour>=0&&isolatedTrace(points,rows,i,event.traceHour,z))parts.fill(0);
  }
  cells.push({lat,lon,z,series,parts,h});
 }
 return (s,from)=>{
  if(![s.lat,s.lon,s.alt].every(Number.isFinite)||!Number.isSafeInteger(from)||from<end-24*hour||from>=end)return null;
  // Skip the interval straddling a reading. UTC slots also work at DST.
  const start=24-Math.floor((end-from)/hour);
  if(start>=24)return null;
  let weighted=0,gross=0,mass=0,nearest=Infinity;
  for(const {lat,lon,z,series,parts,h} of cells){
   const d2=((s.lat-lat)*111.2)**2+((s.lon-lon)*77.25)**2,dz=s.alt-z;
   if(d2>=64||Math.abs(dz)>=200||!series.slice(start).every(v=>Number.isFinite(v)&&v>=0&&v<=1000))continue;
   // The model's net change already includes melt and compaction. Only
   // retain a gain supported by dated snowfall at the gauge elevation.
   let fall=0;
   for(let j=start;j<24;j++)if(parts[j]>0){
    const phase=ease((z-h[j][0]+100)/200);
    fall+=parts[j]*Math.min(1,ease((s.alt-h[j][0]+100)/200)/phase);
   }
   const gain=Math.min(fall,Math.max(0,series[24]-series[start]));
   const w=(1-d2/64)**2*(1-(dz/200)**2)**2/(1+d2+(dz/70)**2);
   nearest=Math.min(nearest,d2+(dz/60)**2);
   weighted+=gain*w;gross+=fall*w;mass+=w;
  }
  return nearest<=36&&mass?{gain:weighted/mass,fall:gross/mass,start:end-(24-start)*hour}:null;
 };
}
// Start again from measured HS, never a previous map or a rolling total.
function evolveDepths(records,frame,radar,now){
 const read=depthWindow(frame,radar,now);
 const raw=records.some(s=>s.depthEstimate)?records.map(({depthEstimate,...s})=>s):records;
 if(!read)return raw;
 return raw.map(s=>{
  const cm=s.values?.snow,from=s.bulletinDay?s.observedAt??s.issuedAt:s.time;
  if(s.modelDepth||s.gridForecast||s.nativeModel||s.priorDay||s.indicative||s.approxLevel||s.windowEnd!=null||
     s.source==='Estimation du domaine skiable'||!Number.isFinite(cm)||cm<0||cm>1000||
     !Number.isSafeInteger(from)||s.bulletinDay&&(from<frame.time-86400000||from>frame.time||parisDay(from)!==s.bulletinDay))return s;
  const gain=read(s,from)?.gain;
  if(!(gain>=.5)||cm+gain>1000)return s;
  return {...s,depthEstimate:{cm:cm+gain,from,end:frame.time}};
 });
}
// Match the temperature to the end of each precipitation interval. The
// phone can fill recent gaps in the shared history. Never carry the
// current temperature backwards through a whole night.
function snowThermometers(temperatures,archive,local,end,now){
 const hour=3600000,sites=new Map();
 for(const row of Array.isArray(temperatures)?temperatures:[]){
  const s=temperatureSite(row,now);
  if(s&&tempUse(row)==='reference'&&row.id&&row.time<=now)
   sites.set(row.id,{...s,samples:Array(24),after:new Map()});
 }
 function add(row,time,value){
  const s=sites.get(row?.id);
  if(!s||s.site.lat!==row.lat||s.site.lon!==row.lon||s.z!==row.alt||
     !Number.isSafeInteger(time)||time>now||!Number.isFinite(value)||Math.abs(value)>55)return;
  // Never apply a mid-hour reading to the previous, completed hour.
  if(time>end){
   if(time<=s.site.time)s.after.set(time,value);
   return;
  }
  const slot=Math.round(time/hour)*hour,delta=Math.abs(time-slot),j=23+(slot-end)/hour;
  if(j<0||j>23||delta>20*60000||delta>=(s.samples[j]?.delta??Infinity))return;
  s.samples[j]={delta,value};
 }
 for(const row of Array.isArray(archive)?archive:[]){
  if(!/^mf-74\d{6}$/.test(row?.id)||!Array.isArray(row.values))continue;
  for(const sample of row.values)if(Array.isArray(sample))add(row,sample[0],sample[1]);
 }
 for(const row of Array.isArray(local)?local:[])
  if(row&&tempUse(row)==='reference')add(row,row.time,row.values?.temp);
 for(const s of sites.values())add(s.site,s.site.time,s.temp);
 return [...sites.values()];
}
// Interpolate only between observations. Integrate the positive part
// of the thermal signal so a brief peak cannot warm an entire hour.
function thawIndex(air){
 return air>0?air*ease((air-.7)/2.3):0;
}
function meanThaw(from,to){
 let sum=0;
 for(let i=0;i<6;i++)sum+=thawIndex(from+(to-from)*(i+.5)/6);
 return sum/6;
}
function observedThaw(refs,end){
 const sites=[];
 for(const s of refs){
  if(!s.after.size&&s.site.time!==end)continue;
  let t=end,air=s.samples[23]?.value,degreeHours=0;
  for(const [time,value] of [...s.after].sort((a,b)=>a[0]-b[0])){
   if(Number.isFinite(air))degreeHours+=meanThaw(air,value)*(time-t)/3600000;
   t=time;air=value;
  }
  // An isolated reading cannot establish a warm interval. A cold site
  // can still limit the influence of a warmer, more distant neighbour.
  if(s.after.size+Number(!!s.samples[23])<2&&thawIndex(s.temp)>0)continue;
  const {lon,lat,alt}=s.site;
  sites.push({lon,lat,alt,degreeHours,x:s.x,y:s.y,z:s.z});
 }
 return sites.some(s=>s.degreeHours>0)?sites:null;
}
// Between two model times only the interval covered by actual
// thermometers is known. Air exchange uses the same 3 mm per degree
// day as Pack.melt. A thin deposit responds faster than settled snow.
function thawBins(sites,elevation){
 const bins=new Map();
 for(const p of sites){
  const s={...p,reach:7.5,model:true,start:elevation(p.lon,p.lat)};
  const x=Math.floor(gx(s.lon)),y=Math.floor(gy(s.lat));
  for(let j=Math.max(0,y-4);j<=Math.min(sy-1,y+4);j++)for(let i=Math.max(0,x-4);i<=Math.min(sx-1,x+4);i++){
   const key=j*sx+i;
   if(!bins.has(key))bins.set(key,[]);
   bins.get(key).push(s);
  }
 }
 return bins;
}
function afterThaw(sites,elevation,lon,lat,h,cm,thin){
 if(!sites||!(cm>0))return cm;
 let weight=0,total=0,support=0;
 for(const s of sites){
  const dx=(s.lon-lon)*77.25,dy=(s.lat-lat)*111.2,d2=dx*dx+dy*dy,dz=Math.abs(h-s.alt);
  if(d2>=s.reach*s.reach||dz>=120)continue;
  const link=ease((s.reach-Math.sqrt(d2))/4)*ease(1-dz/120)*localConnection(elevation,s,dx,dy,d2);
  const w=link/(.04+d2+(dz/70)**2);
  weight+=w;total+=w*s.degreeHours;support=Math.max(support,link);
 }
 if(!weight)return cm;
 // Water equivalent to depth in cm, with assumed densities of 100
 // and 250 kg/m³ respectively. There is no second hourly compaction.
 const water=3/24*support*total/weight;
 return Math.max(0,cm-water*(thin?1:.4)*(1+.55/(1+cm**3)));
}
function snowAirSeries(refs,dem,lat,lon,z,hours,fresh=false){
 let anchor;
 const k=indexAt(lon,lat);
 const weight=new Float64Array(24),total=new Float64Array(24);
 for(const s of refs){
  const d2=((lat-s.site.lat)*111.2)**2+((lon-s.site.lon)*77.25)**2,dz=s.z-z;
  // Extend the reach only over verified terrain. At the end of a
  // basin a nearby thermometer must not vanish at a 5 km boundary.
  const reach=dem?7.5:5;
  if(d2>=reach*reach||Math.abs(dz)>=120||k<0||dem&&separated(dem,s,k%grid.width,Math.floor(k/grid.width),z))continue;
  if(fresh&&dem&&d2<4&&Math.abs(dz)<60&&s.samples.filter(Boolean).length>=6){
   const cost=d2+(dz/40)**2;
   if(!anchor||cost<anchor.cost)anchor={lon:s.site.lon,lat:s.site.lat,alt:s.z,cost};
  }
  const w=ease((reach-Math.sqrt(d2))/4)*ease(1-Math.abs(dz)/120);
  for(let j=0;j<24;j++){
   const sample=s.samples[j];
   if(!sample)continue;
   const delta=sample.value+.006*dz-hours[j][4];
   // A sustained inversion measured close to the source can exceed
   // the usual correction. Never extend a single outlier that far.
   const confirmed=fresh&&[s.samples[j-1],s.samples[j+1]].some(v=>v&&Math.abs(v.value-sample.value)<=2);
   const limit=3+(confirmed?3*ease((4-d2)/3)*ease(1-Math.abs(dz)/80):0);
   weight[j]+=w;total[j]+=w*Math.max(-limit,Math.min(limit,delta));
  }
 }
 return {air:hours.map((h,j)=>h[4]+total[j]/Math.max(1,weight[j])),weight,anchor};
}
// Compute a separate loss for each altitude of the existing snowfall
// profile. Do not remove any cell from the interpolation or change the
// measured HN24, the original radar amount or the ground-snow input.
function retainedFreshFrame(gross,frame,radar,temperatures,now,dem,archive,local,previousRadar,backup){
 const end=gross?.time,hour=3600000;
 if(!gross?.fresh24||end!==Math.floor(now/hour)*hour||gross.retention)return gross;
 const Pack=globalThis.ForecastPack||(typeof require==='function'&&require('./forecast-pack.js'));
 if(!Pack)return gross;
 function refsAt(time){
  const refs=snowThermometers(temperatures,archive,local,time,now);
  // Interpolate at most two missing hours bounded by readings of the
  // same station. Never persist an isolated warm or cold observation.
  for(const s of refs){
   let last=-4;
   s.samples.forEach(({value},j)=>{
    if(j-last<=3)for(let k=last+1;k<j;k++)
     s.samples[k]={value:value+(s.samples[last].value-value)*(j-k)/(j-last)};
    last=j;
   });
  }
  return refs;
 }
 const current=refsAt(end),older=gross.previousDay?refsAt(end-24*hour):[];
 const thaw=observedThaw(current,end);
 function series(data,time,rad,refs){
  const ctx=data?.fresh?.context;
  if(data?.time!==time||data.fresh?.hours!==24||ctx?.time!==time||!Array.isArray(ctx.rows))return null;
  const points=snowPoints(data,true);
  if(ctx.rows.length!==points.length)return null;
  const cpc=rad?.time===time&&rad.hours?.length===24?rad.hours:null;
  return points.map(([lat,lon,z,cm],i)=>{
   const rows=ctx.rows[i];
   if(![lat,lon,z,cm].every(Number.isFinite)||cm<0||cm>300||!Array.isArray(rows)||rows.length!==24||
    !rows.every(h=>Array.isArray(h)&&[h[0],h[1],h[2],h[4],h[5]].every(Number.isFinite)&&
     h[1]>0&&h[1]<=2&&h[2]>=0&&h[2]<=350&&h[4]>=-60&&h[4]<=50&&h[5]>=-80&&h[5]<=50&&
     (h[3]==null||Number.isFinite(h[3])&&h[3]>=0)))return null;
   const parts=Array(24).fill(0);
   let levels;
   if(data.reserve){
    // Direct ICON windows already contain solid snowfall and its own
    // elevations. Do not filter the phase a second time on the periphery.
    levels=data.fresh.levels?.[i];
    for(let j=0;j<24;j++)parts[j]=rows[j][3]||0;
    if(cm&&(!Array.isArray(levels)||levels.length!==parts.filter(v=>v>0).length||
       !levels.every(p=>Number.isFinite(p?.[0]))))return null;
   }else if(cm){
    const event=snowEvent(cm,z,rows,cpc,i,parts,true);
    if(!event)return null;
    if(event.traceHour>=0&&isolatedTrace(points,ctx.rows,i,event.traceHour,z))parts.fill(0);
   }
   let level=0;
   const {air,weight,anchor}=snowAirSeries(refs,dem,lat,lon,z,rows,true);
   const hours=rows.map(([line,ratio,water,,t,tw],j)=>{
    const mm=cpc?.[j]?.[i],snow=parts[j];
    if(levels&&snow)line=levels[level++][0];
    if(Number.isFinite(mm)&&mm>=0&&mm<=350)water+=(mm-water)*(.6-.35*ease((z-1500)/1300));
    const top=Math.min(Math.floor(z/step)*step,line+step),bottom=Math.min(top-step,line-step);
    return {top,bottom,snow,ratio,water,t:air[j],cool:.8*Math.min(2,Math.max(0,t-tw)),trust:Math.min(1,weight[j])};
   });
   return {lat,lon,z,hours,anchor,cm:parts.reduce((a,b)=>a+b,0)};
  });
 }
 // Last in, first out. Keep the two batches in water equivalent and
 // convert only the melted fraction back to the original fresh cm.
 // Split a snowy hour in half so heat before a fall cannot consume it.
 function loss(day,today){
  const removed=new Float32Array(nz);
  let degreeHours=0,mass=0;
  if(thaw)for(const s of thaw){
   const dx=(s.lon-today.lon)*77.25,dy=(s.lat-today.lat)*111.2,dz=Math.abs(s.alt-today.z);
   const w=ease((7.5-Math.hypot(dx,dy))/4)*ease(1-dz/120);
   if(!w)continue;
   const k=indexAt(today.lon,today.lat);
   if(k<0||!dem||separated(dem,s,k%grid.width,Math.floor(k/grid.width),today.z))continue;
   mass+=w;degreeHours+=w*s.degreeHours;
  }
  degreeHours/=Math.max(1,mass);
  const old=day!==today;
  const highest=Math.max(...day.hours.map(h=>h.t),...today.hours.map(h=>h.t));
  const top=Math.min(nz-1,Math.ceil((day.z+Math.max(120,highest/.006))/step));
  let ice,cm,previous,prior,fallen;
  function spend(energy){
   if(!(energy>0))return;
   if(ice>0){
    const used=Math.min(energy,ice);
    cm*=1-used/ice;ice-=used;energy-=used;
   }
   if(previous>0&&energy>0){
    const used=Math.min(energy,previous);
    prior*=1-used/previous;previous-=used;
   }
  }
  function apply(src,z){
   const lapse=.006*(src.z-z);
   let last=0,trust=0;
   for(const h of src.hours){
    const snow=h.snow*ease((z-h.bottom)/(h.top-h.bottom)),water=snow/h.ratio;
    const rain=Math.max(0,h.water-water),air=h.t+lapse-h.cool*(1-ease(rain));
    if(ice||previous||snow){
     const cover=cm+snow+prior;
     const heat=Pack.melt(air,rain,0,cover),wet=.007*rain*Math.max(0,air);
     let melt=wet+ease((air-.7)/2.3)*(heat-wet);
     if(!snow&&!rain&&trust&&h.trust)
      melt+=Math.min(trust,h.trust)*(Pack.melt(meanThaw(last,air),0,0,cover)-melt);
     if(snow){
      spend(melt/2);cm+=snow;ice+=water;fallen+=snow;
      melt/=2;
     }
     spend(melt);
    }
    last=air;trust=h.trust;
   }
  }
  for(let j=0;j<=top;j++){
   const h=j*step;
   cm=ice=prior=previous=fallen=0;
   apply(day,h);
   const amount=fallen;
   if(!amount)continue;
   if(old&&ice){
    previous=ice;prior=cm;cm=ice=0;
    apply(today,h);
   }
   if(degreeHours)spend(Pack.melt(degreeHours*ease(1-Math.abs(h-today.z)/120),0,0,cm+prior));
   removed[j]=Math.max(0,amount-(old?prior:cm));
  }
  return removed;
 }
 function inputs(f,r,b){
  const recent=series(f,end,r,current);
  const past=gross.previousDay&&series(f?.previousFresh,end-24*hour,b,older);
  return {recent,past};
 }
 const primary=inputs(frame,radar,previousRadar);
 const extra=backup?(backup===frame?primary:inputs(backup)):null;
 let known=0,missing=0;
 function attach(g,past,offset=0){
  if(!g)return g;
  const source=g.reserve?extra:primary;
  if(g.reserve)offset=0;
  const n=g.nx*g.ny;
  function calculate(amount,i,z){
   if(!(amount>=.05))return null;
   const k=i+offset,today=source.recent?.[k],day=past?source.past?.[k]:today;
   const valley=g.snowValleys?.[i-n],lat=valley?valley[0]:g.south+Math.floor(i/g.nx)*(g.north-g.south)/(g.ny-1);
   const lon=valley?valley[1]:g.west+i%g.nx*(g.east-g.west)/(g.nx-1);
   if(!today||!day||day.lat!==lat||day.lon!==lon||day.lat!==today.lat||day.lon!==today.lon||day.z!==today.z||z!==day.z||
      Math.abs(amount-day.cm)>.007){missing++;return null;}
   known++;
   return {removed:loss(day,today),anchor:today.anchor};
  }
  if(!source){missing++;return g;}
  const melt=g.values.snow.map((v,i)=>calculate(v,i,g.snowElevation?.[i]));
  const valleyMelt=(g.snowValleys||[]).map((p,i)=>calculate(p?.[3],n+i,p?.[2]));
  const region=attach(g.region,past,n+valleyMelt.length);
  return {...g,melt,valleyMelt,region};
 }
 if(!primary.recent&&!extra?.recent)return gross;
 const next=attach(gross,false);
 if(next===gross)return gross;
 if(gross.previousDay)next.previousDay=attach(gross.previousDay,true);
 next.retention=missing?(known?'partial':'unknown'):'complete';
 return next;
}
// A model can round every ground depth to zero while reporting hourly
// snowfall. Estimate a shallow layer independently. Never feed this back
// into the snowfall totals, the station history or the model's next run.
function groundSnowFrame(frame,radar,temperatures,now,dem,archive,local){
 if(frame?.thaw||frame?.recentCover){
  const {thaw,recentCover,ceiling,...raw}=frame;
  frame=raw;
 }
 const end=frame?.time,ctx=frame?.fresh?.context,hour=3600000;
 if(!frame||frame.reserve||frame.fresh24||!Number.isSafeInteger(end)||end!==Math.floor(now/hour)*hour||
    ctx?.time!==end||frame.fresh.hours!==24||!hasModel('snow',frame)||
    !Array.isArray(ctx.rows)||!Array.isArray(ctx.depths))return frame;
 const Pack=globalThis.ForecastPack||(typeof require==='function'&&require('./forecast-pack.js'));
 if(!Pack)return frame;
 const points=snowPoints(frame,true),n=frame.nx*frame.ny;
 if(ctx.rows.length!==points.length||ctx.depths.length!==n+(frame.snowValleys?.length||0))return frame;
 const cpc=radar?.time===end&&radar.hours?.length===24?radar.hours:null;
 const refs=snowThermometers(temperatures,archive,local,end,now);
 const thaw=observedThaw(refs,end);
 const cells=[];
 for(let i=0;i<ctx.depths.length;i++){
  const [lat,lon,z,cm]=points[i]||[],hours=ctx.rows[i],series=ctx.depths[i];
  const p=frame.snowValleys?.[i-n];
  if(![lat,lon,z,cm].every(Number.isFinite)||cm<0||cm>250||!Array.isArray(series)||series.length!==25||
     !series.every(v=>Number.isFinite(v)&&v>=0&&v<=1000)||
     (i<n?frame.values.snow[i]!==series[24]:!p||lat!==p[0]||lon!==p[1]||z!==p[2]||series[24]!==p[3]))continue;
  const cell={lat,lon,alt:z,cm:0};
  cells.push(cell);
  // A positive HS already accounts for the fall. Require a consistent
  // hourly history, not a daily total, to add support to an empty cell.
  if(series[24]!==0||!cm||!Array.isArray(hours)||hours.length!==24||
     !hours.every(h=>Array.isArray(h)&&[h[2],h[4],h[5]].every(Number.isFinite)&&h[2]>=0&&h[2]<=350&&
      h[4]>=-60&&h[4]<=50&&h[5]>=-80&&h[5]<=50&&(h[3]==null||Number.isFinite(h[3])&&h[3]>=0)))continue;
  const parts=[],event=snowEvent(cm,z,hours,cpc,i,parts,true);
  if(!event||event.cm<.05||event.traceHour>=0&&isolatedTrace(points,ctx.rows,i,event.traceHour,z))continue;
  const pack=new Pack(),seriesAir=snowAirSeries(refs,dem,lat,lon,z,hours);
  cell.gross=event.cm;
  // Do not restore an earlier deposit after the model saw it disappear.
  let start=24;
  while(start>0&&series[start-1]===0)start--;
  for(let j=start;j<24;j++){
   const [,ratio,water,,t,tw]=hours[j],mm=cpc?.[j]?.[i],snow=parts[j],solid=snow/ratio;
   const blend=Number.isFinite(mm)&&mm>=0&&mm<=350 ? .6-.35*ease((z-1500)/1300) : 0;
   const rain=Math.max(0,water*(1-blend)+(blend?mm*blend:0)-solid);
   // Near freezing, an hour of mixed precipitation is weak evidence
   // of thaw. Keep the heat from rain, but ramp up turbulent exchange
   // gradually. Newly deposited snow was exposed for only part of the hour.
   const air=seriesAir.air[j],dry=1-ease(rain);
   const effective=air-.8*Math.min(2,Math.max(0,t-tw))*dry;
   const factor=ease((effective-.7)/2.3);
   const exposed=snow?1-.5*snow/(pack.cm+snow):1;
   const heat=Pack.melt(effective,rain,0,pack.cm+snow);
   const rainHeat=.007*rain*Math.max(0,effective);
   let melt=(rainHeat+factor*(heat-rainHeat))*exposed;
   // During a dry interval with readings at both ends, use the actual
   // warming or cooling trend. Keep rain and deposition in their own hour.
   if(!snow&&!rain&&j>0&&pack.cm>0){
    const trust=Math.min(1,seriesAir.weight[j-1],seriesAir.weight[j]);
    if(trust>0){
     const last=hours[j-1],before=seriesAir.air[j-1]-.8*Math.min(2,Math.max(0,last[4]-last[5]));
     const index=meanThaw(before,effective);
     melt+=trust*(Pack.melt(index,0,0,pack.cm)-melt);
    }
   }
   pack.step(solid,snow,rain,air,melt);
  }
  cell.cm=Math.min(pack.cm,event.cm);
 }
 if(!cells.some(c=>c.cm>=.05))return thaw?{...frame,thaw}:frame;
 const ceiling=freshSnowFrame(frame,radar);
 return ceiling?{...frame,recentCover:cells,ceiling,thaw}:frame;
}
// Share only the fraction left from a dated event. Missing data and
// already positive model depths are not evidence of melt. Include cells
// with known snowfall even if their calculated residue is now zero.
function coverBins(cells,elevation){
 const bins=new Map();
 for(const p of cells){
  if(!(p.gross>0))continue;
  const s={...p,reach:8,model:true,start:elevation(p.lon,p.lat)};
  const x=Math.floor(gx(s.lon)),y=Math.floor(gy(s.lat));
  for(let j=Math.max(0,y-5);j<=Math.min(sy-1,y+5);j++)for(let i=Math.max(0,x-5);i<=Math.min(sx-1,x+5);i++){
   const key=j*sx+i;
   if(!bins.has(key))bins.set(key,[]);
   bins.get(key).push(s);
  }
 }
 const used=new Set();
 for(const [k,list] of bins){
  if(!list.some(s=>s.cm>=.05))bins.delete(k);
  else for(const s of list)used.add(s);
 }
 // Compute once in the worker. A route may turn along the valley floor
 // without taking a shortcut across the ridge between two catchments.
 for(const s of used){
  // The model's cell height can differ from the actual starting point.
  // Only the terrain sets the route. Keep the model altitude for snow.
  if(Number.isFinite(s.start)&&Math.abs(s.start-s.alt)<=150)
   s.distance=valleyDistance({...s,alt:s.start},elevation);
 }
 return bins;
}
function recentDepth(cells,lon,lat,h,limit,base,elevation){
 let mass=0,sum=0,gross=0,support=0;
 // On the uphill side only, bridge to a snow-covered level in the
 // same model column. Otherwise the thin layer fades out just before
 // the main snowpack starts, leaving a dark outline around the valley.
 const above=base(lon,lat,h+150);
 const climb=Number.isFinite(above)?150*ease(above/2):0;
 for(const s of cells){
  const dx=(s.lon-lon)*77.25,dy=(s.lat-lat)*111.2,d2=dx*dx+dy*dy,dz=Math.abs(h-s.alt);
  const vertical=150+(h>s.alt?climb:0);
  if(d2>=64||dz>=vertical)continue;
  // The route adds support around bends. Keep the existing direct
  // terrain check for open slopes and cells of uncertain elevation.
  const route=s.distance?ease((12-distanceTo(s,lon,lat))/6):0;
  const link=route===1?1:Math.max(route,localConnection(elevation,s,dx,dy,d2));
  const local=link*ease((vertical-dz)/80);
  if(!local)continue;
  // Require nearby support. A second cell further along the same
  // channel can refine retention but cannot establish a deposit alone.
  const w=local*ease((64-d2)/20)/(1+d2+(dz/70)**2);
  mass+=w;
  gross+=s.gross*w;
  sum+=s.cm*w;
  if(s.cm>0)support=Math.max(support,local*ease((49-d2)/20));
 }
 // The gross profile already applies the hourly rain/snow transition
 // at this altitude. Transfer retention once, capped by local support.
 return gross?support*Math.min(3,sum/mass,limit*sum/gross):0;
}
// Use a separate input for snowfall. Never borrow depth readings, including
// the additional valley points, from an older or incomplete server response.
function freshSnowFrame(frame,radar){
 if(!frame)return null;
 const context=frame.fresh?.context,points=context&&context.time===frame.time&&Array.isArray(context.rows)?snowPoints(frame,true):null;
 const rows=points&&context.rows.length===points.length?context.rows:null;
 const cpc=radar?.time===frame.time&&radar.hours?.length===24?radar.hours:null;
 let ix=0,radarHours=0;
 function correct(value,z,levels){
  const i=ix++,event=rows&&snowEvent(value,z,rows[i],cpc,i);
  if(!event)return [value,levels];
  radarHours=Math.max(radarHours,event.used);
  if(event.traceHour>=0&&isolatedTrace(points,rows,i,event.traceHour,z))return [0,[]];
  return [event.cm,event.pairs];
 }
 function grid24(g){
  const {nx,ny,west,east,south,north,time,cycle,source,partial,snowElevation,fresh}=g;
  const valid=fresh?.hours===24&&Array.isArray(fresh.values)&&fresh.values.length===nx*ny;
  const snow=valid?fresh.values.map(v=>Number.isFinite(v)&&v>=0?v:null):[];
  const rawLevels=valid&&Array.isArray(fresh.levels)&&fresh.levels.length===snow.length?fresh.levels:[];
  const levels=[],snowValleys=[],valleyLevels=[];
  for(let i=0;i<nx*ny;i++){
   if(!valid){ix++;continue;}
   [snow[i],levels[i]]=correct(snow[i],snowElevation?.[i],rawLevels[i]);
  }
  if(valid&&Array.isArray(fresh.valleys))fresh.valleys.forEach((p,i)=>{
   if(!Array.isArray(p)||p.length!==4){ix++;return;}
   const prior=Array.isArray(fresh.valleyLevels)&&fresh.valleyLevels.length===fresh.valleys.length?fresh.valleyLevels[i]:null;
   const [cm,line]=correct(p[3],p[2],prior);
   snowValleys.push([p[0],p[1],p[2],cm]);valleyLevels.push(line);
  });
  return {nx,ny,west,east,south,north,time,cycle,source,partial,snowElevation,snowValleys,levels,valleyLevels,values:{snow},fresh24:true};
 }
 const local=grid24(frame);
 const outer=frame.region&&frame.region.time===frame.time?grid24(frame.region):null;
 local.region=hasModel('snow',outer)?outer:null;
 local.radarHours=radarHours;
 return local.region||hasModel('snow',local)?local:null;
}
// ICON supplies native cell heights, including extra valley and ridge samples.
// Bucket by position so that each pixel visits only neighbouring cells.
function mountainAir(points,dem){
 if(!Array.isArray(points)||!points.length)return null;
 const bins=new Map(),seen=new Set();
 for(const p of points){
  if(!Array.isArray(p)||p.length!==4||!p.every(Number.isFinite))continue;
  const [lat,lon,z,t]=p,k=indexAt(lon,lat);
  if(k<0||z<100||z>5000||Math.abs(t)>55||seen.has(k))continue;
  seen.add(k);
  const x=k%grid.width,y=Math.floor(k/grid.width);
  for(let i=(x>>4)-1;i<=(x>>4)+1;i++)for(let j=(y>>4)-1;j<=(y>>4)+1;j++){
   const key=i+32*j;
   if(!bins.has(key))bins.set(key,[]);
   bins.get(key).push({x,y,lat,lon,z,t});
  }
 }
 return (base,lon,lat,h)=>{
  const k=indexAt(lon,lat);
  if(k<0||!Number.isFinite(h)||!Number.isFinite(base))return base;
  const x=k%grid.width,y=Math.floor(k/grid.width);
  let sum=0,total=0,best=0;
  for(const s of bins.get((x>>4)+32*(y>>4))||[]){
   const d2=((lon-s.lon)*77.25)**2+((lat-s.lat)*111.2)**2;
   const norm=d2/49+((h-s.z)/350)**2;
   if(norm>=1||separated(dem,s,x,y,h))continue;
   const weight=(1-norm)**2;
   sum+=weight*s.t;total+=weight;best=Math.max(best,weight);
  }
  return total?base+.55*best*(sum/total-base):base;
 };
}
function freeAir(levels,dem,base,lon,lat,h){
 if(!levels?.length||!(h>1400)||!Number.isFinite(base))return base;
 const k=indexAt(lon,lat);
 if(k<0)return base;
 const position=exposure(dem,k%grid.width,Math.floor(k/grid.width),h);
 if(!position)return base;
 let sum=0,total=0;
 for(const p of levels){
  const d2=((lat-p[0])*111.2)**2+((lon-p[1])*77.25)**2;
  if(d2>=65**2)continue;
  for(let j=3;j<p.length;j++){
   const [low,a]=p[j-1],[high,b]=p[j];
   if(low>h||high<h||high<=low||![low,high,a,b].every(Number.isFinite))continue;
   const w=(1-d2/65**2)**2/(100+d2);
   sum+=w*(a+(b-a)*(h-low)/(high-low));total+=w;break;
  }
 }
 if(!total)return base;
 const strength=.8*position*Math.min(1,(h-1400)/1100)*Math.min(1,total*2500);
 return base+strength*Math.max(-8,Math.min(8,sum/total-base));
}
function modelSurface(metric,frame,dem,queryOnly=false){
 if(!hasModel(metric,frame))return null;
 const data=frame.values[metric],elev=frame.elevation;
 const {nx,ny,west,east,south,north}=frame;
 const slopes=new Float32Array(data.length);
 const air=metric==='temp'&&dem&&mountainAir(frame.airPoints,dem);
 if(metric==='temp'){
  for(let i=0;i<data.length;i++){
   const cx=i%nx,cy=Math.floor(i/nx);let n=0,z=0,t=0,zz=0,zt=0;
   for(let y=Math.max(0,cy-1);y<=Math.min(ny-1,cy+1);y++)for(let x=Math.max(0,cx-1);x<=Math.min(nx-1,cx+1);x++){
    const k=y*nx+x,h=elev[k],v=data[k];if(!Number.isFinite(h)||!Number.isFinite(v))continue;
    n++;z+=h;t+=v;zz+=h*h;zt+=h*v;
   }
   // Shrink poorly constrained local gradients towards a moderate lapse rate.
   const prior=60000;
   slopes[i]=Math.max(-.009,Math.min(.006,(zt-z*t/Math.max(1,n)-.005*prior)/(Math.max(0,zz-z*z/Math.max(1,n))+prior)));
  }
 }
 function at(lon,lat,height){
  const gx=(lon-west)*(nx-1)/(east-west),gy=(lat-south)*(ny-1)/(north-south);
  if(gx<0||gy<0||gx>nx-1||gy>ny-1)return NaN;
  const x=Math.min(nx-2,Math.floor(gx)),y=Math.min(ny-2,Math.floor(gy)),dx=gx-x,dy=gy-y;
  let sum=0,total=0;
  for(let j=0;j<2;j++)for(let i=0;i<2;i++){
   const k=(y+j)*nx+x+i,w=(i?dx:1-dx)*(j?dy:1-dy);
   if(!Number.isFinite(data[k])||w<=0)continue;
   const adjust=metric==='temp'&&Number.isFinite(height)&&Number.isFinite(elev[k])?Math.max(-10,Math.min(10,(height-elev[k])*slopes[k])):0;
   sum+=w*(data[k]+adjust);total+=w;
  }
  const base=total?sum/total:NaN;
  const surface=air?air(base,lon,lat,height):base;
  return metric==='temp'&&dem?freeAir(frame.levels,dem,surface,lon,lat,height):surface;
 }
 if(queryOnly)return {at};
 const values=new Float32Array(dem.length).fill(NaN);
 for(let y=0;y<grid.height;y++)for(let x=0;x<grid.width;x++){
  const k=y*grid.width+x;if(dem[k]&32768)values[k]=at(cols[x],rows[y],dem[k]&32767);
 }
 return {values,at};
}
// A card needs a single model sample, before any station residuals.
// The supplied elevation still works while the bundled DEM is loading.
function modelPoint(frame,dem,lon,lat,height){
 const k=indexAt(lon,lat);
 if(k<0||![lon,lat].every(Number.isFinite))return null;
 const z=Number.isFinite(height)?height:dem?.[k]&32768?dem[k]&32767:NaN;
 if(!Number.isFinite(z)||z<0||z>5000)return null;
 const result={};
 for(const [key,name,min,max] of [['temp','temperature_2m',-90,65],['wind','wind_speed_10m',0,500],
  ['gust','wind_gusts_10m',0,550],['humidity','relative_humidity_2m',0,100],['pressure','pressure_msl',800,1150]]){
  const value=modelSurface(key,frame,dem,true)?.at(lon,lat,z);
  if(Number.isFinite(value)&&value>=min&&value<=max)result[name]=Math.round(value*10)/10;
  else if(key==='temp')return null;
 }
 return result;
}
// Previous app versions cached records without a temperature quality flag.
function tempUse(site){
 if(site.tempUse)return site.tempUse;
 if(/^(mf|metar|smn|crea)-/.test(site.id))return 'reference';
 if(/^(ff|ic|wl)-/.test(site.id))return 'local';
 return 'indicative';
}
function temperatureSite(site,now){
 if(!site)return null;
 const {lon,lat,alt,time}=site,temp=site.values?.temp;
 if(![lon,lat,alt,time,temp].every(Number.isFinite)||Math.abs(temp)>55||alt<100||alt>4900)return null;
 const use=tempUse(site),local=use==='local';
 if(!local&&use!=='reference')return null;
 // Hourly reference stations can deliver the next sample a few minutes
 // after the hour. Keep the timestamp and decay through that handover.
 const hourly=!local&&time%3600000===0&&/^(mf|crea)-/.test(site.id)&&site.tempUse==='reference';
 // RAVDA provides an hour window. Decay from its end, with lower trust.
 const interval=local&&site.id?.startsWith('vda-')&&site.windowEnd-time===3600000;
 const age=(now-(interval?site.windowEnd:time))/60000,limit=local?30:hourly?75:60;
 if(!Number.isFinite(age)||age< -1||age>=limit)return null;
 const freshness=Math.min(1,(limit-age)/(hourly?20:limit*2/3));
 const x=Math.floor((lon-grid.west)*grid.width/(grid.east-grid.west));
 const y=Math.floor((merc(lat)-northY)*grid.height/(southY-northY));
 if(!Number.isFinite(y))return null;
 return {site,x,y,z:alt,temp,radius:local?4:metrics.temp.radius,vertical:local?100:metrics.temp.vertical,
  reliability:freshness*(interval ? .21 : local ? .35 : 1)};
}
// Reject transfers across a ridge or a deep valley, including when both
// endpoints are at exactly the same elevation. The DEM also covers the border.
function separated(dem,s,x,y,h){
 const dx=s.x-x,dy=s.y-y,n=Math.max(Math.abs(dx),Math.abs(dy));
 const high=Math.max(h,s.z)+170,low=Math.min(h,s.z)-170;
 for(let i=1;i<n;i++){
  const col=Math.round(x+dx*i/n),row=Math.round(y+dy*i/n);
  if(col<0||col>=grid.width||row<0||row>=grid.height)break;
  const z=dem[row*grid.width+col]&32767;
  if(z>high||z<low)return true;
 }
 return false;
}
// A common model error is different from the anomaly of one station. Estimate
// it only from several reference sites whose model conditions are comparable.
// Cap each residual and shrink the result when their combined support is weak.
function regionalBias(sites,lat,lon,height,modeled,contributors){
 let sum=0,total=0,warm=0,cold=0;
 for(const {s,reference,residual} of sites){
  const dz=Math.abs(height-s.z)/500,dt=Math.abs(modeled-reference)/3;
  if(dz>=1||dt>=1)continue;
  const d2=(((lat-s.site.lat)*111.2)**2+((lon-s.site.lon)*77.25)**2)/1600;
  if(d2>=1)continue;
  const w=s.reliability*(1-d2)*(1-dz*dz)*(1-dt*dt);
  if(contributors)contributors.push(s.site);
  sum+=w*Math.max(-3,Math.min(3,residual));total+=w;
  if(residual>0)warm++;else if(residual<0)cold++;
 }
 return (sum>0?warm:cold)>=3?sum/Math.max(3,total):0;
}
// A pair is evidence for a local vertical profile, not a regional lapse rate.
// Use the measured slope in either direction, only between the instruments.
function temperatureProfiles(dem,eligible){
 const refs=eligible.map(e=>e.s).filter(s=>tempUse(s.site)==='reference'&&
  indexAt(s.site.lon,s.site.lat)>=0).sort((a,b)=>a.z-b.z);
 const pairs=[];
 for(const a of refs)for(const b of refs){
  const dz=b.z-a.z,dt=b.temp-a.temp;
  if(dz<100||dz>1000||Math.abs(dt)>Math.min(12,2+.025*dz))continue;
  if(Math.abs(a.site.time-b.site.time)>20*60000)continue;
  const dx=(b.site.lon-a.site.lon)*77.25,dy=(b.site.lat-a.site.lat)*111.2;
  const length=Math.hypot(dx,dy);
  if(length>12||separated(dem,a,b.x,b.y,b.z))continue;
  pairs.push({a,b,dz,dt,dx,dy,strength:Math.min(a.reliability,b.reliability)*(1-.45*(length/12)**2)});
 }
 function estimate(base,lon,lat,h,x,y,localSupport,confidence){
  let sum=0,total=0,strongest=0;
  for(const {a,b,dz,dt,dx,dy,strength} of pairs){
   if(h<=a.z||h>=b.z)continue;
   const f=(h-a.z)/dz;
   // Distance to the part of the slope matching this elevation.
   const d2=((lon-a.site.lon)*77.25-f*dx)**2+((lat-a.site.lat)*111.2-f*dy)**2;
   if(d2>=36||separated(dem,a,x,y,h)||separated(dem,b,x,y,h))continue;
   const fade=Math.min(1,(h-a.z)/80,(b.z-h)/80);
   const w=strength*fade*(1-d2/36)**2;
   const weight=w*w/dz;
   sum+=weight*(a.temp+f*dt);total+=weight;
   strongest=Math.max(strongest,w);
  }
  // Prefer a nearby instrument at the actual elevation. Multiple pairs
  // sharing a station must not artificially increase confidence.
  if(!total)return base;
  if(confidence)confidence[y*grid.width+x]=Math.round(206*Math.max(localSupport,strongest));
  if(!Number.isFinite(base))return strongest>=.1?sum/total:NaN;
  return base+(sum/total-base)*strongest*(1-localSupport**3);
 }
 return estimate;
}
// Look for two opposing slopes. A single hillside is not a valley floor.
// Cache the highest enclosing saddle in each of four cross-sections.
const valleyCache=new WeakMap();
function enclosure(dem,x,y,h){
 let levels=valleyCache.get(dem);
 if(!levels){levels=new Uint16Array(dem.length);valleyCache.set(dem,levels);}
 const k=y*grid.width+x;
 if(k<0||k>=levels.length)return 0;
 if(!levels[k]){
  let rim=0;
  for(const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]){
   let a=0,b=0;
   for(let i=1;i<=(dx&&dy?5:7);i++){
    if(x-i*dx<0||x+i*dx>=grid.width||y-i*Math.abs(dy)<0||y+i*Math.abs(dy)>=grid.height)break;
    const d=i*(dx+dy*grid.width);
    a=Math.max(a,dem[k-d]&32767);b=Math.max(b,dem[k+d]&32767);
   }
   rim=Math.max(rim,Math.min(a,b));
  }
  levels[k]=rim+1;
 }
 const depth=levels[k]-1-h;
 if(depth<180)return 0;
 let bottom=h;
 for(let j=Math.max(0,y-3);j<=Math.min(grid.height-1,y+3);j++)
  for(let i=Math.max(0,x-3);i<=Math.min(grid.width-1,x+3);i++)
   bottom=Math.min(bottom,dem[j*grid.width+i]&32767);
 return Math.min(1,(depth-180)/260)*Math.max(0,1-(h-bottom)/240);
}
function valleyAdjustment(dem,sites,x,y,h,base){
 const floor=enclosure(dem,x,y,h);
 if(!floor)return base;
 let sum=0,total=0,cold=0,warm=0;
 for(const {s,residual,depth} of sites){
  const d2=((cols[x]-s.site.lon)*77.25)**2+((rows[y]-s.site.lat)*111.2)**2;
  const norm=d2/1600+((s.z-h)/650)**2;
  if(norm>=1)continue;
  const w=(1-norm)*depth*s.reliability;
  if(w<.05)continue;
  if(residual<0)cold++;else if(residual>0)warm++;
  sum+=w*Math.max(-6,Math.min(6,residual));total+=w;
 }
 if((sum<0?cold:warm)<3)return base;
 const strength=floor*Math.min(1,total/1.8);
 return base+strength*(sum/total-base);
}
// Height above the local drainage floor helps separate exposed slopes from
// sheltered hollows even where both have the same absolute elevation.
function exposure(dem,x,y,h){
 let bottom=h;
 const r=Math.ceil(3*grid.width/((grid.east-grid.west)*77.25));
 for(let j=Math.max(0,y-r);j<=Math.min(grid.height-1,y+r);j+=2)
  for(let i=Math.max(0,x-r);i<=Math.min(grid.width-1,x+r);i+=2)
   bottom=Math.min(bottom,dem[j*grid.width+i]&32767);
 return Math.min(1,(h-bottom)/350);
}
function comparableAir(dem,refs,x,y,lat,lon,h,base,prior){
 const position=exposure(dem,x,y,h);
 let sum=0,square=0,total=0,n=0;
 for(const {s,position:p} of refs){
  const d2=((lat-s.site.lat)*111.2)**2+((lon-s.site.lon)*77.25)**2;
  const dz=h-s.z;
  const norm=d2/2500+(dz/600)**2+((position-p)/.7)**2;
  if(norm>=1)continue;
  const w=s.reliability*(1-norm)**2/(1+d2/400);
  if(w<.025)continue;
  sum+=w*s.temp;square+=w*s.temp*s.temp;total+=w;n++;
 }
 if(n<3)return prior;
 const mean=sum/total,variance=Math.max(0,square/total-mean*mean);
 const influence=.85*Math.min(1,total/1.3)/(1+variance/9);
 const delta=Math.max(-6,Math.min(6,mean-base));
 return prior+influence*(delta-prior);
}
// Blend the observed temperature itself where a model gradient between
// two nearby, similar elevations would otherwise overpower a measurement.
function localWeight(s,d2,dz){
 if(d2>100||dz>160||tempUse(s.site)!=='reference')return 0;
 return (1-d2/100)*(1-dz/160)*s.reliability;
}
function temperatureQuery(dem,stations,frame,now,used){
 return temperatureField(dem,stations,modelSurface('temp',frame,dem,true),now,new Set(used.map(s=>s.id))).at;
}
function temperatureField(dem,stations,model,now,querySites){
 const size=querySites?0:dem.length;
 const values=model&&!querySites?model.values.slice():new Float32Array(size).fill(NaN);
 const confidence=model?null:new Uint8Array(size);
 const sums=new Float64Array(size),weights=new Float64Array(size);
 const support=new Float32Array(size),anchors=new Map();
 const used=[],regional=[],eligible=[];
 for(const site of stations){
  const s=temperatureSite(site,now);
  if(!s)continue;
  // Compare against the model at the instrument height, not the elevation
  // of the nearest grid pixel. Never extrapolate the model past its boundary.
  const reference=model?model.at(site.lon,site.lat,s.z):0;
  if(!Number.isFinite(reference))continue;
  const residual=s.temp-reference;
  const trusted=tempUse(site)==='reference';
  if(!trusted&&(!model||Math.abs(residual)>4))continue;
  eligible.push({s,residual});
  if(querySites){
   if(querySites.has(site.id)&&trusted&&model)regional.push({s,reference,residual});
   continue;
  }
  // Only visit a site's surroundings.
  const pad=Math.ceil(s.radius/.45)+1;
  let contributes=false;
  for(let y=Math.max(0,s.y-pad);y<=Math.min(grid.height-1,s.y+pad);y++){
   const dy2=((rows[y]-site.lat)*111.2)**2;
   if(dy2>=s.radius**2)continue;
   for(let x=Math.max(0,s.x-pad);x<=Math.min(grid.width-1,s.x+pad);x++){
    const k=y*grid.width+x;
    if(!(dem[k]&32768)||model&&!Number.isFinite(values[k]))continue;
    const h=dem[k]&32767,dz=Math.abs(h-s.z);
    if(dz>=s.vertical)continue;
    const d2=dy2+((cols[x]-site.lon)*77.25)**2;
    const norm=d2/(s.radius**2)+(dz/s.vertical)**2;
    if(norm>=1||separated(dem,s,x,y,h))continue;
    // Scale each residual separately, so a nearby reference cannot give an
    // unshielded sensor or an old observation its full weight.
    const influence=s.reliability*(1-norm)**2;
    if(influence<.01)continue;
    const weight=influence**2/(.5+d2+(dz/60)**2);
    const direct=model?localWeight(s,d2,dz):0;
    sums[k]+=weight*(model?residual*influence*(1-direct)+direct*(s.temp-values[k]):residual);
    weights[k]+=weight;
    support[k]=Math.max(support[k],influence+(1-influence)*direct);
    // At a fresh reference site's own pixel and height retain its measurement.
    // A summit that is above the smoothed terrain keeps its own marker instead.
    if(trusted&&s.reliability===1&&s.x===x&&s.y===y&&dz<=40){
     const previous=anchors.get(k);
     if(!previous||previous.time<site.time)anchors.set(k,site);
    }
    contributes=true;
   }
  }
  if(contributes){
   used.push(site);
   if(model&&trusted)regional.push({s,reference,residual});
  }
 }
 const profile=temperatureProfiles(dem,eligible);
 for(const ref of regional)ref.position=exposure(dem,ref.s.x,ref.s.y,ref.s.z);
 const valleys=regional.filter(({s})=>indexAt(s.site.lon,s.site.lat)>=0)
  .map(r=>({...r,depth:enclosure(dem,r.s.x,r.s.y,r.s.z)})).filter(r=>r.depth>.15);
 function bias(x,y,lat,lon,h,base){
  const regionalValue=regionalBias(regional,lat,lon,h,base);
  const prior=valleys.length>=3?valleyAdjustment(dem,valleys,x,y,h,regionalValue):regionalValue;
  return regional.length>=6?comparableAir(dem,regional,x,y,lat,lon,h,base,prior):prior;
 }
 for(let k=0;k<values.length;k++){
  if(!(dem[k]&32768))continue;
  if(confidence)confidence[k]=Math.round(206*support[k]);
  const anchor=anchors.get(k);
  if(anchor){values[k]=anchor.values.temp;continue;}
  if(regional.length>=3&&Number.isFinite(values[k])){
   const y=Math.floor(k/grid.width),x=k%grid.width;
   values[k]+=(1-support[k])*bias(x,y,rows[y],cols[x],dem[k]&32767,values[k]);
  }
  if(weights[k]>0)values[k]=(model?values[k]:0)+sums[k]/weights[k];
  if(!model||Number.isFinite(values[k])){
   const y=Math.floor(k/grid.width),x=k%grid.width;
   values[k]=profile(values[k],cols[x],rows[y],dem[k]&32767,x,y,support[k],confidence);
  }
 }
 // Query the actual position, using the same evidence as the raster. The
 // station marker itself keeps its observation, never a displaced altitude.
 function at(lon,lat,h){
  const k=indexAt(lon,lat);
  if(!(dem[k]&32768)||!Number.isFinite(h))return NaN;
  const x=k%grid.width,y=Math.floor(k/grid.width);
  const base=model?model.at(lon,lat,h):0;
  let sum=0,total=0,best=0,exact=null;
  for(const {s,residual} of eligible){
   if(s.reliability===1&&s.site.lat===lat&&s.site.lon===lon&&s.z===h&&
      (!exact||s.site.time>exact.time))exact=s.site;
   const dz=Math.abs(h-s.z),d2=((lat-s.site.lat)*111.2)**2+((lon-s.site.lon)*77.25)**2;
   const norm=d2/(s.radius**2)+(dz/s.vertical)**2;
   if(norm>=1||separated(dem,s,x,y,h))continue;
   const influence=s.reliability*(1-norm)**2;
   if(influence<.01)continue;
   const weight=influence**2/(.5+d2+(dz/60)**2);
   const direct=model?localWeight(s,d2,dz):0;
   sum+=weight*(model?residual*influence*(1-direct)+direct*(s.temp-base):residual);total+=weight;
   best=Math.max(best,influence+(1-influence)*direct);
  }
  if(exact)return exact.values.temp;
  if(!model&&!total)return profile(NaN,lon,lat,h,x,y,0);
  const corrected=base+(total?sum/total:0)+(1-best)*bias(x,y,lat,lon,h,base);
  return profile(corrected,lon,lat,h,x,y,best);
 }
 return {values,confidence,used:used.length,stations:used,resorts:0,model:!!model,radar:false,at};
}
function nearbyTemperature(lon,lat,dem,stations,now=Date.now(),altitude){
 const k=indexAt(lon,lat);
 if(k<0)return null;
 const h=Number.isFinite(altitude)?altitude:dem[k]&32767,x=k%grid.width,y=Math.floor(k/grid.width);
 let best=null;
 for(const site of stations){
  const s=temperatureSite(site,now);
  if(!s)continue;
  const distance=Math.hypot((site.lat-lat)*111.2,(site.lon-lon)*77.25);
  if(distance>=s.radius||best&&distance>=best.distance)continue;
  if((distance/s.radius)**2+((h-s.z)/s.vertical)**2>=1||separated(dem,s,x,y,h))continue;
  best={site,distance};
 }
 return best;
}
// Intersect the actual outline at the requested latitude. The old 480 m
// centre mask can omit a whole pass on the administrative border. Keep a
// 12 m tolerance for rounding in the four-decimal outline and place names.
function snowBoundary(dem,outline){
 const rings=outline?.geometry?.coordinates;
 if(!rings?.length)return (lon,lat)=>!!(dem[indexAt(lon,lat)]&32768);
 const rows=Array.from({length:512},()=>[]),bin=lat=>Math.floor((lat-grid.south)*512/(grid.north-grid.south));
 for(const ring of rings)for(let i=1;i<ring.length;i++){
  const [x,y]=ring[i-1],[u,v]=ring[i],dx=(u-x)*77.25,dy=(v-y)*111.2;
  if(!dx&&!dy)continue;
  const edge={x,y,v,slope:(u-x)/(v-y),dx,dy,len:dx*dx+dy*dy,left:Math.min(x,u)-.00016,right:Math.max(x,u)+.00016};
  for(let k=Math.max(0,bin(Math.min(y,v)-.00011));k<=Math.min(511,bin(Math.max(y,v)+.00011));k++)rows[k].push(edge);
 }
 return (lon,lat)=>{
  const edges=rows[bin(lat)];
  if(!edges||!(lon>=grid.west&&lon<grid.east))return false;
  let inside=false;
  for(let i=0;i<edges.length;i++){
   const e=edges[i];
   if(lon>e.right)continue;
   if((lat<e.y)!==(lat<e.v)&&lon<e.x+(lat-e.y)*e.slope)inside=!inside;
   if(lon<e.left)continue;
   const x=(lon-e.x)*77.25,y=(lat-e.y)*111.2,t=Math.min(1,Math.max(0,(x*e.dx+y*e.dy)/e.len));
   if((x-t*e.dx)**2+(y-t*e.dy)**2<=.012**2)return true;
  }
  return inside;
 };
}
// Spatial lookup for depth profiles. The 2 km columns and 50 m levels are
// interpolation supports, not extra observations. Sample each with a smooth
// horizontal kernel and an exponential falloff in elevation. Past the highest
// sample the relative weights stay fixed instead of favouring low valleys.
const sx=region?106:52,sy=region?106:45,nz=101,step=50;
const gx=lon=>(lon-grid.west)*(sx-1)/(grid.east-grid.west),gy=lat=>(lat-grid.south)*(sy-1)/(grid.north-grid.south);
// Normalising the vertical weights cancels their decay below the lowest
// snowy cell. Limit only the downward transfer, using the snow line of
// each hour that contributed to this cell's accumulation. Unknown hours
// use the local terrain support instead of today's freezing level.
function fallProfile(z,cm,pairs){
 const hours=[];
 let known=0,marginal=0;
 if(Array.isArray(pairs)&&pairs.length<=24)for(const pair of pairs){
  if(!Array.isArray(pair)||pair.length!==2)continue;
  const [line,amount]=pair;
  if(!Number.isFinite(line)||line< -3000||line>8000||!Number.isFinite(amount)||amount<=0)continue;
  const top=Math.min(Math.floor(z/step)*step,line+step),bottom=Math.min(top-step,line-step);
  // Track only the part near the hourly transition at the source.
  // A cold hour in the same 24 h total keeps its full contribution.
  const edge=1-ease((z-line-50)/100);
  hours.push({bottom,top,amount,edge});known+=amount;marginal+=amount*edge;
 }
 if(!known||known>cm+.007)return {unknown:cm};
 const missing=cm-known>.007?cm-known:0;
 const below=new Float64Array(Math.floor(z/step)+1),edgeBelow=new Float64Array(below.length);
 // The server rounds each hour to 0.0001 cm and the total to 0.01 cm.
 // Preserve the published amount at the source elevation.
 const scale=(cm-missing)/known;
 for(let j=0;j<below.length;j++){
  const h=j*step;
  for(const p of hours){
   const amount=p.amount*ease((h-p.bottom)/(p.top-p.bottom));
   below[j]+=amount;edgeBelow[j]+=amount*p.edge;
  }
  below[j]*=scale;edgeBelow[j]*=scale;
 }
 return {below,unknown:missing,edgeBelow,edgeAbove:marginal*scale};
}
function snowProfiles(frame,elevation,central){
 const {nx,ny,west,east,south,north}=frame;
 const dx=(east-west)/(nx-1),dy=(north-south)/(ny-1),sites=[];
 function add(lat,lon,z,cm,levels,quality=1,melt){
  if([lat,lon,z,cm].every(Number.isFinite)&&z>=0&&z<=5000&&cm>=0&&cm<=1000)
   sites.push({lat,lon,z:z/step,cm,quality,melt:melt?.removed,anchor:melt?.anchor,...(frame.fresh24&&cm>=.05?fallProfile(z,cm,levels):{})});
 }
 frame.values.snow.forEach((v,i)=>add(south+Math.floor(i/nx)*dy,west+i%nx*dx,frame.snowElevation[i],v,frame.levels?.[i],1,frame.melt?.[i]));
 const partial=sites.length<nx*ny;
 (frame.snowValleys||[]).forEach((p,i)=>{if(Array.isArray(p)&&p.length===4)add(...p,frame.valleyLevels?.[i],1,frame.valleyMelt?.[i]);});
 // Blend additional cells into the local altitude profile before any
 // gauge calibration. A repeated grid point must not count once per lift.
 if(!frame.fresh24&&frame.nativeSnow?.length){
  const cell=(lat,lon)=>lat.toFixed(5)+','+lon.toFixed(5);
  const seen=new Set(sites.map(p=>cell(p.lat,p.lon)));
  for(const {lat,lon,alt,values,nativeModel} of frame.nativeSnow){
   if(!Number.isFinite(lat)||!Number.isFinite(lon)||seen.has(cell(lat,lon)))continue;
   const quality=nativeModel==='meteoswiss_icon_ch1'?2/3:nativeModel==='icon_d2'?1/3:0;
   if(!quality)continue;
   add(lat,lon,alt,values?.snow,null,quality);
   seen.add(cell(lat,lon));
  }
 }
 const diagonal=Math.hypot(dx*77.25,dy*111.2),range=Math.max(30,diagonal),r=Math.exp(-step/100);
 const table=new Float32Array(sx*sy*nz).fill(NaN);
 // Two points at the same elevation may lie on opposite sides of a
 // divide. Sample the relief once at half the profile spacing (~1 km).
 // Keep fresh snowfall on its own time-dependent precipitation profiles.
 const width=2*sx-1,height=2*sy-1,land=frame.fresh24?null:new Float32Array(width*height);
 if(land){
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)
   land[y*width+x]=elevation(grid.west+x*(grid.east-grid.west)/(width-1),grid.south+y*(grid.north-grid.south)/(height-1));
  for(const p of sites){p.x=2*gx(p.lon);p.y=2*gy(p.lat);p.ground=elevation(p.lon,p.lat);}
 }
 function connection(x,y,p,d2){
  if(d2<4||p.x<0||p.y<0||p.x>width-1||p.y>height-1)return 1;
  const z=land[y*width+x],source=p.z*step;
  // Do not remove low valley samples when building a higher profile.
  // They constrain the local snow line even on a steep slope.
  if(!Number.isFinite(z+p.ground)||z>=source+300)return 1;
  const high=Math.max(z,source,p.ground),low=Math.min(z,source,p.ground);
  const dx=(p.x-x)/6,dy=(p.y-y)/6;
  let barrier=0;
  for(let i=1;i<6;i++){
   const h=land[Math.round(y+dy*i)*width+Math.round(x+dx*i)];
   if(Number.isFinite(h))barrier=Math.max(barrier,h-high,.5*(low-h));
  }
  // Suppress cross-ridge transfers more than across a valley. Retain
  // a background contribution when all available cells are distant.
  return 1-.75*ease((barrier-150)/500)*ease((source+300-z)/300);
 }
 const total=new Float64Array(nz),wet=new Float64Array(nz),sum=new Float64Array(nz);
 const below=new Float64Array(nz),above=new Float64Array(nz),support=new Float64Array(nz);
 const farBelow=new Float64Array(nz),farAbove=new Float64Array(nz);
 const loss=frame.melt&&new Float64Array(nz);
 // An unobserved, warmer slope can otherwise melt a cold valley by
 // interpolation. Anchor the fraction only, never the number of cm.
 const localAir=new Map();
 const anchored=new Float64Array(nz),weights=new Float64Array(nz),strength=new Float64Array(nz);
 if(loss)for(const p of sites)if(p.anchor&&p.below){
  const a=p.anchor,key=a.lon+','+a.lat;
  if((localAir.get(key)?.cost??Infinity)>a.cost)
   localAir.set(key,{...a,start:elevation(a.lon,a.lat),p});
 }
 const norm=1/(1-r*r);
 // Two sweeps give sum(weight * exp(-|dz| / 100)) at every level.
 function smooth(a){
  for(let i=1;i<nz;i++)a[i]+=r*a[i-1];
  a[nz-1]/=1-r*r;
  for(let i=nz-2;i>=0;i--)a[i]+=r*a[i+1];
 }
 for(let y=0;y<sy;y++)for(let x=0;x<sx;x++){
  const lat=grid.south+y*(grid.north-grid.south)/(sy-1),lon=grid.west+x*(grid.east-grid.west)/(sx-1);
  total.fill(0);wet.fill(0);sum.fill(0);
  if(frame.fresh24){below.fill(0);above.fill(0);support.fill(0);farBelow.fill(0);farAbove.fill(0);loss?.fill(0);}
  let count=0,minZ=Infinity,maxZ=-Infinity,nearest=Infinity;
  for(const p of sites){
   const d2=((lat-p.lat)*111.2)**2+((lon-p.lon)*77.25)**2;
   if(d2>=range*range)continue;
   if(partial){
    count++;nearest=Math.min(nearest,d2);
    minZ=Math.min(minZ,p.z);maxZ=Math.max(maxZ,p.z);
   }
   // A narrow band of snowfall can sit next to a drier massif. Give
   // nearby cells more weight for this event than for the whole snowpack.
   const distanceWeight=frame.fresh24?2+d2:Math.sqrt(2+d2);
   const mask=land?connection(x*2,y*2,p,d2):1;
   const w=p.quality*mask*(1-d2/(range*range))**2/distanceWeight,i=Math.min(nz-2,Math.floor(p.z)),b=w*(p.z-i),a=w-b;
   total[i]+=a;total[i+1]+=b;
   if(p.cm<(frame.fresh24 ? .05 : .5))continue;
   wet[i]+=a;wet[i+1]+=b;
   if(!frame.fresh24){sum[i]+=a*p.cm;sum[i+1]+=b*p.cm;continue;}
   if(p.unknown){
    sum[i]+=a*p.unknown;sum[i+1]+=b*p.unknown;
    // Bound the extrapolated amount by what a nearby cell supports.
    // A trace below a snowy summit must not unlock that summit's total.
    const local=ease(2-2*Math.sqrt(d2)/diagonal);
    if(local)for(let k=i;k>=0&&p.z-k<5;k--)
     support[k]=Math.max(support[k],p.unknown*local*ease((5-p.z+k)/4));
   }
   if(!p.below)continue;
   // Split the same exponential kernel at the source elevation. Above
   // it the full amount propagates upward. Below, only the part of the
   // event that could reach each terrain level contributes to the sum.
   // Follow the same weights for the distant, marginal part only.
   // Preserve the local column (~2 km) and fade to full distance at 8 km.
   const far=ease((Math.sqrt(d2)-2)/6),upper=(b+r*a)*norm;
   above[i+1]+=upper*(p.cm-p.unknown);
   farAbove[i+1]+=upper*far*p.edgeAbove;
   if(p.melt)for(let j=i+1,u=upper;j<nz;j++,u*=r)loss[j]+=u*p.melt[j];
   let weight=(a+r*b)*norm;
   for(let j=i;j>=0&&p.below[j]>0;j--,weight*=r){
    below[j]+=weight*p.below[j];
    if(p.melt)loss[j]+=weight*p.melt[j];
    farBelow[j]+=weight*far*p.edgeBelow[j];
   }
  }
  // With missing model cells, normalization alone would spread a lone
  // summit depth over a whole valley. Require nearby support for isolated
  // samples and limit vertical extrapolation to four decay lengths.
  if(partial&&count<3&&nearest>dx*dx*77.25**2+dy*dy*111.2**2)continue;
  smooth(total);smooth(wet);smooth(sum);
  if(frame.fresh24){
   for(let j=1;j<nz;j++){
    above[j]+=r*above[j-1];farAbove[j]+=r*farAbove[j-1];
    support[j]=Math.max(support[j],support[j-1]);
   }
   for(let j=0;j<nz;j++)sum[j]=above[j]+below[j]+Math.min(sum[j],wet[j]*support[j]);
  }
  for(let j=0;j<nz;j++){
   if(!total[j]||(partial&&(j<minZ-400/step||count<3&&j>maxZ+400/step)))continue;
   // Do not turn unanimous dry valley cells into a trace of summit snow.
   const fraction=wet[j]/total[j];
   table[(y*sx+x)*nz+j]=fraction<=.30?0:sum[j]/wet[j]*Math.min(1,(fraction-.30)/.69);
  }
  if(frame.fresh24){
   // A distant cell at the same elevation can dominate a valley flank,
   // leaving a pale band below a drier level. Bound the excess by the
   // actual remote contribution. Never fill a dry/missing level or
   // change a gauge (applied later). Taper out from 1 to 2 cm.
   const start=(y*sx+x)*nz;
   for(let j=nz-2;j>=0;j--){
    const cm=table[start+j],higher=table[start+j+1];
    if(!(cm>0&&cm<2&&cm>higher&&sum[j]>0))continue;
    const remote=cm*(farAbove[j]+farBelow[j])/sum[j];
    table[start+j]-=Math.min(cm-higher,remote)*ease(2-cm);
   }
   // The original support, transition and slope correction stay intact.
   // Apply only the fraction lost, with the exact same altitude weights.
   if(loss){
    anchored.fill(0);weights.fill(0);strength.fill(0);
    for(const a of localAir.values()){
     const d2=((lat-a.lat)*111.2)**2+((lon-a.lon)*77.25)**2;
     if(d2>=16)continue;
     const link=ease((4-Math.sqrt(d2))/2.4)*connectedTerrain(elevation,a,lon,lat,d2);
     if(!link)continue;
     const p=a.p;
     for(let j=Math.max(0,Math.floor((a.alt-120)/step));j<nz&&j*step<a.alt+120;j++){
      const cm=j<=p.z?p.below[j]:p.cm;
      if(!(cm>=.05))continue;
      const weight=link*ease((120-Math.abs(j*step-a.alt))/85);
      const w=weight/(.04+d2+a.cost+(j*step-a.alt)**2/2500);
      anchored[j]+=w*Math.min(1,p.melt[j]/cm);weights[j]+=w;
      strength[j]=Math.max(strength[j],weight);
     }
    }
    for(let j=0;j<nz;j++)if(sum[j]>0){
     let fraction=Math.min(1,loss[j]/sum[j]);
     if(weights[j])fraction+=strength[j]*(anchored[j]/weights[j]-fraction);
     table[start+j]*=Math.max(0,1-fraction);
    }
   }
  }
 }
 // The 7 x 6 fallback has a much wider interpolation kernel. Keep the
 // original centre (including all four corners of each sampled cell)
 // and transition to the wider field over ~8 km outside it. Do this
 // once, before applying gauges, for both worker and direct rendering.
 if(central){
  const local=snowProfiles(central,elevation);
  const left=Math.floor(gx(central.west)),right=Math.ceil(gx(central.east));
  const bottom=Math.floor(gy(central.south)),top=Math.ceil(gy(central.north));
  for(let y=0;y<sy;y++)for(let x=0;x<sx;x++){
   const d=Math.hypot(Math.max(0,left-x,x-right),Math.max(0,bottom-y,y-top));
   if(d>=4)continue;
   const mix=ease(d/4),start=(y*sx+x)*nz;
   for(let j=start;j<start+nz;j++)if(Number.isFinite(local[j])){
    table[j]=!mix||!Number.isFinite(table[j])?local[j]:local[j]+mix*(table[j]-local[j]);
   }
  }
 }
 // A deep snowpack can be smoothed vertically. A snowfall has its own
 // hourly transitions and must not cross them again in a second pass.
 if(frame.fresh24)return table;
 // Smooth the model profile in elevation, without creating snow
 // at a dry level or filling a missing value. The separate station
 // correction below still pins the actual measurement.
 const profile=new Float32Array(nz);
 for(let i=0;i<table.length;i+=nz){
  profile.set(table.subarray(i,i+nz));
  for(let j=1;j<nz-1;j++){
   const cm=profile[j];
   if(!(cm>10))continue;
   let sum=0,weight=0;
   for(let k=Math.max(0,j-3);k<=Math.min(nz-1,j+3);k++){
    if(!Number.isFinite(profile[k]))continue;
    const w=4-Math.abs(j-k);
    sum+=w*profile[k];weight+=w;
   }
   table[i+j]=cm+(sum/weight-cm)*Math.min(1,(cm-10)/25);
  }
 }
 return table;
}
function snowProfileAt(table,{west,east,south,north}){
 return (lon,lat,h)=>{
  if(lon<west||lon>east||lat<south||lat>north)return NaN;
  const x=gx(lon),y=gy(lat),z=Math.min(nz-1,Math.max(0,h/step));
  const i=Math.min(sx-2,Math.floor(x)),j=Math.min(sy-2,Math.floor(y)),k=Math.min(nz-2,Math.floor(z));
  const a=(j*sx+i)*nz+k,b=a+nz,c=a+sx*nz,d=c+nz,u=x-i,v=y-j,t=z-k;
  const p=table[a]+(table[a+1]-table[a])*t,q=table[b]+(table[b+1]-table[b])*t;
  const s=table[c]+(table[c+1]-table[c])*t,f=table[d]+(table[d+1]-table[d])*t;
  return (p+(q-p)*u)*(1-v)+(s+(f-s)*u)*v;
 };
}
// Elevations at cell centres in the same Mercator grid as the terrain overlay.
function snowTerrain(dem,lon,lat){
 const x=(lon-grid.west)*grid.width/(grid.east-grid.west)-.5;
 const y=(merc(lat)-northY)*grid.height/(southY-northY)-.5;
 const i=Math.floor(x),j=Math.floor(y),k=j*grid.width+i,u=x-i,v=y-j;
 if(i<0||j<0||i+1>=grid.width||j+1>=grid.height)return NaN;
 return ((dem[k]&32767)*(1-u)+(dem[k+1]&32767)*u)*(1-v)+
  ((dem[k+grid.width]&32767)*(1-u)+(dem[k+grid.width+1]&32767)*u)*v;
}
// Reconnect a valley report to the local model in 50 m steps. Allow
// at least three levels for the transition. Do not extend an anomaly
// to a summit when there is no supporting snow profile above the gauge.
function upperProfile(base,lon,lat,alt,cm,reference){
 if(cm===reference)return null;
 for(let dz=150;dz<=600;dz+=step){
  const upper=base(lon,lat,alt+dz);
  if(upper>=Math.max(cm,reference)+Math.max(2,(cm-reference)*.15))
   return {dz,rate:(upper-cm)/dz};
 }
 return null;
}
function valleyPaths(elevation,lon,lat,alt,radius,fine,profile){
 // Look for high ground on opposite sides, not just one hillside. A summit
 // or a plain must not gain the longer reach of a confined valley floor.
 const ground=elevation(lon,lat);
 if(!Number.isFinite(ground)||Math.abs(ground-alt)>150)return null;
 let relief=0;
 for(let i=0;i<8;i++){
  const dx=Math.cos(i*Math.PI/8)/77.25,dy=Math.sin(i*Math.PI/8)/111.2;
  const rise=Math.min(elevation(lon+dx,lat+dy),elevation(lon-dx,lat-dy))-ground;
  if(rise>relief)relief=rise;
 }
 if(relief<=35)return null;
 const reach=radius+4.8*Math.min(1,(relief-35)/90);
 // One bounded shortest-path search per report, never per screen pixel.
 // Short steps let a path turn with the valley. Both climbs and
 // descents cost distance, so equal heights across a ridge stay separate.
 const step=fine ? .16 : .25,halfDiagonal=fine ? .08 : .35;
 const n=Math.ceil(reach/step)+1,width=2*n+1,size=width*width,centre=n*width+n;
 const z=new Float32Array(size),cost=new Float32Array(size).fill(reach);
 const queue=[centre],queued=new Uint8Array(size);
 function height(j){
  if(!z[j])z[j]=elevation(lon+(j%width-n)*step/77.25,lat+(Math.floor(j/width)-n)*step/111.2);
  return z[j];
 }
 cost[centre]=0;z[centre]=ground;
 for(let head=0;head<queue.length;head++){
  const i=queue[head];
  queued[i]=0;
  // A contour around a steep spur is not a valley floor. Penalize the
  // downhill gradient across the path, even if the path itself stays level.
  const low=Math.min(height(i-1),height(i+1),height(i-width),height(i+width));
  const slope=Number.isFinite(low)?Math.max(0,(z[i]-low)/step-150)/160:0;
  for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){
   if(!x&&!y)continue;
   const j=i+y*width+x,run=x&&y?step*Math.SQRT2:step;
   if(cost[i]+run>=cost[j])continue;
   // Weight vertical travel in both directions. Steep edges (>125 m/km)
   // pay an additional penalty to discourage shortcuts over a ridge.
   const rise=Math.abs(z[i]-height(j));
   const next=cost[i]+Math.sqrt(run*run+(rise/80)**2)+Math.max(0,rise-125*run)/80+run*slope;
   if(Math.fround(next)<cost[j]){
    cost[j]=next;
    if(!queued[j]){queue.push(j);queued[j]=1;}
   }
  }
 }
 // Transfer the valley correction up the adjoining sides. This second
 // pass can only climb, never descend the far side of a ridge. The snow
 // profile accounts for this final ascent, so charge only its plan length.
 if(profile){
  const rising=[];
  for(let i=0;i<size;i++)if(cost[i]<reach&&z[i]<=alt+profile.dz+100){
   rising.push(i);queued[i]=1;
  }
  for(let head=0;head<rising.length;head++){
   const i=rising[head];queued[i]=0;
   for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){
    const j=i+y*width+x,next=Math.fround(cost[i]+(x&&y?step*Math.SQRT2:step));
    if(next>=cost[j]||!(height(j)>z[i])||z[j]>alt+profile.dz+100)continue;
    cost[j]=next;
    if(!queued[j]){rising.push(j);queued[j]=1;}
   }
  }
 }
 // A station and the centre of its own terrain cell may be up to half
 // a cell diagonal apart. Ease in the extra cost beyond that resolution.
 return {reach,step,halfDiagonal,n,width,cost};
}
function pathDistance({step,halfDiagonal,n,width,cost},dx,dy,d2){
  const x=n+dx/step,y=n+dy/step,i=Math.floor(x),j=Math.floor(y),k=j*width+i,u=x-i,v=y-j;
  const path=(cost[k]*(1-u)+cost[k+1]*u)*(1-v)+(cost[k+width]*(1-u)+cost[k+width+1]*u)*v;
  if(d2>=(halfDiagonal+step)**2)return path;
  const d=Math.sqrt(d2);
  const t=Math.max(0,(d-halfDiagonal)/step);
  return d+(path-d)*t*t*(3-2*t);
}
function nearbySnow(stations,lng,lat,h,place,now,connected){
 const key=name=>String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const town=key(place);
 let nearby;
 for(const s of stations){
  const dz=Math.abs(h-s.alt),d=Math.hypot((lat-s.lat)*111.2,(lng-s.lon)*77.25);
  if(s.pointOnly&&(dz>=25||d>=.1))continue;
  if(dz>220||d>5||s.approxLevel||connected&&!connected(s,lng,lat,d))continue;
  const age=s.bulletinDay?24*bulletinAge(s.bulletinDay,now):(now-(s.priorDay?s.priorTime:s.time))/3600000;
  if(!Number.isFinite(age)||age< -1||age>=(s.priorDay?72:36))continue;
  if(s.priorDay&&(dz>120||d>1.9))continue;
  const local=town&&d<2&&dz<120&&(town===key(s.resortId)||town===key(s.name?.split(' · ')[0]));
  const score=(d/3)**2+(dz/220)**2+.15*(Math.max(0,age)/36)**2-(local?1:0);
  if(!nearby||score<nearby.score)nearby={s,d,score};
 }
 return nearby;
}
// Terrain distance between snowy valley stations. A path can descend
// to a confluence and turn upstream. Extra climbs over a divide are
// charged in both directions. Compute once, never during tile rendering.
const valleyLimit=24;
function valleyDistance(site,elevation){
 const step=.2,n=52,width=n*2+1,centre=n*width+n,limit=valleyLimit;
 const cost=new Float32Array(width*width).fill(limit),z=new Float32Array(cost.length).fill(NaN);
 const queue=[centre],queued=new Uint8Array(cost.length);
 function height(k){
  if(Number.isNaN(z[k]))z[k]=elevation(site.lon+(k%width-n)*step/77.25,site.lat+(Math.floor(k/width)-n)*step/111.2);
  return z[k];
 }
 cost[centre]=0;
 // Cross the valley floor before climbing. Once the path starts
 // its final climb it cannot descend into an adjacent basin.
 for(let climb=0;climb<2;climb++){
  if(climb){
   queue.length=0;
   for(let i=0;i<cost.length;i++)if(cost[i]<limit){queue.push(i);queued[i]=1;}
  }
  for(let head=0;head<queue.length;head++){
   const i=queue[head],h=height(i);
   queued[i]=0;
   if(i%width===0||i%width===width-1||i<width||i>=cost.length-width)continue;
   for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){
    const j=i+y*width+x,run=x&&y?step*Math.SQRT2:step;
    if(cost[i]+run>=cost[j])continue;
    if(climb?height(j)<=h:height(j)>site.alt+55)continue;
    const next=Math.fround(cost[i]+run+Math.abs(h-height(j))/100);
    if(next<cost[j]){
     cost[j]=next;
     if(!queued[j]){queue.push(j);queued[j]=1;}
    }
   }
  }
 }
 return cost;
}
function distanceTo(site,lon,lat){
  const n=52,step=.2,width=2*n+1,limit=valleyLimit,cost=site.distance;
  const x=n+(lon-site.lon)*77.25/step,y=n+(lat-site.lat)*111.2/step;
  if(x<0||y<0||x>=width-1||y>=width-1)return limit;
  const i=Math.floor(x),j=Math.floor(y),k=j*width+i,u=x-i,v=y-j;
  return (cost[k]*(1-u)+cost[k+1]*u)*(1-v)+(cost[k+width]*(1-u)+cost[k+width+1]*u)*v;
}
// Static drainage topology, independent of administrative boundaries.
// Points are ordered downstream first, so tributaries share their outlet
// but never inherit observations from the other side of a divide.
let drainage;
// Each outlet encodes its index and downstream direction. Each following
// byte marks which neighbours drain into that point, in depth-first order.
function* valleyCells(){
 const bytes=atob(globalThis.MeteoValleyBranches),n=1080,dirs=[-1,1,-n,n,-n-1,-n+1,n-1,n+1];
 const stack=[];
 for(let i=0;i<bytes.length;){
  if(!stack.length){
   stack.push(bytes.charCodeAt(i)+256*bytes.charCodeAt(i+1)+65536*bytes.charCodeAt(i+2));
   i+=3;
  }
  const packed=stack.pop(),k=packed>>3,d=packed&7,mask=bytes.charCodeAt(i++);
  yield {k,down:k+dirs[d],diagonal:d>=4};
  for(let j=0;j<8;j++)if(mask&(1<<j))stack.push((k-dirs[j])*8+j);
 }
}
function channels(){
 if(drainage)return drainage;
 const n=1080,byCell=new Map(),nodes=[];
 for(const {k,down,diagonal} of valleyCells()){
  nodes.push({k,lon:5+k%n*.2/77.25,lat:45.1+Math.floor(k/n)*.2/111.2,
   step:diagonal?.2*Math.SQRT2:.2,parent:byCell.get(down)??-1});
  byCell.set(k,nodes.length-1);
 }
 return drainage=nodes;
}
function drainageFloor(at,elevation,bins,inside,ease,base){
 const nodes=channels(),n=1080,count=nodes.length;
 const heights=new Float32Array(count),depths=new Float32Array(count).fill(NaN);
 const trend=new Float32Array(count),span=new Float32Array(count),measured=new Uint8Array(count),floor=new Map(),ground=new Map(),baseDepth=new Map();
 // Compare only uncorrected estimates. A correction cannot re-seed
 // itself indefinitely or turn missing observations into a measurement.
 for(let i=0;i<count;i++){
  const {lon,lat,k,parent,step}=nodes[i];
  if(!inside(lon,lat))continue;
  const z=heights[i]=elevation(lon,lat),cm=depths[i]=at(lon,lat,z);
  if(!Number.isFinite(cm))continue;
  ground.set(k,z);baseDepth.set(k,cm);
  let nearest=Infinity;
  for(const s of bins[Math.floor(gy(lat))*sx+Math.floor(gx(lon))]){
   if(s.freshness<.6||Math.abs(s.alt-z)>110)continue;
   const d2=((s.lon-lon)*77.25)**2+((s.lat-lat)*111.2)**2;
   const score=d2+((s.alt-z)/150)**2;
   if(d2<.8**2&&score<nearest){
    nearest=score;
    measured[i]=s.cm===0?2:s.approx&&!s.pairedLevel?3:1;
    trend[i]=s.upperTrend||0;span[i]=s.upperSpan||0;
   }
  }
  if(!measured[i]&&cm>=1){
   const upper=base(lon,lat,z+250),reference=base(lon,lat,z);
   if(Number.isFinite(upper-reference)){
    trend[i]=Math.max(0,Math.min(.025,(upper-reference)/250));
    span[i]=250;
   }
  }
  if(measured[i]||parent<0)continue;
  let target=cm;
  for(let j=parent,km=step;j>=0&&km<18;km+=nodes[j].step,j=nodes[j].parent){
   const rise=z-heights[j],lower=depths[j];
   if(measured[j]===2||!Number.isFinite(lower)||rise>1000||rise< -20)break;
   // An uphill reach can retain the downstream depth, even when only
   // the downstream end has a gauge. Follow the actual drainage path.
   const observed=measured[j]>0;
   // A matching upper level supports a gradual gain. Without one,
   // an approximate piste base alone must lose influence sooner.
   const trendGain=trend[j]*Math.min(span[j],Math.max(0,rise));
   if(lower+trendGain>cm&&rise>=0){
    const support=ease((rise+10)/35)*ease((1000-rise)/450)*ease((18-km)/8);
    const confidence=measured[j]===3?ease((10-km)/6):observed?1:ease((z-900)/200)*.95;
    const change=lower+trendGain-cm;
    const gain=observed?change:Math.min(change,20+Math.max(0,change-20)*.4);
    target=Math.max(target,cm+gain*support*confidence);
   }
   if(measured[j])break;
  }
  if(target>cm+.2)floor.set(k,target-cm);
 }
 // Carry a correction up the adjoining slopes with a smooth taper.
 // Do not descend again behind a ridge or fill a neighbouring hollow.
 function height(k){
  if(!ground.has(k))ground.set(k,elevation(5+k%n*.2/77.25,45.1+Math.floor(k/n)*.2/111.2));
  return ground.get(k);
 }
 // Check the upstream end too. A large gain at the lower end of
 // an otherwise flat reach would merely move the abrupt drop uphill.
 const cap=new Map();
 for(let i=count-1;i>=0;i--){
  const {parent,k,step}=nodes[i];
  if(parent<0||!Number.isFinite(depths[i]+depths[parent]))continue;
  const down=nodes[parent].k;
  if(!floor.has(down))continue;
  const upstream=depths[i]+(floor.get(k)||0);
  const ceiling=Math.max(0,upstream-depths[parent]+step*.75);
  cap.set(down,Math.min(cap.get(down)??Infinity,ceiling));
  floor.set(down,Math.min(floor.get(down),ceiling));
 }
 // A side slope can receive a gain, a separate channel cannot.
 for(const node of nodes)if(!floor.has(node.k))cap.set(node.k,0);
 const seeds=[...floor];
 for(const [k,gain] of seeds){
  const target=baseDepth.get(k)+gain;
  const z=height(k);
  const radius=Math.min(11,6+Math.ceil(gain/10));
  for(let y=-radius;y<=radius;y++)for(let x=-radius;x<=radius;x++){
   const r2=x*x+y*y;
   if(!r2||r2>=radius*radius||k%n+x<0||k%n+x>=n)continue;
   const dest=k+y*n+x,amount=gain*ease((radius*radius-r2)/(radius*radius-4));
   if(amount<=(floor.get(dest)||0))continue;
   const top=height(dest);
   if(!Number.isFinite(top)||top<z-15||top>z+700)continue;
   const steps=Math.max(Math.abs(x),Math.abs(y));
   let peak=z;
   for(let j=1;j<steps;j++){
    const mid=height(k+Math.round(y*j/steps)*n+Math.round(x*j/steps));
    if(mid<peak-15){peak=Infinity;break;}
    peak=Math.max(peak,mid);
   }
   if(!(peak<=top+15))continue;
   if(!baseDepth.has(dest))baseDepth.set(dest,at(5+dest%n*.2/77.25,45.1+Math.floor(dest/n)*.2/111.2,top));
   const extra=Math.min(target-baseDepth.get(dest),amount*ease((z+700-top)/400));
   if(extra>(floor.get(dest)||0))floor.set(dest,Math.min(extra,cap.get(dest)??Infinity));
  }
 }
 return floor;
}
function floorAt(floor,elevation){
 const n=1080;
 return (lon,lat,h,cm,local)=>{
  const x=(lon-5)*77.25/.2,y=(lat-45.1)*111.2/.2,i=Math.floor(x),j=Math.floor(y),k=j*n+i;
  const a=floor.get(k)||0,b=floor.get(k+1)||0,c=floor.get(k+n)||0,d=floor.get(k+n+1)||0;
  if(!(a||b||c||d))return cm;
  const u=x-i,v=y-j,target=(a+(b-a)*u)*(1-v)+(c+(d-c)*u)*v;
  if(target<=0)return cm;
  const dz=Math.abs(elevation(lon,lat)-h);
  return cm+target*(1-local)*ease((180-dz)/130);
 };
}
// Estimate local model errors at comparable elevations. A high watershed
// between two sites reduces their shared influence. The cached grid keeps
// terrain sampling out of the per-pixel renderer.
const passCache=new WeakMap();
const maxShoulderDepth=20;
// On an uninstrumented shoulder the model can be dry all the way to
// the crest. Require two independent snowy sites at comparable or lower levels.
// The weaker site sets the initial support. A rise measured at two
// levels needs a separate, nearby snowy site before it can refine it.
function snowSeparation2(a,b){
 return ((a.lon-b.lon)*77.25)**2+((a.lat-b.lat)*111.2)**2;
}
function shoulderCover(sites,h,relief,plateau,k){
 let first=0,second=0,owner,open=1;
 for(const cell of sites){
  const {s,pass,low,distance}=cell;
  cell.support=0;
  if(s.cm<.5){
   open=Math.min(open,1-ease((6-distance)/4)*ease((s.alt+220-h)/180));
   continue;
  }
  const rise=h-s.alt;
  if(rise<=-90||rise>=750||s.cm<5)continue;
  // The valley between two high points need not itself have snow. Its
  // depth attenuates the evidence separately from the height at the
  // destination. A deep divide still cuts the connection entirely.
  const terrain=ease((650-(s.alt-low))/320)*ease((430-(pass-h))/330);
  const height=ease((rise+90)/170)*ease((750-rise)/300);
  const support=terrain*ease((21-distance)/16)*height*s.freshness;
  cell.support=support;
  // Let a higher shoulder gain a little depth, without ever copying a
  // packed piste total to an unmeasured summit.
  const amount=Math.min(8,s.cm*(.4+.12*ease((rise-150)/250)))*support;
  if(amount>first){
   if(owner!==s.owner)second=first;
   first=amount;owner=s.owner;
  }else if(owner!==s.owner)second=Math.max(second,amount);
 }
 if(!open||second<.5)return second*open;
 let depth=second,bracketed=0;
 // Without an observed gradient, carry only the depth that two fresh,
 // independent sites agree on. Do not extrapolate uphill from one piste.
 for(let i=0;i<sites.length;i++){
  const {s,support,distance}=sites[i];
  if(!support||s.freshness<1||distance>=12)continue;
  for(let j=0;j<i;j++){
   const {s:p,support:w,distance:d}=sites[j];
   if(!w||p.freshness<1||d>=12||s.owner===p.owner||snowSeparation2(s,p)<1.44)continue;
   if(s.estimated&&p.estimated)continue;
   const lower=Math.min(s.cm,p.cm),agreement=ease(2-Math.max(s.cm,p.cm)/lower);
   if(!agreement)continue;
   const near=ease((12-Math.max(distance,d))/7);
   const shared=Math.min(maxShoulderDepth,lower)*Math.sqrt(support*w);
   bracketed=Math.max(bracketed,shared*agreement*near);
  }
 }
 for(const {s,support} of sites){
  const top=s.survey,rise=h-s.alt;
  if(!top||!support||rise<=0)continue;
  const span=top.alt-s.alt;
  const gradient=Math.min(.05,(top.cm-s.cm)/span);
  const upper=ease((span+600-rise)/300);
  if(!upper)continue;
  for(const {s:p,support:w} of sites){
   if(!w||s.owner===p.owner||p.alt>=h)continue;
   // A second publication of a gauge at either lift is not evidence
   // from another slope, even when the publisher has a different id.
   if(snowSeparation2(s,p)<1.44||snowSeparation2(top,p)<1.44)continue;
   const common=Math.sqrt(support*w);
   const z=Math.min(h,top.alt);
   const level=Math.min(maxShoulderDepth,Math.min(s.cm,p.cm)+gradient*(z-s.alt));
   depth=Math.max(depth,level*common*ease((h-Math.max(s.alt,p.alt))/260)*upper);
   // A third site inside the observed altitude band already establishes
   // snow at its own level. Do not restart the profile there at zero.
   if(p.alt<s.alt||p.alt>=top.alt||p.cm>top.cm||p.freshness<1)continue;
   // Do not amplify a collection of estimates without a measured level.
   if(s.estimated&&p.estimated&&top.estimated)continue;
   // Project both bases to the requested altitude. The harmonic mean
   // gives the shallower layer more influence and bounds piste outliers.
   const a=Math.min(maxShoulderDepth,s.cm+gradient*(z-s.alt));
   const b=Math.min(maxShoulderDepth,p.cm+gradient*(z-p.alt));
   const projected=2*a*b/(a+b);
   bracketed=Math.max(bracketed,projected*common*(2-common)*upper);
  }
 }
 if(depth>second)relief[k]=(depth-second)*ease((second-.5)/1.5)*open;
 if(bracketed>second)plateau[k]=Math.round(10*(bracketed-second)*open*ease((second-.5)/.65));
 return second*open;
}
function terrainSnowBias(sites,elevation,model,sample){
 // The bundled level-9 DEM never changes during a session. Reuse
 // sight lines across weather updates, keeping only active stations.
 const previous=passCache.get(sample),current=new Map();
 passCache.set(sample,current);
 const levels=46,size=sx*sy*levels,stepZ=100;
 const sum=new Float32Array(size),weight=new Float32Array(size),largest=new Float32Array(size);
 const nearby=new Map(),cover=new Float32Array(size),relief=new Float32Array(size);
 // The additional depth fits in one byte per cell (0–200 tenths of a cm).
 const plateau=new Uint8Array(size);
 const dx=(grid.east-grid.west)/(sx-1),dy=(grid.north-grid.south)/(sy-1);
 for(const s of sites){
  const u=gx(s.lon),v=gy(s.lat),pad=Math.ceil(30/Math.min(dx*77.25,dy*111.2));
  const key=s.lon+'/'+s.lat,side=2*pad+1;
  const cached=previous?.get(key),passes=cached?.passes||new Float64Array(side*side);
  const lows=cached?.lows||new Float32Array(side*side).fill(Infinity);
  current.set(key,{passes,lows});
  const strength=s.freshness*(s.approx ? .3 : s.bulletin ? .65 : 1);
  const limit=25+.5*s.reference;
  const residual=Math.max(-limit,Math.min(limit,s.cm-s.reference));
  for(let y=Math.max(0,Math.floor(v-pad));y<=Math.min(sy-1,v+pad);y++)
   for(let x=Math.max(0,Math.floor(u-pad));x<=Math.min(sx-1,u+pad);x++){
    const lon=grid.west+x*dx,lat=grid.south+y*dy;
    const d2=((lon-s.lon)*77.25)**2+((lat-s.lat)*111.2)**2;
    if(d2>=900)continue;
    const index=(y-Math.floor(v)+pad)*side+x-Math.floor(u)+pad;
    let pass=passes[index];
    if(!cached){
     const steps=Math.ceil(Math.sqrt(d2)/.9);
     for(let i=1;i<steps;i++){
      const z=elevation(s.lon+(lon-s.lon)*i/steps,s.lat+(lat-s.lat)*i/steps);
      if(Number.isFinite(z))pass=Math.max(pass,z);
      lows[index]=Number.isFinite(z)?Math.min(lows[index],z):-Infinity;
     }
     passes[index]=pass;
    }
    if(d2<21*21&&!s.approx&&(s.cm>=5||s.cm<.5)){
     const cell=y*sx+x;
     if(!nearby.has(cell))nearby.set(cell,[]);
     nearby.get(cell).push({s,pass,low:lows[index],distance:Math.sqrt(d2)});
    }
    const w0=strength*(1-d2/900)**2/(1+d2/100);
    const start=Math.max(0,Math.floor((s.alt-900)/stepZ)),end=Math.min(levels-1,Math.ceil((s.alt+900)/stepZ));
    for(let j=start;j<=end;j++){
     const h=j*stepZ,dz=Math.abs(h-s.alt);
     const span=Math.min(900,300+.22*Math.min(s.alt,h));
     if(dz>=span)continue;
     const ridge=Math.max(0,pass-Math.max(s.alt,h)-150);
     const taper=1-(dz/span)**2,w=w0*taper*taper*taper/(1+(ridge/340)**2);
     const k=(y*sx+x)*levels+j;
     sum[k]+=residual*w;weight[k]+=w;largest[k]=Math.max(largest[k],w);
    }
   }
 }
 // Require support from at least two stations. Fade continuously where
 // the second observation is too distant or on the far side of a ridge.
 for(let k=0;k<size;k++){
  const other=Math.max(0,weight[k]-largest[k]);
  sum[k]=weight[k]?sum[k]/weight[k]*other/(other+.18):0;
 }
 // Estimate the vertical change over neighbouring elevation bands
 // instead of applying an entire summit anomaly at the snowline.
 const profile=new Float32Array(levels),original=new Float32Array(levels);
 for(let y=0;y<sy;y++)for(let x=0;x<sx;x++){
  const i=(y*sx+x)*levels;
  const local=nearby.get(y*sx+x);
  if(local?.length>=2){
   for(let j=0;j<levels;j++){
    const k=i+j;
    cover[k]=shoulderCover(local,j*stepZ,relief,plateau,k);
   }
   // Smooth only the additional contribution, within its supported
   // height range. A short shelf allows the upper model to catch up.
   let prior=0;
   for(let j=1;j<levels-1;j++){
    const k=i+j,amount=relief[k];
    if(amount>0)relief[k]=(prior+2*amount+relief[k+1])/4;
    prior=amount;
   }
   for(let j=2;j<levels;j++){
    const k=i+j;
    const last=cover[k-1]+relief[k-1];
    if(relief[k]>0&&last>=cover[k-2]+relief[k-2]-.01&&last>cover[k]+relief[k])
     relief[k]=Math.min(last-cover[k],1.4*relief[k]);
   }
  }
  let active=false;
  for(let j=0;j<levels;j++)if(weight[i+j]>largest[i+j]){active=true;break;}
  if(!active)continue;
  for(let j=0;j<levels;j++){
   const h=j*stepZ,cm=original[j]=model(grid.west+x*dx,grid.south+y*dy,h);
   profile[j]=cm+sum[i+j]*Math.min(1,cm/60);
  }
  for(let j=0;j<levels;j++){
   const cm=original[j],other=weight[i+j]-largest[i+j];
   if(!Number.isFinite(cm)||other<=0){sum[i+j]=0;continue;}
   let total=0,mass=0;
   for(let p=Math.max(0,j-3);p<=Math.min(levels-1,j+3);p++){
    if(!Number.isFinite(profile[p]))continue;
    const w=4-Math.abs(j-p);
    total+=profile[p]*w;mass+=w;
   }
   const blend=other/(other+.12);
   sum[i+j]=profile[j]-cm+blend*(total/mass-profile[j]);
  }
 }
 return {sum,cover,relief,plateau};
}
// Reject the extra estimate inside a hollow. Interpolate the opposite
// sides on the same 200 m terrain grid used for slope adjustments. The
// transition follows the queried fine altitude, without a new DEM fetch.
function shoulderGain(height,lon,lat,h,elevation,gain,extra){
 // Weight the additional evidence by the surrounding relief, keeping
 // the local rim as a veto inside a deep hollow. Both gains describe
 // the same snowpack, so use only the increment beyond the first one.
 function adjust(rim,area,local=rim){
  const exposure=ease((h+140-rim)/280);
  const confidence=ease((h+115-area)/325)*ease((h+80-local)/100);
  return gain*exposure+extra*confidence;
 }
 // Sparse observations can omit the slope grid.
 if(!height){
  const wall=(dx,dy)=>Math.min(elevation(lon-dx/77.25,lat-dy/111.2),elevation(lon+dx/77.25,lat+dy/111.2));
  const rim=Math.max(wall(1.6,0),wall(0,1.6),wall(1,1),wall(1,-1));
  return Number.isFinite(rim)?adjust(rim,rim):0;
 }
 const n=1080,x=(lon-5)*77.25/.2,y=(lat-45.1)*111.2/.2;
 const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,k=i+j*n;
 if(i<10||j<10||i>=n-11||j>=n-11)return 0;
 const read=q=>(height[q]*(1-u)+height[q+1]*u)*(1-v)+(height[q+n]*(1-u)+height[q+n+1]*u)*v;
 const side=q=>(read(q)+read(q+2)+read(q-2)+read(q+2*n)+read(q-2*n))/5;
 function rimAt(q,sample){
  const pair=d=>Math.min(sample(q-d),sample(q+d));
  return Math.max(pair(8),pair(8*n),pair(5*n+5),pair(5*n-5));
 }
 const rim=rimAt(k,side);
 if(!extra||i<11||j<11||i>=n-12||j>=n-12)return adjust(rim,rim);
 // Sample the neighbouring ridges within 600 m to soften the transitions
 // between slope orientations. No averaging of measured depths or zeros.
 const axis=d=>rimAt(k-d,read)+rimAt(k+d,read);
 const area=(4*rim+axis(3)+axis(3*n)+axis(2*n+2)+axis(2*n-2))/12;
 return adjust(rim,area,Math.max(rim,rimAt(k,read)-70));
}
function snowBiasAt(sum,minimum=false){
 const levels=46,stepZ=100;
 return (lon,lat,h,cm)=>{
  const x=gx(lon),y=gy(lat),z=Math.min(levels-1,h/stepZ);
  const i=Math.min(sx-2,Math.floor(x)),j=Math.min(sy-2,Math.floor(y)),k=Math.min(levels-2,Math.floor(z));
  const a=(j*sx+i)*levels+k,b=a+levels,c=a+sx*levels,d=c+levels,u=x-i,v=y-j,t=z-k;
  const p=sum[a]+(sum[a+1]-sum[a])*t,q=sum[b]+(sum[b+1]-sum[b])*t;
  const r=sum[c]+(sum[c+1]-sum[c])*t,f=sum[d]+(sum[d+1]-sum[d])*t;
  const delta=(p+(q-p)*u)*(1-v)+(r+(f-r)*u)*v;
  if(minimum)return delta;
  // Do not turn bare ground into snow on the strength of distant
  // resorts, or pile the entire residual into the snowline transition.
  const ramp=Math.max(0,Math.min(1,(h-1000)/550));
  return Math.max(-cm*.75,Math.min(delta,.6*cm))*ramp*ramp*(3-2*ramp);
 };
}
// Follow the terrain up from snowy patches and along continuous ridges.
// A descent costs much more than a traverse, so a signal dies at a saddle.
const slopeTerrain=new WeakMap();
function slopeAdjustment(at,elevation,sample,inside,stations,ease,bins){
 const n=1080,dx=.2/77.25,dy=.2/111.2,size=n*n;
 let height=slopeTerrain.get(sample);
 if(!height){
  height=new Float32Array(size);
  for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++){
   const lon=5+x*dx,lat=45.1+y*dy;
   if(inside(lon,lat))height[y*n+x]=elevation(lon,lat);
  }
  slopeTerrain.set(sample,height);
 }
 const depth=new Float32Array(size),level=new Float32Array(size),locked=new Uint8Array(size);
 for(const s of stations){
  if(s.freshness<.6)continue;
  const x0=Math.round((s.lon-5)/dx),y0=Math.round((s.lat-45.1)/dy);
  for(let y=y0-6;y<=y0+6;y++)for(let x=x0-6;x<=x0+6;x++){
   if(x<0||y<0||x>=n||y>=n)continue;
   const k=y*n+x;
   const d2=((5+x*dx-s.lon)/dx)**2+((45.1+y*dy-s.lat)/dy)**2+((height[k]-s.alt)/40)**2;
   const r2=s.cm===0?36:4;
   if(d2<r2)locked[k]=Math.max(locked[k],Math.round(255*ease(1-d2/r2)));
  }
 }
 for(let k=0;k<size;k++){
  const z=height[k];
  if(z>0)level[k]=depth[k]=at(5+k%n*dx,45.1+Math.floor(k/n)*dy,z);
 }
 // A lower level close to a known station must not receive more
 // than that higher station from a different, snowier shoulder.
 const ceiling=new Float32Array(size).fill(Infinity);
 for(const s of stations){
  if(s.freshness<.8)continue;
  const x0=Math.round((s.lon-5)/dx),y0=Math.round((s.lat-45.1)/dy);
  for(let y=y0-11;y<=y0+11;y++)for(let x=x0-11;x<=x0+11;x++){
   if(x<0||y<0||x>=n||y>=n)continue;
   const k=y*n+x,d=Math.hypot(y-y0,x-x0)*.2,dz=s.alt-height[k];
   if(d>=2.2||dz< -80||dz>550)continue;
   const limit=Math.max(0,s.cm-dz*.025)+20*Math.max(0,d-.7)**2;
   ceiling[k]=Math.min(ceiling[k],limit+Math.max(0,-dz-30)*.8);
  }
 }
 const dirs=[1,-1,n,-n,n+1,n-1,-n+1,-n-1];
 // Do not carry a neighbouring slope down into a separate drainage.
 // A valley bottom can inherit snow from its own downstream reach.
 const outlet=new Int32Array(size);
 for(const {k,parent} of channels())outlet[k]=parent>=0?channels()[parent].k:-1;
 const next=new Int32Array(size),queued=new Uint8Array(size);
 let head=0,tail=0;
 function lift(i){
  const v=level[i];
  for(let j=0;j<8;j++){
   const k=i+dirs[j],z=height[k],dz=z-height[i];
   if((outlet[k]&&outlet[k]!==i)||!(z>1000)||locked[k]===255||level[k]>=v+Math.max(0,dz)*.055)continue;
   const step=j<4?.2:.283;
   const loss=(1.65+.045*v+.12*Math.max(0,v-100))*step;
   const climb=Math.max(0,dz);
   const candidate=v+Math.min(0,dz)*.12+climb*.03-Math.max(loss*.48,loss-climb*.025);
   if(!(candidate>level[k]+.05))continue;
   const gain=(candidate-depth[k])*(1-locked[k]/255);
   const cap=55-25*ease((z-1800)/800);
   const target=Math.min(ceiling[k],depth[k]+Math.min(gain,cap,(z-1000)*.14));
   if(target<=level[k]+.05)continue;
   level[k]=target;
   if(!queued[k]){next[tail++%size]=k;queued[k]=1;}
  }
 }
 for(let i=0;i<size;i++)if(height[i]>900&&level[i]>1)lift(i);
 while(head<tail){
  const i=next[head++%size];queued[i]=0;lift(i);
 }
 // Taper only the added depth on the edge of a correction.
 for(let pass=0;pass<2;pass++){
  ceiling.fill(0);
  for(let k=0;k<size;k++){
   if(!(level[k]>depth[k])||outlet[k])continue;
   let top=level[k];
   for(let j=0;j<8;j++){
    const i=k+dirs[j];
    if(height[i]>900)top=Math.min(top,level[i]+(j<4?8:11)+.068*Math.abs(height[k]-height[i]));
   }
   ceiling[k]=Math.max(depth[k],top);
  }
  for(let k=0;k<size;k++)if(level[k]>depth[k]&&!outlet[k])level[k]=ceiling[k];
 }
 // Limit additional snow downstream where the next reach has a lower reading.
 const network=channels();
 for(let i=network.length-1;i>=0;i--){
  const {k,parent}=network[i];
  if(parent<0||!(height[k]>900))continue;
  const d=network[parent].k;
  if(level[d]>depth[d])level[d]=Math.max(depth[d],Math.min(level[d],level[k]));
 }
 // Reuse the two scratch arrays after the last pass over the network.
 // A valid snowline needs a snowy node and a lower, snow-free neighbour.
 // Save metres times weight and weight separately so a cell with no
 // crossings cannot pull the interpolated snowline down to sea level.
 const edge=ceiling.fill(0),mass=new Float32Array(next.buffer).fill(0);
 const radius=7; // 1.4 km of local support at most, before terrain screening.
 for(let i=0;i<size;i++){
  if(!(level[i]>=.5))continue;
  const z=height[i];
  for(let j=0;j<4;j++){
   const k=i+dirs[j],low=height[k];
   if(!(low>0&&low<z-5&&level[k]<.5))continue;
   // Locate the half-centimetre contour on the local vertical profile.
   // Where a slope correction dominates, bound its downhill projection
   // (5 cm per 100 m) by the two actual terrain heights.
   let line=Math.max(low,z-(level[i]-.5)/.05);
   if(level[i]-depth[i]<.5&&depth[i]>=.5){
    const lon=5+i%n*dx,lat=45.1+Math.floor(i/n)*dy;
    let left=low,right=z;
    for(let b=0;b<5;b++){
     const alt=(left+right)/2;
     if(at(lon,lat,alt)>=.5)right=alt;else left=alt;
    }
    line+=((left+right)/2-line)*ease(1-(level[i]-depth[i])*2);
   }
   const ratio=(z-line)/(z-low);
   const x0=ratio*(j<2?dirs[j]:0),y0=ratio*(j<2?0:dirs[j]/n);
   for(let y=-radius;y<=radius;y++)for(let x=-radius;x<=radius;x++){
    const d2=(x-x0)**2+(y-y0)**2;
    if(d2>=radius*radius||i%n+x<0||i%n+x>=n)continue;
    const dest=i+x+y*n,h=height[dest];
    if(!h)continue;
    // Check both a valley floor between two shoulders and a ridge
    // between adjacent drainages, even at matching end elevations.
    let ridge=0;
    for(let step=1;step<4;step++){
     const mid=height[i+Math.round(x*step/4)+Math.round(y*step/4)*n];
     ridge=Math.max(ridge,mid-Math.max(z,h),Math.min(z,h)-mid);
    }
    const w=(1-d2/(radius*radius))**3*ease((120-ridge)/90);
    edge[dest]+=w*line;
    mass[dest]+=w;
   }
  }
 }
 for(let i=0;i<size;i++)level[i]=level[i]>depth[i]?level[i]-depth[i]:0;
 return {height,level,edge,mass};
}
// Cubic B-spline on the four nearest supports. The input distance
// is always between zero and two cells.
function slopeWeight(d){
 d=Math.abs(d);
 return d<1?2/3-d*d+.5*d*d*d:(2-d)**3/6;
}
function slopeAt({height,level,edge,mass},bins){
 const n=1080,dx=.2/77.25,dy=.2/111.2;
 return (lon,lat,h,cm)=>{
  const x=(lon-5)/dx,y=(lat-45.1)/dy,i=Math.floor(x),j=Math.floor(y),k=j*n+i;
  const a=level[k],b=level[k+1],c=level[k+n],d=level[k+n+1];
  const hasEdge=mass&&cm<6&&(mass[k]||mass[k+n]||mass[k+1]||mass[k+n+1]);
  if(!(a||b||c||d||hasEdge))return cm;
  const u=x-i,v=y-j,raw=(a+(b-a)*u)*(1-v)+(c+(d-c)*u)*v;
  const z=(height[k]*(1-u)+height[k+1]*u)*(1-v)+(height[k+n]*(1-u)+height[k+n+1]*u)*v;
  // Near the snow line, interpolating just four increments made
  // a 200 m grid edge behave like a contour. Project each contribution
  // to the actual pixel height before averaging. Retain the local
  // observation and the original profile below the increment.
  let gain=raw;
  if(raw>0&&raw+cm<10&&i>0&&j>0&&i<n-2&&j<n-2){
   let projectedGain=0;
   for(let dy=-1;dy<=2;dy++){
    const wy=slopeWeight(dy-v);
    let sum=0;
    for(let dx=-1;dx<=2;dx++){
     const corner=k+dy*n+dx;
     // Empirical attenuation of the correction only (cm per m
     // downhill), not a universal snowfall gradient.
     const descent=Math.max(0,height[corner]-h);
     const projected=level[corner]-.045*descent;
     if(projected>0)sum+=slopeWeight(dx-u)*projected;
    }
    projectedGain+=wy*sum;
   }
   // Never extend a correction beyond its existing support. Ease out
   // from 4 to 10 cm and cap any local increase at one centimetre.
   gain+=ease((10-raw-cm)/6)*(Math.min(2*raw,raw+1,projectedGain)-raw);
  }
  const scale=ease((180-Math.abs(z-h))/120)*ease((h-1000)/120);
  gain*=scale;
  // Interpolate the snowline altitude, then evaluate it against the
  // fine terrain pixel, including a shoulder in an otherwise dry cell.
  // Fade back to the original profile outside the transition. Limit
  // any new depth to 1.5 cm above the existing slope estimate.
  if(hasEdge){
   const blend=q=>(q[k]*(1-u)+q[k+1]*u)*(1-v)+(q[k+n]*(1-u)+q[k+n+1]*u)*v;
   const den=blend(mass);
   if(den>0){
    const dh=h-blend(edge)/den;
    const cover=dh<0 ? .5*Math.exp(dh/25) : .5+4*Math.tanh(dh/200*(1+dh/75));
    const local=Math.min(cover-cm,gain+1.5);
    const confidence=ease(den/.35)*ease((6-cm-gain)/3)*ease((360-dh)/220)*ease((dh+230)/130);
    gain+=(local-gain)*confidence;
   }
  }
  if(!gain)return cm;
  const near=bins[Math.floor(gy(lat))*sx+Math.floor(gx(lon))];
  let openness=1;
  for(const s of near){
   const d2=((lon-s.lon)*77.25)**2+((lat-s.lat)*111.2)**2+((h-s.alt)/230)**2;
   openness=Math.min(openness,ease(d2/(s.cm===0?1:.16)));
   // A negative snowline adjustment cannot erase an existing, connected
   // uphill profile above a recently observed snowy valley floor.
   if(gain<0&&s.paths&&s.cm>=.5&&s.freshness>.55&&!s.approx&&h>s.alt-60&&h<s.alt+350){
    const dx=(lon-s.lon)*77.25,dy=(lat-s.lat)*111.2,range=dx*dx+dy*dy;
    if(range<4){
     const path=pathDistance(s.paths,dx,dy,range);
     const support=ease((2-path)/.85)*ease((h-s.alt+60)/60)*ease((s.alt+350-h)/130)*ease((s.freshness-.55)/.2);
     openness=Math.min(openness,1-support);
    }
   }
  }
  return Math.max(0,cm+gain*openness);
 };
}
function ease(v){return v<=0?0:v>=1?1:v*v*(3-2*v);}
// A single centimetre from a depth sensor can be within its uncertainty.
// In dry surroundings keep it as point information. Another nearby
// station can confirm it, but a second copy, a ridge or a summit cannot.
function loneTrace(s,records,time,elevation,reference){
 if(s.bulletinDay||!(s.values.snow>0&&s.values.snow<=1)||reference>=.5)return false;
 const site={...s,start:elevation(s.lon,s.lat)};
 return !records.some(p=>{
  if(p===s||s.id&&p.id===s.id||p.indicative||p.approxLevel||!(p.values?.snow>=.5&&p.values.snow<=1000)||
     !Number.isFinite(p.alt)||Math.abs(s.alt-p.alt)>100)return false;
  const d2=((s.lon-p.lon)*77.25)**2+((s.lat-p.lat)*111.2)**2;
  if(!(d2>.04&&d2<16))return false;
  const age=p.bulletinDay?24*bulletinAge(p.bulletinDay,time):(time-p.time)/3600000;
  return age>=-1&&age<=12&&connectedTerrain(elevation,site,p.lon,p.lat,d2)>.5;
 });
}
// Keep the expensive terrain work separate from point queries. Only data
// (including the path costs) crosses the worker boundary, never functions.
function snowSupport(records,frame,now,inside,elevation,sample){
 const table=hasModel('snow',frame)?snowProfiles(frame,elevation,frame.centralFresh):null,base=table&&snowProfileAt(table,frame);
 const stations=[],bins=Array.from({length:sx*sy},()=>[]),time=base?frame.time:now;
 const seen=new Set(),domains=new Map(),anchors=[],links=new Map(),calibration=[],valleys=[],routes=new Map();
 if(frame?.fresh24){
  // Only 24-hour accumulations with an actual end time can constrain this
  // layer. Reject totals, approximate positions and mismatched windows.
  for(const s of records){
   const {lon,lat,alt}=s,cm=s.values?.fresh;
   const dt=Math.abs(s.time-time)/60000;
   if(!base||!s.id||seen.has(s.id)||s.approxLevel||![lon,lat,alt,cm,s.time].every(Number.isFinite)||
      cm<0||cm>250||alt<0||alt>5000||s.time>now||dt>=60||!inside(lon,lat))continue;
   const reference=base(lon,lat,alt);
   if(!Number.isFinite(reference))continue;
   seen.add(s.id);
   // The closest valid reading covers at least 23 of the same 24 hours.
   // Its value must not decay as the publication minute moves forward.
   const site={lon,lat,alt,cm,reference};
   const x=Math.floor(gx(lon)),y=Math.floor(gy(lat));
   for(let i=Math.max(0,x-3);i<=Math.min(x+3,sx-1);i++)
    for(let j=Math.max(0,y-3);j<=Math.min(y+3,sy-1);j++)bins[j*sx+i].push(site);
   stations.push(s);
  }
  return {table,stations,bins};
 }
 for(const s of records){
  const {lon,lat,alt,bulletinDay}=s,cm=s.values?.snow;
  if(![lon,lat,alt,cm].every(Number.isFinite)||cm<0||cm>1000||alt<0||alt>5000||!inside(lon,lat))continue;
  const age=bulletinDay?bulletinAge(bulletinDay,time)*24:Number.isFinite(s.time)?(time-s.time)/3600000:NaN;
  if(!Number.isFinite(age)||age< -1||age>=36||s.indicative&&(now-s.time>=45*60000||s.time>now))continue;
  const key=s.id||[lon,lat,alt].join('/');
  if(seen.has(key))continue;
  seen.add(key);
  const reference=base?.(lon,lat,alt),radius=!Number.isFinite(reference)?1.8:bulletinDay?2:3;
  // Exclude the trace from the valley, slope and snowline passes. Even
  // a narrow spot can otherwise seed several square kilometres of cover.
  if(loneTrace(s,records,time,elevation,reference)){
   stations.push({...s,pointOnly:true});
   continue;
  }
  const profile=Number.isFinite(reference)?upperProfile(base,lon,lat,alt,cm,reference):null;
  const paths=Number.isFinite(reference)?valleyPaths(elevation,lon,lat,alt,radius,!!sample,profile):null;
  const reach=paths?paths.reach:radius;
  // Manual snow gauges often publish just once in the morning. Keep
  // a recent depth intact for six hours, then fade it to zero weight.
  const freshness=bulletinDay?1-Math.max(0,age)/36:1-Math.max(0,age-6)/30;
  const site={lon,lat,alt,cm,reference,radius,paths,reach,profile:paths&&profile,freshness};
  site.gain=s.depthEstimate?.end===time?Math.max(0,s.depthEstimate.cm-cm):0;
  site.owner=s.resortId||key;
  site.estimated=s.source==='Estimation du domaine skiable';
  site.approx=!!s.approxLevel||!!s.indicative;site.bulletin=!!bulletinDay;
  // Automatic depth sensors are local corroboration only. They must
  // not set the snow line or calibrate neighbouring valleys.
  if(s.indicative){site.freshness*=.5;site.reach=Math.min(1.5,reach);site.radius=1.5;site.profile=null;}
  if(!s.indicative&&sample&&Number.isFinite(reference)&&age<=18&&Math.abs(elevation(lon,lat)-alt)<=160){
   calibration.push(site);
  }
  if(!s.indicative&&sample&&paths&&age<=12&&cm>0&&alt<=1800&&reach>=4){
   valleys.push(site);
  }
  if(!site.approx&&age<=12&&Number.isFinite(reference))anchors.push(site);
  if(s.resortId&&bulletinDay&&Number.isFinite(reference)){
   const group=s.resortId+'/'+bulletinDay;
   if(!domains.has(group))domains.set(group,[]);
   domains.get(group).push(site);
  }
  const x=Math.floor(gx(lon)),y=Math.floor(gy(lat)),pad=Math.ceil(reach/1.9);
  for(let i=Math.max(0,x-pad);i<=Math.min(x+pad,sx-1);i++)
   for(let j=Math.max(0,y-pad);j<=Math.min(y+pad,sy-1);j++)bins[j*sx+i].push(site);
  stations.push(s);
 }
 // Use a second level of the same day's bulletin only when the two
 // locations are connected through the valley and its adjoining slope.
 // A remote summit or a station behind a ridge cannot anchor this rise.
 for(const group of domains.values())for(const s of group){
  // Same-day base and upper readings constrain the vertical trend,
  // never the geographical reach. Reject a summit behind a high divide.
  if(s.cm>0)for(const p of group){
   const dz=p.alt-s.alt,d=Math.hypot((p.lon-s.lon)*77.25,(p.lat-s.lat)*111.2);
   if(dz<150||dz>1200||p.cm<=s.cm||d>6)continue;
   let clear=true;
   for(let j=1;j<12;j++){
    const z=elevation(s.lon+(p.lon-s.lon)*j/12,s.lat+(p.lat-s.lat)*j/12);
    if(!Number.isFinite(z)||z>p.alt+80||z<s.alt-180){clear=false;break;}
   }
   if(clear&&(!s.upperSpan||dz<s.upperSpan)){
    s.pairedLevel=true;s.upperSpan=dz;
    s.upperTrend=Math.min(.025,(p.cm-s.cm)/dz);
    s.survey=!s.approx&&!p.approx&&s.freshness===1&&p.freshness===1&&
     d>=.35&&d<=4&&Math.abs(elevation(p.lon,p.lat)-p.alt)<=105&&Math.abs(elevation(s.lon,s.lat)-s.alt)<=105?
     {lat:p.lat,lon:p.lon,alt:p.alt,cm:p.cm,estimated:p.estimated}:null;
   }
  }
  if(!s.profile||s.cm<=s.reference)continue;
  for(const p of group){
   const dz=p.alt-s.alt,dx=(p.lon-s.lon)*77.25,dy=(p.lat-s.lat)*111.2,d2=dx*dx+dy*dy;
   if(dz<150||dz>600||p.cm<=s.cm||d2<.25||d2>(s.reach/2)**2)continue;
   if(pathDistance(s.paths,dx,dy,d2)>=s.reach-1e-6)continue;
   if(!s.pair||dz<s.pair.dz||dz===s.pair.dz&&d2<s.pair.d2)
    s.pair={top:p,dx,dy,dz,d2,length:Math.sqrt(d2),rate:(p.cm-s.cm)/dz};
  }
  if(s.pair){
   const top=s.pair.top,prior=top.lower?.pair;
   if(!prior||s.pair.dz<prior.dz||s.pair.dz===prior.dz&&s.pair.d2<prior.d2)top.lower=s;
  }
 }
 // Estimate the increase per metre from the same sector. Adjacent
 // valleys separated by a divide must not define each other's gradient.
 for(const s of calibration){
  if(s.upperTrend||s.cm<=0)continue;
  let mass=0,sum=0;
  for(const p of calibration){
   const dz=p.alt-s.alt,d=Math.hypot((p.lon-s.lon)*77.25,(p.lat-s.lat)*111.2);
   if(dz<180||dz>1500||d>14||p.approx)continue;
   const steps=Math.max(2,Math.ceil(d/.35));
   let clear=true;
   for(let j=1;j<steps;j++){
    const t=j/steps,z=elevation(s.lon+(p.lon-s.lon)*t,s.lat+(p.lat-s.lat)*t);
    if(!Number.isFinite(z)||z>s.alt+t*dz+200||z<s.alt-150){clear=false;break;}
   }
   if(!clear)continue;
   const w=p.freshness/(1+(d/6)**2)*(p.bulletin ? .65 : 1);
   sum+=Math.max(-.04,Math.min(.06,(p.cm-s.cm)/dz))*w;
   mass+=w;
  }
  const upper=base(s.lon,s.lat,s.alt+300);
  const modelRate=Number.isFinite(upper)?Math.max(0,Math.min(.04,(upper-s.reference)/300)):0;
  s.upperTrend=Math.max(0,Math.min(.04,(sum+.2*modelRate)/(mass+.2)));
  s.upperSpan=mass?600:300;
 }
 // Link successive measurements only in a continuous valley. Require
 // both a traversable terrain path and a clear direct elevation profile.
 for(let i=0;i<anchors.length;i++)for(let j=0;j<i;j++){
  const a=anchors[j],b=anchors[i],dx=(b.lon-a.lon)*77.25,dy=(b.lat-a.lat)*111.2;
  const l2=dx*dx+dy*dy,dz=b.alt-a.alt;
  if(l2<2.25||l2>42.25||Math.abs(dz)>220)continue;
  if(!(a.paths&&l2<a.reach**2&&pathDistance(a.paths,dx,dy,l2)<a.reach-.05||
       b.paths&&l2<b.reach**2&&pathDistance(b.paths,-dx,-dy,l2)<b.reach-.05))continue;
  const len=Math.sqrt(l2),steps=Math.ceil(len/.16);
  let clear=true;
  for(let k=0;k<=steps;k++){
   const t=k/steps,z=elevation(a.lon+t*(b.lon-a.lon),a.lat+t*(b.lat-a.lat));
   if(!Number.isFinite(z)||Math.abs(z-a.alt-t*dz)>120){clear=false;break;}
  }
  if(!clear||anchors.some(p=>{
   if(p===a||p===b)return false;
   const x=(p.lon-a.lon)*77.25,y=(p.lat-a.lat)*111.2,t=(x*dx+y*dy)/l2;
   return t>0&&t<1&&Math.abs(x*dy-y*dx)<len*.95&&Math.abs(p.alt-a.alt-t*dz)<160;
  }))continue;
  const link={a,b,dx,dy,l2,dz,len};
  const x1=gx(a.lon),x2=gx(b.lon),y1=gy(a.lat),y2=gy(b.lat);
  for(let x=Math.max(0,Math.floor(Math.min(x1,x2))-1);x<=Math.min(sx-1,Math.floor(Math.max(x1,x2))+1);x++)
   for(let y=Math.max(0,Math.floor(Math.min(y1,y2))-1);y<=Math.min(sy-1,Math.floor(Math.max(y1,y2))+1);y++){
    const key=y*sx+x;
    if(!links.has(key))links.set(key,[]);
    links.get(key).push(link);
   }
 }
 // A second positive report supports the intervening valley, including
 // a bend below the altitude of either ski area. An approximate base
 // can corroborate a named station but never another approximate level.
 for(const a of valleys)for(const b of valleys){
  const dz=b.alt-a.alt;
  if(dz<50||dz>400||b.cm<a.cm||a.approx&&b.approx)continue;
  const length=Math.hypot((a.lon-b.lon)*77.25,(a.lat-b.lat)*111.2);
  if(length<3||length>10)continue;
  b.distance??=valleyDistance(b,elevation);
  const cost=distanceTo(b,a.lon,a.lat);
  if(cost>=20||cost>length*2+dz/100+4)continue;
  a.distance??=valleyDistance(a,elevation);
  const route={a,b,cost,rate:Math.min(.055,(b.cm-a.cm)/dz)};
  const x1=gx(a.lon),x2=gx(b.lon),y1=gy(a.lat),y2=gy(b.lat);
  for(let x=Math.max(0,Math.floor(Math.min(x1,x2))-4);x<=Math.min(sx-1,Math.floor(Math.max(x1,x2))+4);x++)
   for(let y=Math.max(0,Math.floor(Math.min(y1,y2))-4);y<=Math.min(sy-1,Math.floor(Math.max(y1,y2))+4);y++){
    const key=y*sx+x;
    if(!routes.has(key))routes.set(key,[]);
    routes.get(key).push(route);
   }
 }
 const bias=calibration.length>=2?terrainSnowBias(calibration,elevation,base,sample):null;
 return {table,stations,bins,links,routes,bias:calibration.length>=3?bias.sum:null,cover:bias?.cover,relief:bias?.relief,plateau:bias?.plateau,calibration};
}
// Trace the intervening relief in both directions. A deep trough cuts
// off two opposing slopes just as a crest separates two valley floors.
function connectedTerrain(elevation,s,x,y,d2){
 if(d2<=.0081)return 1;
 const end=elevation(x,y);
 if(!Number.isFinite(end)||!Number.isFinite(s.start))return 0;
 let barrier=0;
 const n=Math.max(3,Math.ceil(Math.sqrt(d2)/.115));
 for(let j=1;j<n;j++){
  const k=j/n,z=elevation(s.lon+(x-s.lon)*k,s.lat+(y-s.lat)*k);
  if(!Number.isFinite(z))return 0;
  barrier=Math.max(barrier,z-Math.max(s.start,end),Math.min(s.start,end)-z);
  if(barrier>=110)return 0;
 }
 return ease((110-barrier)/85);
}
// Cache only the terrain connectivity, never the queried height or depth.
// Bilinear sampling keeps the boundary smooth when zooming. These small
// tiles are lazy, so a remote reference needs no new terrain lookups.
function localConnection(elevation,s,dx,dy,d2){
 if(d2<=.0081)return 1;
 const step=s.model ? .065 : .04,pad=Math.ceil(s.reach/step)+1,n=2*pad+1;
 const map=s.mask??=new Uint8Array(n*n);
 const x=dx/step+pad,y=dy/step+pad,i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j;
 function read(u,v){
  const k=v*n+u;
  if(!map[k]){
   const ox=(pad-u)*step,oy=(pad-v)*step;
   const f=connectedTerrain(elevation,s,s.lon+ox/77.25,s.lat+oy/111.2,ox*ox+oy*oy);
   map[k]=1+Math.round(254*f);
  }
  return (map[k]-1)/254;
 }
 return (1-b)*((1-a)*read(i,j)+a*read(i+1,j))+b*((1-a)*read(i,j+1)+a*read(i+1,j+1));
}
function modelConfidence(site,stations,elevation,now){
 const {lon,lat,alt}=site;
 let weight=1;
 for(const p of stations){
  const dx=(p.lon-lon)*77.25,dy=(p.lat-lat)*111.2,d2=dx*dx+dy*dy,dz=Math.abs(alt-p.alt);
  // A post on another level already contributes to the vertical profile.
  // Limit its extra priority to the same elevation band (full to 45 m,
  // tapering to zero by 100 m) to avoid counting the same gauge twice.
  if(d2>=6.25||dz>=100||p.approxLevel||p.indicative||p.pointOnly)continue;
  const age=p.bulletinDay?24*bulletinAge(p.bulletinDay,now):(now-p.time)/3600000;
  const recent=ease((36-age)/18);
  const strength=recent*ease((2.5-Math.sqrt(d2))/1.55)*ease((100-dz)/55);
  if(strength)weight=Math.min(weight,1-strength*connectedTerrain(elevation,site,p.lon,p.lat,d2));
 }
 return weight;
}
// A pair of dated posts on a single hillside can define a profile even
// when the background grid is dry. Valley paths are deliberately more
// restrictive and may stop partway up a steep slope.
function hillsideProfiles(stations,elevation,now){
 const groups=new Map(),cells=new Map();
 for(const s of stations){
  if(!s.resortId||s.approxLevel||s.indicative||bulletinAge(s.bulletinDay,now)!==0)continue;
  if(!groups.has(s.resortId))groups.set(s.resortId,[]);
  groups.get(s.resortId).push(s);
 }
 for(const group of groups.values())for(const a of group)for(const b of group){
  const dz=b.alt-a.alt,dx=(b.lon-a.lon)*77.25,dy=(b.lat-a.lat)*111.2,len=Math.hypot(dx,dy);
  if(dz<150||dz>1000||len<.35||len>4||b.values.snow<a.values.snow||!b.values.snow)continue;
  // Follow the relief between the two posts. Reject a climb followed by
  // a descent into another basin, even if both endpoints are at ski lifts.
  const steps=Math.ceil(len/.1);
  let peak=-Infinity,clear=true;
  for(let i=0;i<=steps;i++){
   const t=i/steps,z=elevation(a.lon+t*(b.lon-a.lon),a.lat+t*(b.lat-a.lat));
   if(!Number.isFinite(z)||peak-z>90||Math.abs(z-a.alt-t*dz)>(i&&i<steps?185:105)){clear=false;break;}
   peak=Math.max(peak,z);
  }
  if(!clear)continue;
  // A third post between the two must define its own adjacent intervals.
  const others=stations.filter(p=>p!==a&&p!==b&&!p.indicative&&!p.approxLevel&&!p.pointOnly&&
   p.alt>=a.alt-150&&p.alt<=b.alt+150&&Math.hypot((p.lon-a.lon)*77.25,(p.lat-a.lat)*111.2)<len+2);
  if(others.some(p=>{
   const x=(p.lon-a.lon)*77.25,y=(p.lat-a.lat)*111.2,t=(x*dx+y*dy)/(len*len);
   return t>.05&&t<.95&&Math.abs(x*dy-y*dx)<.5*len&&Math.abs(p.alt-a.alt-t*dz)<150;
  }))continue;
  const pair={a,b,dx,dy,len,dz,others};
  const x1=gx(a.lon),x2=gx(b.lon),y1=gy(a.lat),y2=gy(b.lat);
  for(let x=Math.max(0,Math.floor(Math.min(x1,x2))-1);x<=Math.min(sx-1,Math.floor(Math.max(x1,x2))+1);x++)
   for(let y=Math.max(0,Math.floor(Math.min(y1,y2))-1);y<=Math.min(sy-1,Math.floor(Math.max(y1,y2))+1);y++){
    const cell=y*sx+x;
    if(!cells.has(cell))cells.set(cell,[]);
    cells.get(cell).push(pair);
   }
 }
 return cells;
}
function hillsideDepth(pairs,elevation,lon,lat,h,cm){
 if(!pairs||!Number.isFinite(h))return cm;
 let sum=0,mass=0,best=0;
 for(const {a,b,dx,dy,len,dz,others} of pairs){
  if(h<a.alt-70||h>b.alt+80)continue;
  const x=(lon-a.lon)*77.25,y=(lat-a.lat)*111.2;
  const t=Math.max(0,Math.min(1,(x*dx+y*dy)/(len*len)));
  const u=t*dx-x,v=t*dy-y,d2=u*u+v*v;
  if(d2>=1.44)continue;
  // Interpolate in metres of climb. The horizontal projection only
  // controls confidence and the transverse check for a spur or hollow.
  let w=ease((1.2-Math.sqrt(d2))/.88)*ease((245-Math.abs(h-a.alt-t*dz))/130)*
   ease((h-a.alt+70)/70)*ease((b.alt+80-h)/80);
  if(!w)continue;
  if(d2>.01){
   const origin={lon:lon+u/77.25,lat:lat+v/111.2};
   origin.start=elevation(origin.lon,origin.lat);
   w*=connectedTerrain(elevation,origin,lon,lat,d2);
  }
  for(const p of others){
   const r2=((lon-p.lon)*77.25)**2+((lat-p.lat)*111.2)**2+((h-p.alt)/160)**2;
   w*=ease(r2/.64);
  }
  if(!w)continue;
  const rise=Math.max(0,Math.min(1,(h-a.alt)/dz));
  sum+=w*(a.values.snow+rise*(b.values.snow-a.values.snow));mass+=w;best=Math.max(best,w);
 }
 if(!mass)return cm;
 if(!Number.isFinite(cm))return best>=.8?sum/mass:cm;
 return cm+(sum/mass-cm)*best;
}
// The ski card's model value constrains only the surrounding terrain at
// that altitude. It never enters the gauge calibration, valley network,
// daily snowfall, or the list of measured depths in the point popup.
function depthReferences(rows,stations,inside,elevation,read,now){
 const cells=new Map(),models=[],length=2.2;
 function add(s,kind){
  const {lon,lat,alt}=s,cm=s.values?.snow;
  if(![lon,lat,alt,cm].every(Number.isFinite)||cm<0||cm>1000||alt<0||alt>5000||!inside(lon,lat))return;
  const model=kind==='model',prior=kind==='prior';
  if(model&&(!Number.isFinite(s.time)||Math.floor(s.time/3600000)!==Math.floor(now/3600000)||s.time>now+900000))return;
  const start=elevation(lon,lat);
  const reach=model?length:prior?1.9:(s.pointOnly ? .1 : .55);
  const reference=read(lon,lat,alt);
  const site={lon,lat,alt,cm,model,reach,start,reference,confidence:1,pointOnly:s.pointOnly};
  if(prior){
   const age=(now-s.priorTime)/3600000;
   if(!(age>=0&&age<72)||!Number.isFinite(reference)||Math.abs(start-alt)>110)return;
   // Only a weak local correction to an existing estimate. A dated
   // bulletin cannot act as a gauge, fill missing data or seed a valley.
   site.prior=true;
   site.confidence=modelConfidence(site,stations,elevation,now)*Math.min(1/3,(90-age)/125)*ease((72-age)/6);
   if(!site.confidence)return;
  }
  if(model){
   // A gauge in this same valley takes priority, including an observed
   // zero. Never average a measured value with a forecast at its post.
   site.confidence=modelConfidence(site,stations,elevation,now);
   if(site.confidence<.001)return;
   // If two close, connected levels agree, avoid introducing an artificial
   // hump between them when blending back to the coarser profile.
   for(const p of models){
    const dz=Math.abs(p.alt-alt),d2=((lon-p.lon)*77.25)**2+((lat-p.lat)*111.2)**2;
    if(cm!==p.cm||dz<25||dz>185||d2>1.44||Math.min(site.confidence,p.confidence)<.99||
       Math.abs(start-alt)>60||Math.abs(p.start-p.alt)>60||connectedTerrain(elevation,site,p.lon,p.lat,d2)<.95)continue;
    const a=alt>p.alt?p:site,b=a===p?site:p;
    if(b.alt>(a.high??a.alt)){
     a.high=b.alt;a.highRef=b.reference;
     a.highLink=[(b.lon-a.lon)*77.25,(b.lat-a.lat)*111.2];
    }
    if(a.alt<(b.low??b.alt)){
     b.low=a.alt;b.lowRef=a.reference;
     b.lowLink=[(a.lon-b.lon)*77.25,(a.lat-b.lat)*111.2];
    }
   }
   models.push(site);
  }
  const x=Math.floor(gx(lon)),y=Math.floor(gy(lat)),pad=Math.ceil(reach/1.9);
  for(let i=Math.max(0,x-pad);i<=Math.min(sx-1,x+pad);i++)
   for(let j=Math.max(0,y-pad);j<=Math.min(sy-1,y+pad);j++){
    const k=j*sx+i;
    if(!cells.has(k))cells.set(k,[]);
    cells.get(k).push(site);
   }
 }
 for(const s of stations){
  if(!s.approxLevel&&!s.indicative&&(s.bulletinDay?bulletinAge(s.bulletinDay,now)===0:
    now-s.time<=6*3600000))add(s,'reading');
 }
 for(const s of rows)if(s.modelDepth)add(s,'model');else if(s.priorDay)add(s,'prior');
 return cells;
}
// Blend the model samples independently of measured posts. A gauge must
// progressively take priority as we approach it, including a measured zero.
function depthAtReferences(cells,elevation,lon,lat,h,base){
 const sites=cells.get(Math.floor(gy(lat))*sx+Math.floor(gx(lon)));
 if(!sites||!Number.isFinite(h))return base;
 const known=Number.isFinite(base);
 let value=0,weight=0,influence=0,observed=0,measured=0,mass=0,hold=0;
 let priorSum=0,priorMass=0,priorStrength=0;
 for(const s of sites){
  const dx=(s.lon-lon)*77.25,dy=(s.lat-lat)*111.2,dz=Math.abs(h-s.alt),d2=dx*dx+dy*dy;
  if(d2>=s.reach*s.reach)continue;
  if(s.prior){
   if(!known||dz>=350)continue;
   const reach=h<s.alt?Math.min(350,70+14*s.cm):300;
   const support=s.confidence*ease(1-d2/(s.reach*s.reach))*ease(1-dz/reach);
   if(!support)continue;
   const w=support*localConnection(elevation,s,dx,dy,d2);
   // A few centimetres from several days ago may have melted away.
   // They can refine an existing layer but cannot establish it alone.
   const cap=s.cm<5?Math.min(18,base):18;
   const residual=Math.max(-Math.min(base,18),Math.min(cap,s.cm-s.reference));
   priorSum+=w*residual;priorMass+=w;priorStrength=Math.max(priorStrength,w);
   continue;
  }
  if(!s.model&&dz>=(s.pointOnly?25:65))continue;
  if(d2<1e-10&&dz<.01&&s.confidence===1&&(!s.model||!observed))return s.cm;
  const d=Math.sqrt(d2);
  // For thin model estimates use a taper in squared distance to avoid
  // a ring around a site. Keep the existing support for deep snow and
  // the separate, much smaller footprint of a measured post.
  let radial=ease((s.reach-d)/(s.reach-(s.model ? .4 : .035)));
  if(s.model&&s.cm<10){
   const thin=ease((s.reach*s.reach-d2)/(s.reach*s.reach-.15*.15));
   radial+=(thin-radial)*ease((10-s.cm)/8);
  }
  const local=s.confidence*radial*localConnection(elevation,s,dx,dy,d2);
  if(!local)continue;
  const r2=.000001+d2+(dz/110)**2;
  if(!s.model){
   const strength=local*(s.pointOnly?ease(1-dz/25):ease((65-dz)/62)),w=strength/r2;
   measured+=w*s.cm;mass+=w;
   observed=Math.max(observed,strength);
   // A bare gauge already sets the snow line in the underlying field.
   // Include it in a blend with another gauge, but never subtract twice.
   if(s.cm>0)hold=Math.max(hold,strength);
   continue;
  }
  const lower=s.low??s.alt,upper=s.high??s.alt;
  const down=Math.max(0,lower-h-12),up=Math.max(0,h-upper-12);
  const ref=Number.isFinite(s.lowRef)?s.lowRef:s.reference;
  // No point sample may override a distant elevation range. A taper
  // is needed only if the background has not already met the profile.
  let target=s.cm,strength=local*ease((500-Math.max(down,up))/250);
  if(!known||!Number.isFinite(ref)||!Number.isFinite(s.reference)){
   strength*=ease((185-dz)/173);
  }else if(s.cm===0){
   // A bare point moves the local snow line up. Keep any additional
   // snow supported on adjacent, wetter terrain at the same elevation.
   const high=Number.isFinite(s.highRef)?Math.max(s.highRef,s.reference):s.reference;
   target=Math.max(0,base-high);
   strength*=ease(1-up/130);
  }else{
   // Two equal rounded depths constrain the reference profile. Blend
   // along both their altitude interval and their relative distances.
   let relief=s.reference;
   let deviation=ease(d/.035+dz/8);
   const link=s.highLink??s.lowLink;
   if(link){
    const end=s.highLink?s.high:s.low,next=s.highLink?s.highRef:s.lowRef;
    const climb=Math.max(0,Math.min(1,(h-s.alt)/(end-s.alt)));
    const [u,v]=link,length=u*u+v*v;
    const total=d+Math.sqrt((dx+u)**2+(dy+v)**2);
    const along=length ? .5*(climb+d/total) : climb;
    // Keep the interpolated reading on the path joining the two
    // elevations. Release the constraint smoothly on either side or
    // where a hollow or spur departs from that path.
    if(length){
     const t=Math.max(0,Math.min(1,-(dx*u+dy*v)/length));
     const dzPath=h-s.alt-t*(end-s.alt);
     const across=Math.sqrt((dx+t*u)**2+(dy+t*v)**2);
     deviation=Math.min(deviation,ease(across/.24+Math.abs(dzPath)/45));
    }
    if(Number.isFinite(next))relief+=(next-relief)*along;
   }
   // Transfer the change in the local profile, not a flat model depth.
   // Preserve the shallow foot of the snowpack, including bare ground
   // below a drier reference, then approach the model continuously.
   // A difference of less than half a centimetre stays within
   // the displayed rounding interval while preserving the gradient.
   const floor=Math.min(5,.8*s.cm);
   const ratio=(s.cm-floor)/(Math.max(s.cm,relief)-floor);
   const delta=(base-relief)*ratio;
   const limited=s.cm+(delta>0 ? .4*Math.tanh(delta/.4) : delta);
   target=s.cm+(Math.min(base+Math.max(0,s.cm-relief),limited)-s.cm)*deviation;
   if(down&&s.cm>=ref)strength*=ease(1-down/Math.min(173,45+2*s.cm));
   if(up&&target<=base)strength*=ease(1-up/173);
  }
  // With no regional snow support keep a lone positive model
  // value close to its location, especially over a dry valley.
  if(s.cm>ref)strength*=1-ease(1-ref/2)*ease((d-.18)/.77);
  if(!strength)continue;
  const w=strength/r2;
  value+=target*w;weight+=w;influence=Math.max(influence,strength);
 }
 if(!known)return observed>=.98?measured/mass:influence>=.98?value/weight:NaN;
 const blended=weight?Math.max(0,base+(value/weight-base)*influence*(1-observed)):base;
 const adjusted=priorMass?blended+priorStrength*(priorSum/priorMass)*(1-observed)*(1-influence):blended;
 return hold?adjusted+(measured/mass-adjusted)*hold:adjusted;
}
// Adjacent 24-hour windows in UTC. Each keeps its own phase, radar samples
// and terrain interpolation. A recent HN24 report belongs to one day only.
function twoDaySnowFrame(recent,earlier){
 if(!recent?.fresh24||!earlier?.fresh24||!Number.isSafeInteger(recent.time)||
    !Number.isSafeInteger(earlier.time)||recent.time%3600000||recent.time-earlier.time!==86400000||
    recent.previousDay||earlier.previousDay)return null;
 return {...recent,previousDay:earlier,radarHours:(recent.radarHours||0)+(earlier.radarHours||0)};
}
function sumSnowDays(model,options,draw){
 const {previousDay,...today}=model;
 const last=draw(today,false,options);
 const first=draw(previousDay,true,{...options,prepared:options?.prepared?.previousDay});
 if(!first||!last)return null;
 if(options?.prepare)return {...last,previousDay:first};
 // Sum at the same elevation, before rounding. NaN propagates where
 // either field is unavailable. Neither map is overwritten.
 const at=(x,y,z)=>last.at(x,y,z)+first.at(x,y,z);
 const result={...last,at,stations:[],used:0};
 if(last.values)result.values=last.values.map((v,i)=>v+first.values[i]);
 return result;
}
function snowField(dem,records,frame,now,outline,sample,options){
 if(frame?.previousDay)return sumSnowDays(frame,options,(day,older,opts)=>
  snowField(dem,older?[]:records,day,now,outline,sample,opts));
 const inside=snowBoundary(dem,outline);
 // Always use the same bundled terrain level, regardless of zoom or network.
 const elevation=(lon,lat)=>sample?.(lat,lon,9)?.z??snowTerrain(dem,lon,lat);
 if(!options?.prepared&&!frame?.fresh24&&hasModel('snow',frame)){
  const nativeSnow=records.filter(s=>s.modelDepth&&s.nativeModel&&Math.floor(s.time/3600000)===Math.floor(now/3600000));
  if(nativeSnow.length)frame={...frame,nativeSnow};
 }
 // Two networks can repeat the same instrument. A newer measured zero
 // must beat an earlier estimate even if its identifier sorts last.
 if(!options?.prepared&&!frame?.fresh24&&records.some(s=>s.depthEstimate)){
  const clocks=new Map(),key=s=>[s.lon,s.lat,s.alt].join();
  for(const s of records){
   const t=s.observedAt??s.time;
   if(t<=now&&t>0&&!s.windowEnd&&!s.modelDepth&&!s.approxLevel&&!s.indicative&&Number.isFinite(s.values?.snow))
    clocks.set(key(s),Math.max(clocks.get(key(s))||0,t));
  }
  records=records.filter(s=>!s.depthEstimate||!(clocks.get(key(s))>s.depthEstimate.from));
 }
 const state=options?.prepared||snowSupport(records.filter(s=>!s.modelDepth&&!s.priorDay),frame,now,inside,elevation,sample);
 const {table,stations,bins,links,routes,calibration}=state;
 const base=table&&snowProfileAt(table,frame),bias=state.bias&&snowBiasAt(state.bias);
 // Interpolate terrain along the path, fading an observation if a ridge
 // or valley lies between two points at comparable elevations.
 function barrier(lon,lat,h,s){
  let delta=0;
  for(let a=.25;a<1;a+=.25){
   const z=snowTerrain(dem,lon+(s.lon-lon)*a,lat+(s.lat-lat)*a);
   if(!Number.isFinite(z))continue;
   delta=Math.max(delta,z-Math.max(s.alt,h),Math.min(s.alt,h)-z);
  }
  return Math.min(1,Math.max(0,(delta-120)/170));
 }
 // Interpolate the error at each gauge, not its raw accumulation. Never
 // stack overlapping corrections or carry them across ridges into a dry valley.
 function freshAt(lon,lat,h,modeled,near){
  if(!near.length||!Number.isFinite(modeled))return modeled;
  let sum=0,mass=0,strongest=0;
  for(const s of near){
   const d2=((lon-s.lon)*77.25)**2+((lat-s.lat)*111.2)**2,dz=Math.abs(h-s.alt);
   if(d2>=16||dz>=350)continue;
   if(d2<1e-8&&dz<.01)return s.cm;
   const close=ease(1-d2/.64)*ease(1-dz/100);
   const exposed=d2<.16?1:1-barrier(lon,lat,h,s);
   const influence=ease(1-Math.sqrt(d2)/4)*ease(1-dz/350)*exposed;
   if(!influence)continue;
   const residual=s.cm-s.reference;
   // At the gauge retain the reading, even a measured zero. Away from
   // it, limit positive corrections below the local rain/snow transition.
   const support=residual>0?Math.max(close,Math.min(1,modeled/Math.max(.5,s.reference))):1;
   const weight=influence/(.0025+d2+(dz/100)**2);
   sum+=weight*residual*support;mass+=weight;strongest=Math.max(strongest,influence);
  }
  return mass?Math.max(0,modeled+strongest*sum/mass):modeled;
 }
 let adjust;
 function rawAt(lon,lat,h){
  if(!Number.isFinite(h)||!inside(lon,lat))return NaN;
  const modeled=base?base(lon,lat,h):NaN,available=Number.isFinite(modeled);
  const cell=Math.floor(gy(lat))*sx+Math.floor(gx(lon)),near=bins[cell];
  if(frame?.fresh24)return freshAt(lon,lat,h,modeled,near||[]);
  let total=0,sum=0,best=0,local=0;
  for(let i=0;i<near.length;i++){
   const s=near[i],dz=Math.abs(h-s.alt),dy=(lat-s.lat)*111.2,dx=(lon-s.lon)*77.25,d2=dx*dx+dy*dy;
   local=Math.max(local,ease(1-d2/2.25)*ease(1-dz/180));
   const paths=available&&s.paths,limit=paths?s.reach:s.radius;
   if(d2>=limit*limit)continue;
   // Avoid an abrupt decrease just above a deep report, or a belt of
   // spurious snow below bare ground. Keep the opposite corrections local.
   const span=!available?95:h>s.alt&&s.cm>s.reference?400:h<s.alt&&s.cm<s.reference?300:220;
   const upper=available&&h>=s.alt&&s.profile;
   // Between two supported levels, interpolate by height rather than
   // fading back to a bare model simply because the valley bends away.
   const pair=paths&&s.pair;
   let along=0,support=0;
   if(pair&&h>s.alt-100){
    const projection=(dx*pair.dx+dy*pair.dy)/pair.length;
    along=Math.max(0,projection)/Math.max(.5,Math.sqrt(d2));
    along*=Math.min(1,1+(h-s.alt)/100);
    support=along*Math.max(0,Math.min(pair.length,projection));
   }
   const rise=upper&&(along?upper.dz+(pair.dz-upper.dz)*along:upper.dz);
   // Spread large residuals across more elevation bands. A deep
   // summit report should not disappear within one steep pixel.
   const widen=available&&Number.isFinite(s.reference)?Math.min(200,Math.max(0,Math.abs(s.cm-s.reference)-15)*3):0;
   const dv=upper?Math.max(0,dz-rise)/(100+widen):Math.max(0,dz-30)/(span+widen*(!available||h>=s.alt?1:ease(modeled/10)));
   if(dv>=1)continue;
   const distance=paths?pathDistance(paths,dx,dy,d2):Math.sqrt(d2);
   if(distance>=limit-1e-6)continue; // Float32 sentinel for an unreachable cell
   const dr=Math.max(0,distance-.5-support)/(limit-.5-support);
   const norm=dv*dv+dr*dr;
   if(norm>=1)continue;
   const influence=s.freshness*(1-norm)**2*(dr&&!paths?1-Math.min(1,dr*4)*barrier(lon,lat,h,s):1);
   if(influence<=0)continue;
   // Inverse distance pins a fresh reading at its own coordinates, even
   // beside another gauge. Give approximate locations a 350 m uncertainty
   // so a generic resort coordinate cannot overpower a nearby instrument.
   const offset=s.approx ? .35**2 : s.freshness===1?0:.01,dist=d2+(dz/70)**2;
   if(!dist&&!offset)return s.cm;
   const w=influence**2/(offset+dist);
   let estimate=s.cm;
   if(upper){
    // At a dry or less snowy gauge, return progressively to the local
    // model. Otherwise keep the rising profile until the model catches up.
    const change=modeled-s.cm,rate=along?upper.rate+(pair.rate-upper.rate)*along:upper.rate;
    estimate+=s.cm<s.reference?change*Math.min(1,dz/upper.dz):
     Math.max(rate*Math.min(dz,rise),change*Math.min(1,dz/100));
   }else if(available&&Number.isFinite(s.reference)){
    estimate+=(modeled-s.reference)*Math.min(1,dz/100);
    // The higher reading must follow the same gradient down to the
    // valley. Subtracting the full model drop here would count bare
    // ground a second time and carve a dry strip between snowy sites.
    const low=s.lower;
    if(low&&h<s.alt&&h>low.alt-100){
     const x=dx+low.pair.dx,y=dy+low.pair.dy,r2=x*x+y*y;
     if(r2<low.reach**2){
      const path=pathDistance(low.paths,x,y,r2);
      const link=Math.max(0,Math.min(1,(low.reach-path)/(low.reach/2),1+(h-low.alt)/100));
      const interpolated=low.cm+Math.max(0,h-low.alt)*low.pair.rate;
      estimate+=(interpolated-estimate)*link;
     }
    }
   }
   // Keep support on a gently rising valley floor. Fade before the
   // path limit and let a closer dry gauge override the lower reading.
   if(paths&&h>s.alt&&s.cm>modeled&&s.cm>s.reference&&!pair){
    const lift=ease((4-distance)/1.8)*ease(dz/80)*ease((300-dz)/120)*ease((1-dr)/.65);
    estimate+=Math.max(0,s.cm-estimate)*lift;
    best=Math.max(best,influence+(s.freshness-influence)*lift*ease((1-norm)/.45));
   }
   sum+=Math.max(0,estimate)*w;total+=w;best=Math.max(best,influence);
  }
  if(!available)return best>=.12?sum/total:NaN;
  let raw=total?modeled*(1-best)+sum/total*best:modeled;
  if(bias)raw=Math.max(0,raw+(1-best)*bias(lon,lat,h,modeled));
  const passages=routes.get(cell);
  if(passages&&local<1){
   let floor=0;
   for(const {a,b,cost,rate} of passages){
    if(h<=a.alt-260||h>=b.alt+240)continue;
    const da=distanceTo(a,lon,lat),db=distanceTo(b,lon,lat);
    const ascent=Math.min(2,Math.max(0,h-a.alt)/100);
    // Taper off the route and before the cost grid ends. The final
    // climb up the near slope is common to both paths.
    const support=ease((cost+5-da-db+2*ascent)/4)*ease((b.alt+240-h)/160)*
     ease((valleyLimit-Math.max(da,db))/4);
    if(!support)continue;
    const target=a.cm*ease((h-a.alt+260)/260)+rate*Math.max(0,Math.min(h,b.alt)-a.alt);
    // Do not transplant the full anomaly of a deep groomed base
    // into unmeasured terrain. Limit the additional depth smoothly.
    const bounded=Math.min(target,12+Math.max(0,target-12)*.25);
    floor=Math.max(floor,Math.max(0,bounded-raw)*support);
   }
   raw+=floor*(1-local);
  }
  const segments=links.get(cell);
  if(adjust)raw=adjust(lon,lat,h,raw,local);
  if(!segments)return raw;
  let amount=0,weight=0,mix=0;
  for(const {a,b,dx,dy,l2,dz,len} of segments){
   const x=(lon-a.lon)*77.25,y=(lat-a.lat)*111.2,t=(x*dx+y*dy)/l2;
   if(t<=0||t>=1)continue;
   const across=Math.abs(x*dy-y*dx)/len,vertical=Math.abs(h-a.alt-t*dz);
   const w=ease((.95-across)/.6)*ease((155-vertical)/95)*ease(Math.min(t,1-t)*6);
   amount+=w*(a.cm+(b.cm-a.cm)*ease(t));weight+=w;mix=Math.max(mix,w);
  }
  if(weight)raw+=(amount/weight-raw)*mix;
  return raw;
 }
 if(!frame?.fresh24&&!options?.prepared&&base&&sample&&globalThis.MeteoValleyBranches)
  state.floor=drainageFloor(rawAt,elevation,bins,inside,ease,base);
 if(state.floor)adjust=floorAt(state.floor,elevation);
 if(!options?.prepared&&region&&state.floor&&calibration.length>5)
  state.slope=slopeAdjustment(rawAt,elevation,sample,inside,calibration,ease,bins);
 const slope=state.slope&&slopeAt(state.slope,bins);
 const cover=state.cover&&snowBiasAt(state.cover,true);
 const relief=state.relief&&snowBiasAt(state.relief,true);
 const plateau=state.plateau&&snowBiasAt(state.plateau,true);
 if(!options?.prepared&&!frame?.fresh24)state.hills=hillsideProfiles(stations,elevation,now);
 function original(lon,lat,h){
  let cm=rawAt(lon,lat,h);
  if(slope&&Number.isFinite(cm))cm=slope(lon,lat,h,cm);
  // Apply once after all propagation passes. This estimate must never
  // seed a second propagation pass, fill a low valley or replace a post.
  if(cover&&cm<maxShoulderDepth){
   let nearby=cover(lon,lat,h);
   if(nearby>.5&&relief){
    const gain=relief(lon,lat,h)*ease((nearby-.5)/.5);
    const shared=plateau?plateau(lon,lat,h)/10:0;
    const extra=Math.max(0,shared-gain)*Math.min(1,(nearby-.5)/.95);
    if(gain>0||extra>0)nearby=Math.min(maxShoulderDepth,nearby+
     shoulderGain(state.slope?.height,lon,lat,h,elevation,gain,extra));
   }
   if(nearby>cm){
    let confidence=1;
    for(const s of bins[Math.floor(gy(lat))*sx+Math.floor(gx(lon))]){
     const d2=((lon-s.lon)*77.25)**2+((lat-s.lat)*111.2)**2+((h-s.alt)/180)**2;
     confidence=Math.min(confidence,ease(d2/2.25));
    }
    cm+=(nearby-cm)*confidence;
   }
  }
  if(!state.hills?.size||!inside(lon,lat))return cm;
  return hillsideDepth(state.hills.get(Math.floor(gy(lat))*sx+Math.floor(gx(lon))),elevation,lon,lat,h,cm);
 }
 if(!options?.prepared&&!frame?.fresh24)
  state.references=depthReferences(records.filter(s=>!s.nativeModel&&!s.gridForecast),stations,inside,elevation,original,now);
 if(!options?.prepared&&!frame?.fresh24&&frame?.thaw&&frame.time===Math.floor(now/3600000)*3600000)
  state.thaw=thawBins(frame.thaw,elevation);
 function ground(lon,lat,h){
  let cm=original(lon,lat,h);
  if(state.thaw&&cm>0){
   const key=Math.floor(gy(lat))*sx+Math.floor(gx(lon));
   const remaining=afterThaw(state.thaw.get(key),elevation,lon,lat,h,cm,false);
   if(remaining<cm){
    // Keep actual depth reports pinned, including zeros. Never
    // apply the provisional temperature adjustment to a measurement.
    let free=1;
    for(const s of bins[key]||[]){
     const d2=((lon-s.lon)*77.25)**2+((lat-s.lat)*111.2)**2;
     free*=1-ease((4-d2)/3.75)*ease((140-Math.abs(h-s.alt))/110);
    }
    cm-=(cm-remaining)*free;
   }
  }
  if(!state.references?.size||!inside(lon,lat))return cm;
  return depthAtReferences(state.references,elevation,lon,lat,h,cm);
 }
 // Last step only. Never let a provisional gain recalibrate slopes,
 // valleys or other gauges. The original field can already contain
 // part of this snowfall, so only blend the remaining difference.
 if(!options?.prepared&&!frame?.fresh24&&base){
  const end=Math.floor(now/3600000)*3600000;
  if(frame?.recentCover&&frame.time===end&&frame.ceiling?.time===end){
   state.recent=coverBins(frame.recentCover,elevation);
   // Cap after interpolation too. The neighbourhood used to assess
   // retention is smaller than the one used for gross precipitation.
   state.ceiling=snowProfiles(frame.ceiling,elevation,frame.ceiling.centralFresh);
  }
  for(const s of stations){
   const e=s.depthEstimate;
   if(!e||s.pointOnly||e.end!==end||e.end!==frame.time)continue;
   const {lon,lat,alt}=s;
   const extra=Math.min(e.cm-s.values.snow,e.cm-ground(lon,lat,alt));
   if(!(extra>0))continue;
   const anchor={lon,lat,alt,start:elevation(lon,lat),reach:1.65,extra,target:e.cm};
   const x=Math.floor(gx(lon)),y=Math.floor(gy(lat));
   state.gains??=new Map();
   for(let j=y-1;j<=y+1;j++)for(let i=x-1;i<=x+1;i++){
    const key=j*sx+i;
    if(!state.gains.has(key))state.gains.set(key,[]);
    state.gains.get(key).push(anchor);
   }
  }
 }
 if(options?.prepare)return state;
 const maximum=state.ceiling&&snowProfileAt(state.ceiling,frame.ceiling);
 function trace(lon,lat,h){
  const key=Math.floor(gy(lat))*sx+Math.floor(gx(lon)),recent=state.recent.get(key);
  if(!recent)return 0;
  const limit=maximum(lon,lat,h);
  if(!(limit>0))return 0;
  let amount=recentDepth(recent,lon,lat,h,limit,base,elevation);
  if(state.thaw)amount=afterThaw(state.thaw.get(key),elevation,lon,lat,h,amount,true);
  if(!amount)return 0;
  for(const s of bins[key]||[]){
   const d2=((lon-s.lon)*77.25)**2+((lat-s.lat)*111.2)**2;
   amount*=1-ease((4-d2)/3.75)*ease((140-Math.abs(h-s.alt))/110);
  }
  // An isolated centimetre is kept at its sensor, outside the regular
  // interpolation bins. Protect that observation as well.
  for(const s of state.references?.get(key)||[])if(s.pointOnly&&!s.model&&!s.prior){
   const d2=((lon-s.lon)*77.25)**2+((lat-s.lat)*111.2)**2;
   amount*=1-ease((.01-d2)/.009)*ease(1-Math.abs(h-s.alt)/25);
  }
  return amount;
 }
 function at(lon,lat,h){
  const cm=ground(lon,lat,h);
  if(!Number.isFinite(cm)||!state.gains&&(!state.recent||cm>=3))return cm;
  const key=Math.floor(gy(lat))*sx+Math.floor(gx(lon)),near=state.gains?.get(key);
  // HS may already include part of the deposit. Never add it twice.
  let gain=cm<3&&state.recent?Math.max(0,trace(lon,lat,h)-cm):0;
  if(!near&&!gain)return cm;
  for(const s of near||[]){
   const dx=(s.lon-lon)*77.25,dy=(s.lat-lat)*111.2,d2=dx*dx+dy*dy,dz=Math.abs(h-s.alt);
   if(d2>=s.reach**2||dz>=110||s.target<=cm)continue;
   const w=ease(1-d2/s.reach**2)*ease(1-dz/110)*localConnection(elevation,s,dx,dy,d2);
   gain=Math.max(gain,w*Math.min(s.extra,s.target-cm));
  }
  if(!gain)return cm;
  for(const s of bins[key]||[]){
   if(gain<=s.gain)continue;
   const dist=((s.lon-lon)*77.25)**2+((s.lat-lat)*111.2)**2+((s.alt-h)/110)**2;
   if(dist<.36)gain=s.gain+(gain-s.gain)*ease(dist/.36);
  }
  return cm+gain;
 }
 const result={at,inside,used:stations.length,stations,resorts:stations.filter(s=>s.bulletinDay).length,model:!!base,radar:false};
 if(frame?.retention)result.retention=frame.retention;
 if(!frame?.fresh24){
  if(state.recent)result.trace=trace;
  result.priors=records.filter(s=>s.priorDay);
  result.terrainProfile=!!base;
  result.supported=(lon,lat,alt)=>modelConfidence({lon,lat,alt,start:elevation(lon,lat)},stations,elevation,now)<.001;
  result.connected=(s,x,y,d)=>connectedTerrain(elevation,{lon:s.lon,lat:s.lat,start:elevation(s.lon,s.lat)},x,y,d*d)>.25;
 }
 // The dynamic layer samples every visible pixel at its actual elevation.
 // A second pass over all 90,000 grid centres is useful only for static maps.
 if(options?.queryOnly)return result;
 const values=new Float32Array(dem.length).fill(NaN),confidence=base?null:new Uint8Array(dem.length);
 for(let y=0;y<grid.height;y++)for(let x=0;x<grid.width;x++){
  const k=y*grid.width+x;
  values[k]=at(cols[x],rows[y],dem[k]&32767);
  if(confidence&&Number.isFinite(values[k]))confidence[k]=206;
 }
 return {...result,values,confidence};
}
function analyze(metric,dem,stations,frame,accumulation,now=Date.now(),outline,sample){
 if(metric==='snow')return snowField(dem,stations,frame,now,outline,sample);
 const model=modelSurface(metric,frame,dem),radar=metric==='rain'?accumulation:null;
 if(metric==='temp')return temperatureField(dem,stations,model,now);
 if(!model&&!radar){
  const field=interpolate(metric,stations,dem);
  return {...field,at:null,
   used:stations.length,resorts:stations.filter(s=>s.bulletinDay).length,model:false,radar:false};
 }
 const base=model?model.values.slice():new Float32Array(dem.length).fill(NaN);
 if(radar)for(let i=0;i<base.length;i++)if((dem[i]&32768)&&Number.isFinite(radar.values[i]))base[i]=radar.values[i];
 const residuals=[];
 for(const s of stations){
  const k=indexAt(s.lon,s.lat);
  if(k<0||!Number.isFinite(s.values[metric]))continue;
  const radarHere=radar&&Number.isFinite(radar.values[k]);
  if(!radarHere&&!model)continue;
  const dt=Math.abs(s.time-(radarHere?radar.time:frame.time))/60000;
  const window=radarHere?20:metric==='rain'?40:90;
  if(!Number.isFinite(dt)||dt>window)continue;
  const z=Number.isFinite(s.alt)?s.alt:dem[k]&32767;
  const reference=radarHere?radar.values[k]:model?.at(s.lon,s.lat,z);
  if(!Number.isFinite(reference))continue;
  const value=(s.values[metric]-reference)*(1-.35*dt/window);
  residuals.push({...s,values:{[metric]:value}});
 }
 const corrections=residuals.length?interpolate(metric,residuals,dem,radar?9:undefined):null;
 if(corrections){
  for(let i=0;i<base.length;i++)if(Number.isFinite(base[i])&&Number.isFinite(corrections.values[i])){
   const influence=corrections.confidence[i]/206;
   let v=base[i]+corrections.values[i]*influence;
   if(['rain','wind','gust','humidity'].includes(metric))v=Math.max(0,v);
   base[i]=metric==='humidity'?Math.min(100,v):v;
  }
 }
 return {values:base,confidence:null,used:residuals.length,resorts:residuals.filter(s=>s.bulletinDay).length,
  model:!!model,radar:!!radar,at:null};
}
// Missing model cells can still have local observations. Only fill
// holes, without using a department mask or extending a model off-grid.
function regionalSurface(metric,dem,records,model,radar,now){
 const field=analyze(metric,dem,records,model,radar,now);
 if(metric==='snow'||!records.length||(!model&&!radar)||
    !field.values.some((v,i)=>(dem[i]&32768)&&!Number.isFinite(v)))return field;
 const local=analyze(metric,dem,records,null,null,now);
 for(let i=0;i<dem.length;i++)if(!Number.isFinite(field.values[i]))field.values[i]=local.values[i];
 return field;
}
function sampleRain(frame,read,dem){
 const values=new Float32Array(dem.length).fill(NaN);
 for(let y=0;y<grid.height;y++)for(let x=0;x<grid.width;x++){
  const i=y*grid.width+x;if(!(dem[i]&32768))continue;
  const mm=read(frame,cols[x],rows[y]);if(Number.isFinite(mm)&&mm>=0)values[i]=mm;
 }
 return values;
}
function mergeSnow(model,outer){
 const snowValleys=[...(model.snowValleys||[])],valleyLevels=[...(model.valleyLevels||[])];
 const {nx,ny,west,east,south,north}=model;
 if(hasModel('snow',model))model.values.snow.forEach((v,i)=>{
  snowValleys.push([south+Math.floor(i/nx)*(north-south)/(ny-1),west+i%nx*(east-west)/(nx-1),model.snowElevation[i],v]);
  if(model.fresh24)valleyLevels.push(model.levels?.[i]);
 });
 const centralFresh=model.fresh24&&outer.fresh24&&outer.reserve&&hasModel('snow',model)?model:null;
 const merged={...outer,snowValleys,valleyLevels,centralFresh};
 if(model.retention)merged.retention=model.retention;
 if(model.melt){
  merged.melt??=[];
  merged.valleyMelt=[...model.valleyMelt,...model.melt];
 }
 return merged;
}
// Build one altitude profile on both sides of the border. The inner
// grid and valley samples refine the model without clipping at the 74.
function regionalSnow(bytes,model,records,now,sample,fade,options){
 if(model?.previousDay)return sumSnowDays(model,options,(day,older,opts)=>{
  const args=[bytes,day,older?[]:records,now,sample,fade,opts];
  return regionalSnow(...args)||localSnow(...args);
 });
 const n=grid.width*grid.height,outer=model?.region;
 if(!region||bytes?.byteLength!==4*n||outer?.time!==model?.time||!hasModel('snow',outer))return null;
 const dem=terrain(bytes.slice(0,n*2)),distance=new Int16Array(bytes,n*2),alpha=new Float32Array(n);
 for(let i=0;i<n;i++){
  alpha[i]=fade(distance[i]/10,i);
  if(alpha[i]>0)dem[i]|=32768;
 }
 const merged=mergeSnow(model,outer);
 if(model.thaw&&!model.fresh24)merged.thaw=model.thaw;
 if(model.recentCover&&model.ceiling){
  const ceiling=model.ceiling;
  merged.recentCover=model.recentCover;
  merged.ceiling=ceiling.region&&hasModel('snow',ceiling.region)?mergeSnow(ceiling,ceiling.region):ceiling;
 }
 const field=snowField(dem,records,merged,now,null,sample,options);
 if(options?.prepare)return field;
 return Object.assign(field,{dem,spatial:{grid,indexAt,snowTerrain},fade:(lon,lat)=>alpha[indexAt(lon,lat)]||0});
}
// If the full model is down, use the same domain and relief. A smaller
// set of model points is still useful within the snow profile support.
function localSnow(bytes,model,records,now,sample,fade,options){
 const n=grid.width*grid.height;
 if(!region||bytes?.byteLength!==4*n)return null;
 const dem=terrain(bytes.slice(0,n*2)),distance=new Int16Array(bytes,n*2);
 for(let i=0;i<n;i++)if(fade(distance[i]/10,i)>0)dem[i]|=32768;
 const field=snowField(dem,records,model,now,null,sample,options);
 if(options?.prepare)return field;
 return {...field,dem,spatial:{grid,indexAt,snowTerrain},fade:(lon,lat)=>{
  const k=indexAt(lon,lat);
  return k<0?0:fade(distance[k]/10,k);
 }};
}
return {modelPoint,regionalSurface,temperatureQuery,valleyCells,nearbySnow,regionalSnow,localSnow,snowTerrain,grid,metrics,cols,rows,indexAt,rgb,snowAlpha,terrain,interpolate,sampleRain,analyze,hasModel,groundSnowFrame,retainedFreshFrame,freshSnowFrame,twoDaySnowFrame,evolveDepths,depthWindow,snowPoints,bulletinAge,parisDay,tempUse,nearbyTemperature,temperatureSite,separated,regionalBias};
});
