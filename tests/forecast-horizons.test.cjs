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
   hourly_units[key+'_'+id]=key.startsWith('cloud_cover')?'%':key==='weather_code'?'wmo code':
    key==='temperature_2m'?'°C':key==='snowfall'?'cm':'mm';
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
 assert.deepEqual([0,1,42,43,114,115,121].map(i=>h.precipitation[i]),[0,2,3,3,3,4,0]);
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
 assert.deepEqual(rows.map(h=>h.rain),[0,0,2,0]);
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
 comparison.hourly.precipitation_meteoswiss_icon_ch1[24]=3;
 comparison.hourly_units.sunshine_duration_meteoswiss_icon_ch1='s';
 comparison.hourly.sunshine_duration_meteoswiss_icon_ch1=[null,0];
 M.check(data,comparison);
 assert.equal(data.daily.precipitation_sum[0],23*2+3);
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

const F=require('../app/src/main/assets/web/forecast-model.js');
function dayFixture(){
 const midnight=Date.parse('2026-12-26T23:00:00Z')/1000;
 const time=Array.from({length:49},(_,i)=>midnight+3600*i);
 return {daily:{time:[midnight,midnight+86400],weather_code:[0,0],precipitation_sum:[0,0],
   temperature_2m_min:[-4,-4],temperature_2m_max:[9,9]},
   hourly:{time,weather_code:time.map(()=>0),temperature_2m:time.map(()=>4),is_day:time.map(()=>1),
    precipitation:time.map(()=>0),cloud_cover:time.map(()=>0)}};
}
test('le cumul de 11 h à midi appartient au matin, y compris si le code manque',()=>{
 for(const code of [61,0,null]){
  const d=dayFixture(),h=d.hourly;
  h.precipitation[12]=1;h.weather_code[12]=code;d.daily.precipitation_sum[0]=1;
  const now=new Date('2026-12-27T05:30:00Z');
  const v=F.summarize(d,now),card=F.card(d,now);
  const morning=v['2026-12-27/morning'];
  assert.equal(morning.label,'Pluie intermittente');
  assert.equal(morning.icon,F.hourSummary(h,[7,8,9,10,11,12],'hours').icon);
  assert.equal(v['2026-12-27/afternoon'].label,'Ciel dégagé');
  assert.deepEqual(card.values,v);
 }
});
test('les heures passées sortent du créneau courant sans modifier les valeurs du jour',()=>{
 const d=dayFixture(),h=d.hourly;
 h.precipitation[8]=2;h.weather_code[8]=61;h.temperature_2m[8]=-3;
 d.current={time:h.time[8]+900,temperature_2m:3};
 const first=F.card(d,new Date('2026-12-27T06:35:00Z')).values;
 const next=F.card(d,new Date('2026-12-27T07:20:00Z')).values;
 assert.match(first['2026-12-27/morning'].label,/Pluie/);
 assert.equal(next['2026-12-27/morning'].label,'Ciel dégagé');
 assert.equal(next['2026-12-27/morning'].low,3);
 assert.equal(h.temperature_2m[8],-3);
 assert.equal(next['2026-12-27/day'].low,-4);
});
test('à minuit, la neige prévaut sur un code journalier de pluie sans cumul le lendemain',()=>{
 const d=dayFixture(),h=d.hourly;
 d.daily.weather_code[0]=80;d.daily.precipitation_sum[0]=2;
 h.weather_code[24]=71;h.precipitation[24]=2;
 const v=F.summarize(d);
 assert.match(v['2026-12-27/day'].label,/Neige/);
 assert.match(v['2026-12-27/night'].label,/Neige/);
 assert.equal(v['2026-12-28/day'].label,'Ciel dégagé');
});
test('le retour à l’heure d’hiver garde deux fois 2 h et le printemps saute 2 h',()=>{
 for(const [midnight,hours] of [['2026-10-24T22:00Z',7],['2026-03-28T23:00Z',5]]){
  const start=Date.parse(midnight)/1000,time=Array.from({length:hours+2},(_,i)=>start+3600*i);
  const d={daily:{time:[start]},hourly:{time,weather_code:time.map(()=>0),temperature_2m:time.map((_,i)=>i),precipitation:time.map((_,i)=>i===hours?1:0)}};
  const v=F.summarize(d),day=F.firstDate(d);
  assert.equal(v[day+'/dawn'].high,hours-1);
  assert.match(v[day+'/dawn'].label,/Pluie/);
  assert.doesNotMatch(v[day+'/morning'].label,/Pluie/);
 }
});
test('un modèle isolé peu nuageux ne masque pas un ciel couvert confirmé, le désaccord reste possible',()=>{
 for(const votes of [2,3]){
  const {data,comparison}=fixture(),m=comparison.hourly;
  data.hourly.weather_code=data.hourly.time.map(()=>0);
  data.hourly.cloud_cover=data.hourly.time.map(()=>10);
  for(const name of ['meteofrance_arome_france',...(votes===2?['icon_seamless']:[])]){
   for(const key of ['precipitation','rain','snowfall','showers','cloud_cover_low','cloud_cover_mid','cloud_cover_high'])
    m[key+'_'+name][1]=0;
   m['weather_code_'+name][1]=1;
   m['cloud_cover_'+name][1]=40;
  }
  M.check(data,comparison);
  assert.equal(data.hourly.weather_code[1],votes===3?61:2);
  assert.equal(data.hourly.precipitation[1],votes===3?2:0);
 }
});

test('le poids passe progressivement de CH1 à CH2 puis aux modèles à plus longue échéance',()=>{
 const {data,comparison}=fixture();
 const m=comparison.hourly;
 const time=m.time;
 data.hourly.cloud_cover=data.hourly.time.map(()=>0);
 data.hourly.weather_code=data.hourly.time.map(()=>0);
 for(const [id,value,end] of [['meteofrance_arome_france',40,42],['meteoswiss_icon_ch1',15,30],
     ['meteoswiss_icon_ch2',85,114],['icon_seamless',45,120],['gfs_seamless',40,120],['ecmwf_ifs025',40,120]]){
     m['cloud_cover_'+id]=time.map((_,j)=>j<=end?value:null);
     delete m['precipitation_'+id];
 }
 M.check(data,comparison);
 const cover=data.hourly.cloud_cover;
 assert.ok(cover[21]<cover[25]&&cover[25]<cover[30]);
 assert.equal(cover[30],cover[31]);
 assert.ok(cover[90]>cover[102]&&cover[102]>cover[114]);
 assert.equal(cover[114],cover[115]);
 assert.equal(cover[121],0);
});
