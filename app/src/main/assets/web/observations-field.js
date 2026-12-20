(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ObservationField=api;})(globalThis,function(){
'use strict';
// The terrain and mask share this Web Mercator pixel grid with the Leaflet image overlay.
const grid={width:210,height:182,west:5.77,south:45.65,east:7.08,north:46.44};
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
 temp:{label:'Température',unit:'°C',short:'°',icon:'thermometer',radius:12,vertical:250,stops:[-20,-10,-5,0,5,10,15,20,25,30,38],colors:['#604995','#6276c8','#599fda','#8dd9eb','#7ed5bc','#75c77c','#c3d872','#f0cb66','#f39a51','#e46a4c','#a83956'],ticks:[-20,-10,0,10,20,30,38]},
 rain:{label:'Cumul de précipitations sur 1 h',brief:'Précipitations',unit:'mm',short:'',icon:'drop',radius:18,vertical:0,stops:rainStops,colors:intensityBands.map(b=>b.rain),ticks:rainStops},
 wind:{label:'Vent moyen',unit:'km/h',short:'',icon:'wind',radius:19,vertical:500,stops:[0,5,15,30,45,60,85,120],colors:['#d5e8e2','#acdcd3','#61c5ba','#66ad79','#debe66','#e29148','#c45261','#844c94'],ticks:[0,15,30,45,60,85,120]},
 gust:{label:'Rafales',unit:'km/h',short:'',icon:'wind',radius:19,vertical:500,stops:[0,10,25,45,65,90,120,160],colors:['#d5e8e2','#aadbd5','#63c3b4','#8fba78','#eac466','#e18d50','#b94f73','#72468b'],ticks:[0,25,45,65,90,120,160]},
 humidity:{label:'Humidité',unit:'%',short:'',icon:'drop',radius:22,vertical:750,stops:[0,20,40,60,80,100],colors:['#e4bd7c','#dfcb92','#c1d9af','#8bcab9','#57aaba','#4078a3'],ticks:[0,20,40,60,80,100]},
 pressure:{label:'Pression au niveau de la mer',brief:'Pression',unit:'hPa',short:'',icon:'pressure',radius:16,vertical:0,stops:[970,985,1000,1015,1030,1045],colors:['#8264ae','#7083c0','#73baca','#a6cdb0','#e2ce81','#d69060'],ticks:[970,985,1000,1015,1030,1045]},
 snow:{label:'Neige au sol',unit:'cm',short:'',icon:'mountain',radius:10,vertical:150,stops:[0,1,5,10,25,50,100,150,200,250,300],colors:['#f2f5f1','#d7f6fa','#a4e3ef','#69cadd','#379bc9','#286cba','#6556af','#894b91','#a03470','#aa2851','#791935'],ticks:[0,10,25,50,100,200,300]}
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
    const dz=vertical&&s.z!==null?Math.max(0,Math.abs(h-s.z)-(metric==='snow'?40:130))/vertical:0;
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
function modelSurface(metric,frame,dem){
 if(!hasModel(metric,frame))return null;
 const data=frame.values[metric],elev=metric==='snow'?frame.snowElevation:frame.elevation;
 const {nx,ny,west,east,south,north}=frame;
 const slopes=new Float32Array(data.length);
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
 // Index supplemental valley model cells into the same neighbourhoods as the main grid.
 const valleyBins=new Map();
 if(metric==='snow')for(const entry of frame.snowValleys||[]){
  if(!Array.isArray(entry)||entry.length!==4||!entry.every(Number.isFinite))continue;
  const [lat,lon,z,cm]=entry;
  const x=Math.floor((lon-west)*(nx-1)/(east-west)),y=Math.floor((lat-south)*(ny-1)/(north-south));
  const key=y*nx+x;
  if(!valleyBins.has(key))valleyBins.set(key,[]);
  valleyBins.get(key).push({lat,lon,z,cm});
 }
 function at(lon,lat,height){
  const gx=(lon-west)*(nx-1)/(east-west),gy=(lat-south)*(ny-1)/(north-south);
  if(gx<0||gy<0||gx>nx-1||gy>ny-1)return NaN;
  const x=Math.min(nx-2,Math.floor(gx)),y=Math.min(ny-2,Math.floor(gy)),dx=gx-x,dy=gy-y;
  let sum=0,total=0;
  if(metric==='snow'){
   // Estimate snow presence first. Averaging depth across dry ground and snowy
   // ridges leaves an artificial dusting even when every valley cell is bare.
   let dryWeight=0,wetWeight=0;
   function sample(ylat,xlon,z,cm){
    if(!Number.isFinite(z)||!Number.isFinite(cm)||cm<0)return;
    const distance2=((lat-ylat)*111.2)**2+((lon-xlon)*77.25)**2;
    const heightDiff=Math.abs(height-z);
    const w=1/((2+distance2)*(1+(heightDiff/110)**2)**2);
    if(cm<1)dryWeight+=w;else{wetWeight+=w;sum+=cm*w;}
   }
   for(let sy=Math.max(0,y-1);sy<=Math.min(ny-1,y+2);sy++)for(let sx=Math.max(0,x-1);sx<=Math.min(nx-1,x+2);sx++){
    const k=sy*nx+sx;
    sample(south+sy*(north-south)/(ny-1),west+sx*(east-west)/(nx-1),elev[k],data[k]);
    for(const v of valleyBins.get(k)||[])sample(v.lat,v.lon,v.z,v.cm);
   }
   if(!dryWeight&&!wetWeight)return NaN;
   const cover=wetWeight/(wetWeight+dryWeight);
   if(cover<=.50)return 0;
   return sum/wetWeight*Math.min(1,(cover-.50)/.40);

  }
  for(let j=0;j<2;j++)for(let i=0;i<2;i++){
   const k=(y+j)*nx+x+i,w=(i?dx:1-dx)*(j?dy:1-dy);
   if(!Number.isFinite(data[k])||w<=0)continue;
   const adjust=metric==='temp'&&Number.isFinite(height)&&Number.isFinite(elev[k])?Math.max(-10,Math.min(10,(height-elev[k])*slopes[k])):0;
   sum+=w*(data[k]+adjust);total+=w;
  }
  return total?sum/total:NaN;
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
 const age=(now-time)/60000,limit=local?30:60;
 if(!Number.isFinite(age)||age< -1||age>=limit)return null;
 const freshness=Math.min(1,(limit-age)/(limit*2/3));
 const x=Math.floor((lon-grid.west)*grid.width/(grid.east-grid.west));
 const y=Math.floor((merc(lat)-northY)*grid.height/(southY-northY));
 if(!Number.isFinite(y))return null;
 return {site,x,y,z:alt,temp,radius:local?4:metrics.temp.radius,vertical:local?100:metrics.temp.vertical,
  reliability:freshness*(local ? .35 : 1)};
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
    sums[k]+=residual*weight*(model?influence:1);
    weights[k]+=weight;
    support[k]=Math.max(support[k],influence);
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
 for(let k=0;k<values.length;k++){
  if(!(dem[k]&32768))continue;
  if(confidence)confidence[k]=Math.round(206*support[k]);
  const anchor=anchors.get(k);
  if(anchor){values[k]=anchor.values.temp;continue;}
  if(regional.length>=3&&Number.isFinite(values[k])){
   const y=Math.floor(k/grid.width),x=k%grid.width;
   values[k]+=(1-support[k])*regionalBias(regional,rows[y],cols[x],dem[k]&32767,values[k]);
  }
  if(weights[k]>0)values[k]=(model?values[k]:0)+sums[k]/weights[k];
 }
 // Query the actual position, using the same evidence as the raster. The
 // station marker itself keeps its observation, never a displaced altitude.
 function at(lon,lat,h){
  const k=indexAt(lon,lat);
  if(!(dem[k]&32768)||!Number.isFinite(h))return NaN;
  const x=k%grid.width,y=Math.floor(k/grid.width);
  const base=model?model.at(lon,lat,h):0;
  let sum=0,total=0,best=0;
  for(const {s,residual} of eligible){
   const dz=Math.abs(h-s.z),d2=((lat-s.site.lat)*111.2)**2+((lon-s.site.lon)*77.25)**2;
   const norm=d2/(s.radius**2)+(dz/s.vertical)**2;
   if(norm>=1||separated(dem,s,x,y,h))continue;
   const influence=s.reliability*(1-norm)**2;
   if(influence<.01)continue;
   const weight=influence**2/(.5+d2+(dz/60)**2);
   sum+=residual*weight*(model?influence:1);total+=weight;
   best=Math.max(best,influence);
  }
  if(!model&&!total)return NaN;
  return base+(total?sum/total:0)+(1-best)*regionalBias(regional,lat,lon,h,base);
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
function analyze(metric,dem,stations,frame,accumulation,now=Date.now()){
 const model=modelSurface(metric,frame,dem),radar=metric==='rain'?accumulation:null;
 if(metric==='temp')return temperatureField(dem,stations,model,now);
 if(!model&&!radar){
  const field=interpolate(metric,stations,dem);
  return {...field,at:metric==='snow'?(lon,lat,h)=>field.at(lon,lat,h)?.value??NaN:null,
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
  let dt=Math.abs(s.time-(radarHere?radar.time:frame.time))/60000;
  if(metric==='snow'&&s.bulletinDay){
   const days=bulletinAge(s.bulletinDay,frame.time);
   if(days<0||days>1)continue;
   dt=days*1440;
  }
  const window=metric==='snow'?2160:radarHere?20:metric==='rain'?40:90;
  if(!Number.isFinite(dt)||dt>window)continue;
  const z=Number.isFinite(s.alt)?s.alt:dem[k]&32767;
  const reference=radarHere?radar.values[k]:model?.at(s.lon,s.lat,z);
  if(!Number.isFinite(reference))continue;
  const value=metric==='snow'?s.values.snow:(s.values[metric]-reference)*(1-.35*dt/window);
  // An old snow report must not erase a fresh fall or keep a thawed slope white.
  const freshness=metric==='snow'?1-dt/window:1;
  if(freshness>0)residuals.push({...s,freshness,values:{[metric]:value}});
 }
 const corrections=residuals.length?interpolate(metric,residuals,dem,radar?9:undefined):null;
 if(corrections){
  for(let i=0;i<base.length;i++)if(Number.isFinite(base[i])&&Number.isFinite(corrections.values[i])){
   const influence=corrections.confidence[i]/206;
   let v=metric==='snow'?base[i]*(1-influence)+corrections.values[i]*influence:base[i]+corrections.values[i]*influence;
   if(['snow','rain','wind','gust','humidity'].includes(metric))v=Math.max(0,v);
   base[i]=metric==='humidity'?Math.min(100,v):v;
  }
 }
 function snowAt(lon,lat,height){
  if(!(dem[indexAt(lon,lat)]&32768)||!Number.isFinite(height))return NaN;
  const estimate=model.at(lon,lat,height),report=corrections?.at(lon,lat,height);
  if(!report)return estimate;
  return Number.isFinite(estimate)?estimate*(1-report.weight)+report.value*report.weight:report.value;
 }
 return {values:base,confidence:null,used:residuals.length,resorts:residuals.filter(s=>s.bulletinDay).length,
  model:!!model,radar:!!radar,at:metric==='snow'&&model?snowAt:null};
}
function sampleRain(frame,read,dem){
 const values=new Float32Array(dem.length).fill(NaN);
 for(let y=0;y<grid.height;y++)for(let x=0;x<grid.width;x++){
  const i=y*grid.width+x;if(!(dem[i]&32768))continue;
  const mm=read(frame,cols[x],rows[y]);if(Number.isFinite(mm)&&mm>=0)values[i]=mm;
 }
 return values;
}
return {grid,metrics,cols,rows,indexAt,rgb,terrain,interpolate,sampleRain,analyze,hasModel,bulletinAge,parisDay,tempUse,nearbyTemperature,temperatureSite,separated,regionalBias};
});
