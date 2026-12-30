'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const w=__dirname+'/../app/src/main/assets/web/';
const S=require(w+'forecast-snow.js'),T=require(w+'forecast-temperature.js');
const R=require(w+'observations-field.js').regional();
const [fr,de,us,ch1,ch2,ec]=require(w+'forecast-clouds.js').snowGuidance.skyIds;
const start=Date.UTC(2026,11,30,9),hour=3600000;
function base(n=240,now=start,z=1200){
    return {elevation:z,current:{time:now/1000},hourly:{time:Array.from({length:n+1},(_,i)=>now/1000+i*3600)},hourly_units:{}};
}
function write(row,id='',mm=1,wet=-3,snow=mm*.7){
    const n=row.hourly.time.length;
    for(const [key,v,u] of [['precipitation',mm,'mm'],['snowfall',snow,'cm'],['rain',snow?0:mm,'mm'],
        ['wet_bulb_temperature_2m',wet,'°C'],['temperature_2m',wet+1,'°C']]){
        const name=key+(id?'_'+id:'');
        row.hourly[name]=Array(n).fill(v);row.hourly_units[name]=u;
    }
    return row;
}
const cm=(r,h=24,z=1200)=>S.depth(r.totals[h],z);
test('Les huit cumuls intègrent les heures terminées après le début du créneau, sans doublons',()=>{
    for(const t of [start,Date.UTC(2026,2,28,21),Date.UTC(2026,9,24,21)]){
        const r=write(base(258,t-7*hour));
        r.hourly.precipitation[7]=180;r.hourly.snowfall[7]=126;
        r.hourly.snow_depth=r.hourly.time.map(()=>3);
        const forecast=S.series(r,null,t+hour-1);
        assert.equal(forecast.start,t/1000);
        for(const h of S.durations)assert.equal(cm(forecast,h),Math.round(h*.7*100)/100);
        assert.equal(cm(S.series(r,null,t+hour),24),16.8);
    }
});
test('Une lacune interrompt le cumul, un zéro de précipitations reste une heure sèche',()=>{
    const r=base();
    write(r,'',0);
    r.hourly.precipitation[10]=null;
    const s=S.series(r,null,start);
    assert.equal(cm(s,6),0);
    assert.equal(s.totals[12],undefined);
    assert.ok(Number.isNaN(cm(s,240)));
    assert.equal(cm(S.series(r,write(base(),fr,1),start),6),4.2);
    r.hourly.time[4]+=60;
    assert.equal(S.series(r,null,start).totals[6],undefined);
    const bad=write(base());
    bad.hourly_units.precipitation='cm';
    assert.deepEqual(S.series(bad,null,start).totals,{});
});
test('Un secteur sans précipitations reste sec en altitude, la pluie en vallée peut donner de la neige au-dessus',()=>{
    const r=write(base(),'',2,1,0),s=S.series(r,null,start);
    assert.equal(cm(s,24,800),0);
    assert.equal(cm(s,24,1200),16.8);
    assert.equal(cm(s,24,1500),33.6);
    assert.equal(cm(S.series(write(base(),'',0,-8),null,start),24,4500),0);
    assert.equal(cm(S.series(write(base(),'',2,7,0),null,start),24,1500),0);
    assert.ok(S.valid(s.totals[240]));
    assert.ok(s.totals[240].every((v,k,a)=>!k||v>=a[k-1]));
});
test('Chaque modèle porte sa phase. Un scénario froid et sec ne transforme pas la pluie de son voisin',()=>{
    const peers=write(write(base(),fr,0,-6),de,2,5,0);
    const s=S.series(write(base()),peers,start);
    assert.equal(s.support[24],24);
    assert.equal(cm(s),0);
    assert.ok(cm(s,24,3000)>0);
    assert.equal(cm(S.series(write(base()),write(base(),us,0),start)),0);
    peers.elevation=635;
    assert.equal(cm(S.series(write(base()),peers,start)),16.8);
});
test('Les grilles suisses partagent leur poids, les modèles régionaux expirent et un extrême isolé reste borné',()=>{
    const r=write(base(),'',0);
    const peers=write(write(write(base(),ch2,2),de,1),us,.5);
    const s=S.series(r,peers,start);
    assert.deepEqual(S.series(r,write(peers,ch1,2),start),s);
    assert.equal(s.support[240],240);
    const one=S.series(r,write(base(),fr,1),start);
    assert.equal(cm(one,48),cm(one,240));
    const spike=S.series(r,write(write(write(base(),fr,60),de,1),ec,1),start);
    assert.ok(cm(spike,6)<12);
    assert.ok(cm(S.series(r,write(base(),fr,2),start))>cm(one));
});
test('La prévision de secours garde la phase locale et les comparaisons utilisent le temps Unix exact',()=>{
    const row=write(base(),'',1,-4);
    row.hourly.localPhase=row.hourly.time.map(()=>'rain');
    assert.ok(cm(S.series(row,null,start))<.2);
    const other=write(base(240,start+hour),us,4);
    assert.equal(cm(S.series(row,other,start)),cm(S.series(row,null,start)));
    const midnight=write(base(260,start-10*hour),'',0);
    midnight.current.time=start/1000;
    assert.equal(cm(S.series(midnight,write(base(),de,2),start)),33.6);
});
test('Le rendu applique le même profil au relief local, écarte les données absentes et respecte le bord de carte',()=>{
    const files=['towns','thermal-points','region'].flatMap(f=>require(w+'assets/forecast/'+f+'.json'));
    const bytes=fs.readFileSync(w+'assets/forecast/altitudes.bin');
    const plan=T.prepare(Uint8Array.from(bytes).buffer,files);
    const a=S.series(write(base(),'',1,1,0),null,start).totals[24];
    const f=S.field(plan,files.map(()=>a),R);
    assert.equal(S.field(plan,files.map(()=>null),R),null);
    assert.equal(f.at(6.46408,46.19862,800),0);
    assert.ok(Math.abs(f.at(6.46408,46.19862,1503)-16.8)<.001);
    assert.ok(f.at(6.46408,46.19862,1345)>f.at(6.46408,46.19862,1250));
    assert.ok(f.fade(6.46408,46.19862)>.99);
    assert.ok(Number.isNaN(f.at(6,47.2,1100)));
    assert.equal(f.fade(6,47.2),0);
    assert.ok(Number.isNaN(f.at(6.46,46.2,NaN)));
    assert.ok(Number.isNaN(S.field(plan,files.map((_,i)=>i?null:a),R).at(6.89,45.92,1600)));
});
