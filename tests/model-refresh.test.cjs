const test=require('node:test');
const assert=require('node:assert/strict');
const modulePath='../supabase/functions/meteo74-observations/model.mjs';
const cycle=Date.UTC(2026,11,20,6),hour=3600000;
function service(missing){
    const calls=[];
    async function json(url){
        const q=new URL(url).searchParams;
        const model=q.get('models')||'meteofrance';
        calls.push(model);
        const lon=q.get('longitude').split(',').map(Number);
        const time=Array.from({length:54},(_,i)=>new Date(cycle+(i-48)*hour).toISOString().slice(0,16));
        return q.get('latitude').split(',').map((lat,index)=>{
            const hourly={time};
            for(const v of q.get('hourly').split(','))hourly[v]=time.map((_,i)=>v==='snow_depth'?missing.has(model)&&i===49?null:0.64:8);
            return {latitude:Number(lat),longitude:lon[index],elevation:900,utc_offset_seconds:0,hourly,hourly_units:{snow_depth:'m',temperature_2m:'°C'}};
        });
    }
    return {json,calls};
}
test('Missing snow in the active cycle triggers fallback even when past hours have data',async()=>{
    const {completeModel,loadModel,modelFrame}=await import(modulePath);
    const f=service(new Set(['meteoswiss_icon_ch1']));
    const model=await loadModel(cycle,f.json);
    assert.ok(completeModel(model,cycle));
    assert.equal(completeModel(model,cycle+3*hour),false);
    const snapshot=modelFrame(model,cycle+hour);
    assert.equal(snapshot.cycle,cycle);assert.equal(snapshot.snowSource,'DWD ICON-D2');
    assert.equal(snapshot.values.snow.length,132);assert.ok(snapshot.values.snow.every(v=>v===64));
    assert.equal(snapshot.snowValleys.length,88);
    assert.equal(f.calls.filter(m=>m==='meteoswiss_icon_ch1').length,5);
    assert.equal(completeModel({...model,valleys:model.valleys.slice(0,54)},cycle),false);
});
test('Incomplete model can retry in the same three-hour cycle and reuse valid weather points',async()=>{
    const {completeModel,modelAttempt,loadModel,modelFrame}=await import(modulePath);
    const f=service(new Set(['meteoswiss_icon_ch1','icon_d2']));
    const model=await loadModel(cycle,f.json);
    assert.equal(completeModel(model,cycle),false);
    assert.ok(modelFrame(model,cycle).values.temp.every(v=>v===8));
    assert.equal(modelAttempt(cycle),modelAttempt(cycle+599999));
    assert.ok(modelAttempt(cycle+600000)>modelAttempt(cycle));
    assert.ok(modelAttempt(cycle+3*hour)>modelAttempt(cycle+3*hour-1));
    const retry=service(new Set());
    const next=await loadModel(cycle,retry.json,model);
    assert.equal(completeModel(next,cycle),true);
    assert.ok(!retry.calls.includes('meteofrance'));
    assert.equal(completeModel(model,cycle),false);
});
test('Les températures ICON gardent les coordonnées, altitudes et heures natives de la grille',async()=>{
    const {loadModel,modelFrame}=await import(modulePath);
    const f=service(new Set());
    const m=await loadModel(cycle,f.json);
    m.air[0].t[48]=-2.5;
    m.air[1].t[48]=null;
    const frame=modelFrame(m,cycle);
    assert.equal(frame.airSource,'MétéoSuisse ICON-CH1');
    assert.equal(frame.airPoints.length,219);
    assert.deepEqual(frame.airPoints[0],[45.65,5.77,900,-2.5]);
    assert.equal(modelFrame(m,cycle+hour).airPoints[0][3],8);
    assert.equal(f.calls.length,8);
    assert.equal(modelFrame({...m,air:undefined},cycle).airSource,'');
});
test('La grille périphérique bascule sur ICON-D2 et ne reconduit que des heures encore valables',async()=>{
 const {loadModel,modelFrame}=await import(modulePath);
 const f=service(new Set());
 let offline=false;
 const read=async url=>{
  const q=new URL(url).searchParams;
  if(q.get('start_hour')===new Date(cycle-48*hour).toISOString().slice(0,16))return f.json(url);
  if(q.get('models')!=='icon_d2'||offline)throw Error('Indisponible');
  const data=await f.json(url);
  for(const p of data)for(const key in p.hourly)p.hourly[key]=p.hourly[key].slice(48);
  return data;
 };
 const m=await loadModel(cycle,read,null,true);
 const r=modelFrame(m,cycle).region;
 assert.equal(r.source,'DWD ICON-D2');
 assert.equal(r.values.snow.length,306);
 assert.equal(r.values.snow[0],64);
 offline=true;
 const next=await loadModel(cycle+3*hour,url=>new URL(url).searchParams.get('start_hour')===new Date(cycle-45*hour).toISOString().slice(0,16)?
  f.json(url).then(data=>data.map(p=>{p.hourly.time=p.hourly.time.map(t=>new Date(Date.parse(t+'Z')+3*hour).toISOString().slice(0,16));return p})):read(url),m,true);
 assert.equal(next.carry,true);
 assert.equal(modelFrame(next,cycle+3*hour).region.values.snow[0],64);
});

async function outage(mode){
 const {loadModel,modelFrame}=await import(modulePath);
 const f=service(new Set());
 const m=await loadModel(cycle,async url=>{
  const q=new URL(url).searchParams;
  if(q.get('start_hour')===new Date(cycle-48*hour).toISOString().slice(0,16))return f.json(url);
  if(!q.get('hourly').includes('snow_depth'))throw Error('Profil absent');
  const reserve=q.get('models')==='icon_eu';
  if(mode==='total'||(mode==='reserve'&&!reserve))throw Error('Panne simulée');
  const data=await f.json(url);
  for(const p of data)for(const key in p.hourly)p.hourly[key]=p.hourly[key].slice(48);
  if(mode==='snow')data[0].hourly.snow_depth[0]=null;
  return data;
 },null,true);
 return modelFrame(m,cycle);
}
test('Une lacune de neige ne coupe pas les températures des alentours',async()=>{
 const {region}=await outage('snow');
 assert.ok(region.partial);
 assert.equal(region.values.snow[0],null);
 assert.equal(region.values.temp.length,306);
 assert.ok(region.values.temp.every(Number.isFinite));
});
test('La grille de secours couvre le Jura en cas de panne des deux grilles fines',async()=>{
 const {region}=await outage('reserve');
 assert.equal(region.source,'DWD ICON-EU');
 assert.ok(region.partial);
 const R=require('../app/src/main/assets/web/observations-field.js').regional();
 const dem=new Uint16Array(R.grid.width*R.grid.height).fill(32768+800);
 for(const key of ['temp','humidity','wind','rain','gust','pressure']){
  const surface=R.analyze(key,dem,[],region,null,cycle);
  for(const [lon,lat] of [[6.06,46.33],[5.86,46.39],[6.23,46.42]])
   assert.ok(Number.isFinite(surface.values[R.indexAt(lon,lat)]),key);
 }
});
test('Une panne totale laisse le champ régional inconnu et conserve le centre',async()=>{
 const frame=await outage('total');
 assert.equal(frame.region,null);
 assert.ok(frame.values.temp.every(Number.isFinite));
});
