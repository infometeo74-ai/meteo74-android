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
 assert.deepEqual(rows.map(h=>h.temperature),[0,0,data.hourly.temperature_2m[2],0]);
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
