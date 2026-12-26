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
test('La frise affiche au plus six heures et ne reste pas visible pour une station',()=>{
    const nodes={'home-outlook':{},'home-hourly':{dataset:{}},'home-forecast':{dataset:{}}};
    const C={hours:d=>d.hours,date:String,fmt:String};
    const home=create({$:k=>nodes[k],C,icon:()=>'',weather:()=>'',escape:String});
    home.renderHourly(rows[1],{hours:Array.from({length:10},(_,time)=>({time,temperature:time+5}))});
    assert.equal(nodes['home-outlook'].hidden,false);
    assert.equal(nodes['home-hourly'].innerHTML.match(/class="home-hour"/g).length,6);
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
