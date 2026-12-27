const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../app/src/main/assets/web/core.js');
const M=require('../app/src/main/assets/web/forecast-clouds.js');
const start=1798311600;
function fixture(){
 const time=Array.from({length:145},(_,i)=>start+i*3600);
 const data={current:{time:start+60},hourly:{time,temperature_2m:time.map(()=>5),precipitation:time.map(()=>0)},
  daily:{time:time.filter((_,i)=>i%24===0),precipitation_sum:[],temperature_2m_max:[]}};
 const hourly={time:time.slice(0,121)},hourly_units={};
 for(const [id,t,mm,end] of [['meteofrance_arome_france',9,1,42],['meteoswiss_icon_ch1',6,2,30],
  ['meteoswiss_icon_ch2',4,3,114],['icon_seamless',5,4,120]]){
  for(const [key,value] of Object.entries({temperature_2m:t,precipitation:mm,rain:mm,snowfall:0,showers:0,
   weather_code:61,cloud_cover:90,cloud_cover_low:60,cloud_cover_mid:50,cloud_cover_high:20})){
   hourly[key+'_'+id]=hourly.time.map((_,j)=>j<=end?value:null);
   hourly_units[key+'_'+id]=key==='temperature_2m'?'°C':key==='snowfall'?'cm':'mm';
  }
 }
 return {data,comparison:{hourly,hourly_units}};
}
test('regional hours taper and hand over on shorter runs, keeping current and long range',()=>{
 const {data,comparison}=fixture();
 M.check(data,comparison);
 const h=data.hourly;
 assert.ok(h.temperature_2m[1]>h.temperature_2m[42]);
 assert.ok(h.temperature_2m[50]<5);
 assert.deepEqual([0,1,42,43,114,115,121].map(i=>h.precipitation[i]),[0,1,1,3,3,4,0]);
 assert.deepEqual([0,121].map(i=>h.temperature_2m[i]),[5,5]);
 assert.equal(data.daily.precipitation_sum[2],72);
 assert.equal(data.daily.temperature_2m_max[0],Math.max(...h.temperature_2m.slice(0,24)));
});
test('incomplete precipitation group falls back together, excessive temperature is ignored',()=>{
 const {data,comparison}=fixture();
 comparison.hourly.showers_meteofrance_arome_france[1]=null;
 comparison.hourly.temperature_2m_meteofrance_arome_france[1]=80;
 M.check(data,comparison);
 assert.equal(data.hourly.precipitation[1],2);
 assert.ok(data.hourly.temperature_2m[1]<6);
});
test('no comparison, stale run or bad unit leaves the base temperature intact',()=>{
 for(const mode of ['missing','stale','unit']){
  const {data,comparison}=fixture();
  if(mode==='stale')data.current.time+=3600;
  if(mode==='unit')Object.keys(comparison.hourly_units).forEach(k=>comparison.hourly_units[k]='?');
  M.check(data,mode==='missing'?undefined:comparison);
  assert.ok(data.hourly.temperature_2m.every(t=>t===5));
 }
});
test('chart shares future hours only, aligned by timestamp',()=>{
 const {data,comparison}=fixture();
 M.check(data,comparison);
 const rows=[-1,0,2,121].map(i=>({time:start+i*3600,temperature:0,rain:0}));
 C.alignForecast(rows,data.hourly,start);
 assert.deepEqual(rows.map(h=>h.temperature),[0,0,data.hourly.temperature_2m[2],5]);
 assert.deepEqual(rows.map(h=>h.rain),[0,0,1,0]);
});
test('smooth cubic controls remain within hourly endpoints and the gap stays open',()=>{
 const v=[0,5,8,2,null,1,1];
 const {line}=C.temperaturePaths(v,i=>i,y=>y);
 assert.equal((line.match(/M/g)||[]).length,2);
 assert.match(line,/M5\.00 1\.00/);
 const segments=[...line.matchAll(/C([^CM]+)/g)];
 assert.equal(segments.length,4);
 for(const [,points] of segments){
  const [,a,,b,i,y]=points.split(' ').map(Number);
  assert.equal(y,v[i]);
  for(const z of [a,b])assert.ok(z>=Math.min(y,v[i-1])&&z<=Math.max(y,v[i-1]));
 }
});

test('Une mesure directe récente ajuste les premières heures puis son influence disparaît',()=>{
 function temperatures(kind,time){
  const {data,comparison}=fixture();
  M.check(data,comparison,{kind,sites:[{site:{time:time*1000,values:{temp:4}}}]});
  return data.hourly.temperature_2m;
 }
 const base=temperatures('model',start),local=temperatures('reading',start);
 assert.ok(local[1]<base[1]);
 assert.equal(local[0],base[0]);
 assert.deepEqual(local.slice(6),base.slice(6));
 assert.deepEqual(temperatures('reading',start-3600),base);
 assert.deepEqual(temperatures('local',start),base);
});
test('Le cumul inclut la dernière heure du jour et le soleil vient du modèle du ciel',()=>{
 const {data,comparison}=fixture();
 data.hourly.sunshine_duration=data.hourly.time.map(()=>3600);
 comparison.hourly.precipitation_meteofrance_arome_france[24]=7;
 comparison.hourly_units.sunshine_duration_meteofrance_arome_france='s';
 comparison.hourly.sunshine_duration_meteofrance_arome_france=[null,0];
 M.check(data,comparison);
 assert.equal(data.daily.precipitation_sum[0],30);
 assert.equal(data.hourly.sunshine_duration[1],0);
 assert.equal(data.hourly.sunshine_duration[2],null);
});
test('Le climat inclut les années bissextiles et refuse une série incomplète',()=>{
 const climate=require('../app/src/main/assets/web/climate.js');
 const time=Array.from({length:10958},(_,i)=>new Date(Date.UTC(1991,0,i+1)).toISOString().slice(0,10));
 const d={daily:{time},daily_units:{}};
 for(const k of ['temperature_2m_min','temperature_2m_mean','temperature_2m_max','precipitation_sum']){
  d.daily[k]=time.map(()=>1);
  d.daily_units[k]=k==='precipitation_sum'?'mm':'°C';
 }
 const {rows,annual,frost,wet}=climate.summarize(d);
 assert.deepEqual(annual,[1,1,1,365.3]);
 assert.equal(frost,0);assert.equal(wet,365);
 assert.equal(rows.length,12);
 assert.deepEqual(rows[1],[1,1,1,28.3]);
 assert.equal(rows[0][3],31);
 d.daily.precipitation_sum[1]=null;
 assert.throws(()=>climate.summarize(d));
});

test('Le bilan annuel utilise les jours réels et les seuils de gel et de précipitations',()=>{
 const climate=require('../app/src/main/assets/web/climate.js');
 const time=Array.from({length:10958},(_,i)=>new Date(Date.UTC(1991,0,i+1)).toISOString().slice(0,10));
 const d={daily:{time},daily_units:{}};
 for(const k of ['temperature_2m_min','temperature_2m_mean','temperature_2m_max','precipitation_sum']){
  const rain=k==='precipitation_sum';
  d.daily[k]=time.map(t=>t.slice(5,7)==='02'?(rain?1:-12):(rain?0.9:0));
  d.daily_units[k]=rain?'mm':'°C';
 }
 const stats=climate.summarize(d);
 assert.equal(stats.frost,28);
 assert.equal(stats.wet,28);
 assert.equal(stats.annual[1],-0.9);
 assert.equal(stats.annual[3],331.6);
 assert.match(climate.markup(stats),/<tfoot>.*Année/);
});
test('Fiche et carte gardent la pluie régionale au changement d’heure malgré un modèle isolé au soleil',()=>{
 const {data,comparison}=fixture();
 data.current.time=start-900;
 const h=data.hourly;
 h.cloud_cover=h.time.map(()=>0);h.weather_code=h.time.map(()=>0);
 for(const key of ['cloud_cover','weather_code','precipitation','rain','cloud_cover_low','cloud_cover_mid','cloud_cover_high'])
  comparison.hourly[key+'_meteofrance_arome_france'][1]=0;
 const map=structuredClone(data),models=structuredClone(comparison);
 const iso=t=>new Date(t*1000).toISOString().slice(0,16);
 map.hourly.time=h.time.map(iso);models.hourly.time=models.hourly.time.map(iso);
 map.daily.time=[];delete map.current;
 M.check(map,models);M.check(data,comparison);
 assert.equal(h.weather_code[1],61);
 assert.equal(h.precipitation[1],2);
 for(const field of ['weather_code','precipitation','cloud_cover'])assert.equal(h[field][1],map.hourly[field][1]);
 assert.equal(h.precipitation[0],0);
});
test('Un code dégagé avec 75 % de nuages et des éclaircies ne donne pas un plein soleil',()=>{
 assert.equal(C.weatherSymbol(0,true,75,0,{sunnyBreaks:true}),'m74-004');
 assert.equal(C.weatherSymbol(0,true,5,0),'m74-001');
});
test('Une éclaircie isolée ne représente pas les six heures couvertes de la fiche et de la carte',()=>{
 const F=require('../app/src/main/assets/web/forecast-model.js');
 const h={time:[0,1,2,3,4,5],is_day:Array(6).fill(1),weather_code:Array(6).fill(0),cloud_cover:[100,100,100,20,100,100]};
 const sky=F.hourSummary(h,h.time,'hours');
 assert.equal(sky.label,'Ciel couvert');
 assert.equal(sky.icon,F.hourSummary(h,h.time,'afternoon').icon);
});
