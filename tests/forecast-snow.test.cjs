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
// Separate the exact amount deposited from the retained thickness.
// Check total stock and each term at the model point as well as aloft.
const ledger=new WeakMap();
function track(row,peers,now=start,z=row.elevation){
    let input=0,settled=0,melted=0;
    const history=[];
    const result=S.series(row,peers,now,null,(i,state,packs)=>{
        input+=S.depth(state.cm,z);
        const j=Math.floor(z/25),q=z/25-j;
        const at=key=>packs[j][key]*(1-q)+packs[j+1][key]*q;
        settled+=at('settled');melted+=at('meltCm');
        assert.ok(Math.abs(input-settled-melted-at('cm'))<1e-7);
        history[i]={input:+input.toFixed(6),settled,melted,ice:at('ice'),liquid:at('liquid')};
    });
    ledger.set(result,history);
    return result;
}
const gross=(r,h=24)=>ledger.get(r)[h].input;
test('Les 240 cumuls intègrent les heures terminées après le début du créneau, sans doublons',()=>{
    for(const t of [start,Date.UTC(2026,2,28,21),Date.UTC(2026,9,24,21)]){
        const r=write(base(258,t-7*hour));
        r.hourly.precipitation[7]=180;r.hourly.snowfall[7]=126;
        r.hourly.snow_depth=r.hourly.time.map(()=>3);
        const forecast=track(r,null,t+hour-1);
        assert.equal(forecast.start,t/1000);
        for(let h=1;h<=240;h++)assert.equal(gross(forecast,h),Math.round(h*.7*100)/100);
        assert.equal(gross(track(r,null,t+hour),24),16.8);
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
    assert.equal(gross(track(r,write(base(),fr,1),start),6),4.2);
    r.hourly.time[4]+=60;
    assert.equal(S.atHour(S.series(r,null,start),6),null);
    const bad=write(base());
    bad.hourly_units.precipitation='cm';
    assert.equal(S.series(bad,null,start).hours,0);
});
test('Un secteur sans précipitations reste sec en altitude, la pluie en vallée peut donner de la neige au-dessus',()=>{
    const r=write(base(),'',2,1,0);
    // Explicit rain at the station, then a mixed-phase estimate at the
    // same wet-bulb temperature. Neither rules out snow higher up.
    const rain=S.series(r,null,start);
    assert.equal(cm(rain,24,1200),0);
    assert.ok(cm(rain,24,1700)>0);
    r.hourly.localPhase=r.hourly.time.map(()=>'mix');
    const s=S.series(r,null,start);
    assert.equal(cm(s,24,800),0);
    assert.ok(cm(s,24,1200)>0&&cm(s,24,1200)<16.8);
    assert.ok(cm(s,24,1500)>30&&cm(s,24,1500)<33.6);
    assert.equal(gross(track(r,null,start,1700)),33.6);
    assert.ok(cm(s,24,1700)<33.6&&cm(s,24,1700)>30);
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
    assert.equal(gross(track(write(base()),peers)),16.8);
});
test('Les grilles suisses partagent leur poids, les modèles régionaux expirent et un extrême isolé reste borné',()=>{
    const r=write(base(),'',0);
    const peers=write(write(write(base(),ch2,2),de,1),us,.5);
    const s=S.series(r,peers,start);
    assert.deepEqual(S.series(r,write(peers,ch1,2),start),s);
    assert.equal(s.support[240],240);
    const one=track(r,write(base(),fr,1));
    assert.equal(gross(one,48),gross(one,240));
    assert.ok(cm(one,240)<cm(one,48));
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
    assert.equal(gross(track(midnight,write(base(),de,2))),33.6);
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
    const cold=track(thaw(-4),null),dry=track(thaw(5),null),rain=track(thaw(5,3),null);
    for(const s of [cold,dry,rain])assert.equal(gross(s,6),8.4);
    assert.ok(cm(cold,240)<cm(cold,6));
    assert.equal(ledger.get(cold)[240].melted,0);
    assert.ok(cm(dry,11)<cm(cold,11)&&cm(rain,11)<cm(dry,11));
    assert.equal(ledger.get(track(thaw(5),null,start,2200))[11].melted,0);
    assert.ok(cm(rain,11,2200)>8.4);
    // Once warmed to zero, dry heat removes the expected mass.
    const book=ledger.get(dry);
    assert.ok(Math.abs(book[10].ice-book[13].ice-3*5*3/24)<.011);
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
    assert.ok(cm(s,240)>2&&cm(s,240)<4);
    assert.equal(gross(track(r,null,start,4500),38),12.4);
    assert.ok(cm(s,38,4500)>11);
    const mild=track(thaw(0),null);
    assert.equal(ledger.get(mild)[240].melted,0);
});
test('Les températures des modèles alimentent aussi les heures sèches, une lacune générale arrête le bilan',()=>{
    const a=thaw(6),m=write(base(),de,0,-6,0);
    for(let i=0;i<=6;i++){
        m.hourly['precipitation_'+de][i]=2;
        m.hourly['snowfall_'+de][i]=1.4;
    }
    assert.equal(ledger.get(track(a,m))[50].melted,0);
    m.hourly['temperature_2m_'+de][12]=null;
    assert.ok(cm(S.series(a,m,start),12)<8.4);
    a.hourly.temperature_2m[12]=null;
    const s=track(a,m);
    assert.equal(s.hours,11);
    assert.equal(gross(s,11),8.4);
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
    const deep=track(write(base(),'',3.5,-4,5),null);
    assert.equal(gross(deep,240),1200);
    assert.ok(cm(deep,240)<1200&&cm(deep,240)>300);
    const huge=S.series(write(base(36),'',35,-10,50),null,start);
    assert.ok(cm(huge,36)>540);
    assert.equal(cm(JSON.parse(JSON.stringify(huge)),36),cm(huge,36));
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
        const s=track(r,null);
        assert.equal(gross(s,7),28);
        return cm(s,7+n);
    }
    assert.ok(remaining(0,0)<28&&remaining(0,0)>remaining(2,0));
    assert.ok(remaining(2,0)>remaining(6,0));
    assert.ok(remaining(6,0,2)>remaining(6,0,6));
    assert.ok(remaining(6,0)>remaining(6,.5));
    assert.ok(remaining(6,.5)>remaining(6,2));
    assert.ok(remaining(6,2)>remaining(6,8));
    assert.ok(remaining(6,8,2)>remaining(6,8,6));
    assert.ok(remaining(2,8)>remaining(6,8));
});

function column(row,key,value,unit){
    row.hourly[key]=row.hourly.time.map(()=>value);
    row.hourly_units[key]=unit;
}
function dusting(soil,old=0){
    const row=write(base(24),'',0,-2);
    column(row,'soil_temperature_0cm',soil,'°C');
    column(row,'soil_temperature_6cm',soil,'°C');
    column(row,'snow_depth',old,'m');
    row.hourly.precipitation[1]=1;
    row.hourly.snowfall[1]=.7;
    return row;
}
test('Un sol doux résorbe une trace, le gel la conserve et le manteau initial isole sans être ajouté',()=>{
    const cold=S.series(dusting(-2),null,start),warm=S.series(dusting(4),null,start);
    assert.equal(cm(cold,1),.7);
    assert.equal(cm(cold,24),.7);
    assert.ok(cm(warm,1)<cm(cold,1));
    assert.equal(cm(warm,4),0);
    assert.equal(cm(warm,4,2200),.7);
    assert.equal(cm(S.series(dusting(4,.25),null,start),6),.7);
    const bad=dusting(4);
    bad.hourly_units.soil_temperature_0cm='K';
    bad.hourly.soil_temperature_6cm.fill(1200);
    assert.equal(cm(S.series(bad,null,start),6),.7);
    const after=dusting(-1);
    after.hourly.snow_depth.fill(.8,2);
    for(const name of ['soil_temperature_0cm','soil_temperature_6cm'])after.hourly[name].fill(5,2);
    assert.equal(cm(S.series(after,null,start),6),0);
});
test('Entre deux paliers, le calcul au niveau du lieu résiste à la contamination par la tranche supérieure',()=>{
    const r=write(base(6,start,425),'',1,.9,.7);
    r.hourly.localPhase=r.hourly.time.map(()=>'rain');
    column(r,'soil_temperature_0cm',3,'°C');
    const s=S.series(r,null,start);
    assert.equal(cm(s,6,425),0);
    assert.equal(cm(s,6,400),0);
    assert.ok(cm(s,6,700)>0);
});
test('Un modèle sec et glacial ne peut pas neutraliser la fonte provoquée par une pluie douce',()=>{
    const row=dusting(0),multi=write(write(base(24),us,0,-9,0),de,2,4,0);
    for(const id of [us,de]){
        multi.hourly['precipitation_'+id][1]=1;
        multi.hourly['snowfall_'+id][1]=.7;
        multi.hourly['rain_'+id][1]=0;
        multi.hourly['temperature_2m_'+id].fill(-1,0,2);
        multi.hourly['wet_bulb_temperature_2m_'+id].fill(-2,0,2);
    }
    const s=S.series(row,multi,start);
    assert.equal(cm(s,1),.7);
    assert.equal(cm(s,6),0);
});
test('Le fond encaissé et peu venté favorise une chute mixte soutenue. Vent et crête limitent cet effet',()=>{
    const site={lat:45.94,lon:6.63};
    function forecast(form,wind,liquid=false){
        const r=write(base(12),'',2,1,liquid?0:.42);
        column(r,'temperature_2m',1.3,'°C');
        column(r,'wind_speed_10m',wind,'km/h');
        column(r,'rain',liquid?2:1.4,'mm');
        column(r,'snowfall_height',liquid?1300:1245,'m');
        column(r,'freezing_level_height',1460,'m');
        column(r,'soil_temperature_0cm',-1,'°C');
        global.MeteoTerrain={sample:(lat,lon)=>{
            const local=lat===site.lat&&lon===site.lon;
            return {z:local?1200:form==='valley'?1900:form==='ridge'?500:form==='slope'&&lon>site.lon?1900:1200};
        }};
        return S.series(r,null,start,site);
    }
    const before=global.MeteoTerrain;
    try{
        const open=forecast('plain',2),valley=forecast('valley',2);
        assert.ok(cm(valley,6,1150)>cm(open,6,1150));
        assert.equal(cm(open,6,1200),cm(forecast('valley',30),6,1200));
        for(const shape of ['slope','ridge'])assert.equal(cm(open,6,1200),cm(forecast(shape,2),6,1200));
        const prolonged=forecast('valley',2,true);
        assert.equal(cm(prolonged,2),0);
        assert.ok(cm(prolonged,6)>0&&cm(prolonged,6)<cm(valley,6));
        assert.equal(cm(forecast('valley',30,true),6),0);
        assert.equal(cm(forecast('plain',2,true),6),0);
        assert.equal(cm(open,6,1800),cm(valley,6,1800));
    }finally{
        if(before===undefined)delete global.MeteoTerrain;
        else global.MeteoTerrain=before;
    }
});
test('Le poids relatif d’AROME décroît et IFS devient plus influent à moyenne échéance',()=>{
    function contribution(id,lead){
        const peers=base();
        for(const key of [fr,de,us,ch1,ch2,ec])write(peers,key,1,-7,1);
        peers.hourly['precipitation_'+id][lead]=2;
        peers.hourly['snowfall_'+id][lead]=2;
        return gross(track(write(base()),peers),lead)-lead;
    }
    assert.ok(contribution(fr,12)>contribution(ec,12));
    assert.ok(contribution(ec,72)>contribution(de,72));
    assert.equal(contribution(fr,72),0);
    assert.equal(contribution(ch1,72),0);
    assert.equal(contribution(ch2,144),0);
});
test('Le lissage reste fidèle à une fine couche partagée et réduit les traces isolées venant de loin',()=>{
    const zero=S.atHour(S.series(write(base(2),'',0),null,start),2);
    const light=zero.map(()=>.6),high=zero.map(()=>5);
    const plan={dem:[400,400,400,400],points:[{z:400},{z:1650}],indices:[0,1,0,1,0,1,0,1],
        distance:[0,121,0,121,0,121,0,121],weights:[.9,.1,.9,.1,.9,.1,.9,.1]};
    const spatial={grid:{west:6,east:7,north:47,south:46,width:2,height:2},indexAt:()=>0};
    const at=(a,b)=>S.field(plan,[a,b],spatial).at(6.5,46.5,425);
    assert.ok(Math.abs(at(light,light)-.6)<.00001);
    assert.ok(at(zero,high)<.05);
    assert.ok(at(light,zero)>.5);
    // Crossing zero on a slope must not suddenly restore the entire
    // contribution of a snowy neighbour.
    const film=zero.map(()=>.001),edge=zero.map(()=>.05);
    assert.ok(Math.abs(at(zero,high)-at(film,high))<.003);
    assert.ok(Math.abs(at(edge,edge)-.05)<.00001);
});

test('Une faible part solide dans la pluie reste faible à la station et augmente en altitude',()=>{
    const mix=f=>{
        const row=write(base(1),'',12,0,8.4*f);
        column(row,'temperature_2m',.5,'°C');
        column(row,'rain',12*(1-f),'mm');
        column(row,'soil_temperature_0cm',0,'°C');
        return S.series(row,null,start);
    };
    const depths=[0,.01,.05,.1,.25,.5,.75,.9,.99,1].map(f=>cm(mix(f),1));
    assert.equal(depths[1],0);
    assert.ok(depths.every((v,k)=>!k||v>=depths[k-1]));
    assert.ok(depths[4]>1.8&&depths[4]<=2.1);
    assert.ok(depths[5]>4&&depths[5]<=4.2);
    assert.equal(cm(mix(.01),1,1800),8.4);
    assert.equal(cm(mix(.75),1,800),0);
});
test('Les averses peuvent être incluses dans la neige. Une pluie verglaçante reste liquide entre deux altitudes',()=>{
    const row=write(base(72,start,1010),'',2,-3,0);
    column(row,'rain',.6,'mm');
    column(row,'showers',1.4,'mm');
    assert.equal(cm(S.series(row,null,start),72,1010),0);
    column(row,'rain',0,'mm');
    column(row,'snowfall',1.4,'cm');
    assert.equal(gross(track(row,null,start,1010),72),100.8);
    column(row,'weather_code',67,'wmo code');
    const freezing=S.series(row,null,start);
    assert.equal(cm(freezing,72,1010),0);
    assert.ok(cm(freezing,72,1550)>0);
});
test('La densité dépend du froid et du vent mesurés dans les bonnes unités, à eau identique',()=>{
    function depth(temp,wind,unit='km/h',snow=7){
        const row=write(base(1),'',10,temp-1,snow);
        column(row,'wind_speed_10m',wind,unit);
        return cm(S.series(row,null,start),1);
    }
    const calm=depth(-6,2),windy=depth(-6,40);
    assert.ok(calm>windy&&calm>depth(0,2)&&calm<12);
    assert.equal(depth(-6,3,'m/s'),7);
    assert.equal(depth(-6,330),7);
    assert.equal(depth(-6,2,'km/h',10),10);
});
const ids=[fr,de,us,ch1,ch2,ec];
function event(hours,amount=12,keys=ids){
    const peers=base(24);
    keys.forEach((key,k)=>{
        write(peers,key,0,-7);
        for(const h of hours[k]){
            peers.hourly['precipitation_'+key][h]=amount;
            peers.hourly['snowfall_'+key][h]=.7*amount;
        }
    });
    return track(write(base(24),'',0),peers);
}
test('Un décalage entre modèles conserve un épisode commun, sans avancer ni répéter les chutes',()=>{
    const together=event(ids.map(()=>[6])),spread=event([[4],[5],[6],[7],[7],[8]]);
    assert.equal(cm(spread,3),0);
    assert.ok(cm(spread,4)>0&&cm(spread,4)<cm(spread,8));
    assert.equal(gross(spread,8),8.4);
    assert.equal(gross(spread),gross(together));
    assert.equal(gross(event(ids.map(()=>[5,7]))),16.8);
    assert.equal(gross(event([[6]],12,[fr])),8.4);
    assert.equal(gross(event([[6],[6]],12,[ch1,ch2])),8.4);
    assert.ok(cm(event([[],[],[],[6],[6],[]]))<.5);
    assert.ok(cm(event([[6],[],[],[],[],[]]))<.5);
});
test('La pluie des autres modèles soutient le volume en altitude, sans confirmer une neige isolée en vallée',()=>{
    const peers=base(1);
    for(const id of ids)write(peers,id,12,-2,id===fr?8.4:0);
    const s=S.series(write(base(1)),peers,start);
    assert.ok(cm(s,1)>0&&cm(s,1)<.5);
    assert.equal(cm(s,1,1900),8.4);
    assert.equal(cm(s,1,400),0);
});
test('AROME HD affine le volume de la même heure sans doubler la famille ni remplacer sa phase',()=>{
    const hd=fr+'_hd';
    function value(regular,fine,liquid=false){
        const r=write(write(base(1),fr,regular,-4,liquid?0:.7*regular),hd,fine,-4);
        for(const key of ['rain','snowfall'])delete r.hourly[key+'_'+hd];
        return cm(S.series(write(base(1)),r,start),1);
    }
    assert.equal(value(2,2),1.4);
    assert.equal(value(2,4),2.1);
    assert.equal(value(2,50),2.1);
    assert.equal(value(2,0),1.4);
    assert.equal(value(0,4),0);
    assert.equal(value(2,4,true),0);
});
test('Le soutien supplémentaire à IFS reste localisé aux altitudes et échéances étudiées',()=>{
    function response(z,h){
        const peers=base(h,start,z);
        for(const id of ids)write(peers,id,0,-5);
        for(const id of ids){
            const n=id===ec?2:1;
            peers.hourly['precipitation_'+id][h]=n;
            peers.hourly['snowfall_'+id][h]=n;
        }
        return cm(S.series(write(base(h,start,z)),peers,start),h,z);
    }
    for(const h of [24,72]){
        assert.ok(response(1100,h)>response(450,h));
        assert.equal(response(2000,h),response(450,h));
    }
    assert.equal(response(1100,144),response(450,144));
});
test('Une pluie douce minoritaire répétée fait reculer une pellicule malgré des scénarios secs très froids',()=>{
    const peers=base(24);
    for(const id of [de,us,ec]){
        write(peers,id,id===de?1:0,id===de?4:-9,0);
        const h=peers.hourly;
        for(const j of [0,1]){
            h['temperature_2m_'+id][j]=-2;
            h['wet_bulb_temperature_2m_'+id][j]=-3;
            h['precipitation_'+id][j]=1;
            h['snowfall_'+id][j]=.7;
            h['rain_'+id][j]=0;
        }
    }
    const result=S.series(write(base(24),'',0),peers,start);
    assert.equal(cm(result,1),.7);
    assert.ok(cm(result,8)<cm(result,2));
    assert.equal(cm(result,24),0);
});
test('À +0,5 °C la fonte reste faible en air sec et dépend de la température humide, du soleil et de la pluie',()=>{
    const six=(tw,sun=0,rain=0,t=.5,unit='°C')=>{
        const row=write(base(7),'',0,-2);
        const multi=base(7);
        for(const id of ids){
            write(multi,id,rain,-1,0);
            column(multi,'temperature_2m_'+id,t,'°C');
            column(multi,'wet_bulb_temperature_2m_'+id,tw,unit);
            column(multi,'sunshine_duration_'+id,sun,'s');
            const h=multi.hourly;
            h['precipitation_'+id][1]=10;
            h['snowfall_'+id][1]=7;
            h['rain_'+id][1]=0;
            h['temperature_2m_'+id][0]=-2-t;
        }
        const s=S.series(row,multi,start);
        return cm(s,1)-cm(s,7);
    };
    const cold=six(-1),saturated=six(.5),rain=six(.5,0,3);
    assert.ok(cold>0&&cold<.15&&saturated>cold&&saturated<.3);
    assert.ok(six(-1,3600)>cold);
    assert.ok(rain>saturated&&rain<six(2,0,3,2));
    assert.equal(six(-1,0,0,.5,'K'),saturated);
    assert.equal(six(-1,0,0,3),six(3,0,0,3));
});

test('Dix-neuf profils de vallée à altitude connue, sans changer le fond thermique',async()=>{
    const C=require(w+'core.js');
    const files=['towns','thermal-points','region'].flatMap(f=>require(w+'assets/forecast/'+f+'.json'));
    const extra=require(w+'assets/forecast/snow-valleys.json').map(t=>({...t,z:C.forecastAltitude(t)}));
    assert.deepEqual(extra.map(t=>t.z),[505,693,1098,914,1084,923,1187,959,1028,925,1010,977,816,1259,731,1023,761,484,591]);
    assert.equal(new Set([...files,...extra].map(t=>t.lat+','+t.lon)).size,93);
    const bytes=Uint8Array.from(fs.readFileSync(w+'assets/forecast/altitudes.bin')).buffer;
    const original=T.prepare(bytes,files);
    const plan=await T.inSlices(S.terrainRows(original,extra,R));
    assert.equal(original.points.length,74);
    const rows=plan.points.map(()=>Array(201).fill(2));
    function influence(at,name){
        const index=plan.points.findIndex((p,i)=>(p.name??files[i]?.name)===name);
        assert.ok(index>=0);
        rows[index].fill(3);
        const value=S.field(plan,rows,R).at(at.lon,at.lat,at.z??1000)-2;
        rows[index].fill(2);
        return value;
    }
    const distant={'Flumet':'Les Villards-sur-Thônes','La Giettaz':'Les Villards-sur-Thônes',
        'Magland':'Samoëns','Abondance':"Saint-Jean-d'Aulps"};
    for(const town of extra){
        assert.ok(influence(town,town.name)>.9,town.name);
        if(distant[town.name])assert.ok(influence(town,distant[town.name])<.01,town.name);
    }
    const clusaz=extra.find(p=>p.name==='La Clusaz');
    assert.deepEqual([clusaz.lat,clusaz.lon,clusaz.z],[45.9047,6.4234,1028]);
    assert.ok(influence(clusaz,'Les Villards-sur-Thônes')<.05);
    const chamonix=files.find(t=>t.name==='Chamonix-Mont-Blanc');
    assert.equal(C.forecastAltitude(chamonix),1036);
    assert.ok(influence(chamonix,chamonix.name)>.95);
    // Compare at a common height with exactly the same vertical profile.
    const reference=rows.map(()=>Array.from({length:201},(_,i)=>Math.max(0,i-35)*3));
    const uniform=S.field(plan,reference,R);
    const at=p=>uniform.at(p.lon,p.lat,1030);
    assert.ok(Math.abs(at(clusaz)-at(chamonix))<1e-5);
    const praz={lat:45.837,lon:6.572};
    assert.ok(influence(praz,'Flumet')+influence(praz,'Megève')>.75);
    assert.ok(influence(praz,'Les Contamines-Montjoie')<.07);

    // Loss of all new forecasts must keep the original coverage. If one
    // isolated forecast survives instead, its layer fades before the edge.
    const fallback=S.field(plan,rows.slice(0,files.length),R);
    for(const {lat,lon,z} of extra)assert.ok(Math.abs(fallback.at(lon,lat,z)-2)<.00001);
    for(const town of extra){
        const dry=plan.points.map(p=>Array(201).fill(p.name===town.name?0:10));
        assert.ok(S.field(plan,dry,R).at(town.lon,town.lat,town.z)<.05,town.name);
    }
    const only=S.field(plan,rows.map((r,i)=>i===files.length?r:null),R);
    const {lat,lon,z}=extra[0],fade=km=>only.fade(lon+km/77.25,lat);
    assert.ok(fade(0)>.99&&fade(0)>fade(14)&&fade(14)>fade(17)&&fade(17)<.15);
    assert.ok(Number.isNaN(only.at(lon+20/77.25,lat,z)));
});

test('À distance égale, une crête isole la vallée et une pente continue reste accessible',async()=>{
    const width=31,height=15,size=width*height;
    const spatial={grid:{west:6,east:6.31,north:46.05,south:45.95,width,height},indexAt:()=>1};
    const xy=[{lon:6.055,lat:46,z:600},{lon:6.255,lat:46,z:600}];
    const plan={points:xy,dem:new Uint16Array(size).fill(600),indices:Int16Array.from({length:size*2},(_,i)=>i%2),
        distance:new Float32Array(size*2).fill(60),weights:new Float32Array(size*2).fill(1)};
    const testAt=async()=>{
        const grid=await T.inSlices(S.terrainRows(plan,[],spatial));
        return S.field(grid,[Array(201).fill(2),Array(201).fill(8)],spatial).at(6.155,46,600);
    };
    assert.ok(Math.abs(await testAt()-5)<.001);
    for(let i=0;i<size;i++)if(i%width>=19&&i%width<=22)plan.dem[i]=1400;
    assert.ok(await testAt()<3);
    for(let i=0;i<size;i++)plan.dem[i]=600+Math.max(0,i%width-15)*4;
    assert.ok(Math.abs(await testAt()-5)<.001);
});

test('En vallée, le refroidissement se construit avec les heures mixtes du même modèle et le vent AROME HD peut le couper',()=>{
    const old=global.MeteoTerrain,site={lat:45.94,lon:6.63};
    function forecast({wind,interruption=false,open=false}={}){
        const a=write(base(6),fr,2,1,.42);
        column(a,'rain_'+fr,1.4,'mm');
        column(a,'temperature_2m_'+fr,1.3,'°C');
        column(a,'wind_speed_10m_'+fr,2,'km/h');
        if(interruption){
            a.hourly['snowfall_'+fr][2]=0;
            a.hourly['rain_'+fr][2]=2;
        }
        if(wind){
            write(a,fr+'_hd',2,1,.42);
            column(a,'temperature_2m_'+fr+'_hd',1.3,'°C');
            column(a,'wind_speed_10m_'+fr+'_hd',wind,'km/h');
        }
        const data=write(base(6),'',0);
        column(data,'soil_temperature_0cm',-1,'°C');
        return S.series(data,a,start,open?null:site);
    }
    try{
        global.MeteoTerrain={sample:(lat,lon)=>({z:lat===site.lat&&lon===site.lon?1200:1950})};
        const calm=forecast(),breezy=forecast({wind:28});
        assert.ok(cm(calm,6)>cm(breezy,6));
        assert.equal(cm(breezy,6),cm(forecast({open:true,wind:28}),6));
        assert.ok(cm(calm,6)>cm(forecast({interruption:true}),6));
        assert.ok(cm(calm,3)-cm(calm,2)>cm(calm,1));
        assert.equal(cm(calm,6,1800),cm(forecast({open:true}),6,1800));
    }finally{
        if(old===undefined)delete global.MeteoTerrain;
        else global.MeteoTerrain=old;
    }
});

test('Une forte chute isolée de l’autre côté du relief ne crée pas une pellicule persistante au village sec',()=>{
    const spatial={grid:{west:6,east:7,north:47,south:46,width:2,height:2},indexAt:()=>0};
    const plan={dem:[900,900,900,900],indices:[0,1,0,1,0,1,0,1],
        distance:[0,25,0,25,0,25,0,25],weights:[.978,.022,.978,.022,.978,.022,.978,.022]};
    const at=(a,b)=>S.field(plan,[a,b].map(n=>Array(201).fill(n)),spatial).at(6.5,46.5,900);
    assert.ok(at(0,100)<.05);
    assert.ok(at(.3,.3)>.29);
    assert.ok(at(100,0)>97);
});
test('Trois épisodes en trois jours, une famille pluvieuse ne fait pas fondre à elle seule toute la neige',()=>{
    function events(rainy){
        const row=write(base(96),'',0,-1.5,0),peers=base(96);
        column(row,'soil_temperature_0cm',.5,'°C');
        for(const id of [fr,de,us,ch1,ch2,ec]){
            write(peers,id,0,-1.5,0);
            const rain=rainy.includes(id);
            const h=peers.hourly;
            for(let i=1;i<=96;i++){
                if(i%24>0&&i%24<=18&&i<=72)continue;
                const warm=i>72||rain;
                h['temperature_2m_'+id][i]=warm?3:.3;
                h['wet_bulb_temperature_2m_'+id][i]=warm?2.8:.1;
                h['precipitation_'+id][i]=warm?2:1;
                h['rain_'+id][i]=warm?2:0;
                h['snowfall_'+id][i]=warm?0:.7;
            }
        }
        return S.series(row,peers,start);
    }
    const mixed=events([ec]),cold=events([]),rainy=events([fr,de,us,ch1,ch2,ec]);
    for(const i of [24,48,72]){
        assert.ok(cm(mixed,i)>cm(mixed,i-6)+.5);
        assert.ok(cm(mixed,i)<cm(cold,i));
        assert.equal(cm(rainy,i),0);
    }
    assert.ok(cm(mixed,72)>cm(mixed,48)&&cm(mixed,48)>cm(mixed,24));
    assert.equal(cm(mixed,96),0);
});
test('La confirmation d’une neige isolée s’atténue avant l’expiration de la seconde famille',()=>{
    for(const [regional,end] of [[fr,48],[ch2,120]]){
        const peers=base();
        for(const id of [de,us,ec,regional])write(peers,id,4,-3,id===de||id===regional?2.8:0);
        const s=track(write(base()),peers);
        const gain=i=>gross(s,i)-gross(s,i-1);
        assert.ok(gain(end-9)>gain(end-1));
        assert.ok(Math.abs(gain(end-1)-gain(end))<.2);
        assert.ok(gain(end)>0);
    }
});
test('Une trace arrondie avec précipitations nulles ne crée pas de neige et ne coupe pas le cumul suivant',()=>{
    const row=write(base(72),'',0);
    row.hourly.snowfall[42]=.02;
    row.hourly.precipitation[46]=2;
    row.hourly.snowfall[46]=1.4;
    const snow=track(row,null);
    assert.equal(snow.hours,72);
    assert.equal(cm(snow,45),0);
    assert.equal(gross(snow,72),1.4);
    row.hourly.snowfall[42]=.7;
    assert.equal(S.series(row,null,start).hours,41);
});
test('La température des scénarios pluvieux ne pénalise pas deux fois la neige des autres grilles',()=>{
    function forecast(wet){
        const row=write(base(24),'',0,-1),multi=base(24);
        for(const id of [fr,de,us,ch1,ch2,ec]){
            const rain=wet.includes(id);
            write(multi,id,rain?2:.5,rain?2.85:0,rain?0:.35);
            multi.hourly['temperature_2m_'+id].fill(rain?3:.2);
            column(multi,'snowfall_height_'+id,rain?1590:1065,'m');
            column(multi,'freezing_level_height_'+id,rain?1900:1245,'m');
            column(multi,'wind_speed_10m_'+id,rain?5:4,'km/h');
        }
        return cm(S.series(row,multi,start),24);
    }
    const snow=forecast([]),one=forecast([ec]),two=forecast([us,ec]);
    assert.ok(two>0&&two<one&&one<snow);
    assert.equal(forecast([fr,de,us,ch1,ch2,ec]),0);
});
test('À zéro degré la neige fraîche est plus légère par temps calme, à quantité d’eau identique',()=>{
    function snowfall(wind,temp){
        const row=write(base(1),'',10,temp-1,7);
        column(row,'wind_speed_10m',wind,'km/h');
        return cm(S.series(row,null,start),1);
    }
    assert.ok(snowfall(2,0)>8&&snowfall(2,0)<8.6);
    assert.ok(snowfall(2,0)>snowfall(7,0)&&snowfall(7,0)>snowfall(14,0));
    assert.equal(snowfall(2,1.5),snowfall(14,1.5));
});

// Start on bare ground. A fixed, nonstandard 0.8 cm/mm conversion keeps
// snowfall identical when varying the wind. The second hour averages 0 °C.
function rainOnSnow({z=550,wind=20,temp=5,rain=2,delay=0,mm=25,coarseFrom=null}={}){
    const row=base(delay+24,start,z),h=row.hourly;
    function put(key,unit,value){
        row.hourly_units[key]=unit;
        h[key]=h.time.map((_,i)=>value(i-delay));
    }
    put('temperature_2m','°C',i=>i<2?-temp:temp);
    put('wet_bulb_temperature_2m','°C',i=>i<2?-temp:temp);
    put('wind_speed_10m','km/h',i=>i<2?5:wind);
    put('precipitation','mm',i=>i===1?mm:i>2?rain:0);
    put('snowfall','cm',i=>i===1?.8*mm:0);
    put('rain','mm',i=>i>2?rain:0);
    row.coarseFrom=coarseFrom;
    return row;
}
function remaining(opts,n=6){
    const row=rainOnSnow(opts);
    return cm(S.series(row,null,start),2+(opts.delay||0)+n,row.elevation);
}
test('En plaine, le vent accélère la fonte sous la pluie douce persistante, sans changer les chutes',()=>{
    for(const wind of [0,10,16,20,25]){
        assert.equal(gross(track(rainOnSnow({wind}),null),2),20);
        assert.equal(remaining({wind},1),remaining({wind:0},1));
    }
    assert.equal(remaining({wind:0}),15.02);
    assert.ok(remaining({wind:10})>remaining({wind:16}));
    assert.ok(remaining({wind:16})>remaining({wind:20}));
    assert.equal(remaining({wind:20}),13.61);
    assert.equal(remaining({wind:20},22),0);
    assert.equal(remaining({wind:20,mm:0}),0);
    assert.ok(remaining({wind:0,mm:10})-remaining({mm:10})<.7);
});
test('Le surcroît de fonte respecte les poches froides, la pluie faible, le relief et les échéances',()=>{
    for(const opts of [{temp:.5},{temp:1.5},{rain:0},{rain:.3},{z:1150},{delay:120},{coarseFrom:3}]){
        assert.equal(remaining(opts),remaining({...opts,wind:0}));
    }
    assert.ok(remaining({z:700})<remaining({z:900}));
    assert.ok(remaining({z:900})<remaining({z:1125}));
    assert.ok(remaining({delay:24})<remaining({delay:78}));
    assert.ok(remaining({delay:78})<remaining({delay:120}));
    const row=rainOnSnow();
    row.hourly_units.wind_speed_10m='mph';
    assert.equal(cm(S.series(row,null,start),8,550),remaining({wind:0}));
    const ice=rainOnSnow();
    column(ice,'weather_code',66,'wmo code');
    ice.hourly.weather_code.fill(71,0,3);
    assert.equal(cm(S.series(ice,null,start),8,550),remaining({wind:0}));
});
test('Un scénario venteux mais sec ne prête pas son vent aux scénarios pluvieux',()=>{
    function run(dryWind,wetWind){
        const row=rainOnSnow(),multi=base(24,start,550);
        for(const id of [fr,de,us,ch1,ch2,ec]){
            const dry=id===us||id===de;
            const r=rainOnSnow({wind:dry?dryWind:wetWind,rain:dry?0:3});
            for(const [key,unit] of Object.entries(r.hourly_units)){
                multi.hourly[key+'_'+id]=r.hourly[key];
                multi.hourly_units[key+'_'+id]=unit;
            }
        }
        const s=S.series(row,multi,start);
        assert.equal(s.support[12],12);
        return cm(s,12,550);
    }
    assert.equal(run(55,2),run(2,2));
    assert.ok(run(2,25)<run(55,2));
});
test('La pluie sur une nouvelle chute ne réutilise pas le redoux qui a fait disparaître la précédente',()=>{
    const r=rainOnSnow({mm:8});
    const h=r.hourly;
    h.temperature_2m.fill(-5,14,17);h.wet_bulb_temperature_2m.fill(-5,14,17);
    h.precipitation.fill(0,14,18);h.rain.fill(0,14,18);
    h.snowfall[16]=20;h.precipitation[16]=25;
    const s=S.series(r,null,start);
    assert.equal(cm(s,13,550),0);
    assert.equal(cm(s,17,550),remaining({},0));
    assert.equal(cm(s,18,550),remaining({},1));
});
