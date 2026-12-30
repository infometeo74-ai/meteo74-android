'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path='../app/src/main/assets/web/';
const Pack=require(path+'forecast-pack.js');
const S=require(path+'forecast-snow.js');
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' ≠ '+y);
function check(p,ice,cm,rain,air,energy,normal=1){
    const mass=p.ice+p.liquid,solid=p.ice,height=p.cm;
    p.step(ice,cm,rain,air,energy,normal);
    near(mass+ice+rain,p.ice+p.liquid+p.drain);
    near(solid+ice+p.freeze,p.ice+p.melt);
    near(height+cm,p.cm+p.settled+p.meltCm);
    for(const a of [p.top,p.base]){
        for(const v of Object.values(a))assert.ok(Number.isFinite(v)&&v>=0);
        assert.ok(a.liquid<=.05*Math.max(0,10*a.cm-a.ice/.917)+1e-9);
        if(a.cold>1e-9)near(a.liquid,0);
    }
    return p;
}
test('Cinq jours au froid compriment la neige légère sans aucune perte d’eau',()=>{
    const p=check(new Pack(),10,11.76,0,-6,0);
    let loss=0;
    for(let i=1;i<120;i++){
        check(p,0,0,0,-6,0);
        loss+=p.settled;near(p.ice,10);near(p.liquid+p.drain+p.melt,0);
    }
    near(11.76-p.cm,loss);assert.ok(p.cm>8&&p.cm<10);
});
test('À masse égale, une couche humide se tasse plus vite, la neige dense résiste',()=>{
    function fall(cm,rain){
        const p=check(new Pack(),12,cm,rain,0,0);
        check(p,0,0,0,0,0);return p.settled;
    }
    assert.ok(fall(12,2)>fall(12,0));assert.ok(fall(12,0)>fall(6,0));
    const a=check(new Pack(),10,10,0,0,0);
    const b=check(new Pack(),10,10,0,0,0);
    for(let i=0;i<4;i++){check(a,0,0,0,0,0);check(b,0,0,0,0,0);}
    check(a,20,20,0,0,0);check(b,0,0,0,0,0);
    assert.ok(a.base.cm<b.cm);near(a.top.cm,20);near(a.base.ice,b.ice);
});
test('Le manteau froid absorbe de la chaleur et le regel ne recrée pas de hauteur',()=>{
    const a=check(new Pack(),20,16,0,-8,0);
    const b=check(new Pack(),20,16,0,0,0);
    check(a,0,0,0,2,.75);check(b,0,0,0,2,.75);
    near(a.melt,0);near(b.melt,.75);assert.ok(a.cm>b.cm);
    const before=b.cm;
    check(b,0,0,0,-8,0);
    assert.ok(b.freeze>0&&b.ice>19.25&&b.cm<=before);
    for(let i=0;i<12;i++)check(b,0,0,0,-10,0);
    near(b.liquid,0);near(b.ice,20);assert.ok(b.cm<before);
});
test('Les pores retiennent une fraction de la pluie. Une fois la couche fondue, tout est drainé',()=>{
    const p=check(new Pack(),10,9,20,0,0);
    near(p.liquid,.05*(90-10/.917));assert.ok(p.drain>15);near(p.cm,9);
    check(p,0,0,1,6,30);
    near(p.cm+p.liquid+p.ice,0);near(p.remaining,20);
    check(p,0,0,8,-4,0);near(p.drain,8);near(p.cm+p.ice,0);
});
test('Dix jours de pluie, neige, gel et redoux conservent les trois bilans à chaque pas',()=>{
    for(let n=0;n<16;n++){
        const p=new Pack();
        for(let i=0;i<240;i++){
            const air=7*Math.sin((i+n)*Math.PI/12)+Math.cos(i/29);
            const snow=air<1&&i%7<3?1+n/4:0;
            check(p,snow,snow*(.55+n/18),air>-.5&&i%4?1.8:0,air,Math.max(0,air*.18),.8);
        }
    }
});
const start=Date.UTC(2026,11,30,10);
function input(n){
    const data={elevation:800,hourly:{time:n.map((_,i)=>start/1000+3600*i)},hourly_units:{}};
    for(const [k,unit,val] of [['precipitation','mm',x=>x],['snowfall','cm',x=>Math.round(x*70)/100],
        ['rain','mm',()=>0],['wind_speed_10m','km/h',()=>2],['temperature_2m','°C',()=>-5],
        ['wet_bulb_temperature_2m','°C',()=>-5]]){
        data.hourly[k]=n.map(val);data.hourly_units[k]=unit;
    }
    return data;
}
test('La densité des chutes froides tolère les arrondis au centième',()=>{
    const f=mm=>S.depth(S.atHour(S.series(input([0,mm]),null,start),1),800);
    assert.deepEqual([1,1.01,1.03].map(f),[1.18,1.19,1.21]);
});
test('Après plafonnement de la neige isolée, la somme pluie et neige liquide équivalente est conservée',()=>{
    const data=input([0,2,2]),multi=input([0,2,2]);
    for(const [j,id] of require(path+'forecast-clouds.js').snowGuidance.skyIds.entries()){
        for(const [k,unit] of Object.entries(data.hourly_units)){
            const key=k+'_'+id;
            multi.hourly[key]=data.hourly[k].slice();multi.hourly_units[key]=unit;
            if(j!==0&&k==='rain')multi.hourly[key]=[0,2,2];
            if(j!==0&&k==='snowfall')multi.hourly[key]=[0,0,0];
        }
    }
    let count=0;
    S.series(data,multi,start,null,(lead,state)=>{
        for(let k=0;k<201;k++)near(state.water[k]+state.rain[k],2);
        count++;
    });
    assert.equal(count,2);
});
