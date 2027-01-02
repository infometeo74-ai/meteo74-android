import test from 'node:test';
import assert from 'node:assert/strict';
import {blocks} from './audit-rain-blocks.mjs';

function example(){
    const day='2026-12-31',start=Date.parse(day)/1000;
    const site={lat:45.928167,lon:6.094,z:455},station='74182001';
    const sample={...site,id:station,r1:[[1,0],[2,1],[3,0]],r3:[[2,1]]};
    const forecast={...site,station,version:'0.10.107',cycle:day+' 00:00:00+00',
        issued_at:day+' 00:00:00+00',start_at:start,
        hours:[1,2,3].map(h=>{
            const row=Array(27).fill(null);
            row[0]=start+h*3600;row[2]=Number(h===1);row[15]=0;
            return row;
        })};
    return {day,samples:[sample],forecasts:[forecast]};
}
test('Un décalage d’une heure peut conserver le cumul sans effacer les erreurs horaires',()=>{
    const [r]=blocks(example());
    assert.equal(r.observed,1);
    assert.equal(r.model,1);
    assert.equal(r.modelHourlyAbs,2);
    assert.equal(r.rawHourlyAbs,1);
    assert.equal(r.lead,'0-12');
});
test('Exclure une émission tardive, un relevé absent, une mauvaise altitude ou une donnée modèle manquante',()=>{
    for(const edit of [x=>x.forecasts[0].issued_at=x.day+'T00:00:00.000001Z',
        x=>x.samples[0].r1.pop(), x=>x.forecasts[0].z++, x=>x.forecasts[0].hours[0][15]=null,
        x=>x.forecasts[0].hours.shift(),x=>x.samples[0].lon+=0.1]){
        const x=example();edit(x);assert.deepEqual(blocks(x),[]);
    }
});
test('Ne pas substituer une valeur contradictoire ou compter deux fois une émission',()=>{
    const x=example();
    x.samples[0].r3[0][1]=2;
    assert.throws(()=>blocks(x),/contradictoire/);
    const y=example();y.forecasts.push(y.forecasts[0]);
    assert.throws(()=>blocks(y),/dupliqué/);
});
test('Classer un cumul traversant deux échéances selon sa fin',()=>{
    const x=example(),f=x.forecasts[0];
    f.cycle=f.issued_at='2026-12-30T14:00:00Z';
    f.start_at-=36000;
    assert.equal(blocks(x)[0].lead,'12-24');
});
