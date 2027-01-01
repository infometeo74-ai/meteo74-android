const test=require('node:test');
const assert=require('node:assert/strict');
const mod=import('../supabase/functions/meteo74-observations/snow-air-history.mjs');
const minute=60000,hour=60*minute,end=Date.UTC(2027,0,1,9),now=end+10*minute;
const site={id:'mf-74256001',lon:6.640333,lat:45.931667,alt:542,source:'Météo-France · LiveStation',
 time:end-6*minute,values:{temp:1.3,rain:.2}};
const obs=(time,t)=>({reference_time:new Date(time).toISOString(),t:273.15+t});
const archive=data=>({station:74256001,availableKeys:['t'],data});
const response=payload=>async()=>Response.json(payload);
const active=(time,extra={})=>[{...site,time,tempUse:'reference',...extra}];
const prior={stations:[site],readings:{74256001:[[site.time,.2]]}};

test('Un échantillon de référence par heure UTC, sans décaler les mesures de pluie',async()=>{
 const {snowAirCache,publicSnowAir}=await mod;
 const before=structuredClone(prior),cache=snowAirCache(prior,[],now);
 assert.deepEqual(publicSnowAir(cache,now,active(now)),[{id:site.id,lat:site.lat,lon:site.lon,alt:site.alt,values:[[end,1.3]]}]);
 const at=time=>({...site,time,values:{temp:0}});
 const better=snowAirCache(cache,[at(end+2*minute)],now);
 const later=snowAirCache(better,[{...site,time:end+6*minute}],now);
 assert.deepEqual(publicSnowAir(later,now,active(now))[0].values,[[end,0]]);
 assert.deepEqual(publicSnowAir(later,end+24*hour,active(end+24*hour)),[]);
 assert.deepEqual(publicSnowAir(snowAirCache(later,[{...site,alt:900}],now),now,active(now,{alt:900}))[0].values,[[end,1.3]]);
 assert.deepEqual(prior,before);
});

test('Les observations futures, hors département ou hors tolérance ne sont pas publiées',async()=>{
 const {snowAirCache,publicSnowAir}=await mod;
 for(const patch of [{id:'mf-73001001'},{id:'mf-74256'},{id:'mf-74256001/extra'},{id:'wl-74256001'},
  {source:'WeatherLink'},{outside:true},{tempUse:'indicative'},{values:{temp:null}},{values:{temp:273.15}},
  {time:now+1},{time:end-21*minute},{time:end-2*hour},{lat:48},{alt:null}]){
  const cache=snowAirCache(null,[{...site,...patch}],now);
  assert.deepEqual(publicSnowAir(cache,now,active(now)),[],JSON.stringify(patch));
 }
 const station={...site,time:end-20*minute};
 assert.deepEqual(publicSnowAir(snowAirCache(null,[station],end-1),end-1,active(end-1)),[]);
 assert.deepEqual(publicSnowAir(snowAirCache({stations:[station]},[],now),now,active(now))[0].values,[[end,1.3]]);
});

test('Archive LiveStation en kelvins, doublons cohérents fusionnés et conflits écartés',async()=>{
 const {prefillSnowAir,snowAirCache,publicSnowAir}=await mod;
 const a=end-11*hour,b=a+hour;
 const data=[obs(a+3*minute,1.3),obs(a+3*minute,1.5),obs(a+15*minute,5),
  obs(b,10),obs(b,-1),obs(b-6*minute,.8),obs(end-24*hour,-5),obs(now+minute,-20),
  obs(end-hour+21*minute,0),{reference_time:'2027-01-01T04:00:00',t:273.15}];
 const batch=await prefillSnowAir(prior,now,true,{},response(archive(data)));
 const output=publicSnowAir(snowAirCache(prior,[site],now,batch),now,active(now));
 assert.deepEqual(output[0].values,[[a,1.4],[b,.8],[end,1.3]]);
 for(const invalid of [{station:74256002},{availableKeys:['rr_per']},{data:[{...obs(a,1),t:1}]}]){
  const rejected=await prefillSnowAir(prior,now,true,{},response({...archive(data),...invalid}));
  assert.deepEqual(rejected[0].values,[]);
 }
});

test('L’historique glisse sur 24 heures UTC et garde les deux heures locales identiques en octobre',async()=>{
 const {prefillSnowAir,snowAirCache,publicSnowAir}=await mod;
 const t=Date.UTC(2026,9,25,11),state={stations:[{...site,time:t}]};
 const rows=Array.from({length:36},(_,i)=>obs(t-i*hour,i));
 const request=response(archive(rows));
 const fill=await prefillSnowAir(state,t,true,{},request);
 const cache=snowAirCache(state,[],t,fill),values=publicSnowAir(cache,t,active(t))[0].values;
 assert.equal(values.length,24);
 assert.deepEqual(values.slice(12,14),[[Date.UTC(2026,9,25,0),11],[Date.UTC(2026,9,25,1),10]]);
 assert.equal(publicSnowAir(cache,t+hour,active(t+hour))[0].values.length,23);
 assert.equal(publicSnowAir(cache,t+hour,active(t+hour))[0].values.at(-1)[1],site.values.temp);
});

test('Un seul lot sous bail, priorité au gel en basse altitude et temporisation des tentatives',async()=>{
 const {prefillSnowAir,snowAirCache}=await mod;
 const stations=Array.from({length:7},(_,i)=>({...site,id:'mf-7425600'+i,values:{temp:i}}));
 stations.push({...site,id:'mf-74256009',alt:3700,values:{temp:0}});
 const prev={stations},calls=[];
 async function request(url,options){
  calls.push([url,options.signal]);
  throw Error('Relais indisponible');
 }
 await prefillSnowAir(null,now,true,{},request);
 await prefillSnowAir(prev,now,false,{},request);
 assert.equal(calls.length,0);
 const batch=await prefillSnowAir(prev,now,true,{},request);
 assert.equal(calls.length,4);
 assert.deepEqual(calls.map(c=>c[0]),stations.slice(0,4).map(s=>'https://meteo.kstl.fr/api/station/'+s.id.slice(3)+'/obs-120h?keys=t'));
 assert.ok(calls.every(c=>c[1] instanceof AbortSignal));
 const cache={stations,...snowAirCache(prev,stations,now,batch)};
 const next=await prefillSnowAir(cache,now+6*minute,true,{},request);
 assert.equal(next.length,4);
 assert.ok(next.every(b=>!batch.some(a=>a.site.id===b.site.id)));
 const limit=await prefillSnowAir(prev,now,true,{},async()=>new Response(null,{status:429}));
 const paused={stations,...snowAirCache(prev,stations,now,limit)};
 assert.deepEqual(await prefillSnowAir(paused,now+6*minute,true,{},request),[]);
 assert.equal(calls.length,8);
});

test('Un capteur déclassé, absent ou déplacé disparaît du flux public',async()=>{
 const {snowAirCache,publicSnowAir}=await mod;
 const cache=snowAirCache(null,[site],now);
 for(const current of [[],[site],active(now,{tempUse:'excluded'}),active(now,{tempUse:'local'}),
  active(now,{values:{}}),active(now,{lon:6.65}),active(now,{alt:710})])
  assert.deepEqual(publicSnowAir(cache,now,current),[]);
 assert.deepEqual(publicSnowAir(cache,now,active(now))[0].values,[[end,1.3]]);
});

test('Les erreurs de format du cache restent confinées à la série de température',async()=>{
 const {prefillSnowAir,snowAirCache,publicSnowAir}=await mod;
 const broken={...site,values:[null,[],{},17,[end,3,50*minute],[end-1,2,0],[end-2*hour,4,0],[end,null,0]]};
 for(const snowAir of [null,{},'incorrect',[null,{},false,{...site,values:7}]]){
  const previous={...prior,snowAir};
  assert.deepEqual(publicSnowAir(previous,now,active(now)),[]);
  const failed=await prefillSnowAir(previous,now,true,{},response(null));
  const result=snowAirCache(previous,[site],now,failed);
  assert.deepEqual(publicSnowAir(result,now,active(now))[0].values,[[end,1.3]]);
 }
 const damaged={snowAir:[broken,broken],snowAirPause:now+40*hour};
 const result=snowAirCache(damaged,[site],now);
 assert.deepEqual(publicSnowAir(result,now,active(now))[0].values,[[end-2*hour,4],[end,1.3]]);
});

test('Les températures des deux jours restent distinctes sans requête supplémentaire',async()=>{
 const {prefillSnowAir,snowAirCache,publicSnowAir}=await mod;
 const data=Array.from({length:50},(_,i)=>obs(end-i*hour,i<24?2:-4));
 const batch=await prefillSnowAir(prior,now,true,{},response(archive(data)));
 const cache=snowAirCache(prior,[],now,batch);
 const two=publicSnowAir(cache,now,active(now),48)[0].values;
 assert.equal(two.length,48);
 assert.deepEqual(two[0],[end-47*hour,-4]);
 assert.deepEqual(two[23],[end-24*hour,-4]);
 assert.deepEqual(two[24],[end-23*hour,2]);
 assert.deepEqual(two.slice(24),publicSnowAir(cache,now,active(now))[0].values);
 const filled={stations:[site],snowAir:cache.snowAir.map(s=>({...s,retryAt:0}))};
 let calls=0;
 const request=async()=>{calls++;return Response.json(archive(data));};
 await prefillSnowAir(filled,now,true,{},request);
 assert.equal(calls,0);
 filled.snowAir[0].values=filled.snowAir[0].values.slice(0,24);
 await prefillSnowAir(filled,now,true,{},request);
 assert.equal(calls,1);
});
