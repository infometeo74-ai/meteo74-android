const test=require('node:test');
const assert=require('node:assert/strict');
const base='../supabase/functions/meteo74-observations/';
const {deferredReports,reportQuery}=require(base+'deferred.mjs');
const territory=require(base+'territory.json');
const now=Date.parse('2026-12-29T21:15:00Z');
const site={NUM_POSTE:74014400,NOM_USUEL:'Flaine',LAT:46.0035,LON:6.697333,ALTI:1620,AAAAMMJJHH:2026122812,T:0,QT:9};
test('Relevés différés · postes distincts, heures UTC et série par site, sans doublons',()=>{
    const query=new URLSearchParams(reportQuery);
    assert.equal(new Set(query.get('NUM_POSTE__in').split(',')).size,14);
    assert.equal(query.get('page_size'),'200');
    const prev={...site,AAAAMMJJHH:2026122806,T:-1.6,QT:1};
    const [s]=deferredReports([prev,site,site,{...site,ALTI:700,AAAAMMJJHH:2026122815}],territory,now);
    assert.equal(s.id,'mf-74014400');
    assert.equal(s.time,Date.parse('2026-12-28T12:00Z'));
    assert.equal(s.values.temp,0);
    assert.deepEqual(s.readings.map(r=>r.temp),[0,-1.6]);
    assert.deepEqual(s.readings.map(r=>r.quality),[9,1]);
});
test('Relevés différés · garde-fous sur identifiants, âge, altitude et contrôle qualité',()=>{
    const bad=[{NUM_POSTE:74056405},{AAAAMMJJHH:2026122922},{AAAAMMJJHH:2026122121},{AAAAMMJJHH:2026122724},
        {QT:2},{QT:3},{QT:null},{T:null},{T:100},{LAT:45.1},{ALTI:0}];
    assert.deepEqual(deferredReports(bad.map(d=>({...site,...d})),territory,now),[]);
});
