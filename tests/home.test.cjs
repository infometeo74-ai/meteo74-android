'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {ordered,move,create}=require('../app/src/main/assets/web/home.js');
const rows=[
    {key:'location',place:null},
    {key:'46.130,6.260',place:{name:'Reignier-Ésery'}},
    {key:'ski:chamonix',station:{name:'Chamonix'}},
    {key:'ski:glieres',station:{name:'Plateau des Glières',kind:'fond'}}
];
const keys=rows.map(e=>e.key);

test('La première ouverture garde la position, les communes et les stations existantes',()=>{
    for(const order of [undefined,null,{},'incorrect',[]])assert.deepEqual(ordered(rows,order),rows);
    assert.deepEqual(ordered([],keys),[]);
});
test('Un ordre enregistré ignore les lieux retirés et les doublons, puis ajoute les nouveaux favoris',()=>{
    const order=[keys[2],'ancienne-ville',keys[1],keys[2]];
    const result=ordered(rows,order);
    assert.deepEqual(result,[rows[2],rows[1],rows[0],rows[3]]);
    assert.equal(result[0],rows[2]);
    assert.deepEqual(order,[keys[2],'ancienne-ville',keys[1],keys[2]]);
});
test('Une station peut passer devant la position même quand le GPS cherche encore la commune',()=>{
    const moved=ordered(rows,move(rows,keys[2],'up'));
    const next=move(moved,keys[2],'up');
    assert.deepEqual(next,[keys[2],keys[0],keys[1],keys[3]]);
    assert.deepEqual(move(ordered(rows,next),keys[2],'down'),moved.map(e=>e.key));
    assert.deepEqual(rows.map(e=>e.key),keys);
});
test('Aux deux extrémités, un déplacement impossible laisse les favoris en place',()=>{
    for(const [key,direction] of [[keys[0],'up'],[keys.at(-1),'down'],['missing','down'],[keys[1],'invalid']])
        assert.deepEqual(move(rows,key,direction),keys);
});
test('Les tuiles conservent les prévisions détaillées hors de l’accueil',()=>{
    const source=require('fs').readFileSync(require.resolve('../app/src/main/assets/web/index.html'),'utf8');
    assert.doesNotMatch(source,/En bref|home-hourly|home-outlook|home-forecast/);
    assert.match(source,/id="home-others"/);
    assert.match(source,/id="hourly"/);
    assert.match(source,/id="detail-resort"/);
});
test('Les sources communes sont regroupées dans les paramètres et le mini-radar garde son attribution',()=>{
    const html=require('fs').readFileSync(require.resolve('../app/src/main/assets/web/index.html'),'utf8');
    const main=html.match(/<main>([\s\S]*?)<\/main>/)[1];
    const settings=html.match(/<dialog id="about-dialog"[^>]*>([\s\S]*?)<\/dialog>/)[1];
    assert.doesNotMatch(main,/weather-credits|<summary>Sources<\/summary>|id="weather-source"/);
    assert.equal((html.match(/<summary>Sources et licences<\/summary>/g)||[]).length,1);
    for(const text of ['Sources et licences','Open-Meteo','MétéoSuisse','OPERA','EUMETSAT','RainViewer',
        'Mapterhorn','OpenStreetMap','LiftRadar','summit-credit','photo-credits']){
        assert.ok(settings.includes(text),text);
    }
    const local=main.match(/<section id="local-radar"[^>]*>([\s\S]*?)<\/section>/)[1];
    assert.match(local,/href="https:\/\/www\.openstreetmap\.org\/copyright">© OpenStreetMap/);
});
test('Le lieu fixe réapparaît quand le téléphone quitte la commune',()=>{
    const {visible}=require('../app/src/main/assets/web/home.js');
    const C=require('../app/src/main/assets/web/core.js');
    const m={name:'Megève',latitude:45.86,longitude:6.617};
    const station={id:'megeve'},stored={key:C.placeKey(m),place:m,station};
    const local={key:'location',place:{...m,latitude:45.858},station};
    const other={key:'location',place:{name:'Annecy',latitude:45.899,longitude:6.13}};
    const list=[local,stored,rows[3]];
    assert.deepEqual(visible(list,C),[local,rows[3]]);
    assert.equal(list.length,3);
    assert.deepEqual(visible([other,stored],C),[other,stored]);
    assert.deepEqual(visible([rows[0],stored],C),[rows[0],stored]);
});
test('Une ancienne étoile et plusieurs recherches de Megève convergent au premier rang choisi',()=>{
    const C=require('../app/src/main/assets/web/core.js');
    const catalog=require('../app/src/main/assets/web/snow-stations.js');
    const photos=require('../app/src/main/assets/web/places-data.js');
    const resorts=require('../app/src/main/assets/web/resort-places.js').create({C,catalog,photos});
    const byId=new Map(catalog.stations.map(s=>[s.id,s]));
    const towns=require('../app/src/main/assets/web/places-photo.js');
    const m=towns.search('megeve')[0],a=towns.search('Annecy')[0],near=towns.search('megevette')[0];
    const {reconcile}=require('../app/src/main/assets/web/home.js');
    const initial={favorites:[a,{...m,name:'Megeve',latitude:m.latitude+.001},m,near],
        stationIds:['megeve','megeve'],order:['ski:megeve',C.placeKey(a),C.placeKey(m)]};
    const updated=reconcile(initial,C,resorts,byId);
    assert.deepEqual(updated.order,[m,a,near].map(C.placeKey));
    assert.deepEqual(updated.favorites,[a,m,near]);
    assert.deepEqual(updated.stationIds,[]);
    assert.deepEqual(updated,reconcile(updated,C,resorts,byId));
    const legacy=reconcile({favorites:[],following:true,stationIds:['fond-megeve-la-livraz','megeve']},C,resorts,byId);
    assert.deepEqual(legacy.order,['location','ski:fond-megeve-la-livraz',C.placeKey(m)]);
});
test('Le fond suit les conditions de la commune ou de la station, même sans couverture fournie',()=>{
    const {sky}=require('../app/src/main/assets/web/home.js');
    assert.equal(sky(null),'pending');
    assert.equal(sky({weather_code:3}),'cloudy');
    assert.equal(sky({weather_code:45}),'cloudy');
    assert.equal(sky({weather_code:63,cloud_cover:100}),'wet');
    assert.equal(sky({weather_code:2,precipitation:1}),'wet');
    assert.equal(sky({weather_code:0,cloud_cover:5}),'sunny');
});
test('Les photos sont rattachées au nom et au secteur de la même commune',()=>{
 const {match}=require('../app/src/main/assets/web/places-photo.js');
 const {items,base}=require('../app/src/main/assets/web/places-data.js');
 assert.match(base,/\/[0-9a-f]{40}\/lieux-41\/$/);
 assert.equal(new Set(items.map(x=>x.code)).size,items.length);
 for(const item of items){
   assert.ok(['CC0','Domaine public'].includes(item.license)||/^CC BY(-SA)? [1-4][.][05]$/.test(item.license));
   assert.match(item.url,/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
   const [w,s,e,n]=item.bounds;
   assert.equal(match({name:item.name,latitude:(s+n)/2,longitude:(e+w)/2}),item);
 }
 const town={name:'Alleves',latitude:45.7518,longitude:6.0809};
 assert.equal(match(town).code,'74004');
 assert.equal(match({...town,name:'Arbusigny'}),null);
 assert.equal(match({...town,country_code:'CH'}),null);
 assert.equal(match({...town,latitude:46.8}),null);
 assert.equal(match(null),null);
 assert.equal(match({name:'La Clusaz',latitude:45.9047,longitude:6.4234}).code,'74080');
});
test('Les 279 communes ont chacune une source distincte et sont disponibles localement',()=>{
 const {match,search,photoURL,licenseURL}=require('../app/src/main/assets/web/places-photo.js');
 const {items}=require('../app/src/main/assets/web/places-data.js');
 assert.equal(items.length,279);
 assert.equal(new Set(items.map(i=>i.url)).size,279);
 assert.equal(new Set(items.map(i=>photoURL(i))).size,279);
 for(const item of items){
  const first=search(item.name)[0];
  assert.equal(match(first),item,item.name);
  assert.ok(item.author.trim());
  if(item.file){
   assert.ok(decodeURIComponent(item.file).endsWith(decodeURIComponent(item.url.split('File:')[1])));
   assert.equal(new URL(photoURL(item)).host,'raw.githubusercontent.com');
   assert.equal(new URL(photoURL(item,960)).host,'upload.wikimedia.org');
   assert.match(photoURL(item,500),/\/500px-/);
  }
  if(item.license.startsWith('CC BY'))assert.match(licenseURL(item.license),/^https:\/\/creativecommons.org\/licenses\/by(-sa)?\//);
 }
 const town=search('Reignier')[0];
 assert.equal(match(town).code,'74220');
 assert.equal(search('Reignier',[town]).filter(x=>x===town).length,1);
 assert.equal(match({...town,name:'Reignier'}).code,'74220');
 assert.equal(match(search('Arbusigny')[0]).code,'74015');
});
const rain=require('../app/src/main/assets/web/near-rain.js');
test('Radar local · seule une zone cohérente en approche annonce une arrivée',()=>{
 const w=101,i=5100;
 function scan(x,y=0){
  const a=new Float32Array(w*w);
  for(let j=-2;j<=2;j++)for(let k=-2;k<=2;k++)a[i+x+k+(j+y)*w]=2;
  return a;
 }
 assert.equal(rain.track(scan(-3),scan(0),w,i),0);
 assert.equal(rain.track(scan(-9),scan(-12),w,i),null);
 assert.equal(rain.track(scan(-9),scan(-9),w,i),null);
 assert.equal(rain.track(scan(-15,12),scan(-12,12),w,i),null);
 assert.ok(rain.track(scan(-15),scan(-12),w,i)>0);
 const isolated=new Float32Array(w*w);isolated[i]=4;
 assert.equal(rain.track(null,isolated,w,i),null);
});
test('Les échos périmés et les données manquantes ne provoquent pas d’alerte',()=>{
 const now=10000;
 assert.equal(rain.outlook({time:now-900,lead:0},now),null);
 assert.equal(rain.outlook({time:now,lead:null},now),null);
 assert.equal(rain.outlook({time:now,lead:2100},now),null);
 assert.equal(rain.outlook({time:now,lead:0},now).title,'Précipitations à proximité');
});
test('Alerte à 30 minutes · délai calculé depuis le relevé radar seul',()=>{
 const now=10000;
 assert.equal(rain.outlook(null,now),null);
 assert.equal(rain.outlook({time:now-120,lead:720},now).detail.split(' · ')[1],'≈ 10 min');
 assert.equal(rain.outlook({time:now,lead:1800},now).title,'Précipitations imminentes');
 assert.equal(rain.outlook({time:now,lead:1801},now),null);
});
test('Aucun appel de prévision, disparition du bandeau en cas de perte du radar',t=>{
 let worker,shown,requests=0;
 const original=global.Worker;
 global.Worker=class {constructor(){worker=this;} postMessage(){} terminate(){}};
 const alert=rain.create({fetchJSON(){requests++;return Promise.resolve({});},show(data){shown=data;}});
 t.after(()=>{alert.stop();global.Worker=original;});
 const place={latitude:46,longitude:6};
 alert.update(place);
 worker.onmessage({data:{time:Date.now()/1000,lead:0}});
 assert.match(shown.detail,/Radar/);
 alert.update(place,true);
 worker.onmessage({data:null});
 assert.equal(shown,null);
 assert.equal(requests,0);
});
test('Délai radar à la minute, indépendant de la phase et de la météo',()=>{
 const r={time:9900,lead:880};
 for(const k of ['rain','snow','mix','ice',null]){
  assert.match(rain.outlook(r,10000,()=>k).detail,/≈ 13 min/);
  assert.match(rain.outlook(r,10060,()=>k).detail,/≈ 12 min/);
  assert.equal(rain.outlook(null,10000,()=>k),null);
 }
 assert.match(rain.outlook({time:10700,lead:80},10760).detail,/moins de 1 min/);
 assert.equal(rain.outlook({time:10000,lead:null},10000,()=> 'ice'),null);
});
test('Phase locale selon température et modèle, repli neutre si données périmées',()=>{
 const f=(t,code,time=10000)=>rain.phase({current:{time},hourly:{time:[10800],weather_code:[code]}},t,10000,10700);
 assert.equal(f(-2,71),'snow');
 assert.equal(f(1.4,71),'mix');
 assert.equal(f(7,71),'rain');
 assert.equal(f(-1,67),'ice');
 assert.equal(f(4,67),'rain');
 assert.equal(f(4,61,8000),null);
});

test('Le ski alpin et le fond de même nom conservent leurs deux accès sur une tuile',()=>{
    const {visible}=require('../app/src/main/assets/web/home.js');
    const C=require('../app/src/main/assets/web/core.js');
    const catalog=require('../app/src/main/assets/web/snow-stations.js');
    const station=id=>catalog.stations.find(s=>s.id===id);
    const alpine={key:'town',station:station('les-gets')};
    const nordic={key:'ski:fond-les-gets',station:station('fond-les-gets')};
    const other={key:'ski:fond-megeve-la-livraz',station:station('fond-megeve-la-livraz')};
    assert.deepEqual(visible([nordic,other,alpine],C),[{...alpine,nordic:nordic.station},other]);
    assert.deepEqual(visible([nordic],C),[nordic]);
    const homonym={...nordic,station:{...nordic.station,region:97}};
    assert.deepEqual(visible([alpine,homonym],C),[alpine,homonym]);
    assert.equal(alpine.nordic,undefined);
});

test('Les ajouts montagne affichent le niveau et les zéros publiés, sans inventer la neige manquante',()=>{
    const home=create({escape:t=>t.replaceAll('<','&lt;'),icon:()=>''});
    assert.equal(home.snowLine({}),"");
    const html=home.snowLine({depth:'0 cm',where:'1 151 m',fresh:'0 cm',opening:'0/60 pistes'});
    assert.match(html,/à 1 151 m/);
    assert.match(html,/24 h/);
    assert.match(html,/0\/60 pistes/);
    assert.doesNotMatch(home.snowLine({depth:'1 cm',where:'<source>'}),/<source>|24 h/);
});

test('Le suivi des tuiles ignore les favoris masqués, sauf pour la tuile Alerte explicite',()=>{
    const {radarEntries}=require('../app/src/main/assets/web/home.js');
    const gps=rows[0],primary=rows[1],other={key:'other',place:{name:'La Roche-sur-Foron'}};
    assert.deepEqual(radarEntries([gps,other],primary,false),[gps,other]);
    assert.deepEqual(radarEntries([gps,other],primary,true),[primary,gps,other]);
    assert.deepEqual(radarEntries([other,primary],primary,true),[primary,other]);
    assert.deepEqual(radarEntries([],primary,false),[]);
});

test('Radar de station · coordonnées de la commune si associée, sinon départ des pistes',()=>{
    const {radarEntries}=require('../app/src/main/assets/web/home.js');
    const base=[45.9,6.6,1120],station={name:'Station',areas:[{points:[base,[46,6.65,2120]]}]};
    const [paired,ski]=radarEntries([{...rows[1],station},{key:'ski:seul',station}]);
    assert.equal(paired.place,rows[1].place);
    assert.deepEqual(ski.place,{latitude:45.9,longitude:6.6,elevation:1120,name:'Station',base});
});

test('Le bouton d’alerte garde son propre lieu, change de phase et disparaît sans écho',()=>{
    const {showAlert}=create({escape:t=>t,icon:t=>'<svg>'+t+'</svg>'});
    const button={dataset:{},setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];}};
    const node={querySelector:s=>s==='.place-alert'?button:null};
    const info={short:'Pluie dans 12 min',title:'Pluie probable',detail:'Radar · ≈ 12 min',kind:'rain'};
    let selected;
    const open=place=>selected=place;
    const a=rows[1].place,b={name:'Pers-Jussy'};
    showAlert(node,info,a,open);
    assert.equal(button.hidden,false);
    assert.match(button['aria-label'],/Reignier-Ésery, Pluie probable, Radar/);
    assert.match(button.innerHTML,/<span class="delay">12 min<\/span>/);
    button.onclick();assert.equal(selected,a);
    showAlert(node,info,b,open);
    button.onclick();assert.equal(selected,b);
    showAlert(node,{...info,kind:'snow',short:'Neige à proximité'},b,open);
    assert.match(button.innerHTML,/snowflake/);
    assert.doesNotMatch(button.innerHTML,/Pluie/);
    showAlert(node,null,b,open);
    assert.equal(button.hidden,true);
    assert.equal(button.onclick,null);
    assert.equal(button['aria-label'],undefined);
    assert.equal(button.dataset.label,undefined);
    assert.doesNotThrow(()=>showAlert(undefined,info,b,open));
});
