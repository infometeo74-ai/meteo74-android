const test=require('node:test');
const assert=require('node:assert/strict');
const reserve=require('../app/src/main/assets/web/map-reserve');
const Field=require('../app/src/main/assets/web/observations-field');
const H=3600000,T=Date.UTC(2026,9,25,3),signal=new AbortController().signal;
const iso=t=>new Date(t).toISOString().slice(0,16);
function sample(hours){
 const q=new URL(reserve.url(T,hours)).searchParams;
 const lat=q.get('latitude').split(',').map(Number),lon=q.get('longitude').split(',').map(Number);
 const times=Array.from({length:hours+11},(_,i)=>i-hours+1);
 assert.equal(lat.length,42);
 assert.equal(q.get('models'),'meteoswiss_icon_ch1');
 assert.equal(q.get('timezone'),'GMT');
 assert.equal(q.get('start_hour'),iso(T+times[0]*H));
 assert.equal(q.get('end_hour'),iso(T+11*H));
 return lat.map((latitude,k)=>({latitude,longitude:lon[k],elevation:1200+k,utc_offset_seconds:0,
  hourly_units:{temperature_2m:'°C',relative_humidity_2m:'%',wind_speed_10m:'km/h',
   precipitation:'mm',snow_depth:'m',snowfall:'cm',snowfall_height:'m'},
  hourly:{time:times.map(i=>iso(T+i*H)),temperature_2m:times.map(i=>i/2),
   relative_humidity_2m:times.map(()=>k?90:100),wind_speed_10m:times.map(()=>0),
   precipitation:times.map(i=>i===0?5:[-47,-24,-23].includes(i)?1:0),
   snowfall:times.map(i=>[-47,-24,-23].includes(i) ? .7 : 0),snowfall_height:times.map(()=>900),
   snow_depth:times.map(()=>.8)}}));
}
function client(fetchJSON,cache={}){
 const storage={get:(k,d)=>cache[k]??d,set:(k,v)=>cache[k]=JSON.parse(JSON.stringify(v))};
 return reserve.create({storage,fetchJSON,Field});
}
test('La réserve passe de 24 à 48 h uniquement sur demande, avec deux jours UTC sans chevauchement',async()=>{
 const cache={},calls=[];
 const c=client(async url=>{calls.push(url);return sample(calls.length===1?24:48);},cache);
 assert.equal(await c.request(T,signal,T),true);
 assert.equal(await c.request(T,signal,T,24),false);
 const before=c.get('retained24',T);
 assert.ok(before.reserve&&before.fresh.context.rows.length===42);
 assert.equal(before.previousFresh,undefined);
 assert.equal(c.get('retained48',T),null);
 const legacy=c.get('fresh',T);
 assert.equal(await c.request(T,signal,T,48),true);
 assert.deepEqual(c.get('retained24',T),before);
 assert.deepEqual(c.get('fresh',T),legacy);
 assert.equal(c.get('snow',T).values.snow[0],80);
 assert.equal(await c.request(T,signal,T,24),false);
 assert.equal(await c.request(T,signal,T,48),false);
 assert.deepEqual(calls,[reserve.url(T),reserve.url(T,48)]);
 const offline=client(null,cache);
 for(let i=0;i<12;i++){
  const at=T+i*H,current=offline.get('retained48',at),previous=current.previousFresh;
  assert.equal(current.time,at);
  assert.equal(previous.time,at-24*H);
  const gross=offline.get('previousFresh',at);
  assert.equal(gross.time,at-24*H);
  assert.deepEqual(gross.values.snow,previous.fresh.values);
  assert.equal(gross.reserve,true);
  assert.equal(previous.previousFresh,undefined);
  const rows=[];
  for(const g of [previous,current]){
   assert.equal(g.fresh.context.time,g.time);
   assert.equal(g.fresh.hours,24);
   assert.equal(g.fresh.context.rows.length,42);
   assert.ok(g.fresh.context.rows.every(row=>row.length===24&&row.every(h=>h.length===6)));
   rows.push(...g.fresh.context.rows[0]);
  }
  assert.deepEqual(rows.map(h=>h[4]),Array.from({length:48},(_,k)=>(k+i-47)/2));
  assert.ok(rows.every(h=>h[4]===h[5]));
  assert.ok(current.fresh.context.rows[1].every(h=>h[5]<h[4]));
 }
 const {fresh,previousFresh}=offline.get('retained48',T);
 assert.deepEqual(fresh.context.rows[0][23].slice(2),[5,0,0,0]);
 assert.equal(fresh.context.rows[0][0][3],2);
 assert.equal(fresh.values[0],2);
 assert.equal(previousFresh.fresh.values[0],4);
 for(const at of [T-H,T+1,T+12*H])assert.equal(offline.get('retained48',at),null);
});
test('Une heure ou une unité manquante ne devient ni une heure sèche ni un faux cumul de 48 h',async()=>{
 const data=sample(48);
 data[0].hourly.snowfall[0]=null;
 data[1].hourly_units.precipitation='cm';
 data[2].hourly.relative_humidity_2m[47]=null;
 const c=client(async()=>data);
 await c.request(T,signal,T,48);
 const g=c.get('retained48',T);
 assert.equal(g.previousFresh.fresh.values[0],null);
 assert.equal(g.previousFresh.fresh.context.rows[0][0],null);
 assert.ok(g.fresh.context.rows[1].every(h=>h===null));
 assert.equal(g.fresh.context.rows[2][23],null);
 assert.equal(g.fresh.values[0],2);
 assert.equal(c.get('temp',T).values.temp[1],0);
 assert.equal(c.get('retained48',T+H).previousFresh.fresh.values[0],4);
 const incomplete=sample(48);
 for(const p of incomplete)p.hourly.temperature_2m[0]=null;
 const d=client(async()=>incomplete);
 await d.request(T,signal,T,48);
 assert.equal(d.get('retained48',T),null);
 assert.ok(d.get('retained24',T));
 assert.ok(d.get('retained48',T+H));
});
test('Une réponse trop courte laisse la réserve 24 h disponible et utilisable hors ligne',async()=>{
 const cache={},c=client(async()=>sample(24),cache);
 await c.request(T,signal,T,24);
 await assert.rejects(c.request(T,signal,T,48),/Maille/);
 const saved=client(null,cache);
 assert.ok(saved.get('retained24',T));
 assert.equal(saved.get('retained48',T),null);
});
test('Une réponse 24 h tardive ne remplace pas la réserve 48 h déjà reçue',async()=>{
 let finish;
 const c=client(url=>url===reserve.url(T,48)?sample(48):new Promise(resolve=>{finish=resolve;}));
 const pending=c.request(T,signal,T,24);
 assert.equal(await c.request(T,signal,T,48),true);
 finish(sample(24));
 assert.equal(await pending,false);
 assert.ok(c.get('retained48',T));
});
test('Les chutes de la veille restent dans les 48 h même après un redoux pluvieux',async()=>{
 const data=sample(48);
 for(const [k,p] of data.entries()){
  const h=p.hourly;
  h.temperature_2m.fill(-4);h.relative_humidity_2m.fill(100);
  h.snowfall.fill(0);h.precipitation.fill(0);
  h.snowfall[23]=3.5;h.precipitation[23]=5;
  if(k===1){h.temperature_2m.fill(9,24);h.precipitation.fill(2,24);}
 }
 const c=client(async()=>data);
 await c.request(T,signal,T,48);
 const daily=c.get('fresh',T);
 const first=c.get('previousFresh',T);
 const full=Field.twoDaySnowFrame(daily,first);
 assert.ok(daily.values.snow.every(v=>v===0));
 assert.ok(full.previousDay.values.snow[0]>0);
 assert.equal(full.previousDay.values.snow[1],full.previousDay.values.snow[0]);
 assert.equal(full.previousDay.values.snow.filter(Number.isFinite).length,42);
});
test('Un ancien cache sans profil sert les autres cartes avant la mise à niveau sur demande',async()=>{
 const cache={},seed=client(async()=>sample(24),cache);
 await seed.request(T,signal,T);
 delete cache['obs-reserve-v1'].profiles;
 const c=client(async()=>sample(24),cache);
 assert.equal(c.get('retained24',T),null);
 assert.equal(c.get('snow',T).values.snow[0],80);
 assert.equal(await c.request(T,signal,T),false);
 assert.equal(await c.request(T,signal,T,24),true);
 assert.ok(c.get('retained24',T));
 assert.equal(c.get('retained48',T),null);
});
