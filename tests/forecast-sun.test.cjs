'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const web=__dirname+'/../app/src/main/assets/web/';
const Sun=require(web+'forecast-sun.js');
const point={lat:46,lon:6.5};
const winter=h=>Date.UTC(2026,11,21,h)/1000;
const summer=h=>Date.UTC(2026,5,21,h)/1000;
function terrain(delta){
    return {sample(lat,lon,level){
        assert.equal(level,9);
        const east=(lon-point.lon)*111200*Math.cos(point.lat*Math.PI/180);
        const north=(lat-point.lat)*111200;
        const dz=delta(east,north);
        return dz===null?null:{z:1500+dz};
    }};
}
function make(delta){
    const old=global.MeteoTerrain;
    try{global.MeteoTerrain=terrain(delta);return Sun.profile(point);}
    finally{if(old===undefined)delete global.MeteoTerrain;else global.MeteoTerrain=old;}
}
test('Le relief absent, incomplet au point ou horizontal dégagé garde la fonte de référence',()=>{
    assert.equal(Sun.profile(point),null);
    assert.equal(Sun.profile(null),null);
    assert.equal(Sun.factor(null,winter(12)),0);
    assert.equal(make(()=>null),null);
    assert.equal(make((x,y)=>x>150?null:0),null);
    const flat=make(()=>0);
    for(let i=0;i<24;i++)assert.equal(Sun.factor(flat,winter(i)),0);
    assert.equal(Sun.factor(flat,NaN),0);
});
test('En décembre, un adret reçoit plus de soleil direct que le plat et un ubac en reçoit moins',()=>{
    const south=make((x,y)=>.36*y),north=make((x,y)=>-.36*y);
    assert.ok(Sun.factor(south,winter(12))>.28);
    assert.ok(Sun.factor(north,winter(12))<-.32);
    assert.ok(Sun.factor(south,summer(12))<Sun.factor(south,winter(12)));
    for(const h of [0,5,7,18,23]){
        assert.equal(Sun.factor(south,winter(h)),0);
        assert.equal(Sun.factor(north,winter(h)),0);
    }
});
test('Le soleil direct favorise la pente est le matin puis la pente ouest, en heures UTC',()=>{
    const east=make(x=>-.36*x),west=make(x=>.36*x);
    assert.ok(Sun.factor(east,winter(9))>.2&&Sun.factor(west,winter(9))<0);
    assert.ok(Sun.factor(east,winter(15))<0&&Sun.factor(west,winter(15))>.2);
    for(const day of [[2024,1,29],[2026,2,29],[2026,9,25],[2027,0,1]]){
        for(let h=0;h<24;h++){
            const contrast=Sun.factor(west,Date.UTC(...day,h)/1000);
            assert.ok(contrast>=-1&&contrast<=1);
        }
    }
});
test('Une crête au sud peut masquer un fond de vallée plat en hiver et le laisser au soleil en été',()=>{
    const valley=make((x,y)=>y< -2000&&y> -4000?1700:0);
    assert.ok(Sun.factor(valley,winter(12))<-.34);
    assert.equal(Sun.factor(valley,summer(12)),0);
    assert.equal(Sun.factor(make((x,y)=>y>2000?1700:0),winter(12)),0);
});
test('La WebView charge le module avant le calcul, sans réseau ni lecture du relief à chaque heure',()=>{
    const html=fs.readFileSync(web+'index.html','utf8');
    const pos=html.indexOf('src="forecast-sun.js"');
    assert.ok(pos>0&&pos<html.indexOf('src="forecast-snow.js"'));
    const context={};
    vm.runInNewContext(fs.readFileSync(web+'forecast-sun.js','utf8'),context);
    const browser=context.ForecastSun;
    assert.equal(browser.profile(point),null);
    let count=0;
    context.MeteoTerrain=terrain((x,y)=>{count++;return .2*y;});
    const p=browser.profile(point),n=count;
    assert.ok(n>0&&n<500);
    for(let h=1;h<=240;h++)assert.ok(Number.isFinite(browser.factor(p,winter(h))));
    assert.equal(browser.profile({...point}),p);
    assert.equal(count,n);
    assert.equal(browser.factor(p,winter(12)),Sun.factor(make((x,y)=>.2*y),winter(12)));
});
