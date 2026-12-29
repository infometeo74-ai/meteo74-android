'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const F=require('../app/src/main/assets/web/forecast-model.js');

const date='2027-01-12';
function make(fn,daylight=32400){
    const daily={time:[date],daylight_duration:[daylight]};
    const daily_units={daylight_duration:'s'};
    for(let i=0;i<51;i++){
        const suffix=i?'_member'+String(i).padStart(2,'0'):'';
        const {cloud,sun,mm=0,cm=0}=fn(i);
        for(const [name,value,unit] of [
            ['cloud_cover_mean',cloud,'%'],['sunshine_duration',sun,'s'],
            ['precipitation_sum',mm,'mm'],['snowfall_sum',cm,'cm'],
            ['temperature_2m_min',-2,'°C'],['temperature_2m_max',5,'°C']
        ]){
            if(value===undefined)continue;
            daily[name+suffix]=[value];daily_units[name+suffix]=unit;
        }
    }
    return {daily,daily_units};
}
const item=data=>F.ensembleSummary(data)[date+'/day'];

test('EC46 distingue une vraie majorité couverte et un partage des scénarios à médiane identique',()=>{
    const split=item(make(i=>i<26?{cloud:95,sun:0}:{cloud:10,sun:24000}));
    const covered=item(make(i=>i<34?{cloud:95,sun:0}:{cloud:10,sun:24000}));
    assert.deepEqual([split.icon,split.label],['m74-004','Tendance incertaine']);
    assert.deepEqual([covered.icon,covered.label],['m74-006','Tendance couverte']);
    assert.equal(item(make(()=>({cloud:62}))).icon,'m74-004');
    assert.equal(item(make(()=>({cloud:80}))).icon,'m74-005');
});

test('EC46 interprète la durée de soleil de chaque membre relativement à la durée du jour',()=>{
    const sky=()=>({cloud:94,sun:17400});
    const winter=item(make(sky,32400)),summer=item(make(sky,57600));
    assert.deepEqual([winter.icon,winter.label],['m74-004','Tendance variable']);
    assert.deepEqual([summer.icon,summer.label],['m74-005','Nuages et éclaircies']);
    assert.equal(item(make(()=>({cloud:97,sun:1600}))).icon,'m74-006');
    assert.equal(item(make(()=>({cloud:12,sun:24000}))).icon,'m74-001');
    assert.equal(item(make(()=>({cloud:35,sun:22000}))).icon,'m74-003');
});

test('EC46 ne déduit pas d’éclaircies de scénarios manquants, décalés ou en unités incompatibles',()=>{
    const broken=make(()=>({cloud:94,sun:19600}));
    broken.daily_units.daylight_duration='h';
    assert.equal(item(broken).icon,'m74-006');
    broken.daily_units.daylight_duration='s';
    for(const k of Object.keys(broken.daily_units))if(k.startsWith('sunshine_duration_member'))broken.daily_units[k]='h';
    assert.equal(item(broken).icon,'m74-006');
    assert.equal(item(make(i=>i<30?{cloud:94}:{sun:20000})).icon,'m74-006');
    assert.equal(item(make(()=>({cloud:94,sun:86399}))).icon,'m74-006');
    assert.equal(item(make(i=>({cloud:i<25?93:120,sun:0}))).icon,null);
    assert.equal(item(make(i=>({cloud:i<26?93:null,sun:0}))).icon,'m74-006');
});

test('EC46 conserve les probabilités et la priorité de la pluie et de la neige devant un signal de soleil',()=>{
    const outlook=(wet,snow)=>item(make(i=>({cloud:19,sun:24000,mm:i<wet?2:0,cm:i<snow?2:0})));
    const maybe=outlook(32,0),rain=outlook(34,0),snow=outlook(40,34);
    assert.equal(maybe.wet,63);assert.equal(maybe.icon,'m74-004');
    assert.match(maybe.label,/précipitations possibles/);
    assert.deepEqual([rain.icon,rain.wet,rain.members],['m74-016',67,51]);
    assert.deepEqual([snow.icon,snow.wet,snow.members],['m74-037',78,51]);
    assert.deepEqual([snow.low,snow.high,snow.lowBand,snow.highBand],[-2,5,[-2,-2],[5,5]]);
});
