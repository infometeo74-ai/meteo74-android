'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const web='../app/src/main/assets/web/';
const F=require(web+'forecast-clouds.js');
const S=require(web+'forecast-snow.js');
const start=Date.UTC(2026,11,30,22)/1000;
const point={lat:45.9366,lon:6.6305},z=555;
const units={temperature_2m:'°C',wet_bulb_temperature_2m:'°C',wind_speed_10m:'km/h',
    precipitation:'mm',rain:'mm',showers:'mm',snowfall:'cm',snowfall_height:'m',
    freezing_level_height:'m',sunshine_duration:'s',weather_code:'wmo code',soil_temperature_0cm:'°C'};

function valley(t,shape='floor'){
    const old=global.MeteoTerrain;
    global.MeteoTerrain={sample:(lat,lon)=>{
        if(lat===point.lat&&lon===point.lon)return {z};
        if(shape==='ridge'||shape==='side'&&lon<point.lon)return {z:z-300};
        return {z:z+800};
    }};
    t.after(()=>{if(old===undefined)delete global.MeteoTerrain;else global.MeteoTerrain=old;});
}
function simulate(forcing,{site=point,n=24,now=start,history,past=0,edit,compare=false}={}){
    const row=(before)=>({current:{time:now,temperature_2m:forcing(0).t},elevation:z,
        hourly_units:{},hourly:{time:Array.from({length:before+n+1},(_,i)=>now+3600*(i-before))}});
    const data=row(past),peers=compare?row(0):null;
    function write(r,before,id=''){
        r.hourly.time.forEach((time,i)=>{
            const {t,wet=t-.2,wind=2,sun=0,mm=0,solid=0,code=mm?solid===1?73:63:3,zero=300,line=80}=forcing(i-before,id);
            const fields={temperature_2m:t,wet_bulb_temperature_2m:wet,wind_speed_10m:wind,sunshine_duration:sun,
                precipitation:mm,snowfall:.7*mm*solid,rain:mm*(1-solid),showers:0,weather_code:code,
                snowfall_height:line===null?null:z+line,freezing_level_height:zero===null?null:z+zero,soil_temperature_0cm:-1};
            for(const [k,v] of Object.entries(fields)){
                const key=id?k+'_'+id:k;
                (r.hourly[key]??=[]).push(v);
                r.hourly_units[key]=units[k];
            }
        });
    }
    write(data,past);
    if(peers)for(const id of F.snowGuidance.skyIds)write(peers,0,id);
    edit?.(data,peers);
    const before=structuredClone(data);
    F.check(data,peers,null,site,history);
    for(const [k,v] of Object.entries(before.current))assert.equal(data.current[k],v);
    for(const k of ['precipitation','snowfall','rain'])assert.deepEqual(data.hourly[k],before.hourly[k]);
    const q=S.series(data,peers,now*1000,site);
    const depth=(lead,height=z)=>S.depth(S.atHour(q,lead),height);
    return {data,h:data.hourly,depth,temperature:lead=>data.hourly.temperature_2m[past+lead]};
}
const thaw=(wind=2,t=2,extras={})=>i=>i<=6?{t:-4,mm:i===1?10:0,solid:1,zero:-150,line:-250}:{t,wind,...extras};
const mix={t:1.55,wet:1.25,mm:2,solid:.2,zero:300,line:80};
test('Un fond encaissé retarde le redoux et la fonte, puis rejoint la température prévue',t=>{
    valley(t);
    for(const compare of [true,false]){
        const calm=simulate(thaw(),{compare}),wind=simulate(thaw(30),{compare});
        const rain=simulate(thaw(2,2,{mm:3}),{compare}),sun=simulate(thaw(2,2,{sun:3600}),{compare});
        assert.ok(calm.temperature(7)<0);
        assert.ok(calm.temperature(12)>calm.temperature(7)&&calm.temperature(12)<1);
        assert.ok(calm.temperature(24)>1.5);
        assert.equal(wind.temperature(7),2);
        for(const other of [sun,wind,rain]){
            assert.ok(other.temperature(8)>calm.temperature(8));
            assert.ok(other.depth(12)<calm.depth(12));
        }
        assert.equal(calm.depth(12,1200),wind.depth(12,1200));
        assert.ok(simulate(thaw(2,4),{compare}).depth(12)>simulate(thaw(30,4),{compare}).depth(12));
        assert.equal(simulate(()=>({t:2}),{compare}).temperature(12),2);
        assert.equal(simulate(()=>({t:-4}),{compare}).temperature(12),-4);
    }
});
for(const shape of ['ridge','side'])test('Pas de poche froide sur '+(shape==='side'?'un versant':'une crête'),t=>{
    valley(t,shape);
    assert.equal(simulate(thaw()).temperature(7),2);
    assert.equal(simulate(()=>mix).depth(6),simulate(()=>mix,{site:null}).depth(6));
});
test('Les heures pluvieuses proches de la neige préparent la baisse de limite sans déplacer les cumuls',t=>{
    valley(t);
    const run=before=>simulate(i=>i>5?mix:before(i),{compare:true});
    const wet=run(()=>({...mix,solid:0})),calm=run(()=>({...mix,mm:0,solid:0}));
    assert.equal(wet.depth(5),0);
    assert.ok(wet.depth(6)>calm.depth(6));
    assert.ok(wet.depth(7,525)>calm.depth(7,525));
    for(const stop of [{mm:0},{wind:28},{t:4,wet:3},{code:66},{zero:900}]){
        const broken=run(i=>({...mix,solid:0,...(i===5?stop:{})}));
        assert.ok(broken.depth(6)<wet.depth(6));
    }
});
test('Pluie initiale intense sous une couche de fusion mince, avec garde-fous sur le profil vertical',t=>{
    valley(t);
    const rain={t:1,wet:.7,mm:4,solid:0,zero:260,line:65};
    for(const compare of [false,true]){
        const intense=simulate(()=>rain,{compare});
        assert.equal(intense.depth(1),0);
        assert.ok(intense.depth(6)>0);
        assert.equal(intense.h.localPhase[6],'mix');
        for(const changed of [{wind:25},{mm:.3},{zero:850},{line:350},{t:3,wet:2.7},{code:66},{code:57},{zero:null},{line:null}]){
            const r=simulate(()=>({...rain,...changed}),{compare});
            assert.equal(r.depth(6),0,JSON.stringify(changed));
        }
    }
});
test('Une limite à peine sous le village ne suffit pas à transformer la pluie en neige',t=>{
    valley(t);
    const rain={t:1,wet:.7,line:-1,mm:4,zero:260,solid:0};
    for(const compare of [false,true]){
        const gusts=simulate(()=>({...rain,wind:30}),{compare});
        assert.equal(gusts.depth(6),0);
        assert.equal(gusts.h.localPhase[6],'rain');
        const paused=simulate(i=>({...rain,mm:i%3===0?0:4}),{compare});
        assert.equal(paused.depth(8),0);
        const depthAt=wet=>simulate(()=>({...rain,t:1.2,line:65,wet}),{compare}).depth(6);
        assert.equal(depthAt(0),0);
        assert.ok(depthAt(.1)<.1);
        assert.ok(depthAt(.5)>depthAt(.2));
    }
});
test('Une pluie verglaçante sur le site reste protégée malgré les autres grilles neigeuses',t=>{
    valley(t);
    const result=simulate((i,id)=>id?{t:-2,mm:2,solid:1,line:-100}:{t:-1,mm:2,code:67,zero:820},
        {compare:true});
    assert.equal(result.h.weather_code[4],67);
    assert.equal(result.depth(4),0);
    assert.ok(result.depth(4,1600)>0);
});
test('La soirée froide survit au changement de jour uniquement au même endroit et sans trou',t=>{
    valley(t);
    const evening=simulate(()=>({t:-4}),{past:10});
    const history=JSON.parse(JSON.stringify(evening.data.valleyHistory));
    assert.ok(history.rows.every(([at])=>at<=start));
    const resume=(extra={},hour=1)=>simulate(()=>({t:2}),{history,now:start+hour*3600,...extra});
    const after=resume();
    assert.ok(after.temperature(1)<1);
    assert.equal(resume({site:{...point,lon:point.lon+.0001}}).temperature(1),2);
    assert.equal(resume({},2).temperature(1),2);
    assert.equal(resume({history:{...history,key:'autre altitude'}}).temperature(1),2);
    assert.ok(after.data.valleyHistory.rows.every(([at])=>at<=start+3600));
});
