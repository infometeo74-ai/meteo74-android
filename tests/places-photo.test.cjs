const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../app/src/main/assets/web/core');
const photos=require('../app/src/main/assets/web/places-data');
const catalog=require('../app/src/main/assets/web/snow-stations');
const resorts=require('../app/src/main/assets/web/resort-places').create({C,catalog,photos});
const {match,forEntry,search,photoURL,licenseURL}=require('../app/src/main/assets/web/places-photo');

test('Chaque domaine alpin et nordique peut illustrer sa tuile, y compris sans fiche communale',()=>{
 const ids=new Set(catalog.stations.map(s=>s.id));
 const links=photos.extra.filter(p=>p.stationId);
 assert.equal(links.length,new Set(links.map(p=>p.stationId)).size);
 for(const photo of links)assert.ok(ids.has(photo.stationId),photo.stationId);
 for(const station of catalog.stations){
  const photo=forEntry({station});
  assert.ok(photo,station.id);
  assert.equal(forEntry({station,place:resorts.placeFor(station)}),photo,station.id);
 }
 assert.equal(forEntry({station:{id:'fond-megeve-la-livraz'}}),match(search('Megève')[0]));
 assert.equal(forEntry({station:{id:'inconnu'}}),null);
 assert.equal(forEntry({place:null}),null);
});

test('Les nouveaux lieux ont une photo locale, sans mélanger hameaux, communes, homonymes ou pays',()=>{
 for(const item of photos.extra.filter(i=>!i.stationId)){
  const place=search(item.name)[0];
  assert.equal(match(place),item,item.name);
  assert.equal(place.country_code,item.country_code);
  assert.equal(match({...place,latitude:place.latitude+0.3}),null);
  assert.equal(search(place.name,[place]).filter(p=>match(p)===item).length,1);
 }
 const chalet=search('Chaucisse')[0],commune=search('St Nicolas la Chapelle')[0];
 assert.equal(match(chalet).code,'chaucisse');
 assert.equal(match(commune).code,'saint-nicolas-la-chapelle');
 assert.equal(match({...search('Genève')[0],country_code:'FR'}),null);
 assert.equal(match({name:'Aoste',country_code:'FR',latitude:45.59,longitude:5.60}),null);
 assert.equal(match(search('St Gervais')[0]).name,'Saint-Gervais-les-Bains');
 assert.equal(match(search('Champ inconnu')[0]),null);
});

test('Les images et leurs solutions de repli pointent vers des sources vérifiables et créditées',()=>{
 const items=[...photos.items,...photos.extra];
 assert.equal(items.length,new Set(items.map(i=>i.code)).size);
 for(const i of items){
  assert.match(photoURL(i),/^https:\/\/raw\.githubusercontent\.com\/infometeo74-ai\/meteo74-android\/[a-f0-9]{40}\/lieux-\d+\/[a-z0-9-]+\.webp$/);
  assert.ok(i.author.trim());
  assert.ok(i.license==='Domaine public'||licenseURL(i.license).startsWith('https://creativecommons.org/'),i.code);
  assert.match(i.url,/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
  const fallback=new URL(photoURL(i,960));
  assert.equal(fallback.host,'upload.wikimedia.org');
  assert.equal(decodeURIComponent(fallback.pathname.split('/').at(-2)),decodeURIComponent(i.url.split('File:')[1]).replaceAll(' ','_'));
  if(i.gallery)assert.match(i.position,/^\d+% \d+%$/);
 }
 assert.equal(licenseURL('CC BY-SA 2.0 fr'),'https://creativecommons.org/licenses/by-sa/2.0/fr/');
});
