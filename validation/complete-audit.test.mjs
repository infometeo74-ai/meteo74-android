import test from 'node:test';
import assert from 'node:assert/strict';
import {score} from '../supabase/functions/meteo74-audit/score.mjs';
import {complete} from './complete-audit.mjs';

function example() {
    const day='2026-12-29', start=Date.parse(day)/1000;
    const site={id:'74211002',lat:46.098,lon:6.2605,z:747};
    const samples=[{...site,t1:[[1,-1],[2,2]],t3:[[1,-1]],r1:[[1,0],[2,1]],r3:[]}];
    const hour=h=>[start+3600*h,0,0,1,1,50,...Array(8).fill(null),1,0,1,1,50];
    const forecasts=[{station:site.id,lat:site.lat,lon:site.lon,z:site.z,version:'0.10.75',
        cycle:day+'T00:00:00Z',issued_at:day+'T00:00:01Z',start_at:start,hours:[1,2].map(hour)}];
    const initial=score(day,forecasts,[{NUM_POSTE:site.id,LAT:site.lat,LON:site.lon,ALTI:site.z,
        AAAAMMJJHH:2026122901,QT:1,T:-1,QU:1,U:60,QRR1:1,RR1:0}]).rows;
    return {day,samples,forecasts,initial};
}
test('Extension sans doublon et sans inventer une autre mesure',()=>{
    const [t,u]=complete(example());
    assert.equal(t.n,2);
    assert.equal(t.original,1);
    assert.equal(t.miss,1);
    assert.equal(t.until,1);
    assert.equal(u.field,'humidity');
    assert.equal(u.n,1);
    assert.equal(u.until,null);
});
test('Cumul entamé exclu, cumul complet conservé',()=>{
    const x=example();
    x.forecasts[0].issued_at=x.day+'T00:00:00Z';
    x.initial[0].precip=score(x.day,x.forecasts,[{NUM_POSTE:'74211002',LAT:46.098,LON:6.2605,
        ALTI:747,AAAAMMJJHH:2026122901,QRR1:1,RR1:0}]).rows[0].precip;
    const rain=complete(x).find(r=>r.field==='precip');
    assert.equal(rain.n,2);
    assert.equal(rain.miss,1);
    assert.equal(rain.wet,1);
});
test('Écart initial, altitude différente ou échéance absente : conserver le bilan',()=>{
    for(const edit of [x=>x.initial[0].temp.abs++,x=>x.samples[0].z++,x=>x.samples[0].t1.pop()]){
        const x=example();
        edit(x);
        const t=complete(x)[0];
        assert.equal(t.until,null);
        assert.equal(t.n,1);
        assert.equal(t.abs,x.initial[0].temp.abs);
    }
});
test('Deux relevés contradictoires interdisent la reprise',()=>{
    const x=example();
    x.samples[0].t3[0][1]=5;
    assert.throws(()=>complete(x),/contradictoires/);
});
