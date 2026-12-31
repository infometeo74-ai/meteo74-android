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

test('Crocus convertit la part solide heure par heure avec le vent de la maille et conserve les valeurs de repli',async()=>{
    const {loadModel,modelFrame}=await import(modulePath);
    const f=service(new Set());
    const m=await loadModel(cycle,async url=>{
        const q=new URL(url).searchParams,data=await f.json(url);
        if(!data[0].hourly.snowfall)return data;
        assert.equal(q.get('wind_speed_unit'),'kmh');
        for(const [i,p] of data.entries()){
            const h=p.hourly,u=p.hourly_units,end=h.time.length-6;
            u.wind_speed_10m='km/h';u.snowfall_water_equivalent='mm';
            h.temperature_2m.fill(-5);h.wind_speed_10m.fill(3.6);
            h.snowfall.fill(0);h.snowfall[end]=1.4;
            h.snowfall_water_equivalent.fill(0);h.snowfall_water_equivalent[end]=2;
            if(i===1){h.temperature_2m[end]=-20;h.wind_speed_10m[end]=0;}
            if(i===2){h.temperature_2m[end]=0;h.wind_speed_10m[end]=14.4;}
            if(i===3){u.wind_speed_10m='m/s';h.wind_speed_10m[end]=1;}
            if(i===4||i===5){
                h.snowfall[end-1]=1.4;h.snowfall_water_equivalent[end-1]=2;
                h.snowfall[end]=h.snowfall_water_equivalent[end]=0;
                h[i===4?'wind_speed_10m':'temperature_2m'][end-1]=null;
            }
            if(i===6)u.wind_speed_10m='kn';
            if(i===7)h.snowfall_water_equivalent[end]=200;
            if(i===8)delete h.snowfall_water_equivalent;
            if(i===9)h.snowfall[end]=1.38;
            if(i===10)h.snowfall[end]=0;
            if(i===11)h.wind_speed_10m[end]=-2;
            if(i===12){
                h.snowfall[end-1]=.7;h.snowfall_water_equivalent[end-1]=1;
                h.wind_speed_10m[end-1]=0;h.temperature_2m[end-1]=-20;
            }
            if(i===13)h.snowfall[end]=null;
        }
        return data;
    },null,true);
    const frame=modelFrame(m,cycle);
    for(const grid of [frame,frame.region]){
        assert.equal(grid.fresh.schema,2);
        // 2 mm at 105, 50 and 161 kg/m³. Invalid inputs retain raw cm.
        assert.deepEqual(grid.fresh.values.slice(0,14),[1.9,4,1.24,1.9,1.4,1.4,1.4,1.9,1.9,1.9,0,1.4,3.9,null]);
        assert.equal(grid.values.snow[0],64);
        assert.equal(grid.values.rain[0],8);
    }
    assert.equal(frame.fresh.valleys[0][3],1.9);
    assert.equal(f.calls.length,16);
});

test('Le refus de l’équivalent eau conserve le vent et la même conversion sur les deux grilles',async()=>{
    const {loadModel,modelFrame}=await import(modulePath);
    const f=service(new Set());
    const m=await loadModel(cycle,async url=>{
        if(url.includes('snowfall_water_equivalent'))throw Error('Équivalent eau indisponible');
        const data=await f.json(url);
        for(const p of data)if(p.hourly.snowfall){
            p.hourly_units.wind_speed_10m='km/h';
            p.hourly.temperature_2m.fill(-5);
            p.hourly.wind_speed_10m.fill(3.6);
        }
        return data;
    },null,true);
    const frame=modelFrame(m,cycle);
    for(const grid of [frame,frame.region])assert.ok(grid.fresh.values.every(v=>v===2.29));
    assert.ok(frame.fresh.valleys.every(p=>p[3]===2.29));
});

test('Le refus du vent et de l’équivalent eau réutilise la requête de la 0.10.53',async()=>{
    const {loadModel,modelFrame}=await import(modulePath);
    const f=service(new Set());
    const m=await loadModel(cycle,url=>{
        if(url.includes('snowfall_water_equivalent'))throw Error('Équivalent eau indisponible');
        if(url.includes('snowfall')&&url.includes('wind_speed_10m')&&url.includes('start_hour=2026-12-18'))throw Error('Vent indisponible');
        return f.json(url);
    },null,true);
    const frame=modelFrame(m,cycle);
    for(const grid of [frame,frame.region]){
        assert.ok(grid.fresh.values.every(v=>v===1.68));
        assert.ok(grid.values.snow.every(v=>v===64));
    }
});

test('Le renouvellement du calcul reprend les deux grilles de la même heure sans perdre les anciennes en cas de panne',async()=>{
    const {loadModel,modelFrame,modelAttempt,completeModel}=await import(modulePath);
    const old=await loadModel(cycle,service(new Set()).json,null,true);
    old.freshSchema=1;delete old.meshFreshSchema;
    assert.equal(completeModel(old,cycle),false);
    assert.equal(modelAttempt(cycle),cycle+405);
    const failed=await loadModel(cycle,async()=>{throw Error('Panne simulée');},old,true);
    const snapshot=modelFrame(failed,cycle);
    for(const grid of [snapshot,snapshot.region]){
        assert.equal(grid.fresh.schema,1);
        assert.equal(grid.fresh.values[0],1.68);
        assert.equal(grid.values.snow[0],64);
    }
    assert.equal(completeModel(failed,cycle),false);
    assert.equal(failed.partialMesh,true);
    const f=service(new Set());
    const renewed=await loadModel(cycle,async url=>{
        const data=await f.json(url);
        for(const p of data)p.hourly.snowfall.fill(.14);
        return data;
    },failed,true);
    assert.equal(f.calls.length,12);
    assert.equal(completeModel(renewed,cycle),true);
    assert.equal(renewed.partialMesh,false);
    const frame=modelFrame(renewed,cycle);
    for(const grid of [frame,frame.region]){
        assert.equal(grid.fresh.schema,2);
        assert.equal(grid.fresh.values[0],3.36);
        assert.equal(grid.values.snow[0],64);
    }
    assert.equal(frame.fresh.valleys[0][3],3.36);
});

test('Un quota épuisé bloque les requêtes de secours vers le même service et préserve le cycle disponible',async()=>{
    const {loadModel,modelFrame}=await import(modulePath);
    const old=await loadModel(cycle,service(new Set()).json,null,true);
    old.freshSchema=1;delete old.meshFreshSchema;
    let attempts=0;
    const fallback=await loadModel(cycle,async()=>{
        attempts++;
        throw Object.assign(Error('Limite simulée'),{status:429});
    },old,true);
    assert.equal(attempts,1);
    assert.deepEqual(modelFrame(fallback,cycle).fresh,modelFrame(old,cycle).fresh);
    assert.deepEqual(modelFrame(fallback,cycle).region.fresh,modelFrame(old,cycle).region.fresh);
});

test('Un quota après Météo-France au changement de cycle garde les trois heures ICON encore valides',async()=>{
    const {loadModel,modelFrame,completeModel}=await import(modulePath);
    const f=service(new Set());
    const old=await loadModel(cycle,f.json,null,true);
    old.sites[0].fresh.splice(-3,3,2,3,4);
    const start=cycle+3*hour;
    const fallback=await loadModel(start,async url=>{
        if(url.includes('/meteofrance?')||url.includes('temperature_850hPa'))return f.json(url);
        throw Object.assign(Error('Limite simulée'),{status:429});
    },old,true);
    assert.equal(completeModel(fallback,start),false);
    for(let i=0;i<3;i++){
        const frame=modelFrame(fallback,start+i*hour);
        assert.equal(frame.fresh.values[0],2+i);
        assert.equal(frame.values.snow[0],64);
        assert.equal(frame.airPoints.length,220);
        assert.equal(frame.fresh.valleys.length,88);
        assert.equal(frame.region.fresh.values[0],1.68);
        assert.equal(frame.region.time,start+i*hour);
    }
    assert.throws(()=>modelFrame(fallback,start+3*hour));
    const retry=await loadModel(start,f.json,fallback,true);
    assert.equal(completeModel(retry,start),true);
});

test('La limite accompagne chaque chute des 24 h, y compris les points de relief, sans les heures sèches',async()=>{
    const {loadModel,modelFrame}=await import(modulePath);
    const f=service(new Set());
    const m=await loadModel(cycle,async url=>{
        const data=await f.json(url);
        if(!data[0].hourly.snowfall)return data;
        for(const [k,p] of data.entries()){
            const h=p.hourly,i=h.time.length-6;
            p.hourly_units.snowfall_height=k===1?'ft':'m';
            h.snowfall.fill(0);h.snowfall_height.fill(150);
            h.snowfall[i-23]=.28;h.snowfall_height[i-23]=820;
            h.snowfall[i]=.7;h.snowfall_height[i]=1100;
            h.snowfall[i+1]=1.4;h.snowfall_height[i+1]=1340;
            if(k===2)h.snowfall_height[i]=null;
            if(k===3)h.snowfall_height[i-23]=-9999;
            if(k===4)h.snowfall[i]=null;
            if(k===5)h.snowfall_height.pop();
        }
        return data;
    },null,true);
    const a=modelFrame(m,cycle),b=modelFrame(m,cycle+hour);
    for(const g of [a,a.region]){
        assert.equal(g.fresh.values[0],.98);
        assert.equal(g.fresh.levels.length,g.nx*g.ny);
        assert.deepEqual(g.fresh.levels.slice(0,6),[[[820,.28],[1100,.7]],null,[[820,.28]],[[1100,.7]],null,null]);
    }
    for(const g of [b,b.region])assert.deepEqual(g.fresh.levels[0],[[1100,.7],[1340,1.4]]);
    assert.equal(a.fresh.valleyLevels.length,88);
    assert.deepEqual(a.fresh.valleyLevels[0],a.fresh.levels[0]);
    assert.deepEqual(b.fresh.valleyLevels[0],b.fresh.levels[0]);
    assert.equal(f.calls.length,16);
    const next=await loadModel(cycle+3*hour,url=>{
        if(new URL(url).searchParams.get('start_hour')===new Date(cycle-45*hour).toISOString().slice(0,16))return f.json(url);
        throw Error('Grille régionale indisponible');
    },m,true);
    assert.deepEqual(modelFrame(next,cycle+3*hour).region.fresh.levels[0],[[1100,.7],[1340,1.4]]);
});

test('Le refus de snowfall_height conserve les mêmes cumuls et les sept couches',async()=>{
    const {loadModel,modelFrame,completeModel}=await import(modulePath);
    const f=service(new Set());
    const m=await loadModel(cycle,async url=>{
        if(url.includes('snowfall_height'))throw Error('Niveau indisponible');
        return f.json(url);
    },null,true);
    const a=modelFrame(m,cycle);
    for(const g of [a,a.region]){
        assert.ok(g.fresh.values.every(v=>v===1.68));
        assert.ok(g.fresh.levels.every(v=>v===null));
        assert.ok(g.values.snow.every(v=>v===64));
        assert.equal(Object.keys(g.values).length,7);
    }
    assert.ok(completeModel(m,cycle));
});

test('Le contexte de phase associe humidité française, température ICON et vent aux mêmes 24 heures',async()=>{
 const {loadModel,modelFrame}=await import(modulePath);
 const f=service(new Set());
 const m=await loadModel(cycle,async url=>{
  const data=await f.json(url);
  for(const p of data){
   const h=p.hourly;
   if(!h.temperature_2m)continue;
   Object.assign(p.hourly_units,{relative_humidity_2m:'%',precipitation:'mm',wind_speed_10m:'km/h',snowfall_height:'m'});
   h.temperature_2m.fill(h.snowfall?1:2);
   h.relative_humidity_2m.fill(100);h.precipitation.fill(0);h.wind_speed_10m.fill(3.6);
   const end=h.time.length-6;
   h.precipitation[end]=2;
   if(h.snowfall){h.snowfall.fill(0);h.snowfall[end]=1.4;h.snowfall_height.fill(850);}
  }
  return data;
 },null,true);
 assert.equal(modelFrame(m,cycle).fresh.context,undefined);
 const a=modelFrame(m,cycle,true),next=modelFrame(m,cycle+hour,true);
 assert.equal(a.fresh.context.time,cycle);
 assert.equal(a.fresh.context.rows.length,526);
 assert.equal(a.fresh.context.depths,undefined);
 const k=(cycle-m.start)/hour;
 m.valleys[0].cm[k-24]=13;
 m.sites[0].snow[k-4]=null;
 const depth=modelFrame(m,cycle,false,true);
 const history=depth.fresh.context.depths;
 assert.equal(history.length,220);
 assert.deepEqual(depth.fresh.context.rows,a.fresh.context.rows);
 assert.deepEqual(history[0],m.sites[0].snow.slice(k-24,k+1));
 assert.equal(history[0][20],null);
 assert.equal(history[132][0],13);
 assert.equal(history[132][24],depth.snowValleys[0][3]);
 assert.deepEqual(history[219].slice(1),modelFrame(m,cycle+hour,true,true).fresh.context.depths[219].slice(0,24));
 for(const i of [0,132,219,220,525]){
  const h=a.fresh.context.rows[i];assert.equal(h.length,24);
  assert.equal(h[23][2],2);assert.ok(h[23][3]>0);
  assert.deepEqual(h[23],next.fresh.context.rows[i][22]);
  assert.equal(next.fresh.context.rows[i][23][3],null);
 }
 const wet=a.fresh.context.rows[0][23][0];
 for(const p of m.sites)p.v[1].fill(60);
 assert.ok(modelFrame(m,cycle,true).fresh.context.rows[0][23][0]<wet);
 assert.equal(f.calls.length,16);
});
