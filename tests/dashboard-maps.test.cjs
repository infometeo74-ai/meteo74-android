const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const web=path.resolve(__dirname,'../app/src/main/assets/web');
const maps=require(path.join(web,'dashboard-maps'));
const F=require(path.join(web,'observations-field')),R=F.regional();
const ForecastTemperature=require(path.join(web,'forecast-temperature'));
const read=file=>fs.readFileSync(path.join(web,file));
const bytes=file=>{const b=read(file);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);};
const regional=bytes('assets/forecast/altitudes.bin');
const outline=JSON.parse(read('assets/haute-savoie.geojson'));
const t=Date.UTC(2026,11,27,17,0),now=t+180000;
function model(){
 const values={};
 for(const [key,v] of Object.entries({temp:3.2,rain:.2,snow:12,pressure:1010,humidity:57,gust:14,wind:6}))values[key]=Array(4).fill(v);
 const frame={mode:'field',time:t,cycle:t-2*3600000,values,nx:2,ny:2,west:5.7,east:7.2,south:45.6,north:46.5,
  airPoints:[],elevation:[500,500,500,500],snowElevation:[1500,1500,1500,1500],
  fresh:{schema:2,hours:24,values:[0,1,2,3],context:{time:t,rows:[]}}};
 frame.region={...frame,west:5,east:7.73,south:45.1,north:47};
 return frame;
}
function session({readModel=model,daily,reserve}={}){
 const calls=[],cache={},items={};
 const $=id=>items[id]??={style:{},appendChild(){}};
 const input={ObservationField:F,ForecastTemperature,MeteoMapReserve:reserve,AbortController,document:{hidden:false},navigator:{onLine:true},
  Date:class extends Date{static now(){return now;}},SwissRadar:{dailyCPC:daily,loadFrames:async()=>[]},
  clearTimeout,setTimeout,fetch:async src=>({ok:true,arrayBuffer:async()=>bytes(src)})};
 vm.runInNewContext(read('observations.js').toString(),input);
 const observations=input.MeteoObservations.create({$,storage:{get:(k,d)=>cache[k]??d,set:(k,v)=>cache[k]=v},
  service:{base:'https://test.invalid/'},fetchJSON:async(url,signal)=>{
   if(url.startsWith('assets/'))return outline;
   const args=new URL(url).searchParams;
   const mode=args.get('mode');calls.push({mode,signal,fresh:args.get('fresh')});
   if(mode==='field')return readModel(signal);
   return {mode,retrievedAt:now,stations:[]};
  }});
 return {observations,cache,calls};
}
test('Les aperçus utilisent une seule grille, sans monter une carte ni changer les filtres',async()=>{
 const {observations,calls,cache}=session(),frames=new Map();
 const keys=maps.choices.map(c=>c.id);
 await observations.previews(keys,false,(k,v)=>frames.set(k,v));
 assert.equal(frames.size,8);
 assert.deepEqual(calls.map(c=>c.mode).sort(),['field','fresh','live','snow']);
 assert.equal(cache['obs-metric'],undefined);
 assert.equal(cache['obs-snow-fresh'],undefined);
 assert.equal(frames.get('snow').model.values.snow[0],12);
 assert.equal(frames.get('fresh').model.values.snow[0],0);
 assert.equal(frames.get('temp').model.west,5);
 assert.equal(frames.get('rain').radar,null);
 assert.equal(frames.get('wind').time,t);
 assert.equal(frames.get('gust').bytes.byteLength,360000);
 assert.ok(frames.get('humidity').outline.geometry);
 await observations.previews(['temp','snow'],false,()=>{});
 assert.equal(calls.length,4);
});
test('Les 24 h radar ne sont demandées que pour la carte de neige fraîche',async()=>{
 let count=0;
 const {observations,calls}=session({daily:async()=>{count++;return {count:0,time:t};}});
 await observations.previews(['snow'],false,()=>{});
 assert.equal(count,0);
 assert.equal(calls[0].fresh,null);
 await observations.previews(['fresh'],false,()=>{});
 assert.equal(count,1);
});
test('Neige fraîche : le secours régional complète le centre sans décaler les heures radar',async()=>{
 let available=false,requests=0,source=model();
 const backup={...F.freshSnowFrame(source.region),reserve:true};
 backup.values.snow=[7,7,7,7];
 const reserve={create:()=>({
  get:(key,time)=>available&&key==='fresh'&&time===t?backup:null,
  remember(){},async request(time){assert.equal(time,t);requests++;available=true;return true;}
 })};
 const points=[];
 const {observations,cache}=session({reserve,readModel:()=>structuredClone(source),
  daily:async(_,signal,end,locations)=>{points.push(locations.length);return {count:0,time:end};}});
 async function read(){
  let latest;
  await observations.previews(['fresh'],true,(key,data)=>{if(data)latest=data.model;});
  return latest;
 }
 source.region=null;
 const extended=await read();
 assert.equal(requests,1);
 assert.equal(extended.region,backup);
 assert.deepEqual(extended.values.snow,[0,1,2,3]);
 assert.equal(cache['obs-v3-model'].region,null);
 assert.deepEqual(points,[4]);
 source=model();
 const restored=await read();
 assert.deepEqual(restored.region.values.snow,[0,1,2,3]);
 assert.equal(restored.region.reserve,undefined);
 assert.equal(points.at(-1),8);
 // Depth alone cannot replace a valid 24 h regional accumulation.
 delete source.region.fresh;
 assert.deepEqual((await read()).region.values.snow,[0,1,2,3]);
 assert.equal(requests,1);
});
test('Un secours de neige au sol ou d’une autre heure ne remplit pas la carte de neige fraîche',async()=>{
 const primary=model();primary.region=null;
 for(const stale of [model().region,{...F.freshSnowFrame(model().region),time:t-3600000}]){
  const reserve={create:()=>({get:()=>stale,remember(){},request:async()=>false})};
  const {observations}=session({reserve,readModel:()=>primary});
  let latest;
  await observations.previews(['fresh'],true,(k,data)=>{if(data)latest=data.model;});
  assert.equal(latest.region,null);
 }
});
test('Un rafraîchissement central conserve les lignes radar de la région de la même heure',async()=>{
 const first=model(),second=model();
 first.fresh.context.rows=[1,2,3,4,5,6,7,8].map(n=>[n]);
 second.fresh.context.rows=[9,10,11,12].map(n=>[n]);
 second.region=null;
 const inputs=[first,second];
 const {observations,cache}=session({readModel:()=>inputs.shift(),daily:async()=>({count:0,time:t})});
 for(let i=0;i<2;i++)await observations.previews(['fresh'],true,()=>{});
 const frame=cache['obs-v3-model'];
 assert.equal(frame.region.time,t);
 assert.deepEqual(frame.fresh.context.rows.flat(),[9,10,11,12,5,6,7,8]);
 assert.equal(F.snowPoints(frame).length,8);
});
test('Une tuile neige attend la correction horaire et garde la grille simple en secours',async()=>{
 for(const fail of [false,true]){
  let release,first=true;
  const {observations,calls}=session({daily:async()=>({count:0,time:t}),readModel:()=>{
   if(first){
    first=false;
    const simple=model();delete simple.fresh.context;
    return simple;
   }
   return new Promise((resolve,reject)=>{
    release=()=>{
     const next=model();next.fresh.values[1]=.23;
     fail?reject(Error('hors ligne')):resolve(next);
    };
   });
  }});
  await observations.previews(['temp'],false,()=>{});
  const seen=[];
  const load=observations.previews(['fresh'],false,(k,v)=>{if(v)seen.push(v.model.values.snow[1]);});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.find(c=>c.fresh)?.fresh,'1');
  assert.deepEqual(seen,[]);
  release();await load;
  assert.deepEqual(seen,[fail?1:.23]);
 }
});
test('Un chargement de carte interrompu est annulé et la même heure reste consultable au retour',async()=>{
 let finish,first=true;
 const {observations,calls}=session({readModel:()=>{
  if(first){first=false;return new Promise(r=>{finish=r;});}
  return model();
 }});
 const published=[];
 const load=observations.previews(['snow'],false,(k,v)=>published.push(v));
 observations.stopPreviews();
 assert.equal(calls[0].signal.aborted,true);
 finish(model());await load;
 assert.deepEqual(published,[]);
 await observations.previews(['snow'],false,(k,v)=>published.push(v));
 assert.equal(calls.filter(c=>c.mode==='field').length,2);
 assert.equal(published.at(-1).time,t);
});
test('Une grille absente ne fournit ni faux cumul de neige, ni faux relevé nul',async()=>{
 const {observations}=session({readModel:()=>{throw Error('Indisponible');}});
 const values=new Map();
 await observations.previews(['fresh','temp','rain'],false,(k,v)=>values.set(k,v));
 assert.equal(values.size,3);
 for(const value of values.values())assert.equal(value,null);
});
test('Les huit raccourcis ouvrent le filtre Carte exact, y compris les deux modes neige',()=>{
 const {observations,cache}=session();
 let target='';
 const deck=maps.create({observations,switchView:v=>target=v});
 for(const {id} of deck.choices()){
  target='';deck.open({ref:id});
  assert.equal(target,'map');assert.equal(cache['obs-metric'],id==='fresh'?'snow':id);
  if(['snow','fresh'].includes(id))assert.equal(cache['obs-snow-fresh'],id==='fresh');
 }
 deck.open({ref:'snow'});assert.equal(cache['obs-snow-fresh'],false);
 target='';deck.open({ref:'other'});assert.equal(target,'');
});
test('Les contours et les cellules terrain restent calés pour les trois formats de tuile',()=>{
 const g=R.grid;
 for(const [w,h] of [[145,150],[175,150],[355,174],[355,280],[720,174]]){
  const view=maps.viewport(g,w,h);
  for(const [lon,lat] of outline.geometry.coordinates[0]){
   const [x,y]=view.point(lon,lat);
   assert.ok(x>=0&&x<w&&y>=0&&y<h);
  }
  for(const [x,y] of [[13,11],[136,157],[231,219]]){
   const [px,py]=view.point(R.cols[x],R.rows[y]);
   assert.ok(Math.abs((px-view.left)/view.width*g.width-x-.5)<1e-8);
   assert.ok(Math.abs((py-view.top)/view.height*g.height-y-.5)<1e-8);
  }
 }
});
test('La carte miniature de précipitations distingue 0 mm, zone humide et zone sans couverture',async()=>{
 const n=R.grid.width*R.grid.height;
 const render=values=>maps.raster('rain',{bytes:regional,radar:{time:t,values},now,records:[]},R,ForecastTemperature.fade);
 const dry=await render(new Float32Array(n)),wet=await render(new Float32Array(n).fill(10));
 assert.equal(dry.length,4*n);
 const i=R.indexAt(6.1294,45.8993)*4;
 assert.notDeepEqual(dry.slice(i,i+3),wet.slice(i,i+3));
 assert.equal(await render(new Float32Array(n).fill(NaN)),null);
 assert.equal(await maps.raster('fresh',{bytes:regional,model:model(),now,records:[]},R,ForecastTemperature.fade),null);
});
test('La miniature de neige fraîche conserve les nuances avant arrondi au dixième',async()=>{
 const values=new Float32Array(R.grid.width*R.grid.height);
 const mock={...R,regionalSnow:()=>({values})};
 const sample=async cm=>{
  values.fill(cm);
  const pixels=await maps.raster('fresh',{bytes:regional,model:{fresh24:true},now,records:[]},mock,()=>1);
  return pixels[R.indexAt(6.579,46.0613)*4];
 };
 assert.equal(await sample(.061),await sample(0));
 assert.ok(await sample(.23)>await sample(.17));
 assert.ok(await sample(.8)>await sample(.3));
});
