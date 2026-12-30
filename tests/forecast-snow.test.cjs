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
const cm=(r,h=24,z=1200)=>S.depth(S.atHour(r,h),z);
test('Les 240 cumuls intègrent les heures terminées après le début du créneau, sans doublons',()=>{
    for(const t of [start,Date.UTC(2026,2,28,21),Date.UTC(2026,9,24,21)]){
        const r=write(base(258,t-7*hour));
        r.hourly.precipitation[7]=180;r.hourly.snowfall[7]=126;
        r.hourly.snow_depth=r.hourly.time.map(()=>3);
        const forecast=S.series(r,null,t+hour-1);
        assert.equal(forecast.start,t/1000);
        for(let h=1;h<=240;h++)assert.equal(cm(forecast,h),Math.round(h*.7*100)/100);
        assert.equal(cm(S.series(r,null,t+hour),24),16.8);
    }
});
test('Une lacune interrompt le cumul, un zéro de précipitations reste une heure sèche',()=>{
    const r=base();
    write(r,'',0);
    r.hourly.precipitation[10]=null;
    const s=S.series(r,null,start);
    assert.equal(cm(s,6),0);
    assert.equal(S.atHour(s,12),null);
    assert.ok(Number.isNaN(cm(s,240)));
    assert.equal(cm(S.series(r,write(base(),fr,1),start),6),4.2);
    r.hourly.time[4]+=60;
    assert.equal(S.atHour(S.series(r,null,start),6),null);
    const bad=write(base());
    bad.hourly_units.precipitation='cm';
    assert.equal(S.series(bad,null,start).hours,0);
});
test('Un secteur sans précipitations reste sec en altitude, la pluie en vallée peut donner de la neige au-dessus',()=>{
    const r=write(base(),'',2,1,0),s=S.series(r,null,start);
    assert.equal(cm(s,24,800),0);
    assert.ok(cm(s,24,1200)>0&&cm(s,24,1200)<16.8);
    assert.ok(cm(s,24,1500)>30&&cm(s,24,1500)<33.6);
    assert.equal(cm(s,24,1700),33.6);
    assert.equal(cm(S.series(write(base(),'',0,-8),null,start),24,4500),0);
    assert.equal(cm(S.series(write(base(),'',2,7,0),null,start),24,1500),0);
    assert.ok(S.valid(S.atHour(s,240)));
    assert.ok(S.atHour(s,240).every((v,k,a)=>!k||v>=a[k-1]));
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
    const a=S.atHour(S.series(write(base(),'',1,1,0),null,start),24);
    const f=S.field(plan,files.map(()=>a),R);
    assert.equal(S.field(plan,files.map(()=>null),R),null);
    assert.equal(f.at(6.46408,46.19862,800),0);
    assert.ok(Math.abs(f.at(6.46408,46.19862,1503)-S.depth(a,1503))<.001);
    assert.ok(f.at(6.46408,46.19862,1345)>f.at(6.46408,46.19862,1250));
    assert.ok(f.fade(6.46408,46.19862)>.99);
    assert.ok(Number.isNaN(f.at(6,47.2,1100)));
    assert.equal(f.fade(6,47.2),0);
    assert.ok(Number.isNaN(f.at(6.46,46.2,NaN)));
    assert.ok(Number.isNaN(S.field(plan,files.map((_,i)=>i?null:a),R).at(6.89,45.92,1600)));
});
function thaw(temp,mm=0){
    const row=write(base(240),'',mm,temp-1,0),h=row.hourly;
    for(let i=0;i<=6;i++){
        h.precipitation[i]=2;h.snowfall[i]=1.4;h.rain[i]=0;
        h.temperature_2m[i]=-3;h.wet_bulb_temperature_2m[i]=-4;
    }
    // Let the first mild hour pass before it starts raining.
    h.precipitation[7]=h.rain[7]=0;
    return row;
}
test('Le redoux sec fait fondre, la pluie douce accélère la perte et la même perturbation enneige la montagne',()=>{
    const cold=S.series(thaw(-4),null,start),dry=S.series(thaw(5),null,start),rain=S.series(thaw(5,3),null,start);
    for(const s of [cold,dry,rain])assert.equal(cm(s,6),8.4);
    assert.equal(cm(cold,240),8.4);
    assert.ok(cm(dry,11)<cm(cold,11)&&cm(rain,11)<cm(dry,11));
    assert.equal(cm(dry,11,2200),8.4);
    assert.ok(cm(rain,11,2200)>8.4);
    // Starting at hour 8 after the temperature transition, check dry
    // loss in mm of water converted using this snow's own density.
    assert.ok(Math.abs(cm(dry,7)-cm(dry,11)-4*5*3/24*.7)<.011);
});
test('La fonte cesse à zéro. Un regel ne recrée pas la neige et une nouvelle chute peut tenir',()=>{
    const r=thaw(12),h=r.hourly;
    h.snow_depth=h.time.map(()=>2.8);
    for(let i=35;i<=240;i++){
        h.temperature_2m[i]=-2;h.wet_bulb_temperature_2m[i]=-3;
    }
    h.precipitation[38]=4;h.snowfall[38]=4;
    const s=S.series(r,null,start);
    assert.equal(cm(s,28),0);
    assert.equal(cm(s,37),0);
    assert.equal(cm(s,38),4);
    assert.equal(cm(s,240),4);
    assert.equal(cm(s,38,4500),12.4);
    const mild=S.series(thaw(0),null,start);
    assert.equal(cm(mild,240),8.4);
});
test('Les températures des modèles alimentent aussi les heures sèches, une lacune générale arrête le bilan',()=>{
    const a=thaw(6),m=write(base(),de,0,-6,0);
    for(let i=0;i<=6;i++){
        m.hourly['precipitation_'+de][i]=2;
        m.hourly['snowfall_'+de][i]=1.4;
    }
    assert.equal(cm(S.series(a,m,start),50),8.4);
    m.hourly['temperature_2m_'+de][12]=null;
    assert.ok(cm(S.series(a,m,start),12)<8.4);
    a.hourly.temperature_2m[12]=null;
    const s=S.series(a,m,start);
    assert.equal(s.hours,11);
    assert.equal(cm(s,11),8.4);
    assert.equal(S.atHour(s,12),null);
    assert.equal(S.atHour(s,13),null);
});
test('La série compacte restitue chaque profil, y compris les longues périodes sans changement',()=>{
    for(const r of [thaw(5,2),write(base(),'',0),write(base(),'',3.5,-4,5)]){
        const s=S.series(r,null,start),saved=JSON.parse(JSON.stringify(s));
        for(let i=240;i>=1;i--){
            const values=S.atHour(saved,i);
            assert.ok(S.valid(values));
            assert.deepEqual(values,S.atHour(s,i));
        }
        for(const i of [undefined,0,1.2,241])assert.equal(S.atHour(saved,i),null);
        saved.retained[1]='z';
        assert.equal(S.atHour(saved,1),null);
    }
    const zero=S.series(write(base(),'',0),null,start);
    assert.equal(Object.keys(zero.retained).length,1);
    assert.equal(cm(S.series(write(base(),'',3.5,-4,5),null,start),240),1200);
});
test('À neige initiale identique, la durée, la température et le débit de pluie modulent chacun la fonte',()=>{
    function remaining(temp,rain,n=6){
        const r=thaw(temp,rain),h=r.hourly;
        // A 28 cm snowfall, followed by one equally cold, dry hour, then
        // n warm hours. Keep the precipitation liquid at the target site.
        for(let i=1;i<=6;i++){
            h.precipitation[i]=20/3;h.snowfall[i]=14/3;
        }
        h.temperature_2m[7]=0;h.wet_bulb_temperature_2m[7]=-1;
        h.localPhase=h.time.map((_,i)=>i>=8?'rain':'snow');
        const s=S.series(r,null,start);
        assert.equal(cm(s,7),28);
        return cm(s,7+n);
    }
    assert.equal(remaining(0,0),28);
    assert.ok(remaining(2,0)>remaining(6,0));
    assert.ok(remaining(6,0,2)>remaining(6,0,6));
    assert.ok(remaining(6,0)>remaining(6,.5));
    assert.ok(remaining(6,.5)>remaining(6,2));
    assert.ok(remaining(6,2)>remaining(6,8));
    assert.ok(remaining(6,8,2)>remaining(6,8,6));
    assert.ok(remaining(2,8)>remaining(6,8));
});
