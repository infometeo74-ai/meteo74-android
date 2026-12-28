const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const web=path.resolve(__dirname,'../app/src/main/assets/web');
const catalog=require(path.join(web,'snow-stations.js'));
const Field=require(path.join(web,'observations-field.js'));
const {create,decode,locate}=require(path.join(web,'snow-depths.js'));
require(path.join(web,'snow-posts.js'));
const posts=globalThis.MeteoSnowPosts;
const now=Date.UTC(2026,11,28,14,20),hour=3600000,start=now-20*60000;
const low=[46.11981,6.17057,1170],high=[46.11596,6.1645,1290];
const skiers=[{id:'one',areas:[{points:[low,high]}]}];
const station=id=>catalog.stations.find(s=>s.id===id);
const report=snow=>({snowDate:'2026-12-28',snow,checked_at:new Date(now).toISOString()});
function manager(stations=skiers,fetchJSON,data=new Map()){
 const d=create({catalog:{stations},posts,storage:{get:(k,v)=>data.get(k)??v,set:(k,v)=>data.set(k,v)},Field,fetchJSON});
 d.connect({getWeather:()=>null,bestReport:()=>null,summary:()=>{}});
 return d;
}
function row([latitude,longitude,elevation],location_id,depth=.01){
 return {latitude,longitude,elevation,location_id,current:{snow_depth:depth,time:(start+900000)/1000},
  current_units:{snow_depth:'m'},hourly_units:{snow_depth:'m'},
  hourly:{time:Array.from({length:6},(_,i)=>(start+i*hour)/1000),snow_depth:[depth,0,.03,.04,.05,.06]}};
}
test('Les mêmes postes nommés sont utilisés sur le téléphone et le serveur',()=>{
 assert.deepEqual(posts,require('../supabase/functions/meteo74-observations/ski-points.json'));
 for(const [id,name,z] of [['fond-bellevaux-les-mouilles','Station Bellevaux les Mouilles',1100],
   ['bellevaux-hirmentaz','Station Sommet Station',1610],['les-contamines-montjoie','RUELLE',1600]]){
  const read=altitude=>locate(station(id),{name,altitude,cm:0},posts);
  assert.equal(read(z)[1],z);assert.equal(read(z+130),null);assert.equal(read(null),null);
 }
 const d=manager([station('les-contamines-montjoie')]);
 d.connect({bestReport:()=>report([{name:'Bas des pistes',cm:11},{name:'Village',cm:8,altitude:2450}])});
 assert.deepEqual(d.records([],now),[]);
});
test('Un sommet partagé est connu avant la première ouverture de la carte',()=>{
 const d=manager([station('bellevaux-hirmentaz'),station('les-haberes')]);
 d.connect({getWeather:()=>({value:{current:row(high,1,.22).current}}),
  bestReport:s=>s.id==='bellevaux-hirmentaz'?report([{name:'Station Sommet Station',altitude:1610,cm:60}]):null});
 const [base,top]=station('les-haberes').areas[0].points;
 assert.equal(d.estimate(top,now).cm,60);assert.equal(d.estimate(base,now).cm,22);
});
test('Un capteur partagé à la même altitude conserve la lecture du domaine propriétaire',()=>{
 const copy=station('samoens'),owner=station('les-carroz-daraches');
 const get=s=>report([{name:'Tête des Saix',cm:s===owner?119:120,altitude:2120}]);
 for(const stations of [[copy,owner],[owner,copy]]){
  const d=manager(stations);
  d.connect({bestReport:get});
  const all=d.records([],now);
  assert.equal(all.length,1);assert.equal(all[0].values.snow,119);
  assert.equal(d.shared(copy,get(copy),()=>get(owner)).snow[0].cm,119);
  assert.equal(d.shared(copy,get(copy),()=>({...get(owner),snowDate:'2026-12-27'})).snow[0].cm,120);
 }
});
test('Réponses décalées, incomplètes ou inversées, mètres convertis une seule fois',()=>{
 const a=row(low,0,0),b=row(high,1,.41);
 const read=rows=>decode([low,high],rows,now);
 assert.equal(read([b,a])[low].values[0],0);
 assert.equal(read([b,a])[high].values[0],41);
 for(const bad of [{elevation:1290},{longitude:7},{latitude:null},{current_units:{snow_depth:'cm'}},
  {current:{time:start/1000-1,snow_depth:0}},{location_id:undefined},{current:null}]){
  assert.deepEqual(read([{...a,...bad}]),{});
 }
 assert.equal(read([row(low,0,null)])[low].values[0],null);
});
test('Lots par coordonnées et altitude, redémarrage hors ligne et expiration',async t=>{
 t.mock.method(Date,'now',()=>now);
 const cache=new Map(),calls=[];
 const d=manager(catalog.stations,async url=>{
  const q=new URL(url).searchParams;
  const [ys,xs,zs]=['latitude','longitude','elevation'].map(n=>q.get(n).split(',').map(Number));
  assert.equal(q.get('current'),'snow_depth');assert.equal(q.get('hourly'),'snow_depth');
  const batch=ys.map((y,i)=>[y,xs[i],zs[i]]);
  calls.push(batch);assert.ok(batch.length<=42);
  return batch.map((p,i)=>row(p,i)).reverse();
 },cache);
 const signal=new AbortController().signal;
 await d.refresh(signal,now);await d.refresh(signal,now);
 const levels=new Set(catalog.stations.flatMap(s=>s.areas.flatMap(a=>a.points.map(String))));
 assert.deepEqual(new Set(calls.flat().map(String)),levels);assert.equal(calls.flat().length,levels.size);
 const offline=manager(catalog.stations,null,cache);
 assert.equal(offline.estimate(low,now).cm,1);
 assert.equal(offline.estimate(low,now+hour).cm,0);
 assert.equal(offline.estimate(low,now+5*hour).cm,6);
 assert.equal(offline.estimate(low,now+6*hour),null);
 assert.ok(offline.records([],now).every(s=>s.modelDepth&&!s.source));
});
test('Reprise après refus réseau, priorité à un vrai zéro en présence de mesures',async t=>{
 t.mock.method(Date,'now',()=>now);
 let requests=0;
 const d=manager(skiers,async()=>{requests++;throw Error('429');});
 const signal=new AbortController().signal;
 await d.refresh(AbortSignal.abort(),now);assert.equal(requests,0);
 await d.refresh(signal,now);await d.refresh(signal,now);assert.equal(requests,1);
 d.capture({at:(x,y,z)=>z===1170?0:11,supported:(x,y,z)=>z===1170},now);
 d.connect({getWeather:()=>({value:{current:row(high,1).current}}),bestReport:()=>null});
 assert.equal(d.estimate(high,now).cm,1);assert.equal(d.estimate(low,now).cm,0);
 assert.equal(d.estimate(low,now+hour),null);
});
const R=Field.regional(),bytes=new ArrayBuffer(300*300*4);
new Uint16Array(bytes,0,90000).fill(low[2]);
const model={...R.grid,nx:10,ny:10,snowElevation:Array(100).fill(low[2]),values:{snow:Array(100).fill(7)},time:start};
function field(records,terrain=()=>1170,worker=false){
 const sample=(lat,lon)=>({z:terrain((lon-low[1])*77.25)});
 const args=[bytes,model,records,now,sample,()=>1];
 const prepared=worker?structuredClone(R.localSnow(...args,{prepare:true})):undefined;
 return R.localSnow(...args,{prepared,queryOnly:true});
}
const site=(east,cm,alt=1170)=>({lat:low[0],lon:low[1]+east/77.25,alt,time:start,modelDepth:true,values:{snow:cm}});
const at=(f,east,z=1170)=>f.at(low[1]+east/77.25,low[0],z);
test('Le Salève est un cas général de profil local, distinct du répertoire des observations',()=>{
 const base=field([]),m=site(0,1);
 for(const worker of [true,false]){
  const f=field([m],undefined,worker);
  assert.equal(f.used,0);assert.deepEqual(f.stations,[]);
  assert.equal(Math.round(at(base,0)),7);assert.equal(Math.round(at(f,.16,1174)),1);
  assert.equal(at(f,0,1400),at(base,0,1400));assert.equal(at(f,3),at(base,3));
  assert.equal(at(field([{...m,time:start-hour}]),0),at(base,0));
  const measured=field([m,{...site(0,0),id:'gauge',modelDepth:false}],undefined,worker);
  assert.equal(at(measured,0),0);assert.equal(measured.used,1);
  assert.equal(at(field([m,site(0,45,1290)]),0,1290),45);
 }
});
test('À altitude égale, la référence locale ne traverse ni une crête ni un fond de vallée',()=>{
 for(const z of [720,1850]){
  const terrain=x=>x>.3&&x<.65?z:1170;
  const f=field([site(0,0),site(1,32)],terrain,true);
  assert.equal(at(f,.14),0);assert.equal(at(f,.9),32);
  const a=site(0,0);
  assert.equal(f.connected(a,low[1]+1/77.25,low[0],1),false);
 }
});
test('Les sondes indicatives ne remplacent ni un poste confirmé ni la référence de la fiche',()=>{
 const auto={...site(0,15),id:'auto',time:now,indicative:true,modelDepth:false};
 const f=field([auto,site(0,1)]);
 assert.equal(at(f,0),1);assert.equal(f.supported(low[1],low[0],low[2]),false);
 assert.equal(field([{...auto,time:now-45*60000}]).used,0);
});

test('Un profil entre deux hauteurs égales ne crée pas de bosse sur la pente',()=>{
 const f=field([site(0,1),site(.75,1,1290)],x=>1170+160*x,true);
 for(let i=0;i<=12;i++)assert.equal(Math.round(at(f,.75*i/12,1170+10*i)),1);
});
test('Une observation de poids partiel ne produit pas de pic au point du modèle',()=>{
 const f=field([site(0,1),{...site(1.7,30),modelDepth:false}]);
 const cm=at(f,0);
 assert.ok(cm>1);
 assert.ok(Math.abs(cm-at(f,0,1171))<.5);
});
test('Un zéro au départ ne désactive pas la référence du niveau supérieur',()=>{
 const gauge={...site(0,0),id:'valley',modelDepth:false};
 const terrain=x=>1170+200*x;
 for(const worker of [false,true]){
  const f=field([gauge,site(0,1),site(.6,1,1290)],terrain,worker);
  assert.equal(at(f,0),0);
  for(const z of [1289,1290,1291])assert.equal(Math.round(at(f,.6,z)),1);
 }
});
test('Un sommet partagé ne reçoit pas deux fois la même hauteur du même jour',()=>{
 const d=manager([station('combloux'),station('la-giettaz')]);
 d.connect({bestReport:s=>report([{name:s.id==='combloux'?'Sommet du Torraz':'Haut des pistes',altitude:1930,cm:100}])});
 const rows=d.records([],now);
 assert.equal(rows.length,1);assert.equal(rows[0].name,'Sommet du Torraz');
});
