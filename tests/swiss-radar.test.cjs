const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const web=path.join(__dirname,'../app/src/main/assets/web');
const R=require(path.join(web,'swiss-radar.js'));
const hdf5=Function(fs.readFileSync(path.join(web,'vendor/hdf5.js'),'utf8')+';return hdf5;')();
const proj4=require(path.join(web,'vendor/proj4.js'));
const bytes=fs.readFileSync(path.join(__dirname,'fixtures/rzc263290735vl.001.h5'));
const frame=R.decode(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),hdf5,proj4);
test('RZC timestamp is UTC, including leap years and year boundaries',()=>{
 assert.equal(R.timestamp('rzc263290735vl.001.h5'),Date.UTC(2026,10,25,7,35)/1000);
 assert.equal(R.timestamp('rzc243660005vl.001.h5'),Date.UTC(2024,11,31,0,5)/1000);
 assert.equal(R.timestamp('rzc253660005vl.001.h5'),null);
 assert.equal(R.timestamp('rzc263292500vl.001.h5'),null);
 assert.equal(R.timestamp('tzc263290735vl.001.h5'),null);
});
test('STAC selection keeps only official RZC, spans midnight and excludes future files',()=>{
 const assets={};for(const name of ['rzc263282355vl.001.h5','rzc263290000vl.001.h5','rzc263290005vl.001.h5','rzc263290200vl.001.h5','tzc263290005vl.001.h5'])assets[name]={href:'https://data.geo.admin.ch/ch.meteoschweiz.ogd-radar-precip/day/'+name};
 assets['rzc263290010vl.001.h5']={href:'https://example.com/other.h5'};
 const selected=R.framesFromItems([{assets}],Date.UTC(2026,10,25,0,12)/1000);
 assert.equal(selected.length,3);assert.equal(new Date(selected[0].time*1000).toISOString(),'2026-11-24T23:55:00.000Z');
});
test('HDF5 decoding agrees with independent h5py reference values and missing-data count',()=>{
 assert.equal(frame.values.length,454400);assert.equal(frame.values.filter(Number.isFinite).length,352861);
 for(const [row,col,value] of [[370,254,.28],[380,254,.24],[344,192,.02],[400,260,.44],[200,300,.39]])assert.ok(Math.abs(frame.values[row*710+col]-value)<1e-6);
 assert.ok(Number.isNaN(frame.values[0]));assert.equal(frame.x0,2255000);assert.equal(frame.y0,1480000);
});
test('Swiss grid registration uses north-to-south rows and 1 km cells',()=>{
 assert.equal(R.cell(frame,6.268,46.134),370*710+254);
 assert.ok(Math.abs(R.valueAt(frame,6.268,46.134)-.28)<1e-6);
 assert.ok(Number.isNaN(R.valueAt(frame,-2,53)));
 const lonlat=frame.projection.inverse([2255500,1479500]);assert.equal(R.cell(frame,...lonlat),0);
 const last=frame.projection.inverse([2964500,840500]);assert.equal(R.cell(frame,...last),454399);
});
const S=require(path.join(web,'radar-render.js'));
test('Interpolation smooths an observed front and preserves missing cells and dry observations',()=>{
 const data={width:2,values:Uint16Array.from([0,100,0,100])};
 for(const [x,expected] of [[0,0],[.25,25],[.5,50],[.75,75],[1,100]])assert.equal(S.sampledRate(data,{index:[0],fx:[x],fy:[.5]},0),expected);
 data.values[1]=65535;assert.equal(S.sampledRate(data,{index:[0],fx:[.8],fy:[0]},0),-1);
 assert.equal(S.sampledRate(data,{index:[-1],fx:[0],fy:[0]},0),-1);
});
test('Snowline follows the location and observation time and keeps unavailable data unknown',()=>{
 const row={hourly:{time:[3600,7200],snowfall_height:[950,1250]}};
 assert.equal(S.clockSample(row,5400),1100);assert.ok(Number.isNaN(S.clockSample(row,8000)));
 assert.ok(Number.isNaN(S.clockSample({hourly:{time:[3600,7200],snowfall_height:[null,1250]}},5400)));
 const grid={west:6,south:46,nx:2,ny:2,step:.25};assert.equal(S.modelAt([900,1100,1000,1200],grid,6.125,46.125),1050);
});
test('Projection follows the actual viewport in France, Switzerland and Italy at high zoom',()=>{
 for(const [lon,lat] of [[6.63,45.93],[7.45,46.95],[7.69,45.07]]){
   const z=14,scale=256*2**z,left=(lon+180)/360*scale-143,top=(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*scale-121;
   const v={w:143,h:121,cssW:286,cssH:242,left,top,z},g=S.gridCoordinates(frame,v),i=60*v.w+71;
   const label=frame.projection.forward([lon,lat]),gx=Math.floor(g.index[i]%frame.width)+g.fx[i],gy=Math.floor(g.index[i]/frame.width)+g.fy[i];
   assert.ok(Math.abs(gx-(label[0]-frame.x0)/frame.dx+.5)<.01);assert.ok(Math.abs(gy-(frame.y0-label[1])/frame.dy+.5)<.01);
 }
});

test('A continental viewport keeps model samples over the actual precipitation radar footprint',()=>{
 const area=S.coverageBounds(frame),z=4,scale=256*2**z;
 const v={z,left:(6+180)/360*scale-260,top:(1-Math.asinh(Math.tan(46*Math.PI/180))/Math.PI)/2*scale-220,cssW:520,cssH:440};
 const grid=S.modelGrid(v,area);assert.ok(grid.west<=6&&grid.west+grid.step*(grid.nx-1)>=7);assert.ok(grid.nodes.length<50);
 assert.ok(grid.nodes.every(n=>n.lon>=area.west-grid.step&&n.lon<=area.east+grid.step));assert.ok(Number.isNaN(S.modelAt(grid.nodes.map(()=>1500),grid,-42,46)));
});

const hour=3600000,windowEnd=Date.UTC(2025,0,1,1);
test('Le CPC horaire contrôle les dates ODIM de part et d’autre de minuit UTC',()=>{
 const end=windowEnd-hour;
 const times={prodname:'CHCPC_00060\0',startdate:'20241231\0',starttime:'230000\0',enddate:'20250101\0',endtime:'000000\0'};
 const root={date:'20250101\0',time:'000000\0'};
 const fields={
  'where':{attrs:{xsize:2,ysize:2,xscale:1,yscale:1,projdef:'identity',UL_lon:0,UL_lat:2,LR_lon:2,LR_lat:0}},
  'what':{attrs:root},'dataset1/what':{attrs:times},
  'dataset1/data1/what':{attrs:{quantity:'ACRR',gain:1,offset:0,nodata:NaN,undetect:Infinity}},
  'dataset1/data1/data':{shape:[2,2],value:[NaN,Infinity,0,.25]}
 };
 class File{get(k){return fields[k];}}
 const read=()=>R.decode(null,{File},()=>({forward:x=>x}),'CPC',end);
 assert.deepEqual([...read().values],[NaN,0,0,.25]);
 for(const [attrs,key,bad] of [[times,'startdate','20250101'],[times,'starttime','233000'],[times,'enddate','20241231'],[times,'endtime','000500'],[root,'date','20241231'],[root,'time','010000']]){
  const old=attrs[key];attrs[key]=bad;assert.throws(read,/incohérente/);attrs[key]=old;
 }
});
test('Les échantillons CPC suivent les centres des pixels et ne comblent pas une lacune',()=>{
 const grid={width:2,height:2,x0:0,y0:2,dx:1,dy:1,projection:{forward:p=>p},values:[0,1,2,3]};
 const read=(...points)=>[...R.sampleCPC(grid,points)];
 assert.deepEqual(read([1.5,.5],[1.5,.75],[1,1],[.5,1.5],[1.9,.1],[0,2]),[0,25,150,300,0,65535]);
 grid.values[0]=NaN;
 assert.deepEqual(read([1.1,.9],[1,1],[1.5,1.2],[1.5,1.5],[null,1]),[65535,200,100,100,65535]);
});
function dailyMock(t,change=()=>{}){
 const data=new Map(),catalogs=[],requests=[],cache=new Map();
 let created=0,stopped=0,peak=0;
 const storage={get:k=>cache.get(k),set:(k,v)=>cache.set(k,structuredClone(v))};
 const file=time=>{
  const d=new Date(time),day=1+Math.floor((time-Date.UTC(d.getUTCFullYear(),0,1))/(24*hour));
  const digits=n=>String(n).padStart(2,'0');
  return 'cpc'+digits(d.getUTCFullYear()%100)+String(day).padStart(3,'0')+digits(d.getUTCHours())+digits(d.getUTCMinutes())+'9_00060.001.h5';
 };
 for(let i=-47;i<=1;i++)for(const offset of [0,5*60000]){
  const time=windowEnd+i*hour+offset,id=new Date(time).toISOString().slice(0,10).replaceAll('-','')+'-ch';
  const name=file(time),href='https://data.geo.admin.ch/ch.meteoschweiz.ogd-radar-precip/'+id+'/'+name;
  if(!data.has(id))data.set(id,{id,assets:{}});
  data.get(id).assets[name]={href};
 }
 change(data,file);
 const fetchJSON=async url=>{
  catalogs.push(url);
  return data.get(url.split('/').pop());
 };
 const previous=global.Worker;
 t.after(()=>{if(previous===undefined)delete global.Worker;else global.Worker=previous;});
 global.Worker=class {
  constructor(url){
   assert.equal(url,'observations-rain-worker.js');created++;
   peak=Math.max(peak,created-stopped);
  }
  postMessage({time,points,bytes}){
   assert.equal(new Float64Array(bytes)[0],time);
   const samples=Uint16Array.from(points,([lat])=>lat===50?65535:lat===46?0:100+(time-windowEnd)/hour);
   queueMicrotask(()=>this.onmessage({data:{time,samples:samples.buffer}}));
  }
  terminate(){stopped++;}
 };
 t.mock.method(global,'fetch',async url=>{
  requests.push(url);
  const time=R.timestamp(url.split('/').pop(),'CPC')*1000;
  return new Response(Float64Array.of(time).buffer);
 });
 const points=[[46,6],[45,6],[50,6]];
 const read=(end=windowEnd,coords=points,signal,older=false)=>R.dailyCPC(fetchJSON,signal,end,coords,storage,older);
 return {requests,catalogs,read,points,stats:()=>[created,stopped,peak]};
}
test('Le cumul CPC utilise 24 heures disjointes, réutilise 23 heures en cache et vérifie les coordonnées',async t=>{
 const {requests,catalogs,read,points,stats}=dailyMock(t);
 const first=await read();
 assert.equal(first.time,windowEnd);
 assert.equal(first.count,24);
 assert.equal(first.hours.length,24);
 assert.deepEqual(first.hours[0],[0,.77,null]);
 assert.deepEqual(first.hours[23],[0,1,null]);
 assert.equal(requests.length,24);
 assert.equal(catalogs.length,2);
 assert.deepEqual(stats(),[3,3,3]);
 assert.deepEqual(await read(),first);
 assert.equal(catalogs.length,2);
 assert.equal(requests.length,24);
 const next=await read(windowEnd+hour);
 assert.deepEqual(next.hours.slice(0,23),first.hours.slice(1));
 assert.deepEqual(next.hours[23],[0,1.01,null]);
 assert.equal(requests.length,25);
 assert.equal(catalogs.length,3);
 const reordered=await read(windowEnd+hour,points.slice().reverse());
 assert.equal(requests.length,49);
 assert.deepEqual(reordered.hours[23],[null,1.01,0]);
 assert.deepEqual(stats(),[7,7,3]);
 await assert.rejects(read(windowEnd+1));
 await assert.rejects(read(Math.ceil(Date.now()/hour)*hour+hour));
});
test('Le radar des 24 h précédentes ne remplace pas les échantillons des dernières 24 h',async t=>{
 const {requests,read,points}=dailyMock(t);
 const recent=await read();
 const earlier=()=>read(windowEnd-24*hour,points.slice(0,2),undefined,true);
 const previous=await earlier();
 assert.equal(previous.count,24);
 assert.deepEqual(previous.hours[23],[0,.76]);
 assert.deepEqual(recent.hours[0],[0,.77,null]);
 assert.deepEqual(await read(),recent);
 assert.deepEqual(await earlier(),previous);
 assert.equal(requests.length,48);
});
test('Le CPC ignore les liens externes, les noms incohérents et les heures manquantes',async t=>{
 const {requests,read}=dailyMock(t,(items,file)=>{
  const {assets}=items.get('20250101-ch'),a=file(windowEnd),b=file(windowEnd-hour);
  assets[a].href=assets[b].href;
  assets[b].href=assets[b].href.replace('data.geo.admin.ch','example.org');
  delete items.get('20241231-ch').assets[file(windowEnd-2*hour)];
 });
 const current=await read();
 assert.equal(current.count,21);
 assert.deepEqual(current.hours.slice(-3),[null,null,null]);
 assert.equal(requests.length,21);
 assert.ok(requests.every(url=>url.startsWith('https://data.geo.admin.ch/')));
});
test('Une annulation de la collecte CPC interrompt les décodages et libère les workers',async t=>{
 const {read,points,stats}=dailyMock(t);
 const ctl=new AbortController();
 t.mock.method(global.Worker.prototype,'postMessage',()=>ctl.abort());
 await assert.rejects(read(windowEnd,points,ctl.signal),{name:'AbortError'});
 const [created,stopped]=stats();
 assert.equal(created,3);assert.equal(stopped,created);
 await assert.rejects(read(windowEnd,points,ctl.signal),{name:'AbortError'});
});
