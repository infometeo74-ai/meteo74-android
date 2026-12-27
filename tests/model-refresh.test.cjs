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
        const from=Date.parse(q.get('start_hour')+'Z'),to=Date.parse(q.get('end_hour')+'Z');
        const time=Array.from({length:(to-from)/hour+1},(_,i)=>new Date(from+i*hour).toISOString().slice(0,16));
        return q.get('latitude').split(',').map((lat,index)=>{
            const hourly={time};
            for(const v of q.get('hourly').split(','))hourly[v]=time.map((_,i)=>{
                if(v==='snow_depth')return missing.has(model)&&from+i*hour===cycle+hour?null:0.64;
                if(v==='snowfall')return 0.07;
                return 8;
            });
            return {latitude:Number(lat),longitude:lon[index],elevation:900,utc_offset_seconds:0,hourly,hourly_units:{snow_depth:'m',temperature_2m:'°C',snowfall:'cm'}};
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
  for(const p of data)p.hourly.snowfall[26]=2;
  return data;
 };
 const m=await loadModel(cycle,read,null,true);
 const r=modelFrame(m,cycle).region;
 assert.equal(r.source,'DWD ICON-D2');
 assert.equal(r.values.snow.length,306);
 assert.equal(r.values.snow[0],64);
 offline=true;
 const next=await loadModel(cycle+3*hour,url=>new URL(url).searchParams.get('start_hour')===new Date(cycle-45*hour).toISOString().slice(0,16)?
  f.json(url):read(url),m,true);
 assert.equal(next.carry,true);
 assert.equal(modelFrame(next,cycle+3*hour).region.values.snow[0],64);
 assert.equal(modelFrame(next,cycle+3*hour).region.fresh.values[0],3.61);
 assert.equal(modelFrame(next,cycle+6*hour).region.fresh.values[0],null);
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
  if(mode==='snow')data[0].hourly.snow_depth[data[0].hourly.time.length-6]=null;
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

test('Le cumul 24 h inclut la dernière heure entière, conserve les décimales et ne dépend pas du manteau',async()=>{
    const {loadModel,modelFrame,completeModel}=await import(modulePath);
    const f=service(new Set()),windows=[];
    const m=await loadModel(cycle,async url=>{
        const data=await f.json(url),q=new URL(url).searchParams;
        for(const [i,p] of data.entries()){
            const h=p.hourly;
            const end=h.time.indexOf(new Date(cycle).toISOString().slice(0,16));
            if(h.temperature_2m)h.temperature_2m[end]=-1;
            if(!h.snowfall)continue;
            if(!i)windows.push(h.time.length);
            h.snowfall.fill(0);
            if(end>=24)h.snowfall[end-24]=81;
            h.snowfall[end-23]=.07;
            h.snowfall[end-8]=1.4;
            h.snowfall[end]=.14;
            h.snowfall[end+1]=12;
            // Values from the lookback must not displace any weather layer.
            h.snow_depth.fill(0);h.snow_depth[end+1]=.9;
        }
        assert.equal(q.get('timezone'),'GMT');
        return data;
    },null,true);
    assert.deepEqual(windows.sort((a,b)=>a-b),[...Array(7).fill(29),...Array(5).fill(54)]);
    assert.equal(f.calls.length,16);
    assert.equal(completeModel(m,cycle),true);
    assert.equal(completeModel({...m,freshSchema:undefined},cycle),false);
    const snapshot=modelFrame(m,cycle),next=modelFrame(m,cycle+hour);
    for(const [grid,size] of [[snapshot,132],[snapshot.region,306]]){
        assert.equal(grid.fresh.hours,24);
        assert.equal(grid.fresh.values.length,size);
        assert.ok(grid.fresh.values.every(x=>x===1.61));
        assert.ok(grid.values.snow.every(x=>x===0));
        assert.ok(grid.values.temp.every(x=>x===-1));
    }
    assert.equal(snapshot.fresh.valleys.length,88);
    assert.deepEqual(snapshot.fresh.valleys,snapshot.snowValleys.map(([lat,lon,z])=>[lat,lon,z,1.61]));
    for(const grid of [next,next.region]){
        assert.ok(grid.fresh.values.every(x=>x===13.54));
        assert.ok(grid.values.snow.every(x=>x===90));
    }
    assert.ok(modelFrame(m,cycle-26*hour).fresh.values.every(x=>x===null));
    assert.equal(modelFrame(m,cycle-25*hour).fresh.values[0],0);
    const again=await loadModel(cycle,async()=>assert.fail('Grille complète redemandée'),m,true);
    assert.deepEqual(modelFrame(again,cycle).fresh,snapshot.fresh);
});

test('Les heures manquantes, négatives, hors unité ou absentes invalident seulement les cumuls concernés',async()=>{
    const {loadModel,modelFrame}=await import(modulePath);
    const f=service(new Set());
    const m=await loadModel(cycle,async url=>{
        const data=await f.json(url);
        if(data[0].hourly.snowfall){
            const start=data[0].hourly.time.length-29;
            data[0].hourly.snowfall[start]=null;
            data[1].hourly.snowfall[start+1]=-.1;
            data[2].hourly.snowfall[start+2]=NaN;
            data[3].hourly.snowfall[start+3]='0';
            data[4].hourly_units.snowfall='mm';
            delete data[5].hourly.snowfall;
            data[6].hourly.snowfall.pop();
            data[7].hourly.snowfall.fill(0);
            data[8].hourly.snowfall[start+24]=null;
        }
        return data;
    },null,true);
    const current=modelFrame(m,cycle),next=modelFrame(m,cycle+hour);
    for(const grid of [current,current.region]){
        assert.deepEqual(grid.fresh.values.slice(0,10),[null,null,null,null,null,null,null,0,1.68,1.68]);
        assert.ok(grid.values.snow.every(x=>x===64));
        assert.ok(grid.values.rain.every(x=>x===8));
    }
    for(const grid of [next,next.region]){
        assert.equal(grid.fresh.values[0],1.68);
        assert.equal(grid.fresh.values[1],null);
        assert.equal(grid.fresh.values[8],null);
    }
    assert.equal(current.fresh.valleys[0][3],null);
    assert.equal(current.fresh.valleys[7][3],0);
});

test('Si la requête avec les chutes échoue, les sept couches conservent leurs données',async()=>{
    const {loadModel,modelFrame,completeModel}=await import(modulePath);
    const f=service(new Set());
    const m=await loadModel(cycle,async url=>{
        if(new URL(url).searchParams.get('hourly').includes('snowfall'))throw Error('Variable momentanément indisponible');
        return f.json(url);
    },null,true);
    const current=modelFrame(m,cycle);
    for(const grid of [current,current.region]){
        assert.ok(grid.fresh.values.every(x=>x===null));
        assert.equal(Object.keys(grid.values).length,7);
        for(const v of Object.values(grid.values))assert.ok(v.every(Number.isFinite));
    }
    assert.equal(current.airPoints.length,220);
    assert.ok(current.fresh.valleys.every(p=>p[3]===null));
    assert.equal(completeModel(m,cycle),false);
    assert.equal(m.partialMesh,true);
    const retry=service(new Set());
    const restored=await loadModel(cycle,retry.json,m,true);
    assert.equal(retry.calls.length,12);
    assert.equal(completeModel(restored,cycle),true);
    assert.equal(restored.partialMesh,false);
    const frame=modelFrame(restored,cycle);
    for(const grid of [frame,frame.region])assert.ok(grid.fresh.values.every(v=>v===1.68));
});

test('Les heures futures du cache ne sont jamais présentées comme des chutes déjà passées',async()=>{
    const {loadModel,modelFrame,modelCycle}=await import(modulePath);
    const future=modelCycle(Date.now())+6*hour;
    const m=await loadModel(future,service(new Set()).json,null,true);
    const frame=modelFrame(m,future);
    assert.ok(frame.fresh.values.every(x=>x===null));
    assert.ok(frame.fresh.valleys.every(p=>p[3]===null));
    assert.ok(frame.region.fresh.values.every(x=>x===null));
});
