const test=require('node:test');
const assert=require('node:assert/strict');
const V=require('../app/src/main/assets/web/vigilance-places.js');
const {stations}=require('../app/src/main/assets/web/snow-stations.js');
const photos=require('../app/src/main/assets/web/places-data.js');
const resort=(id,level=0,area=0)=>({station:stations.find(s=>s.id===id),area,level});

test('Les 96 départements possèdent un libellé et un lien officiels propres',()=>{
 const labels=new Set(),urls=new Set();
 for(const code of [...Array.from({length:95},(_,i)=>i+1).filter(k=>k!==20),'2A','2B']){
  const label=V.name(code),url=V.url(code);
  assert.equal(V.department({admin2:label}),String(code).padStart(2,'0'));
  assert.match(url,/^https:\/\/vigilance\.meteofrance\.fr\/fr\/[a-z-]+$/);
  labels.add(label);urls.add(url);
 }
 assert.equal(labels.size,96);assert.equal(urls.size,96);
 for(const [code,slug] of [['74','haute-savoie'],['01','ain'],['2a','corse-du-sud'],['90','terr-de-belfort'],['93','seine-st-denis']])
  assert.equal(V.url(code),'https://vigilance.meteofrance.fr/fr/'+slug);
 assert.equal(V.url('../'),'https://vigilance.meteofrance.fr/fr/');
 assert.equal(V.name('20'),'');
});

test('Le code INSEE local suit chaque commune du catalogue, y compris les favoris sans réseau',()=>{
 for(const item of photos.items){
  const [longitude,latitude]=item.point;
  const entry={place:{name:item.name,latitude,longitude,country_code:'FR'}};
  assert.equal(V.department(entry),'74');
  assert.equal(V.commune(entry),item.code,item.name);
 }
 const chaucisse={name:'Chaucisse',latitude:45.82758,longitude:6.48383};
 assert.equal(V.commune(chaucisse),'73262');
 assert.equal(V.department(chaucisse),'73');
 assert.equal(V.commune({place:{name:'Reignier-Ésery',latitude:46.1368,longitude:6.2702}}),'74220');
 assert.equal(V.department({country_code:'FR',admin2:'Département de la Haute-Savoie'}),'74');
 assert.equal(V.department({country_code:'FR',admin2:'Savoie'}),'73');
 assert.equal(V.department({code:'2B033'}),'2B');
 assert.equal(V.department({codeDepartement:'974'}),null);
 assert.equal(V.department({code:'74220',codeDepartement:'73'}),null);
 assert.equal(V.department({place:{country_code:'CH'},station:resort('chamonix-mont-blanc').station}),null);
 assert.equal(V.department({id:'mf-01033003'}),'01');
 assert.equal(V.department({id:'mf-74290003'}),'74');
});

test('Les 211 points alpins et nordiques ont leur propre rattachement ou restent hors couverture',async()=>{
 let downloads=0;
 const fetch=()=>{downloads++;return [];};
 for(const station of stations)for(const [area,a] of station.areas.entries())for(const [level] of a.points.entries()){
  const p={station,area,level},d=await V.resolve(p,fetch),id=await V.municipality(p,fetch);
  if(station.region>=8||level===1&&['avoriaz','montriond-ardent'].includes(station.id)){
   assert.equal(d,null);assert.equal(id,null);
  }else{
   assert.ok(id,station.id);assert.equal(d,id.slice(0,2));
  }
 }
 assert.equal(downloads,0);
 assert.equal(V.department(resort('combloux')),'74');
 assert.equal(V.department(resort('combloux',1)),'73');
 assert.equal(V.department(resort('praz-sur-arly',1)),'74');
 assert.equal(V.department(resort('fond-chapelle-des-bois')),'25');
 assert.equal(V.department(resort('monts-jura')),'01');
 assert.equal(V.department(resort('les-rousses')),'39');
 assert.equal(V.commune(resort('fond-les-moises')),'74140');
 assert.equal(V.commune(resort('chamonix-mont-blanc',1,3)),'74290');
 assert.equal(V.commune(resort('chamonix-mont-blanc',0,3)),'74056');
});

test('La résolution GPS, les pays voisins et les coordonnées non identifiées ne génèrent pas de requête',async()=>{
 let calls=0;
 const place={name:'Ma position',latitude:46.1,longitude:6.1};
 const gps={key:'location',place:{...place,country_code:'FR',code:'74220',codeDepartement:'74'}};
 assert.equal(V.department(gps),'74');assert.equal(V.commune(gps),'74220');
 for(const p of [{key:'location',place},place,{...place,country_code:'ch',admin2:'Haute-Savoie'},
     {...place,country:'Italie',code:'74220'},{...place,id:'smn-GVE'},{...place,id:'crea-22',outside:true},
     {...place,country_code:'FR',latitude:NaN}]){
  assert.equal(await V.resolve(p,()=>calls++),null);
  assert.equal(await V.municipality(p,()=>calls++),null);
 }
 assert.equal(calls,0);
});

test('Une seule interrogation pour le point exact, jamais le code d’un autre favori proche',async()=>{
 const p={latitude:45.91,longitude:6.23,country_code:'FR'};
 let count=0;
 const fetch=async src=>{
  count++;
  const url=new URL(src);
  assert.equal(url.origin,'https://geo.api.gouv.fr');
  assert.equal(url.searchParams.get('lon'),'6.23');
  assert.equal(url.searchParams.get('lat'),'45.91');
  return [{code:'74220',codeDepartement:'74'}];
 };
 assert.deepEqual(await Promise.all([V.resolve(p,fetch),V.municipality(p,fetch)]),['74','74220']);
 assert.equal(V.department(p),'74');assert.equal(V.commune(p),'74220');
 assert.equal(await V.municipality(p,fetch),'74220');assert.equal(count,1);
 assert.equal(V.commune({...p,longitude:6.23001}),null);
 assert.equal(V.commune({...p,country_code:'CH'}),null);
});

test('Le département connu évite un appel, seul le besoin du code communal le déclenche',async()=>{
 const p={latitude:45.95,longitude:6.22,country_code:'FR',admin2:'Haute-Savoie'};
 let calls=0;
 const fetch=async()=>{calls++;return [{code:'74220',codeDepartement:'74'}];};
 assert.equal(await V.resolve(p,fetch),'74');assert.equal(calls,0);
 assert.equal(await V.municipality(p,fetch),'74220');assert.equal(calls,1);
 assert.equal(V.commune(p),'74220');
});

test('Une erreur, une annulation ou des résultats ambigus ne laissent pas de fausse attribution en mémoire',async()=>{
 const p={latitude:46.11,longitude:6.211,country_code:'FR'};
 const ctl=new AbortController();
 for(const fetch of [()=>Promise.reject(Error()),()=>[],()=>[{code:'74220',codeDepartement:'73'}],
    ()=>[{code:'74220'},{code:'74221'}],()=>{ctl.abort();return [{code:'74220'}];}]){
  assert.equal(await V.resolve(p,fetch,ctl.signal),null);
  assert.equal(V.department(p),null);assert.equal(V.commune(p),null);
 }
 assert.equal(await V.resolve(p,()=>[{code:'74220'}]),'74');
});
