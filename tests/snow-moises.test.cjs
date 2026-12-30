'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const web='../app/src/main/assets/web/';
const server='../supabase/functions/meteo74-observations/';
const {stations}=require(web+'snow-stations.js');
const {create,locate}=require(web+'snow-depths.js');
const Field=require(web+'observations-field.js');
const heights=require(web+'forecast-heights.js');
const photos=require(web+'places-data.js');
const points=require(server+'ski-points.json');
const area=require(server+'territory.json');
require(web+'snow-posts.js');
const posts=globalThis.MeteoSnowPosts;
const moises='fond-les-moises',haberes='les-haberes',plaine='fond-plaine-joux-les-brasses';
const station=id=>stations.find(s=>s.id===id);
const base=id=>station(id).areas[0].points[0];
const foyer={name:'Station des Moises (Foyer nordique)',altitude:1075,cm:0};
const frastaz={name:'Station des Habères (La Frastaz)',altitude:1100,cm:3};
const trecout={name:'Station du Col du Feu (Trécout)',altitude:1200,cm:0};
const forchat={name:'Sommet Mont Forchat',altitude:1539,cm:15};
// Nordic France, Les Moises, 27 décembre 2026. Le foyer, daté du 25,
// n'est pas une quatrième mesure du 27. Le zéro de Trécout est bien publié.
const day='2026-12-27',now=Date.parse(day+'T14:00:00Z');
const bulletin={station_id:moises,day,snow:[forchat,trecout,frastaz]};

test('Les Moises et Plaine-Joux utilisent le repère du foyer pour la météo et la neige',()=>{
 for(const [id,reading] of [[moises,foyer],[plaine,{name:'Station Plateau de Plaine-Joux',altitude:1250,cm:10}]]){
  const [,alt,lat,lon]=locate(station(id),reading,posts);
  assert.deepEqual(base(id),[lat,lon,alt]);
 }
 const [lat,lon,z]=base(moises);
 assert.deepEqual([lat,lon,z],[46.26832,6.464777,1075]);
 assert.deepEqual(photos.extra.find(p=>p.stationId===moises).point,[lon,lat]);
 assert.equal(heights(lat,lon).z,1074);
 const [y,x,height]=base('bellevaux-hirmentaz');
 assert.equal(heights(y,x).z,height);
 assert.equal(base(haberes)[2],940);
});

test('Le bulletin des Moises conserve trois lieux distincts sur le serveur et le téléphone',async()=>{
 const {resortDepths}=await import(server+'normalize.mjs');
 const d=create({catalog:{stations:[station(moises),station(haberes)]},posts,Field,storage:{get:()=>null}});
 d.connect({getWeather:()=>null,bestReport:s=>s.id===moises?{snow:bulletin.snow,snowDate:day}:null});
 for(const rows of [resortDepths([bulletin],points,area),d.records([],now)]){
  assert.deepEqual(rows.map(p=>[p.resortId,p.lat,p.lon,p.alt,p.values.snow]).sort((a,b)=>a[3]-b[3]),[
   [haberes,46.239903,6.480004,1100,3],
   [moises,46.29193,6.490773,1200,0],
   [moises,46.27373,6.48811,1539,15]
  ]);
 }
 assert.equal(d.estimate(base(moises),now),null);
 // Si une nouvelle mesure du foyer est reçue, son zéro est local au départ.
 d.connect({getWeather:()=>null,bestReport:s=>s.id===moises?{snow:[foyer],snowDate:day}:null});
 assert.equal(d.estimate(base(moises),now).cm,0);
 assert.equal(locate(station(moises),{...frastaz,altitude:940},posts),null);
 assert.equal(locate(station('lullin-col-du-feu'),trecout,posts),null);
 assert.equal(locate(station(haberes),forchat,posts),null);
});

test('Le même poste de La Frastaz relayé aux Moises ne compte pas deux fois',async()=>{
 const {resortDepths}=await import(server+'normalize.mjs');
 const own={station_id:haberes,day,snow:[{...frastaz,cm:5}]};
 for(const rows of [[bulletin,own],[own,bulletin]]){
  const all=resortDepths(rows,points,area);
  assert.equal(all.length,3);
  assert.equal(all.find(p=>p.resortId===haberes).values.snow,5);
 }
});

test('Le 30 au matin, les trois valeurs du 27 restent datées sans masquer une lecture plus récente',()=>{
 const d=create({catalog:{stations:[station(moises)]},posts,Field,storage:{get:()=>null}});
 d.connect({bestReport:()=>({date:'2026-12-30',snowDate:day,snow:bulletin.snow})});
 const t=Date.parse('2026-12-30T08:36:00Z'),rows=d.records([],t);
 assert.equal(rows.length,3);
 assert.ok(rows.every(s=>s.priorDay===day&&!s.bulletinDay));
 const dry=rows.find(p=>p.alt===1200);
 assert.equal(dry.values.snow,0);
 const fresh={...dry,priorDay:undefined,priorTime:undefined,bulletinDay:'2026-12-30',values:{snow:7}};
 assert.equal(d.records([fresh],t).find(p=>p.alt===1200).values.snow,7);
 assert.deepEqual(d.records([],t+4*3600000),[]);
});
