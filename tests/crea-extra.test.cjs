'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const area=require('../supabase/functions/meteo74-observations/territory.json');
const modulePromise=import('../supabase/functions/meteo74-observations/crea-extra.mjs');
const now=Date.UTC(2026,11,20,9);
const site=(id,coords,height='200cm',unit='degC')=>({
    '@iot.id':id,name:id+':temperature_'+height,unitOfMeasurement:{symbol:unit},
    Thing:{'@iot.id':id+100,Locations:[{name:'Station '+id,location:{coordinates:coords}}]}
});
const sample=(result,minutes=0)=>({phenomenonTime:new Date(now+minutes*60000).toISOString(),result});
const cherel=['6.207127','45.681699','1380'];

test('CREA étend les points du 74 aux thermomètres à 2 m proches du contour, altitude obligatoire en périphérie',async()=>{
    const {creaSites}=await modulePromise;
    const sites=creaSites([site(1,[6.129,45.899,455]),site(2,cherel),site(3,[7.11223,46.03272,1530]),
        site(4,[7.68,46.05,935]),site(5,[6.20,45.66,null]),site(6,cherel,'30cm'),site(7,cherel,'200cm','K')],area);
    assert.deepEqual(sites.map(s=>s.id),[1,2,3]);
    assert.equal(sites[0].outside,undefined);
    assert.equal(sites[1].outside,true);
    assert.equal(sites[1].borderKm,1.5);
    assert.equal(sites[2].borderKm,8.8);
});
test('CREA utilise la même fenêtre UTC pour les relevés locaux et extérieurs et préserve le zéro',async()=>{
    const {creaSites,creaReadings}=await modulePromise;
    const sites=creaSites([site(1,[6.129,45.899,455]),site(2,cherel)],area);
    const streams=[{'@iot.id':1,Observations:[sample(1.63)]},
        {'@iot.id':2,Observations:[sample(0,-15),sample(-2,-30),sample(60),sample(null),sample(''),sample(1,15)]}];
    const [local,extra]=creaReadings(sites,streams,area,now-90*60000,now);
    assert.equal(local.values.temp,1.6);
    assert.deepEqual(extra,{id:'crea-102',name:'Station 2',lon:6.207127,lat:45.681699,alt:1380,
        time:now-15*60000,source:'CREA Mont-Blanc · Phénoclim',values:{temp:0},outside:true,borderKm:1.5});
    assert.deepEqual(creaReadings(sites,streams,area,now,now),[local]);
});
