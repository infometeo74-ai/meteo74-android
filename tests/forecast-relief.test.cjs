'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path='../app/src/main/assets/web/';
const C=require(path+'core.js'),S=require(path+'forecast-clouds.js'),F=require(path+'forecast-model.js');
const start=Date.parse('2026-12-29T00:00:00+01:00')/1000;
const icon='icon_seamless',gfs='gfs_seamless',ifs='ecmwf_ifs025',ch2='meteoswiss_icon_ch2';
const units={temperature_2m:'°C',wet_bulb_temperature_2m:'°C',snowfall_height:'m',freezing_level_height:'m',
    cape:'J/kg',precipitation:'mm',rain:'mm',showers:'mm',snowfall:'cm',weather_code:'wmo code'};
const rain={temperature_2m:5,wet_bulb_temperature_2m:4,snowfall_height:null,freezing_level_height:1350,
    precipitation:2,rain:2,showers:0,snowfall:0,weather_code:61,cape:30};
const snow={...rain,temperature_2m:-2,wet_bulb_temperature_2m:-2.3,rain:0,snowfall:1.4,weather_code:71};
function event(z,v,peers={},j=124){
    const time=Array.from({length:145},(_,i)=>start+3600*i);
    const h={time,cloud_cover:time.map(()=>100),is_day:time.map((_,i)=>+(i%24>=8&&i%24<17))};
    const m={time},u={};
    for(const [field,unit] of Object.entries(units)){
        const series=x=>time.map((_,k)=>k===j?x[field]:field==='weather_code'?3:
            ['precipitation','rain','showers','snowfall'].includes(field)?0:x[field]);
        h[field]=series(v);
        for(const [id,p] of Object.entries(peers)){
            const key=field+'_'+id;
            m[key]=series(p);u[key]=unit;
        }
    }
    const daily={time:[start+5*86400],weather_code:[v.weather_code],precipitation_sum:[v.precipitation]};
    const data={elevation:z,current:{time:start,weather_code:95},hourly:h,hourly_units:{...units},daily};
    const other={elevation:z,hourly:m,hourly_units:u};
    return {h,m,data,other,run:site=>S.check(data,other,null,site)};
}
const storm={...rain,weather_code:95};
test('La prévision automatique et ICON ne comptent pas deux fois le même orage nocturne à J6',()=>{
    for(const [z,p,expected] of [[455,rain,'rain'],[1812,snow,'snow']]){
        const v={...p,weather_code:95};
        const {h,run}=event(z,v,{[icon]:v,[gfs]:p,[ifs]:p});
        const data=run(),day=F.summarize(data)['2027-01-03/day'];
        assert.equal(h.localPhase[124],expected);
        assert.doesNotMatch(day.label,/orage/i);
        assert.equal(data.current.weather_code,95);
        assert.equal(data.daily.precipitation_sum[0],2);
    }
});
test('Un décalage d’une heure entre deux orages confirmés ne fait pas perdre le signal',()=>{
    const {h,m,run}=event(850,storm,{[icon]:storm,[gfs]:rain,[ifs]:rain});
    m['weather_code_'+gfs][125]=95;
    assert.match(F.summarize(run())['2027-01-03/day'].label,/Orage/);
    assert.equal(h.weather_code[124],95);
});
test('Les signaux imminents, secs, forts, grêle et verglas restent prioritaires',()=>{
    for(const [j,code,mm] of [[9,95,2],[124,95,0],[124,96,2],[124,97,2],[124,99,2],[124,66,2]]){
        const {h,run}=event(530,{...storm,weather_code:code,rain:mm,precipitation:mm},{[icon]:rain,[ifs]:rain},j);
        run();assert.equal(h.weather_code[j],code);
    }
    const {h,run}=event(550,{...rain,cape:2300});
    run();assert.equal(h.weather_code[124],61);
    for(const raw of [S.url([{lat:46,lon:6}],true),F.url([{lat:46,lon:6}])])
        assert.ok(new URL(raw).searchParams.get('hourly').split(',').includes('cape'));
});
test('Le code averse interpolé est modéré dans une pluie continue, les averses brèves sont conservées',()=>{
    for(const continuous of [true,false]){
        const {h,run}=event(450,{...rain,weather_code:80},{[icon]:rain,[gfs]:rain,[ifs]:rain});
        if(continuous)for(const j of [123,125])h.rain[j]=h.precipitation[j]=1;
        run();assert.equal(h.weather_code[124],continuous?61:80);
    }
});
test('Aucune averse fictive si les quatre composantes valent zéro, une valeur absente reste inconnue',()=>{
    for(const mm of [0,null,.1]){
        const {h,run}=event(480,{...rain,weather_code:85,precipitation:mm,rain:0});
        run();assert.equal(h.weather_code[124],mm===0?3:mm===null?85:80);
    }
});
test('Un modèle suisse en fin de série ne fixe plus la neige en vallée contre les trois autres familles',()=>{
    const {h,run}=event(475,{...rain,snowfall_height:960},{[icon]:rain,[gfs]:rain,[ifs]:rain,[ch2]:snow},119);
    run();assert.equal(h.localPhase[119],'rain');
});
test('Le relief autour du lieu est lu dans le paquet fixe et la limite locale départage la phase',()=>{
    const site={lat:46,lon:6},readings=[];
    const prior=global.MeteoTerrain;
    global.MeteoTerrain={sample:(lat,lon,level)=>{readings.push([lat,lon,level]);return {z:1900};}};
    try{
        const marginal={...rain,temperature_2m:1.1,wet_bulb_temperature_2m:.75,freezing_level_height:1300};
        for(const [line,phase] of [[570,'snow'],[1260,'mix']]){
            const {h,run}=event(900,marginal,{[icon]:{...marginal,snowfall_height:line},[gfs]:marginal});
            run(site);assert.equal(h.localPhase[124],phase);
        }
        assert.ok(readings.length>=12&&readings.every(([lat,lon,z])=>z===9&&Math.abs(lat-46)<.05&&Math.abs(lon-6)<.06));
    }finally{global.MeteoTerrain=prior;}
});
test('Le cumul et la chronologie distinguent pluie dominante, alternance et neige dominante',()=>{
    const indices=Array.from({length:6},(_,i)=>i);
    for(const [mm,label] of [[7,/Pluie faible/],[2,/Pluie puis neige/],[.3,/Neige/]]){
        const h={time:indices,weather_code:[61,71,71,71,71,71],precipitation:[mm,.4,.4,.4,.4,.4],
            localPhase:['rain','snow','snow','snow','snow','snow']};
        assert.match(F.hourSummary(h,indices,'morning').label,label);
        if(mm===2){
            for(const k of ['weather_code','precipitation','localPhase'])h[k].reverse();
            assert.match(F.hourSummary(h,indices,'day').label,/Neige puis pluie/);
        }
    }
});
test('La trace de nuit reste dans le texte sans remplacer la journée, y compris au dernier jour',()=>{
    for(const count of [24,25]){
        const time=Array.from({length:count},(_,i)=>start+i*3600);
        const h={time,is_day:time.map((_,i)=>+(i>=8&&i<17)),weather_code:time.map((_,i)=>i<2?71:1),
            cloud_cover:time.map(()=>20),sunshine_duration:time.map(()=>2800),precipitation:time.map((_,i)=>i<2?.4:0),
            localPhase:['snow','snow']};
        const daily={time:[start],weather_code:[71],precipitation_sum:[count===24?.8:.4]};
        const summary=()=>F.summarize({hourly:h,daily})['2026-12-29/day'];
        assert.match(summary().label,/Peu nuageux · faible neige la nuit/);
        h.precipitation[1]=1;daily.precipitation_sum[0]=1;
        assert.match(summary().label,/^Neige/);
    }
});
