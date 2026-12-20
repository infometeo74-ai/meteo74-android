const test=require('node:test');
const assert=require('node:assert/strict');
const Live=require('../app/src/main/assets/web/live-stations.js');
const Field=require('../app/src/main/assets/web/observations-field.js');
const now=Date.parse('2026-12-20T09:18:55Z'),minute=60000;
const point={latitude:46.1333,longitude:6.2667,elevation:484};
const current={temperature_2m:5.5,time:Math.floor(now/900000)*900};
const dem=new Uint16Array(Field.grid.width*Field.grid.height).fill(32768+484);
const site=(id,temp,km=0,alt=484,age=6)=>({id,time:now-age*minute,lat:point.latitude,
    lon:point.longitude+km/77.25,alt,source:'Météo-France',values:{temp}});
const at=(...stations)=>Live.resolve(point,current,stations,dem,now);

test('Un zéro à la station proche est utilisé tel quel, sans modifier la prévision',()=>{
    const s=site('mf-1',0,.4,475);
    const result=at(s);
    assert.equal(result.kind,'reading');assert.equal(result.temperature,0);
    assert.equal(result.sites[0].site.time,s.time);
    assert.equal(current.temperature_2m,5.5);
    assert.equal(at({...s,values:{temp:-.2}}).temperature,-.2);
});
test('Un capteur isolé, indicatif, exclu, trop haut, hors délai ou sans altitude ne remplace jamais le modèle',()=>{
    for(const s of [site('ff-2',4),site('sc-1',21),site('mf-z',NaN),site('mf-high',0,1,1000),
        site('mf-off',2,1,null),site('mf-old',4,0,480,60),site('mf-future',1,0,484,-2),
        {...site('mf-a',2),tempUse:'excluded'},site('mf-far',0,14)]){
        assert.equal(at(s).kind,'model',s.id);
    }
    const stations=[site('mf-1',0)];
    assert.equal(Live.resolve(point,current,stations,dem,now+46*minute).kind,'model');
    assert.equal(Live.resolve({...point,elevation:null},current,stations,dem,now).kind,'model');
    assert.equal(Live.resolve(point,current,stations,null,now).kind,'model');
    assert.equal(Live.resolve({...point,longitude:7.95},current,stations,dem,now).kind,'model');
});
test('Un thermomètre de vallée corrige partiellement la température et une crête bloque ce transfert',()=>{
    const s=site('mf-arve',3,4,452);
    const res=at(s);
    assert.equal(res.kind,'local');
    assert.ok(res.temperature<5.5&&res.temperature>3);
    const ridge=dem.slice();
    ridge[Field.indexAt(point.longitude,point.latitude)+2]=32768+946;
    assert.equal(Live.resolve(point,current,[s],ridge,now).kind,'model');
    assert.equal(at(s,site('sc-21',23)).temperature,res.temperature);
});
test('Un écart régional demande trois références compatibles et se limite à trois degrés',()=>{
    const r=[15,18,21].map(k=>({...site('mf-'+k,0,k),modelTemp:5.6}));
    assert.equal(at(r[0],r[1]).kind,'model');
    assert.equal(at(...r).kind,'region');
    assert.ok(at(...r).temperature>=2.5);
    assert.equal(at(...r.map(s=>({...s,modelTemp:10}))).kind,'model');
    assert.equal(at(...r.map(s=>({...s,alt:1200}))).kind,'model');
});
function client(){
    let clock=now,amount=0;
    const cache=new Map();
    const next={mode:'live',retrievedAt:now,stations:[site('mf-1',0)]};
    const live=Live.create({now:()=>clock,online:()=>true,service:{base:'service/'},storage:{
        get:k=>cache.get(k),set:(k,v)=>cache.set(k,v)},loadTerrain:async()=>dem,
        fetchJSON:async url=>{assert.equal(url,'service/meteo74-observations?mode=live');amount++;return structuredClone(next);}
    });
    return {live,advance:t=>{clock+=t;},calls:()=>amount,next,cache};
}
test('Accueil, fiche et carte partagent une requête et refusent les retours périmés et vides',async()=>{
    const {live,advance,calls,next,cache}=client();
    const [a,b]=await Promise.all([live.get(),live.get(true)]);
    assert.equal(a,b);assert.equal(calls(),1);assert.equal(cache.get('obs-v1-live'),a);
    assert.equal(live.temperature(point,current).temperature,0);
    advance(2*minute);await live.get();assert.equal(calls(),1);
    next.retrievedAt=now-30000;
    await assert.rejects(live.get(true));assert.equal(live.peek(),a);
    next.retrievedAt=now+2*minute;next.stations=[];
    await assert.rejects(live.get(true));assert.equal(live.peek(),a);
    advance(2*minute);next.stations=[site('mf-1',1)];
    await live.get();assert.equal(live.temperature(point,current).temperature,1);
});
test('Une réponse interrompue en arrière-plan ne réécrit pas le cache au retour',async()=>{
    const {live,calls}=client();
    const old=live.get();
    live.suspend();
    const resume=live.get();
    await assert.rejects(old);
    assert.equal(await resume,live.peek());assert.equal(calls(),2);
});
test('Une source momentanément absente garde son relevé daté, une température invalidée disparaît',async()=>{
    const {live,advance,next}=client();
    const first=await live.get();
    advance(minute);
    next.retrievedAt+=minute;
    next.stations=[site('ff-2',4,1)];
    next.missing=['Météo-France'];
    const second=await live.get(true);
    assert.equal(second.stations.find(s=>s.id==='mf-1').time,first.stations[0].time);
    next.stations.push({...site('mf-1',4),tempUse:'excluded'});
    assert.equal((await live.get(true)).stations.find(s=>s.id==='mf-1').tempUse,'excluded');
    assert.equal(live.temperature(point,current).kind,'model');
});
test('Le radar retrouve des relevés successifs, même à zéro, et oublie le passé après trois heures',async()=>{
    const {live,advance,next}=client();
    await live.get();
    advance(7*minute);
    next.retrievedAt+=7*minute;
    next.stations=[site('mf-1',4,0,484,-6),site('sc-1',23),site('ff-2',17)];
    await live.get(true);
    assert.deepEqual(live.radarStations().map(s=>[s.tempUse,s.values.temp]),[['reference',0],['reference',4]]);
    next.stations=[{...next.stations[0],tempUse:'excluded'}];
    await live.get(true);
    assert.equal(live.radarStations()[1].tempUse,'excluded');
    advance(181*minute);
    assert.deepEqual(live.radarStations(),[]);
});
