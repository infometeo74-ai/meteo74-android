const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('fs'),path=require('path'),vm=require('vm');
const web=path.resolve(__dirname,'../app/src/main/assets/web');
const F=require(path.join(web,'observations-field.js')),T=require(path.join(web,'forecast-temperature.js')),R=F.regional();
const bytes=new Uint8Array(fs.readFileSync(path.join(web,'assets/forecast/altitudes.bin'))).buffer;
const heights=F.terrain(new Uint8Array(fs.readFileSync(path.join(web,'assets/observations-terrain.bin'))).buffer);
test('Les deux fonds partagent le même relief et le fondu suit le contour du 74',()=>{
 const sites=['towns','thermal-points','region'].flatMap(n=>require(path.join(web,'assets/forecast',n+'.json')));
 const plan=T.prepare(bytes,sites),result=T.surface(plan,sites.map(()=>2),false);
 assert.equal(plan.dem.length,R.grid.width*R.grid.height);
 assert.equal(bytes.byteLength,plan.dem.length*4);
 const distance=new Int16Array(bytes,plan.dem.length*2);
 let full=0,fade=0;
 for(let i=0;i<distance.length;i++){
  if(distance[i]>=600)assert.equal(result.alpha[i],0);
  if(distance[i]>0&&distance[i]<450&&result.alpha[i]>150)full++;
  if(distance[i]>500&&distance[i]<600&&result.alpha[i]>0&&result.alpha[i]<220)fade++;
  if(i<T.width||i>=distance.length-T.width||i%T.width===0||i%T.width===T.width-1)assert.equal(result.alpha[i],0);
 }
 assert.ok(full>38000&&fade>4000);
 assert.equal(T.fade(50,150),1);assert.equal(T.fade(55,150),.5);assert.equal(T.fade(60,150),0);
});
test('Sept couches sur une grille unique, du centre aux limites du fondu',()=>{
 let result;
 const ctx=vm.createContext({Math,Number,Array,Float32Array,Float64Array,Uint16Array,Uint8ClampedArray,Int16Array,
  onmessage:null,postMessage:r=>result=r,importScripts:(...scripts)=>scripts.forEach(load)});
 function load(name){vm.runInContext(fs.readFileSync(path.join(web,name),'utf8'),ctx);}
 load('observations-region-worker.js');
 const model={...R.grid,nx:2,ny:2,elevation:Array(4).fill(550),snowElevation:Array(4).fill(550),values:{}};
 const central=new Float32Array(heights.length).fill(2);
 for(const metric of ['temp','snow','pressure','rain','wind','gust','humidity']){
  model.values[metric]=[2,2,2,2];
  ctx.onmessage({data:{metric,bytes,model,records:[],now:Date.now(),central,heights}});
  for(const [lon,lat] of [[6.14,46.2],[6.63,46.52],[5.92,45.57],[7.3,45.74]]){
   const k=R.indexAt(lon,lat);
   assert.ok(Number.isFinite(result.values[k])&&result.pixels[k*4+3]>0,metric+' '+lon);
  }
  assert.ok(Number.isFinite(result.values[R.indexAt(6.12,45.9)]));
  assert.equal(result.pixels[3],0);
 }
});
test('Les niveaux de pression aident sur un sommet exposé, sans extrapolation hors profil',()=>{
 const dem=new Uint16Array(heights.length).fill(32768+500),k=90*F.grid.width+100;
 dem[k]=32768+3000;
 const model={...F.grid,nx:2,ny:2,elevation:Array(4).fill(3000),values:{temp:[-6,-6,-6,-6]}};
 const run=levels=>F.analyze('temp',dem,[],{...model,levels},null,Date.now()).values[k];
 assert.equal(run([]),-6);
 assert.equal(run([[46,6.4,[3100,3],[4100,-3]]]),-6);
 assert.ok(run([[F.rows[90],F.cols[100],[2500,3],[3500,1]]])>-2);
});
test('Neige continue entre la Gittaz et le Bonhomme, à altitude identique',()=>{
 const time=Date.UTC(2026,11,26,7);
 const grid={time,nx:12,ny:12,snowElevation:Array(144).fill(2300),values:{snow:Array(144).fill(82)}};
 const model={...grid,...F.grid,region:{...grid,...R.grid}};
 const field=R.regionalSnow(bytes,model,[],time,null,T.fade);
 const distance=new Int16Array(bytes,bytes.byteLength/2);
 assert.ok(distance[R.indexAt(6.706,45.71)]>0&&distance[R.indexAt(6.706,45.74)]<0);
 for(let i=0;i<=300;i++){
  const lat=45.71+i/10000;
  assert.equal(field.fade(6.706,lat),1);
  assert.equal(Math.round(field.at(6.706,lat,2300)),82);
 }
 assert.equal(field.fade(5,45.12),0);
 model.region.time-=3600000;
 assert.equal(R.regionalSnow(bytes,model,[],time,null,T.fade),null);
});
test('Les jauges horaires de Savoie et de l’Ain conservent le zéro, la qualité et le bon département',async()=>{
 const {nearbySnow}=await import('../supabase/functions/meteo74-observations/normalize.mjs');
 const area=require('../supabase/functions/meteo74-observations/territory.json');
 const o={LAT:45.62,LON:6.77,ALTI:865,NUM_POSTE:73054001,NOM_USUEL:'BOURG ST MAURICE',NEIGETOT:0,AAAAMMJJHH:2026122605};
 const rows=nearbySnow([o,{...o,QNEIGETOT:3,NEIGETOT:80,AAAAMMJJHH:2026122606},{...o,NUM_POSTE:73054002,NEIGETOT:null}],area,'73');
 assert.equal(rows.length,1);assert.equal(rows[0].values.snow,0);
 assert.equal(nearbySnow([o],area,'01').length,0);
 assert.equal(nearbySnow([{...o,NUM_POSTE:1071001,LAT:46.31,LON:6.08}],area,'01')[0].id,'mf-01071001');
});
test('Sans grille extérieure, la neige reste consultable près des postes et inconnue loin de tout relevé',()=>{
 const time=Date.UTC(2026,11,26,8);
 const central=null;
 const site={id:'a',lon:6.14,lat:46.2,alt:410,time,values:{snow:12}};
 const f=R.localSnow(bytes,central,[site],time,null,T.fade);
 assert.ok(Number.isNaN(f.at(6.12,45.9,660)));
 assert.equal(f.at(6.14,46.2,410),12);
 assert.ok(Number.isNaN(f.at(6.63,46.52,500)));
 assert.equal(f.fade(5,45.12),0);
});

test('La correction d’un thermomètre est indépendante de la frontière administrative',()=>{
 const dem=R.terrain(bytes.slice(0,bytes.byteLength/2));
 const distance=new Int16Array(bytes,bytes.byteLength/2);
 for(let i=0;i<dem.length;i++)if(distance[i]<600)dem[i]=32768+500;
 const time=Date.now();
 const station={id:'mf-test',time,alt:500,lat:46.2,lon:6.14,values:{temp:3}};
 const model={...R.grid,nx:2,ny:2,time,elevation:Array(4).fill(500),values:{temp:Array(4).fill(6)}};
 const f=R.regionalSurface('temp',dem,[station],model,null,time);
 const point=R.temperatureQuery(dem,[station],model,time,f.stations);
 assert.equal(point(6.14,46.2,500),3);
 for(const lon of [6.11,6.12,6.13,6.14,6.15])assert.equal(point(lon,46.2,500),f.at(lon,46.2,500));
 const small={...model,...F.grid};
 const outside={...station,lon:5.86,lat:46.39};
 assert.ok(Number.isFinite(R.regionalSurface('temp',dem,[outside],small,null,time).values[R.indexAt(5.86,46.39)]));
});

test('Les hauteurs calculées hors interface restent identiques après transfert, y compris les pentes et les vallées',async()=>{
 const time=Date.UTC(2026,11,26,8),n=1080;
 const model={time,...R.grid,nx:10,ny:10,snowElevation:Array(100).fill(1300),values:{snow:Array(100).fill(12)}};
 const grid={...model,region:model};
 const lon=i=>5+(510+i)*.2/77.25,lat=45.1+530*.2/111.2;
 const sample=(y,x)=>({z:1300+Math.abs(y-lat)*111.2*550+(x-lon(0))*77.25*15});
 const records=Array.from({length:6},(_,i)=>({id:String(i),lon:lon(i*5),lat,time,alt:sample(lat,lon(i*5)).z,values:{snow:12+i*4}}));
 const branches=Buffer.alloc(54);
 branches.writeUIntLE((530*n+510)*8,0,3);branches.fill(1,3,53);
 const previous=global.MeteoValleyBranches;
 try{
  global.MeteoValleyBranches=branches.toString('base64');
  const expected=R.regionalSnow(bytes,grid,records,time,sample,T.fade);
  let deliver;
  const response=new Promise(resolve=>deliver=resolve);
  const ctx=vm.createContext({ObservationField:F,ForecastTemperature:T,MeteoTerrain:{...require(path.join(web,'terrain-grid.js')),load:async()=>true,sample},
    onmessage:null,postMessage:(data,transfer)=>deliver(structuredClone(data,{transfer})),importScripts(){}});
  vm.runInContext(fs.readFileSync(path.join(web,'snow-layer.js'),'utf8'),ctx);
  vm.runInContext(fs.readFileSync(path.join(web,'observations-region-worker.js'),'utf8'),ctx);
  ctx.onmessage({data:{metric:'snow',prepareSnow:true,overview:true,fine:true,bytes,model:grid,records,now:time}});
  const {snow,background}=await response;
  assert.equal(background.pixels.length,4*background.size**2);
  assert.ok(background.pixels.some((v,i)=>i%4===3&&v>0));
  assert.ok(snow.slope&&snow.floor&&snow.bias&&snow.table);
  const actual=R.regionalSnow(bytes,grid,records,time,sample,T.fade,{queryOnly:true,prepared:snow});
  assert.equal(actual.values,undefined);
  for(let i=0;i<60;i++)for(const dz of [0,60,220,500]){
   const x=lon(i),y=lat+dz/111200,z=sample(y,x).z;
   assert.equal(actual.at(x,y,z),expected.at(x,y,z));
  }
 }finally{
  if(previous===undefined)delete global.MeteoValleyBranches;else global.MeteoValleyBranches=previous;
 }
});
