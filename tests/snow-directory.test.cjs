const test=require('node:test');
const assert=require('node:assert/strict');
const {upperReading,hasOpenTrails}=require('../app/src/main/assets/web/snow.js');

test('La liste retient le relevé le plus haut du domaine, même si la couche y est plus mince',()=>{
    const top={cm:0,altitude:2450},village={cm:22,altitude:1200};
    assert.equal(upperReading([top,village]),top);
    assert.equal(upperReading([village,top]),top);
    assert.equal(upperReading([]),undefined);
    const summit={cm:17,name:'Haut des pistes'};
    assert.equal(upperReading([summit,{cm:40,name:'Bas des pistes'}]),summit);
});

test('Le filtre ne retient que les pistes ou kilomètres ouverts confirmés dans un bulletin du jour',()=>{
    const date=new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris'}).format(Date.now());
    const live={date,checked_at:new Date().toISOString(),trails:{open:1,total:4}};
    assert.equal(hasOpenTrails(live),true);
    assert.equal(hasOpenTrails({date,km:{open:0.5}}),true);
    assert.equal(hasOpenTrails({date,lifts:{open:1}}),false);
    assert.equal(hasOpenTrails({date,trails:{open:0,planned:5}}),false);
    assert.equal(hasOpenTrails({...live,areaStatus:'closed'}),false);
    assert.equal(hasOpenTrails({...live,areaStatus:'planned'}),false);
    assert.equal(hasOpenTrails({...live,stale:true}),false);
    assert.equal(hasOpenTrails({...live,checked_at:new Date(Date.now()-91*60000).toISOString()}),false);
    assert.equal(hasOpenTrails({...live,date:'2000-01-01'}),false);
    assert.equal(hasOpenTrails(undefined),false);
});
