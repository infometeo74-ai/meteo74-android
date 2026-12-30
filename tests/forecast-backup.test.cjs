'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const web=__dirname+'/../app/src/main/assets/web/';
const {profiles}=require(web+'forecast-backup.js');
const S=require(web+'forecast-snow.js');
const {wetBulb}=require(web+'radar-phase.js');
const now=Date.UTC(2026,11,30,14,35),start=S.hour(now),hour=3600000;
const point={lat:45.924,lon:6.869,z:1036},key='45.924,6.869';
const slot=(i,t,mm,h=1,v=7,rh=85)=>[start+i*3600,t,mm,v,rh,h];
function sample(){
    return {source:'met.no',fetchedAt:now-60000,rows:[{...point,updated:now-hour,slots:[
        slot(0,-5,2),slot(1,-6,9,6,3,100),slot(7,0,null,null,15,70)
    ]}]};
}
test('Secours neige · les lames d’eau sont comptées à leur fin et les cumuls de six heures sont conservés',()=>{
    const data=sample(),copy=structuredClone(data);
    const r=profiles(data,[point],now).get(key),h=r.hourly;
    assert.deepEqual(data,copy);
    assert.equal(r.coarseFrom,2);
    assert.equal(r.elevation,point.z);
    assert.deepEqual(h.time,Array.from({length:8},(_,i)=>start+i*3600));
    assert.deepEqual(h.precipitation,[null,2,1.5,1.5,1.5,1.5,1.5,1.5]);
    assert.deepEqual(h.temperature_2m,[-5,-6,-5,-4,-3,-2,-1,0]);
    assert.deepEqual(h.wind_speed_10m,[7,3,5,7,9,11,13,15]);
    assert.deepEqual(h.relative_humidity_2m,[85,100,95,90,85,80,75,70]);
    assert.equal(h.wet_bulb_temperature_2m[4],wetBulb(-3,85,1036));
    assert.equal(h.wet_bulb_temperature_2m[1],-6);
    for(const k of ['snowfall','rain','sunshine_duration','snow_depth','soil_temperature_0cm'])assert.ok(!(k in h));
    const forecast=S.series(r,null,now,point);
    assert.equal(forecast.hours,7);
    assert.ok(S.depth(S.atHour(forecast,1),point.z)>0);
    assert.equal(S.atHour(forecast,8),null);
});
test('Secours neige · au milieu du pas de six heures, la neige déjà tombée est exclue',()=>{
    const data=sample();
    data.rows[0].slots[0][2]=100;
    data.rows[0].slots[1][2]=0;
    const at=now+4*hour;
    const r=profiles(data,[point],at).get(key);
    assert.equal(r.coarseFrom,1);
    const s=S.series(r,null,at,point);
    assert.equal(s.hours,3);
    assert.equal(S.depth(S.atHour(s,3),point.z),0);
    assert.equal(profiles(data,[point],now+7*hour).size,0);
});
test('Secours neige · les horodatages, coordonnées, altitudes et bornes sont contrôlés sans masquer les autres sites',()=>{
    const other={...point,lat:45.95};
    for(const edit of [
        r=>r.updated=now+1,r=>r.updated=now-18*hour-1,r=>r.updated/=1000,
        r=>r.z++,r=>r.lat+=.01,r=>r.lon=NaN,r=>r.slots=null,r=>r.slots.splice(1,1),
        r=>r.slots[0][0]++,r=>r.slots[0][0]*=1000,r=>r.slots[0][1]=null,
        r=>r.slots[0][1]=273,r=>r.slots[0][2]=NaN,r=>r.slots[0][2]=-1,
        r=>r.slots[1][2]=null,r=>r.slots[1][3]=321,r=>r.slots[1][4]=110,
        r=>r.slots[1][4]='90',r=>r.slots[1][5]=4,r=>r.slots[2][2]=0,r=>r.slots[2][5]=1
    ]){
        const data=sample();
        data.rows.push({...structuredClone(data.rows[0]),...other});
        edit(data.rows[0]);
        assert.deepEqual([...profiles(data,[point,other],now).keys()],['45.95,6.869'],String(edit));
    }
    for(const change of [{source:'other'},{fetchedAt:now+1},{fetchedAt:now-18*hour-1},{rows:null}]){
        assert.equal(profiles({...sample(),...change},[point],now).size,0);
    }
    const data=sample();
    data.fetchedAt=data.rows[0].updated=now-18*hour;
    assert.equal(profiles(data,[point],now).size,1);
    assert.equal(profiles(data,[point],now+1).size,0);
});
test('Secours neige · une lacune déclarée coupe le bilan sans supprimer les heures utilisables',()=>{
    const data=sample();
    data.rows[0].slots=[slot(0,-2,1),slot(1,-2,null,null),slot(3,-2,2),slot(4,-2,null,null)];
    const r=profiles(data,[point],now).get(key);
    assert.deepEqual(r.hourly.precipitation,[null,1]);
    assert.equal(S.series(r,null,now,point).hours,1);
    for(const i of [1,2])assert.equal(profiles(data,[point],now+i*hour).size,0);
    assert.deepEqual(profiles(data,[point],now+3*hour).get(key).hourly.precipitation,[null,2]);
});
test('Secours neige · navigateur, heures UTC continues, modèle horaire sans interpolation',()=>{
    const context={};
    for(const script of ['forecast-backup','radar-phase'])vm.runInNewContext(fs.readFileSync(web+script+'.js','utf8'),context);
    const data=sample();
    data.rows[0].slots=Array.from({length:25},(_,i)=>slot(i,-3,i===24?null:1,i===24?null:1));
    const row=context.ForecastBackup.profiles(data,[point],now).get(key);
    assert.equal(row.coarseFrom,null);
    const s=S.series(row,null,now,point);
    assert.equal(s.hours,24);
    assert.ok(S.depth(S.atHour(s,24),point.z)>10);
});
