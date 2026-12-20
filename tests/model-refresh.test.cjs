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
            return {latitude:Number(lat),longitude:lon[index],elevation:900,utc_offset_seconds:0,hourly,hourly_units:{snow_depth:'m'}};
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
