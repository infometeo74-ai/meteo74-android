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
test('Le récapitulatif résume les six prochaines heures et ne reste pas visible pour une station',()=>{
    const nodes={'home-outlook':{},'home-hourly':{dataset:{}},'home-forecast':{dataset:{}}};
    const C={hours:d=>d.hours,date:String,fmt:String};
    const home=create({$:k=>nodes[k],C,icon:()=>'',weather:()=>'',escape:String});
    home.renderHourly(rows[1],{hours:Array.from({length:10},(_,time)=>({time,temperature:time+5,precip:1}))});
    assert.equal(nodes['home-outlook'].hidden,false);
    assert.match(nodes['home-hourly'].innerHTML,/5° à 10°/);
    assert.match(nodes['home-hourly'].innerHTML,/6 mm/);
    assert.doesNotMatch(nodes['home-hourly'].innerHTML,/class="home-hour"/);
    assert.equal(nodes['home-forecast'].dataset.place,keys[1]);
    home.renderHourly(rows[2]);
    assert.equal(nodes['home-outlook'].hidden,true);
    assert.equal(nodes['home-hourly'].innerHTML,'');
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
