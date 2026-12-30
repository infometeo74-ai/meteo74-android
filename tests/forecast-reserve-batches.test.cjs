'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/../app/src/main/assets/web/forecast-reserve.js','utf8');

function scenario(){
    const initial=Date.UTC(2026,11,30,11),hour=3600000;
    let now=initial,age=0,notified=0;
    const queue=[],calls=[],sites=Array.from({length:11},(_,i)=>({lat:46,lon:6+i/100,z:800}));
    const context={navigator:{onLine:true},Date:{now:()=>now},performance:{now:()=>0},
        setTimeout:fn=>queue.push(fn),ForecastBackup:{profiles(packet,points){
            return new Map(points.map(p=>[p.lat+','+p.lon,{updated:packet.fetchedAt}]));
        }}};
    vm.runInNewContext(source,context);
    const S={maxHours:240,hour:t=>Math.floor(t/hour)*3600,atHour:s=>!!s,series(row,unused,t){
        calls.push(row.updated);
        return {start:S.hour(t),hours:200};
    }};
    const reserve=context.ForecastReserve.create({
        S,C:{forecastAltitude:p=>p.z},cache:new Map(),notify(){notified++;},service:{base:'/'},
        fetchJSON:async()=>({source:'met.no',rows:[{}],fetchedAt:now-age})
    });
    return {reserve,sites,calls,initial,queue,notified:()=>notified,
        select:(start=S.hour(now))=>reserve.select(sites,start,24),
        advance:n=>{now+=hour*n;},setAge:n=>{age=hour*n;},
        batch(){assert.ok(queue.length);queue.shift()();},
        finish(){for(let i=0;i<20&&queue.length;i++)queue.shift()();assert.equal(queue.length,0);}};
}
test('Le secours rend la main entre lots et publie le calcul complet une seule fois',async()=>{
    const r=scenario();
    await r.reserve.recover();
    assert.equal(r.select().rows.size,0);
    assert.ok(r.reserve.loading);
    assert.equal(r.calls.length,0);
    r.batch();r.batch();
    assert.equal(r.calls.length,4);
    assert.equal(r.select().rows.size,0);
    assert.equal(r.queue.length,1);
    r.finish();
    assert.equal(r.select().rows.size,r.sites.length);
    assert.equal(r.calls.length,r.sites.length);
    assert.equal(r.notified(),2);
    assert.equal(r.reserve.loading,false);
    assert.equal(r.queue.length,0);
});
test('Un changement d’heure pendant le secours abandonne le travail précédent et garde un seul départ',async()=>{
    const r=scenario();
    await r.reserve.recover();
    const previous=r.select().start;
    r.batch();r.batch();r.advance(1);
    assert.equal(r.select().rows.size,0);
    r.finish();
    const live=r.select();
    assert.equal(live.rows.size,r.sites.length);
    assert.equal(r.calls.length,r.sites.length+4);
    assert.ok([...live.rows.values()].every(row=>row.snow.start===previous+3600));
    assert.equal(r.select(previous).rows.size,0);
    assert.equal(r.reserve.loading,false);
});
test('Un bulletin plus récent remplace les lots en attente sans changer l’heure de départ',async()=>{
    const r=scenario();
    r.setAge(4);await r.reserve.recover();
    r.select();r.batch();r.batch();
    r.advance(.25);r.setAge(0);await r.reserve.recover();
    r.select();r.finish();
    assert.equal(r.calls.length,4+r.sites.length);
    const refreshed=r.select();
    assert.equal(refreshed.rows.size,r.sites.length);
    assert.ok([...refreshed.rows.values()].every(row=>row.met===r.initial+900000));
});
test('Le travail en attente s’arrête si les données ont expiré',async()=>{
    const r=scenario();
    r.setAge(17);await r.reserve.recover();
    r.select();r.batch();r.batch();
    r.advance(1);r.finish();
    assert.equal(r.calls.length,4);
    assert.equal(r.select().rows.size,0);
    assert.equal(r.reserve.loading,false);
    assert.equal(r.queue.length,0);
});
