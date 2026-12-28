const test=require('node:test');
const assert=require('node:assert/strict');
const Field=require('../app/src/main/assets/web/observations-field.js');
const {create}=require('../app/src/main/assets/web/snow-depths.js');
const hour=3600000,start=Date.UTC(2026,11,28,16),now=start+7*60000;
const low=[46.11981,6.17057,1170],high=[46.11596,6.1645,1290];
const signal=new AbortController().signal;
const models=['icon_d2','meteoswiss_icon_ch1'];
function response(location_id,depth=.01){
 return {latitude:46.108887,longitude:6.15342,elevation:1096,location_id,
  hourly_units:{snow_depth:'m'},hourly:{time:Array.from({length:6},(_,i)=>(start+i*hour)/1000),
   snow_depth:[depth,0,.03,.04,.05,.06]}};
}
function createDepths(fetchJSON,data=new Map(),points=[low,high]){
 const stations=[{id:'one',areas:[{points}]}];
 const d=create({catalog:{stations},posts:{},storage:{get:(k,v)=>data.get(k)??v,set:(k,v)=>data.set(k,v)},Field,fetchJSON});
 d.connect({getWeather:()=>null,bestReport:()=>null,summary:()=>{}});
 return d;
}
test('Les niveaux de plusieurs pistes partageant une maille gardent son altitude et comptent une seule fois',async t=>{
 t.mock.method(Date,'now',()=>now);
 const cache=new Map(),calls=[];
 const d=createDepths(async url=>{
  const q=new URL(url).searchParams;
  calls.push(q.get('models'));
  assert.equal(q.has('current'),false);assert.equal(q.get('elevation'),'nan,nan');
  assert.equal(q.get('cell_selection'),'nearest');assert.equal(q.get('hourly'),'snow_depth');
  return [response(1),response(0)];
 },cache,[low,high,[...low.slice(0,2),1200]]);
 await d.refreshTerrain(signal);await d.refreshTerrain(signal);
 assert.deepEqual(calls.sort(),models);
 const offline=createDepths(null,cache);
 assert.deepEqual(offline.records([],now).map(s=>s.nativeModel).sort(),models);
 for(const row of offline.records([],now)){
  assert.deepEqual([row.lat,row.lon,row.alt,row.values.snow],[46.108887,6.15342,1096,1]);
  assert.ok(row.modelDepth);
 }
 assert.equal(offline.estimate(low,now),null);
 assert.equal(offline.records([],now+hour)[0].values.snow,0);
 assert.equal(offline.records([],now+5*hour)[0].values.snow,6);
 assert.deepEqual(offline.records([],now+6*hour),[]);
});
test('Une source en panne, des unités erronées, une cellule distante ou une autre heure ne faussent pas le profil',async t=>{
 t.mock.method(Date,'now',()=>now);
 const past=response(0);past.hourly.time=past.hourly.time.map(v=>v-86400);
 for(const bad of [{elevation:null},{elevation:5100},{latitude:45},{hourly_units:{snow_depth:'cm'}},past]){
  let count=0;
  const d=createDepths(async url=>{
   count++;
   if(new URL(url).searchParams.get('models')==='icon_d2')throw Error('429');
   return [{...response(0),...bad},response(1,0)];
  });
  await d.refreshTerrain(signal);await d.refreshTerrain(signal);
  const rows=d.records([],now);
  assert.equal(count,2);assert.equal(rows.length,1);assert.equal(rows[0].values.snow,0);
  assert.equal(rows[0].nativeModel,'meteoswiss_icon_ch1');
 }
});
test('Une réponse après changement d’heure ou annulation ne remplace pas le cache',async t=>{
 let clock=now;
 t.mock.method(Date,'now',()=>clock);
 for(const abort of [true,false]){
  const cache=new Map(),controller=new AbortController();
  const d=createDepths(async()=>{
   if(abort)controller.abort();else clock+=hour;
   return [response(0),response(1)];
  },cache);
  await d.refreshTerrain(controller.signal,now);
  assert.equal(cache.size,0);assert.equal(d.revision,0);
 }
});
const R=Field.regional(),bytes=new ArrayBuffer(300*300*4);
new Uint16Array(bytes,0,90000).fill(1170);
const region={...R.grid,nx:10,ny:10,snowElevation:Array(100).fill(1290),values:{snow:Array(100).fill(8)},time:start};
const model={...region,region};
const point=(p,cm)=>({lat:p[0],lon:p[1],alt:p[2],time:start,modelDepth:true,gridForecast:true,values:{snow:cm}});
function surface(rows,worker,frame=model){
 const args=[bytes,frame,rows,now,()=>({z:1170}),()=>1];
 const run=frame?.region?R.regionalSnow:R.localSnow;
 const prepared=worker?structuredClone(run(...args,{prepare:true})):undefined;
 return run(...args,{prepared,queryOnly:true});
}
const at=(field,p)=>field.at(p[1],p[0],p[2]);
test('Une ancienne prévision à 1 cm ne creuse plus la crête et les mailles entrent dans le profil avant les mesures',()=>{
 const legacy=[point(low,1),point(high,1)];
 const cell={...point([46.108887,6.15342,1096],1),gridForecast:false,nativeModel:'icon_d2'};
 const gauge={...point(low,0),gridForecast:false,modelDepth:false,id:'real'};
 for(const worker of [true,false]){
  const baseline=surface(legacy,worker);
  assert.equal(Math.round(at(baseline,high)),8);
  const profile=surface([...legacy,cell],worker);
  assert.equal(profile.used,0);assert.equal(profile.terrainProfile,true);
  assert.ok(at(profile,high)>at(profile,low));
  assert.ok(at(profile,low)<at(baseline,low));
  assert.equal(at(profile,high),at(surface([cell,cell],worker),high));
  assert.equal(at(surface([cell,...legacy,gauge],worker),low),0);
  assert.equal(at(surface([{...cell,time:start-hour}],worker),high),at(baseline,high));
  const fresh={...region,fresh24:true};
  assert.equal(at(surface([cell,...legacy],worker,fresh),high),at(surface([],worker,fresh),high));
 }
});
test('La fiche ignore la carte de la version précédente et conserve le résultat du relief après actualisation météo',()=>{
 const cache=new Map([['snow.mapped.v1',{hour:start,at:now,points:{[high]:{cm:1}}}]]);
 const d=createDepths(null,cache);
 assert.equal(d.estimate(high,now),null);
 d.capture(surface([],true),now);
 const restored=createDepths(null,cache);
 restored.connect({getWeather:()=>({value:{current:{snow_depth:.01,time:start/1000}}}),bestReport:()=>null});
 assert.equal(restored.mappedNow(now),true);
 assert.equal(restored.estimate(high,now).cm,8);
 assert.equal(restored.estimate(high,now+hour),null);
});
test('La limite interpolée sur un versant voisin ne crée pas de bande sèche au-dessus d’un poste enneigé',()=>{
 const y=45.7995,x=6.367667;
 const sample=(lat,lon)=>({z:925+Math.abs(lon-x)*77.25*200+(lat-y)*111.2*140});
 const gauge={id:'vallee',lat:y,lon:x,alt:925,time:now,values:{snow:1}};
 const shallow={...region,values:{snow:Array(100).fill(1)}};
 const args=[bytes,shallow,[gauge],now,sample,()=>1];
 const state=R.localSnow(...args,{prepare:true});
 const size=1080*1080;
 // An edge at 1,130 m is consistent with the neighbouring slope,
 // while this valley is already snowy at 925 m.
 state.slope={height:new Float32Array(size).fill(1000),level:new Float32Array(size),
  edge:new Float32Array(size).fill(1130),mass:new Float32Array(size).fill(1)};
 const query=()=>R.localSnow(...args,{prepared:state,queryOnly:true});
 const current=query();
 const strip=Array.from({length:11},(_,i)=>[x,y+i*.05/111.2,925+i*7]);
 assert.equal(current.at(...strip[0]),1);
 assert.ok(strip.every(p=>current.at(...p)>=.5));
 // Beyond the divide the correction is not suppressed.
 assert.ok(current.at(x+4/77.25,y,1000)<.5);
});
