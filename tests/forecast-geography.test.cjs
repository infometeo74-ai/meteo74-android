'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path='../app/src/main/assets/web/';
const C=require(path+'core.js'),S=require(path+'forecast-clouds.js'),F=require(path+'forecast-model.js');
const heights=require(path+'forecast-heights.js');
const start=Date.UTC(2026,11,28,23)/1000;
const fields={temperature_2m:'°C',wet_bulb_temperature_2m:'°C',snowfall_height:'m',freezing_level_height:'m',
    precipitation:'mm',rain:'mm',snowfall:'cm',showers:'mm',weather_code:'wmo code',cloud_cover:'%',
    cloud_cover_low:'%',cloud_cover_mid:'%',cloud_cover_high:'%',sunshine_duration:'s'};
function sample(z,custom={},n=25){
    const time=Array.from({length:n},(_,i)=>start+i*3600);
    const hourly={time};
    const defaults={temperature_2m:1.6,wet_bulb_temperature_2m:1.1,snowfall_height:850,freezing_level_height:1050,
        precipitation:1.2,rain:1.2,showers:0,snowfall:0,weather_code:61,cloud_cover:100,cloud_cover_low:70,
        cloud_cover_mid:70,cloud_cover_high:40,is_day:1,sunshine_duration:0};
    for(const [key,value] of Object.entries({...defaults,...custom}))hourly[key]=time.map(()=>value);
    return {elevation:z,current:{time:start,temperature_2m:2,weather_code:61},hourly,hourly_units:{...fields},
        daily:{time:[start],weather_code:[61],temperature_2m_min:[-4],temperature_2m_max:[5],precipitation_sum:[28.8]}};
}
function models(row,entries){
    const hourly={time:row.hourly.time},hourly_units={};
    for(const [id,overrides] of Object.entries(entries)){
        const candidate=sample(row.elevation,overrides,hourly.time.length);
        for(const [key,unit] of Object.entries(fields)){
            hourly[key+'_'+id]=candidate.hourly[key];hourly_units[key+'_'+id]=unit;
        }
    }
    return {hourly,hourly_units,elevation:row.elevation};
}
function label(d,i=12){
    const hour=C.hours(d,d.hourly.time[i])[0];
    return C.condition(hour.code,true,hour.cloud,hour.precip,hour.details).label;
}
const wetSnow={temperature_2m:-1.3,wet_bulb_temperature_2m:-1.8};
const warm={temperature_2m:5,wet_bulb_temperature_2m:3.7};

test('Les 279 communes et les 74 points fixes des prévisions ont une altitude à leurs coordonnées',()=>{
    const towns=require(path+'places-data.js').items;
    const points=['towns','thermal-points','region'].flatMap(n=>require(path+'assets/forecast/'+n+'.json'));
    assert.equal(towns.length,279);assert.equal(points.length,74);
    for(const {point:[lon,lat]} of towns)assert.equal(heights(lat,lon).source,'IGN LiDAR HD');
    for(const p of points)assert.ok(C.forecastAltitude(p)>0);
    const group=[{lat:46.1368,lon:6.2702},{lat:45.9237,lon:6.8693}];
    assert.equal(heights(46.13681,6.2702),undefined);
    for(const raw of [F.url(group),S.url(group,true)]){
        const q=new URL(raw).searchParams;
        assert.equal(q.get('elevation'),'476,1036');
        for(const field of ['wet_bulb_temperature_2m','snowfall_height','freezing_level_height'])
            assert.ok(q.get('hourly').split(',').includes(field));
    }
    assert.equal(new URL(S.url(group,true)).searchParams.get('forecast_hours'),'336');
    assert.equal(new URL(C.forecastURL({name:'Chamonix',latitude:45.9237,longitude:6.8693})).searchParams.get('elevation'),'1036');
    assert.equal(new URL(F.url([{lat:46,lon:6}])).searchParams.has('elevation'),false);
});
test('Un même code de pluie donne pluie, mélange puis neige aux trois étages, sans toucher à la mesure ou au cumul',()=>{
    for(const [z,args,expected] of [[449,warm,/Pluie faible/],[831,{},/mêlées/],[1036,wetSnow,/Neige/]]){
        const d=sample(z,args);
        const before=structuredClone(d);
        S.check(d,null);
        assert.match(label(d),expected);
        const values=F.card(d,new Date(start*1000)).values;
        for(const key of ['day','morning','afternoon'])assert.match(values['2026-12-29/'+key].label,expected);
        for(const [k,v] of Object.entries(before.current))assert.equal(d.current[k],v);
        assert.deepEqual(d.daily.precipitation_sum,before.daily.precipitation_sum);
        for(const k of ['precipitation','snowfall','rain','showers'])assert.deepEqual(d.hourly[k],before.hourly[k]);
    }
});
test('La température locale distingue deux vallées à altitude identique et autorise une inversion',()=>{
    const run=(z,input)=>label(S.check(sample(z,input),null));
    assert.match(run(900,wetSnow),/Neige/);assert.match(run(900,warm),/Pluie/);
    assert.match(run(620,{...wetSnow,snowfall_height:400,freezing_level_height:550}),/Neige/);
    assert.match(run(960,{...warm,snowfall_height:1230,freezing_level_height:1550}),/Pluie/);
});
test('Un scénario neigeux isolé en air doux ne transforme pas la pluie de la vallée en neige',()=>{
    const spurious={...warm,weather_code:73,rain:0,snowfall:.84,snowfall_height:420};
    const row=sample(476,spurious);
    S.check(row,models(row,{meteoswiss_icon_ch2:spurious,icon_seamless:warm,gfs_seamless:warm,ecmwf_ifs025:warm}));
    assert.match(label(row),/^Pluie/);
    assert.equal(row.hourly.precipitation[12],1.2);
});
test('Les scénarios secs et froids ne décident pas de la phase des précipitations à J8',()=>{
    const row=sample(555,{...warm,snowfall_height:null},200);
    const dry={...wetSnow,wet_bulb_temperature_2m:-7,temperature_2m:-6,precipitation:0,rain:0,weather_code:2};
    const other=models(row,{icon_seamless:warm,ecmwf_ifs025:dry,gfs_seamless:dry});
    S.check(row,other);assert.match(label(row,174),/^Pluie/);
    assert.equal(row.hourly.precipitation[174],1.2);
});
test('Le profil chaud en altitude préserve la phase liquide, même en présence d’un ancien code neige',()=>{
    const row=sample(476,{weather_code:85,temperature_2m:.4,wet_bulb_temperature_2m:-.1,
        snowfall_height:null,freezing_level_height:1640,rain:1.2,snowfall:0});
    S.check(row,null);assert.equal(row.hourly.weather_code[12],80);
    assert.doesNotMatch(label(row),/neige/i);
});
test('Aucune phase ajoutée à sec, sur une unité erronée, un orage ou un signal de verglas',()=>{
    for(const code of [45,48,56,57,66,67,77,95,96,99]){
        const row=sample(1500,{...wetSnow,weather_code:code});S.check(row,null);
        assert.equal(row.hourly.weather_code[12],code);assert.equal(row.hourly.localPhase?.[12],undefined);
    }
    const row=sample(1300,wetSnow);
    row.hourly_units.wet_bulb_temperature_2m='°F';S.check(row,null);
    assert.equal(row.hourly.localPhase,undefined);
    const dry=sample(1300,{...wetSnow,rain:0,precipitation:0,weather_code:3});S.check(dry,null);
    assert.equal(dry.hourly.localPhase,undefined);
    const wrong=models(row,{gfs_seamless:wetSnow,ecmwf_ifs025:wetSnow});wrong.elevation=450;
    S.check(row,wrong);assert.equal(row.hourly.localPhase,undefined);
});
test('Un ciel nocturne couvert ou un court brouillard ne décide pas de la journée sèche à J12',()=>{
    const d=sample(476,{rain:0,precipitation:0,weather_code:3},289);
    const offset=11*24;d.daily={time:[start+offset*3600],weather_code:[45],precipitation_sum:[0]};
    const h=d.hourly;h.is_day.fill(0);
    for(let i=offset+8;i<offset+17;i++){
        h.is_day[i]=1;h.cloud_cover[i]=45;h.cloud_cover_low[i]=2;
        h.sunshine_duration[i+1]=2900;h.weather_code[i]=i===offset+8?45:2;
    }
    S.check(d,null);
    const key=F.firstDate(d)+'/day';
    assert.match(F.summarize(d)[key].label,/claircies/);
    h.weather_code.fill(45,offset+8,offset+17);
    assert.equal(F.summarize(d)[key].label,'Brouillard');
    h.weather_code.fill(3);h.cloud_cover.fill(99);h.sunshine_duration.fill(0);d.daily.weather_code[0]=3;
    assert.equal(F.summarize(d)[key].label,'Ciel couvert');
});
test('Le vote du ciel continue au-delà de 120 h avec les seules familles disponibles',()=>{
    const dry={rain:0,precipitation:0,weather_code:3,cloud_cover_low:0};
    const d=sample(440,dry,320);
    const clear={...dry,weather_code:1,cloud_cover:28,sunshine_duration:3000};
    S.check(d,models(d,{gfs_seamless:clear,ecmwf_ifs025:clear}));
    assert.equal(d.hourly.weather_code[302],1);
    assert.equal(d.hourly.cloud_cover[302],28);
    assert.equal(d.hourly.skySunshine[302],3000);
    assert.equal(d.hourly.precipitation[302],0);
});
test('Une pluie explicite sans limite renseignée reste incertaine en air humide légèrement positif',()=>{
    const row=sample(1098,{weather_code:85,temperature_2m:.6,wet_bulb_temperature_2m:.2,
        snowfall_height:null,freezing_level_height:1600,rain:1.2,snowfall:0});
    S.check(row,null);assert.match(label(row),/mêlées/);
});
test('En station, ne pas annoncer un cumul incompatible ni perdre une chute de neige nocturne',()=>{
    const {forecastSnow}=require(path+'snow.js');
    const d=sample(1500);d.daily.snowfall_sum=[20.2];
    const h=d.hourly;h.localPhase=h.time.map(()=>'rain');
    h.localPhase[0]='snow';
    assert.equal(forecastSnow(d,0),null);
    h.localPhase[24]='snow';
    assert.equal(forecastSnow(d,0),20.2);
    d.daily.snowfall_sum[0]=0;
    assert.equal(forecastSnow(d,0),null);
    h.localPhase[24]='mix';
    assert.equal(forecastSnow(d,0),0);
});
