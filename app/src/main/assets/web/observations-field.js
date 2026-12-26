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
 snow:{label:'Neige au sol',unit:'cm',short:'',icon:'mountain',radius:10,vertical:150,stops:[0,1,5,10,25,50,100,150,200,250,300],colors:['#f2f5f1','#d7f6fa','#a4e3ef','#69cadd','#379bc9','#286cba','#634dc0','#9b388e','#b51a58','#620e33','#000000'],ticks:[0,10,25,50,100,200,300]}
};
Object.assign(metrics,{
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
function snowAlpha(cm){
 if(!Number.isFinite(cm)||cm<.5)return 0;
 return 225+Math.round(30*Math.max(0,Math.min(1,(cm-250)/50)));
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
function modelSurface(metric,frame,dem){
 if(!hasModel(metric,frame))return null;
 const data=frame.values[metric],elev=frame.elevation;
 const {nx,ny,west,east,south,north}=frame;
 const slopes=new Float32Array(data.length);
 const air=metric==='temp'&&mountainAir(frame.airPoints,dem);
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
  return metric==='temp'?freeAir(frame.levels,dem,surface,lon,lat,height):surface;
 }
 const values=new Float32Array(dem.length).fill(NaN);
 for(let y=0;y<grid.height;y++)for(let x=0;x<grid.width;x++){
  const k=y*grid.width+x;if(dem[k]&32768)values[k]=at(cols[x],rows[y],dem[k]&32767);
 }
 return {values,at};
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
function temperatureField(dem,stations,model,now){
 const values=model?model.values.slice():new Float32Array(dem.length).fill(NaN);
 const confidence=model?null:new Uint8Array(dem.length);
 const sums=new Float64Array(dem.length),weights=new Float64Array(dem.length);
 const support=new Float32Array(dem.length),anchors=new Map();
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
  // The raster pixels are about 480 m wide. Only visit a site's surroundings.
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
function snowProfiles(frame){
 const {nx,ny,west,east,south,north}=frame;
 const dx=(east-west)/(nx-1),dy=(north-south)/(ny-1),sites=[];
 function add(lat,lon,z,cm){
  if([lat,lon,z,cm].every(Number.isFinite)&&z>=0&&z<=5000&&cm>=0&&cm<=1000)sites.push({lat,lon,z:z/step,cm});
 }
 frame.values.snow.forEach((v,i)=>add(south+Math.floor(i/nx)*dy,west+i%nx*dx,frame.snowElevation[i],v));
 const partial=sites.length<nx*ny;
 for(const p of frame.snowValleys||[])if(Array.isArray(p)&&p.length===4)add(...p);
 const range=Math.max(30,Math.hypot(dx*77.25,dy*111.2)),r=Math.exp(-step/100);
 const table=new Float32Array(sx*sy*nz).fill(NaN);
 const total=new Float64Array(nz),wet=new Float64Array(nz),sum=new Float64Array(nz);
 // Two sweeps give sum(weight * exp(-|dz| / 100)) at every level.
 function smooth(a){
  for(let i=1;i<nz;i++)a[i]+=r*a[i-1];
  a[nz-1]/=1-r*r;
  for(let i=nz-2;i>=0;i--)a[i]+=r*a[i+1];
 }
 for(let y=0;y<sy;y++)for(let x=0;x<sx;x++){
  const lat=grid.south+y*(grid.north-grid.south)/(sy-1),lon=grid.west+x*(grid.east-grid.west)/(sx-1);
  total.fill(0);wet.fill(0);sum.fill(0);
  let count=0,minZ=Infinity,maxZ=-Infinity,nearest=Infinity;
  for(const p of sites){
   const d2=((lat-p.lat)*111.2)**2+((lon-p.lon)*77.25)**2;
   if(d2>=range*range)continue;
   if(partial){
    count++;nearest=Math.min(nearest,d2);
    minZ=Math.min(minZ,p.z);maxZ=Math.max(maxZ,p.z);
   }
   const w=(1-d2/(range*range))**2/Math.sqrt(2+d2),i=Math.min(nz-2,Math.floor(p.z)),b=w*(p.z-i),a=w-b;
   total[i]+=a;total[i+1]+=b;
   if(p.cm<.5)continue;
   wet[i]+=a;wet[i+1]+=b;sum[i]+=a*p.cm;sum[i+1]+=b*p.cm;
  }
  // With missing model cells, normalization alone would spread a lone
  // summit depth over a whole valley. Require nearby support for isolated
  // samples and limit vertical extrapolation to four decay lengths.
  if(partial&&count<3&&nearest>dx*dx*77.25**2+dy*dy*111.2**2)continue;
  smooth(total);smooth(wet);smooth(sum);
  for(let j=0;j<nz;j++){
   if(!total[j]||(partial&&(j<minZ-400/step||count<3&&j>maxZ+400/step)))continue;
   // Do not turn unanimous dry valley cells into a trace of summit snow.
   const fraction=wet[j]/total[j];
   table[(y*sx+x)*nz+j]=fraction<=.30?0:sum[j]/wet[j]*Math.min(1,(fraction-.30)/.69);
  }
  if(region){
   const start=(y*sx+x)*nz,profile=table.subarray(start,start+nz);
   const mass=total.map(v=>.001+v);
   increasing(profile,mass);
   // Smooth the model snow line before applying the measured constraints.
   for(let pass=0;pass<6;pass++){
    const p=profile.slice();
    for(let j=1;j<nz-1;j++)if(Number.isFinite(p[j-1]+p[j+1]))profile[j]=(p[j-1]+2*p[j]+p[j+1])/4;
   }
  }
 }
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
 return {reach,distance(dx,dy,d2){
  const x=n+dx/step,y=n+dy/step,i=Math.floor(x),j=Math.floor(y),k=j*width+i,u=x-i,v=y-j;
  const path=(cost[k]*(1-u)+cost[k+1]*u)*(1-v)+(cost[k+width]*(1-u)+cost[k+width+1]*u)*v;
  if(d2>=(halfDiagonal+step)**2)return path;
  const d=Math.sqrt(d2);
  const t=Math.max(0,(d-halfDiagonal)/step);
  return d+(path-d)*t*t*(3-2*t);
 }};
}
const clamp=x=>Math.max(0,Math.min(1,x));
 // A piste report may include artificial snow. Use independent evidence
 // for the natural cover and never extend a piste depth freely downhill.

function bareGround(stations,validTime){
 const gauges=stations.filter(s=>!s.bulletinDay&&!s.approxLevel&&validTime-s.time<12*3600000);
 return function dryEvidence(lon,lat,z){
  let dry=0,wet=0;
  for(const s of gauges){
   const d2=((lon-s.lon)*77.25)**2+((lat-s.lat)*111.2)**2;
   if(d2>=900)continue;
   const near=clamp((900-d2)/675)*clamp((12-(validTime-s.time)/3600000)/6);
   if(s.values.snow===0)dry=Math.max(dry,near*clamp((s.alt+250-z)/200));
   else wet=Math.max(wet,near*clamp((z-s.alt+150)/150));
  }
  return dry*(1-wet);
 };
}
// A geolocated valley report is useful locally even when a more distant
// pass is dry. Prefer instruments at comparable heights in the same area.
function valleyTrust(site,stations,now){
 let trust=1;
 for(const g of stations){
  if(g.bulletinDay||g.approxLevel||g.values.snow!==0||now-g.time>=12*3600000)continue;
  const km=Math.hypot((site.lon-g.lon)*77.25,(site.lat-g.lat)*111.2);
  const conflict=clamp((2-km)/1.5)*clamp((150-Math.abs(site.alt-g.alt))/100)*
   clamp((12-(now-g.time)/3600000)/6);
  trust=Math.min(trust,1-conflict);
 }
 return trust;
}
function snowField(dem,records,frame,now,outline,sample){
 const inside=snowBoundary(dem,outline),base=hasModel('snow',frame)?snowProfiles(frame):null;
 // Always use the same bundled terrain level, regardless of zoom or network.
 const elevation=(lon,lat)=>sample?.(lat,lon,9)?.z??snowTerrain(dem,lon,lat);
 const stations=[],bins=Array.from({length:sx*sy},()=>[]),time=base?frame.time:now;
 const values=new Float32Array(dem.length).fill(NaN),confidence=base?null:new Uint8Array(dem.length);
 const seen=new Set(),domains=new Map(),resortSites=[];
 for(const s of records){
  const {lon,lat,alt,bulletinDay}=s,cm=s.values?.snow;
  if(![lon,lat,alt,cm].every(Number.isFinite)||cm<0||cm>1000||alt<0||alt>5000||!inside(lon,lat))continue;
  const age=bulletinDay?bulletinAge(bulletinDay,time)*24:Number.isFinite(s.time)?(time-s.time)/3600000:NaN;
  if(!Number.isFinite(age)||age< -1||age>=36)continue;
  const key=s.id||[lon,lat,alt].join('/');
  if(seen.has(key))continue;
  seen.add(key);
  const reference=base?.(lon,lat,alt),radius=!Number.isFinite(reference)?1.8:bulletinDay?2:3;
  const profile=Number.isFinite(reference)?upperProfile(base,lon,lat,alt,cm,reference):null;
  const paths=Number.isFinite(reference)?valleyPaths(elevation,lon,lat,alt,radius,!!sample,profile):null;
  const reach=paths?paths.reach:radius;
  const site={lon,lat,alt,cm,reference,radius,paths,reach,profile:paths&&profile,freshness:1-Math.max(0,age)/36};
  if(bulletinDay&&cm>0){
   site.valley=alt<=1000&&!s.approxLevel;
   resortSites.push(site);
  }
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
 const dry=bareGround(stations,Math.max(time,now));
 for(const s of resortSites){
  s.resort=true;
  s.freshness*=s.valley?valleyTrust(s,stations,Math.max(time,now)):1-dry(s.lon,s.lat,s.alt)*(Number.isFinite(s.reference)?1-clamp(s.reference/12):1);
 }
 // Use a second level of the same day's bulletin only when the two
 // locations are connected through the valley and its adjoining slope.
 // A remote summit or a station behind a ridge cannot anchor this rise.
 for(const group of domains.values())for(const s of group){
  if(!s.profile||s.cm<=s.reference)continue;
  for(const p of group){
   const dz=p.alt-s.alt,dx=(p.lon-s.lon)*77.25,dy=(p.lat-s.lat)*111.2,d2=dx*dx+dy*dy;
   if(dz<150||dz>600||p.cm<=s.cm||d2<.25||d2>(s.reach/2)**2)continue;
   if(s.paths.distance(dx,dy,d2)>=s.reach-1e-6)continue;
   if(!s.pair||dz<s.pair.dz||dz===s.pair.dz&&d2<s.pair.d2)
    s.pair={top:p,dx,dy,dz,d2,length:Math.sqrt(d2),rate:(p.cm-s.cm)/dz};
  }
  if(s.pair){
   const top=s.pair.top,prior=top.lower?.pair;
   if(!prior||s.pair.dz<prior.dz||s.pair.dz===prior.dz&&s.pair.d2<prior.d2)top.lower=s;
  }
 }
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
 function at(lon,lat,h){
  if(!Number.isFinite(h)||!inside(lon,lat))return NaN;
  const modeled=base?base(lon,lat,h):NaN,available=Number.isFinite(modeled);
  const near=bins[Math.floor(gy(lat))*sx+Math.floor(gx(lon))];
  let total=0,sum=0,best=0;
  for(let i=0;i<near.length;i++){
   const s=near[i],dz=Math.abs(h-s.alt),dy=(lat-s.lat)*111.2,dx=(lon-s.lon)*77.25,d2=dx*dx+dy*dy;
   const paths=available&&s.paths,limit=s.valley?Math.min(2,s.reach):paths?s.reach:s.radius;
   if(d2>=limit*limit)continue;
   // Avoid an abrupt decrease just above a deep report, or a belt of
   // spurious snow below bare ground. Keep the opposite corrections local.
   const span=!available?95:h>s.alt&&s.cm>s.reference?400:h<s.alt&&s.cm<s.reference?300:220;
   const upper=available&&h>=s.alt&&s.profile;
   // Between two supported levels, interpolate by height rather than
   // fading back to a bare model simply because the valley bends away.
   const pair=paths&&!s.valley&&s.pair;
   let along=0,support=0;
   if(pair&&h>s.alt-100){
    const projection=(dx*pair.dx+dy*pair.dy)/pair.length;
    along=Math.max(0,projection)/Math.max(.5,Math.sqrt(d2));
    along*=Math.min(1,1+(h-s.alt)/100);
    support=along*Math.max(0,Math.min(pair.length,projection));
   }
   const rise=upper&&(along?upper.dz+(pair.dz-upper.dz)*along:upper.dz);
   const dv=upper?Math.max(0,dz-rise)/100:Math.max(0,dz-30)/span;
   if(dv>=1)continue;
   const distance=paths?paths.distance(dx,dy,d2):Math.sqrt(d2);
   if(distance>=limit-1e-6)continue; // Float32 sentinel for an unreachable cell
   const dr=Math.max(0,distance-.5-support)/(limit-.5-support);
   const norm=dv*dv+dr*dr;
   if(norm>=1)continue;
   const influence=s.freshness*(1-norm)**2*(dr&&!paths?1-Math.min(1,dr*4)*barrier(lon,lat,h,s):1);
   if(influence<=0)continue;
   // Inverse distance pins a fresh reading at its own coordinates, even
   // beside another gauge. Keep the 100 m smoothing for older readings.
   const offset=s.freshness===1?0:.01,dist=d2+(dz/70)**2;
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
      const path=low.paths.distance(x,y,r2);
      const link=Math.max(0,Math.min(1,(low.reach-path)/(low.reach/2),1+(h-low.alt)/100));
      const interpolated=low.cm+Math.max(0,h-low.alt)*low.pair.rate;
      estimate+=(interpolated-estimate)*link;
     }
    }
   }
   if(s.resort&&!s.lower&&h<s.alt){
    // Within a few metres, allow for the elevation error of the terrain grid.
    const t=clamp(1+(h-s.alt)/100);
    estimate*=t*t*(3-2*t);
   }
   sum+=Math.max(0,estimate)*w;total+=w;best=Math.max(best,influence);
  }
  if(!total)return modeled;
  return available?modeled*(1-best)+sum/total*best:best>=.12?sum/total:NaN;
 }
 for(let y=0;y<grid.height;y++)for(let x=0;x<grid.width;x++){
  const k=y*grid.width+x;
  values[k]=at(cols[x],rows[y],dem[k]&32767);
  if(confidence&&Number.isFinite(values[k]))confidence[k]=206;
 }
 return {values,confidence,at,inside,used:stations.length,stations,resorts:stations.filter(s=>s.bulletinDay).length,model:!!base,radar:false};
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
function sampleRain(frame,read,dem){
 const values=new Float32Array(dem.length).fill(NaN);
 for(let y=0;y<grid.height;y++)for(let x=0;x<grid.width;x++){
  const i=y*grid.width+x;if(!(dem[i]&32768))continue;
  const mm=read(frame,cols[x],rows[y]);if(Number.isFinite(mm)&&mm>=0)values[i]=mm;
 }
 return values;
}
// Weighted isotonic regression. Only unsupported reversals are pooled.
// Explicit measurements are retained separately, including true decreases.
function increasing(a,w){
 const end=new Uint8Array(a.length),mass=new Float64Array(a.length);
 let n=0;
 for(let j=0;j<a.length;j++){
  if(!Number.isFinite(a[j])){n=0;continue;}
  let left=j,value=a[j],weight=w[j];
  while(n&&a[end[n-1]]>value){
   left=end[--n];
   value=(a[left]*mass[n]+value*weight)/(mass[n]+weight);
   weight+=mass[n];
  }
  end[n]=left;mass[n++]=weight;
  for(let i=left;i<=j;i++)a[i]=value;
 }
}
// Interpolate vertical profiles, not the snow depths of adjacent pixels.
// The terrain between a gauge and the target determines its sector. Build
// only the visible columns, reusing them across pans, zoom and point reads.
function sectorSnow(dem,records,frame,now,sample){
 const inside=snowBoundary(dem),base=snowProfiles(frame),{width:w,height:h}=grid;
 const bins=new Array(w*h),cache=new Array(w*h),stations=[],seen=new Set();
 const height=(x,y)=>sample?.(y,x,9)?.z??snowTerrain(dem,x,y);
 const validTime=Math.max(frame.time,now),resorts=[];
 for(const s of records){
  const {lon,lat,alt,bulletinDay}=s,cm=s.values?.snow;
  if(![lon,lat,alt,cm].every(Number.isFinite)||!inside(lon,lat)||alt<0||alt>5000||cm<0||cm>1000)continue;
  const age=bulletinDay?24*bulletinAge(bulletinDay,validTime):(validTime-s.time)/3600000;
  if(!Number.isFinite(age)||age< -1||age>=36||(!bulletinDay&&!Number.isFinite(s.time)))continue;
  const id=s.id||[lon,lat,alt].join('/');
  if(seen.has(id))continue;
  seen.add(id);stations.push(s);
  const reach=s.approxLevel?4:12,k=indexAt(lon,lat),x=k%w,y=Math.floor(k/w);
  const pad=Math.ceil(reach/.67)+1;
  const fresh=1-Math.max(0,age)/36;
  const site={lon,lat,alt,cm,reach,resort:!!bulletinDay,weight:fresh*(s.approxLevel ? .12 : bulletinDay?1:1.6),pin:s.approxLevel?0:age<=6?1:fresh};
  if(bulletinDay&&cm>0)resorts.push(site);
  for(let j=Math.max(0,y-pad);j<=Math.min(h-1,y+pad);j++)
   for(let i=Math.max(0,x-pad);i<=Math.min(w-1,x+pad);i++)(bins[j*w+i]??=[]).push(site);
 }
 const dry=bareGround(stations,validTime);
 for(const s of resorts){
  const trust=valleyTrust(s,stations,validTime);
  s.pin*=trust;
  const modeled=base(s.lon,s.lat,s.alt);
  s.transition=90+150*(Number.isFinite(modeled)?clamp((modeled-2)/25):0);
  // Retain the local anchor but keep low piste reports out of the
  // broad interpolation until the terrain rises above valley levels.
  s.weight*=trust*clamp((s.alt-1000)/200);
 }
 const n=101,weights=new Float64Array(n),sum=new Float64Array(n);
 // A broad, height-matched background fills gaps between measured sectors.
 // One isolated point never defines the regional snow line. Require several
 // effective contributors after weighting by distance and altitude.
 const climate=new Array(sx*sy);
 function background(i,j){
  const k=j*sx+i;
  if(climate[k])return climate[k];
  const lon=grid.west+i*(grid.east-grid.west)/(sx-1),lat=grid.south+j*(grid.north-grid.south)/(sy-1);
  const local=[];
  for(const s of stations){
   if(s.approxLevel||s.bulletinDay&&s.alt<=1000)continue;
   const d2=((lon-s.lon)*77.25)**2+((lat-s.lat)*111.2)**2;
   if(d2>=1600)continue;
   const weight=(1-d2/1600)**2/(1+d2/225);
   local.push({alt:s.alt,cm:s.values.snow,weight,resort:!!s.bulletinDay});
  }
  const a=new Float32Array(n);
  for(let l=0;l<n;l++){
   const z=l*step,raw=base(lon,lat,z);
   const prior=raw>0&&raw<12?raw*(1-dry(lon,lat,z)*(1-clamp((raw-3)/9))):raw;
   if(!Number.isFinite(prior)||z<600){a[l]=prior;continue;}
   let sum=0,mass=0,squares=0;
   for(const p of local){
    const dz=z-p.alt;
    if(Math.abs(dz)>850)continue;
    const wt=p.weight/(1+(dz/320)**4)*(p.resort?clamp((prior-3)/25)*.5:1);
    sum+=wt*Math.max(0,p.cm+(p.cm>0||dz<0 ? .09 : 0)*dz);
    mass+=wt;squares+=wt*wt;
   }
   const mix=mass/(mass+.42)*Math.min(1,Math.max(0,mass*mass/(squares||1)-1)/3)*Math.max(0,Math.min(1,(z-850)/500));
   a[l]=mass?prior*(1-mix)+sum/mass*mix:prior;
  }
  climate[k]=a;
  return a;
 }
 function column(k){
  if(cache[k])return cache[k];
  const lon=cols[k%w],lat=rows[Math.floor(k/w)],ground=height(lon,lat);
  const a=new Float32Array(n);
  weights.fill(0);sum.fill(0);
  for(const s of bins[k]||[]){
   const dx=s.lon-lon,dy=s.lat-lat,d2=(dx*77.25)**2+(dy*111.2)**2;
   if(d2>=s.reach*s.reach)continue;
   // Screen both an intervening ridge and a plunge into a different valley.
   let obstacle=0;
   const steps=Math.ceil(Math.sqrt(d2)/.4);
   for(let i=1;i<steps;i++){
    const t=i/steps,z=height(lon+t*dx,lat+t*dy);
    if(Number.isFinite(z)&&Number.isFinite(ground))
     obstacle=Math.max(obstacle,z-Math.max(s.alt,ground),Math.min(s.alt,ground)-z);
   }
   const barrier=Math.max(0,obstacle-90)/155;
   const influence=s.weight*(1-d2/s.reach**2)**2/(1+d2/14)/(1+barrier**4);
   if(influence<.001)continue;
   const lo=Math.max(0,Math.ceil((s.alt-750)/step)),hi=Math.min(n-1,Math.floor((s.alt+900)/step));
   for(let j=lo;j<=hi;j++){
    const dz=j*step-s.alt,delta=dz/(dz<0?750:900);
    let wt=influence*(1-delta*delta)**2/(1+(dz/155)**2);
    // Downhill transfer needs independent support at the target level.
    // Reduce the weight, never replace the local snowpack with zero.
    if(s.resort&&dz<0){
     const depth=base(lon,lat,j*step);
     if(Number.isFinite(depth))wt*=clamp((depth-2)/18);
    }
    // Project only a modest rise between levels. A bare station alone
    // cannot create snow higher up. Downhill the estimate can reach zero.
    const expected=Math.max(0,s.cm+(dz<0 ? .105 : s.cm>0 ? .065 : 0)*dz);
    weights[j]+=wt;sum[j]+=expected*wt;
   }
  }
  const x=gx(lon),y=gy(lat),i=Math.min(sx-2,Math.floor(x)),row=Math.min(sy-2,Math.floor(y)),u=x-i,v=y-row;
  const nw=background(i,row),ne=background(i+1,row),sw=background(i,row+1),se=background(i+1,row+1);
  for(let j=0;j<n;j++){
   const prior=(nw[j]*(1-u)+ne[j]*u)*(1-v)+(sw[j]*(1-u)+se[j]*u)*v,wt=weights[j];
   if(!Number.isFinite(prior)&&wt<.08){a[j]=NaN;continue;}
   const modelWeight=Number.isFinite(prior) ? .32 : 0;
   weights[j]+=modelWeight;
   a[j]=(sum[j]+(modelWeight?prior*modelWeight:0))/weights[j];
   // A long stack of unobserved, dry model levels must not outweigh
   // a measured snowpack lower on the same connected slope.
   weights[j]=wt+.008;
  }
  increasing(a,weights);
  cache[k]=a;
  return a;
 }
 function at(lon,lat,z){
  if(!Number.isFinite(z)||!inside(lon,lat))return NaN;
  const x=(lon-grid.west)*w/(grid.east-grid.west)-.5,y=(merc(lat)-northY)*h/(southY-northY)-.5;
  const i=Math.floor(x),j=Math.floor(y),k=j*w+i,u=x-i,v=y-j;
  if(i<0||j<0||i>=w-1||j>=h-1)return NaN;
  const level=Math.min(n-1,Math.max(0,z/step)),l=Math.min(n-2,Math.floor(level)),t=level-l;
  const read=q=>{const a=column(q);return a[l]*(1-t)+a[l+1]*t;};
  const cm=(read(k)*(1-u)+read(k+1)*u)*(1-v)+(read(k+w)*(1-u)+read(k+w+1)*u)*v;

  // Each anchor defines a monotone curve through the reading. Its weight
  // depends on horizontal distance only, so climbing never makes a lower
  // observation disappear. A second, measured level can still contradict it.
  let total=0,sum=0,best=0;
  for(const s of bins[indexAt(lon,lat)]||[]){
   if(!s.pin)continue;
   const d2=((s.lon-lon)*77.25)**2+((s.lat-lat)*111.2)**2;
   if(d2>=4)continue;
   const dz=z-s.alt;
   if(!Number.isFinite(cm)){if(d2<.01&&Math.abs(dz)<30)return s.cm;continue;}
   let strength=s.pin*(1-d2/4)**2;
   if(d2>.09){
    const ground=height(lon,lat);
    let excess=0;
    for(let i=1;i<=3;i++){
     const mid=height(lon+(s.lon-lon)*i/4,lat+(s.lat-lat)*i/4);
     if(Number.isFinite(mid)&&Number.isFinite(ground))
      excess=Math.max(excess,mid-Math.max(s.alt,ground),Math.min(s.alt,ground)-mid);
    }
    strength/=1+(Math.max(0,excess-80)/125)**4;
   }
   const rise=s.cm>0 ? .06 : 0;
   const bound=Math.max(0,s.cm+(dz<0 ? .12*dz : rise*Math.min(250,dz)));
   const blend=Math.min(1,Math.abs(dz)/180);
   // Treat the observation as a local anchor, not an upper bound
   // on a lower slope. Smoothly rejoin the column below the stake.
   const t=clamp(-dz/(s.transition||90));
   const target=s.resort&&s.cm>0&&dz<0?bound+(cm-bound)*t*t*(3-2*t):
    dz>=0?Math.max(bound,bound+(cm-bound)*blend):
    Math.min(bound,bound+(cm-bound)*blend);
   const weight=strength/Math.max(1e-8,d2);
   best=Math.max(best,strength);sum+=target*weight;total+=weight;
  }
  return total?cm*(1-best)+best*sum/total:cm;
 }
 // Only the canvas and point queries consume this field. Do not compute
 // all 90,000 grid samples synchronously on the Android UI thread.
 return {at,inside,used:stations.length,stations,resorts:stations.filter(s=>s.bulletinDay).length,model:true,radar:false};
}

// Build one altitude profile on both sides of the border. The inner
// grid and valley samples refine the model without clipping at the 74.
function regionalSnow(bytes,model,records,now,sample,fade){
 const n=grid.width*grid.height,outer=model?.region;
 if(!region||bytes?.byteLength!==4*n||outer?.time!==model?.time||!hasModel('snow',outer))return null;
 const dem=terrain(bytes.slice(0,n*2)),distance=new Int16Array(bytes,n*2),alpha=new Float32Array(n);
 for(let i=0;i<n;i++){
  alpha[i]=fade(distance[i]/10,i);
  if(alpha[i]>0)dem[i]|=32768;
 }
 const snowValleys=[...(model.snowValleys||[])];
 const {nx,ny,west,east,south,north}=model;
 if(hasModel('snow',model))model.values.snow.forEach((v,i)=>snowValleys.push([
  south+Math.floor(i/nx)*(north-south)/(ny-1),west+i%nx*(east-west)/(nx-1),model.snowElevation[i],v]));
 const field=sectorSnow(dem,records,{...outer,snowValleys},now,sample);
 return Object.assign(field,{dem,spatial:{grid,indexAt},fade:(lon,lat)=>alpha[indexAt(lon,lat)]||0});
}
return {regionalSnow,grid,metrics,cols,rows,indexAt,rgb,snowAlpha,terrain,interpolate,sampleRain,analyze,hasModel,bulletinAge,parisDay,tempUse,nearbyTemperature,temperatureSite,separated,regionalBias};
});
