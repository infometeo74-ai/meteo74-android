const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const web=path.resolve(__dirname,'../app/src/main/assets/web');
const Field=require(path.join(web,'observations-field')),R=Field.regional();
const reserve=require(path.join(web,'map-reserve'));
const H=3600000,T=Date.UTC(2026,9,25,0);
function sample(time=T){
 const u=new URL(reserve.url(time)),args=u.searchParams;
 assert.equal(u.origin,'https://api.open-meteo.com');
 assert.equal(args.get('models'),'meteoswiss_icon_ch1');
 assert.equal(args.get('timezone'),'GMT');
 assert.equal(args.get('elevation'),Array(42).fill('nan').join(','));
 const lat=args.get('latitude').split(',').map(Number),lon=args.get('longitude').split(',').map(Number);
 const dates=Array.from({length:35},(_,i)=>new Date(time+(i-23)*H).toISOString().slice(0,16));
 assert.equal(args.get('start_hour'),dates[0]);
 assert.equal(args.get('end_hour'),dates.at(-1));
 const hours=v=>dates.map(()=>v);
 return lat.map((latitude,i)=>({latitude,longitude:lon[i],elevation:820,utc_offset_seconds:0,
  hourly_units:{temperature_2m:'°C',relative_humidity_2m:'%',wind_speed_10m:'km/h',wind_gusts_10m:'km/h',
   pressure_msl:'hPa',precipitation:'mm',snow_depth:'m',snowfall:'cm',snowfall_height:'m'},
  hourly:{time:dates,temperature_2m:dates.map((_,j)=>j-23),relative_humidity_2m:hours(87),
   wind_speed_10m:hours(15),wind_gusts_10m:hours(35),pressure_msl:hours(1017),
   precipitation:hours(0),snow_depth:hours(.48),snowfall:hours(0),snowfall_height:hours(900)}}));
}
function client(fetchJSON,cache={}){
 const storage={get:(k,d)=>cache[k]??d,set:(k,v)=>cache[k]=JSON.parse(JSON.stringify(v))};
 return reserve.create({Field,storage,fetchJSON});
}
test('Une seule requête sans en-tête de service, huit cartes et douze heures exactes après redémarrage',async()=>{
 const signal=new AbortController().signal,cache={'obs-v3-model':{time:T-H}},calls=[];
 const c=client(async(...args)=>{calls.push(args);return sample();},cache);
 assert.equal(await c.request(T,signal,T),true);
 assert.equal(await c.request(T,signal,T),false);
 assert.deepEqual(calls,[[reserve.url(T),signal,15000]]);
 assert.deepEqual(cache['obs-v3-model'],{time:T-H});
 const saved=client(null,cache);
 for(let i=0;i<12;i++){
  const time=T+i*H;
  assert.equal(saved.get('temp',time).values.temp[0],i);
  assert.equal(saved.get('rain',time).values.rain[0],0);
  assert.equal(saved.get('snow',time).values.snow[0],48);
  assert.equal(saved.get('fresh',time).values.snow[0],0);
  for(const key of ['temp','rain','wind','gust','humidity','pressure','snow','fresh']){
   const g=saved.get(key,time);
   assert.equal(g.time,time);
   assert.ok(g.reserve&&Field.hasModel(key==='fresh'?'snow':key,g));
  }
 }
 for(const time of [T-H,T+1,T+12*H])assert.equal(saved.get('temp',time),null);
});
test('Le secours recouvre les vallées et le massif du Mont-Blanc sans capteur local',async()=>{
 const api=client(async()=>sample());
 await api.request(T,new AbortController().signal,T);
 const bytes=fs.readFileSync(path.join(web,'assets/forecast/altitudes.bin'));
 const dem=R.terrain(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength/2));
 const distance=new Int16Array(bytes.buffer,bytes.byteOffset+dem.length*2,dem.length);
 for(let i=0;i<dem.length;i++)if(distance[i]<600)dem[i]|=32768;
 const output=R.regionalSurface('temp',dem,[],api.get('temp',T),null,T);
 assert.ok(dem.some(z=>z&32768));
 assert.ok(output.values.every((v,i)=>!(dem[i]&32768)||Number.isFinite(v)));
 assert.ok(output.values[R.indexAt(6.865,45.833)]<output.values[R.indexAt(6.14,46.2)]);
});
test('La grille 24 h de secours couvre les quatre côtés sans modifier le cumul central',async()=>{
 const values=sample();
 for(const p of values){p.hourly.snowfall[23]=2;p.hourly.snowfall_height[23]=500;}
 const api=client(async()=>values);
 await api.request(T,new AbortController().signal,T);
 const bytes=new Uint8Array(fs.readFileSync(path.join(web,'assets/forecast/altitudes.bin'))).buffer;
 const {fade}=require(path.join(web,'forecast-temperature'));
 const n=132;
 const central=Field.freshSnowFrame({...Field.grid,nx:12,ny:11,time:T,snowElevation:Array(n).fill(1000),
  fresh:{hours:24,values:Array(n).fill(12),levels:Array(n).fill([[600,12]])}});
 const original=R.localSnow(bytes,central,[],T,null,fade);
 const extended={...central,region:api.get('fresh',T)};
 const args=[bytes,extended,[],T,null,fade];
 const prepared=structuredClone(R.regionalSnow(...args,{prepare:true}));
 const result=R.regionalSnow(...args,{prepared});
 let count=0;
 for(let i=0;i<original.values.length;i++)if(Number.isFinite(original.values[i])){
  assert.equal(result.values[i],original.values[i]);count++;
 }
 assert.ok(count>17000);
 for(const [x,y] of [[6.2,46.6],[7.3,46.1],[6.62,45.45],[5.6,46.12]]){
  assert.ok(Number.isNaN(original.at(x,y,1000)));
  assert.ok(result.fade(x,y)>0&&result.at(x,y,1000)>0);
 }
 assert.equal(result.at(6.2,46.6,300),0);
 assert.equal(result.fade(5,45.12),0);
});
test('Des points, des heures ou des unités erronés ne fabriquent aucune mesure',()=>{
 for(const bad of [a=>a.pop(),a=>a.reverse(),a=>a[0].utc_offset_seconds=7200,
   a=>a[1].hourly.time[23]='2025-01-01T10:00',a=>a[2].elevation=null]){
  const data=sample();bad(data);assert.throws(()=>reserve.decode(data,T));
 }
 const input=sample();
 input[0].hourly_units.wind_speed_10m='m/s';
 input[1].hourly.snow_depth[23]=-1;
 input[2].hourly.snowfall[0]=null;
 input[3].hourly.snowfall[23]=.7;
 const [first,second]=reserve.decode(input,T);
 assert.equal(first.values.wind[0],null);
 assert.equal(first.values.snow[1],null);
 assert.equal(first.fresh.values[2],null);
 assert.equal(second.fresh.values[2],0);
 assert.ok(first.fresh.values[3]>0);
 assert.equal(first.fresh.levels[3][0][0],900);
 assert.ok(first.values.temp.every(Number.isFinite));
});
test('Une grille régionale déjà reçue reste prioritaire à son heure, même si les tranches ne sont pas contiguës',async()=>{
 const cache={},c=client(async()=>sample(),cache);
 await c.request(T,new AbortController().signal,T);
 const g={nx:18,ny:17,west:5,east:7.73,south:45.1,north:47,elevation:Array(306).fill(990),values:{temp:Array(306).fill(7)}};
 c.remember(T,[1,3,5].map(i=>({...g,time:T+i*H})));
 const saved=client(null,cache);
 assert.equal(saved.get('temp',T+H).nx,18);
 assert.equal(saved.get('temp',T+2*H).nx,7);
 assert.equal(saved.get('temp',T+5*H).nx,18);
 assert.equal(saved.get('temp',T+6*H).nx,7);
 assert.equal(saved.get('wind',T+H).nx,7);
 assert.equal(saved.get('fresh',T+H).nx,7);
 cache['obs-upcoming-v1'].frames[0].elevation=[];
 assert.equal(client(null,cache).get('temp',T+H).nx,7);
});
test('Les erreurs de quota persistent dix minutes, une annulation ne bloque pas la reprise',async t=>{
 let now=T; t.mock.method(Date,'now',()=>now);
 const cache={},signal=new AbortController().signal;
 let calls=0;
 const down=client(async()=>{calls++;throw Error('429');},cache);
 await assert.rejects(down.request(T,signal,T));
 const c=client(async()=>{calls++;return sample();},cache);
 now+=599999;assert.equal(await c.request(T,signal,now),false);assert.equal(calls,1);
 now++;assert.equal(await c.request(T,signal,now),true);
 const ctl=new AbortController();
 const late=client(async()=>{ctl.abort();return sample();});
 assert.equal(await late.request(T,ctl.signal,now),false);
 assert.equal(late.get('temp',T),null);
 assert.equal(await late.request(T,signal,now),true);
});

test('Une livraison plus courte conserve les heures déjà reçues sans antidater la grille ni mélanger les altitudes',()=>{
 const cache={},c=client(null,cache);
 const frame=(i,z=800,values={temp:Array(306).fill(i)})=>({time:T+i*H,source:'modèle',
  nx:18,ny:17,west:5,east:7.73,south:45.1,north:47,elevation:Array(306).fill(z),values});
 c.remember(T,[1,2,3,4,5].map(i=>frame(i)));
 c.remember(T+H,[frame(2,800,{wind:Array(306).fill(10)}),frame(3,1200,{wind:Array(306).fill(0)})]);
 const next=client(null,cache);
 assert.equal(next.get('temp',T),null);
 assert.equal(next.get('temp',T+H).values.temp[0],1);
 assert.equal(next.get('temp',T+2*H).values.temp[0],2);
 assert.equal(next.get('wind',T+2*H).values.wind[0],10);
 assert.equal(next.get('temp',T+3*H),null);
 assert.equal(next.get('temp',T+5*H).values.temp[0],5);
 assert.equal(next.get('temp',T+6*H),null);
});
