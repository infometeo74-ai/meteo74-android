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
    assert.equal(wet.depth(2),0);
    assert.ok(wet.depth(5)>0&&wet.depth(5)<.7*2*5);
    assert.equal(calm.depth(5),0);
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

const event=(i,patch={})=>({t:1.8,wet:1.5,zero:350,line:120,mm:i>0?4:0,...patch});
test('Isothermie en vallée, l’air refroidit pendant la pluie avant les premiers flocons',t=>{
    valley(t);
    for(const compare of [false,true]){
        const rain=simulate(i=>event(i),{compare,edit:d=>{
            d.daily={time:[start],temperature_2m_min:[1.8],temperature_2m_max:[1.8]};
        }});
        assert.equal(rain.temperature(0),1.8);
        assert.ok(rain.temperature(1)<1.8&&rain.temperature(1)>rain.temperature(2));
        assert.ok(rain.temperature(2)>rain.temperature(3)&&rain.temperature(3)>.1);
        assert.equal(rain.h.localPhase[1],'rain');
        assert.equal(rain.depth(2),0);
        assert.equal(rain.h.localPhase[4],'mix');
        assert.ok(rain.depth(6)>0&&rain.depth(6)<.7*4*6);
        assert.equal(rain.data.daily.temperature_2m_min[0],Math.min(...rain.h.temperature_2m.slice(0,24)));
        const high=simulate(i=>event(i,{zero:550,line:260}),{compare});
        assert.ok(high.temperature(3)>rain.temperature(3));
        const interrupted=simulate(i=>event(i,i===3?{mm:0}:{}),{compare});
        assert.equal(interrupted.temperature(3),1.8);
        assert.equal(interrupted.temperature(4),rain.temperature(1));
        assert.equal(interrupted.depth(5),0);
    }
});
test('Les champs incomplets et la ventilation limitent l’isothermie sans fabriquer de neige',t=>{
    valley(t);
    for(const compare of [false,true]){
        for(const patch of [{wind:25},{wind:null},{wet:null},{zero:850},{zero:null},{mm:.15},{mm:0},{code:67}]){
            const r=simulate(i=>event(i,patch),{compare});
            assert.equal(r.temperature(6),1.8,JSON.stringify(patch));
            assert.equal(r.depth(6),0,JSON.stringify(patch));
        }
        const partial=simulate(i=>event(i,{line:null}),{compare});
        assert.ok(partial.temperature(6)<1.8&&partial.temperature(6)>simulate(i=>event(i),{compare}).temperature(6));
        assert.equal(partial.depth(12),0);
        const open=simulate(i=>event(i),{site:null,compare});
        assert.equal(open.temperature(6),1.8);
        assert.equal(open.depth(6),0);
        const missing=simulate(i=>event(i,{t:1.3,wet:1,line:null}),{site:null,compare});
        assert.equal(missing.depth(6),0);
    }
});
test('Le modèle déjà refroidi ne reçoit pas une deuxième baisse complète et le vent coupe le signal',t=>{
    valley(t);
    const cold=simulate(i=>event(i,i>=3?{t:.2,wet:.1}:{}),{compare:true});
    assert.equal(cold.temperature(3),.2);
    assert.equal(cold.temperature(6),.2);
    const gusts=simulate(i=>event(i,i>4?{wind:30}:{}),{compare:true});
    assert.ok(gusts.temperature(4)<1);
    assert.equal(gusts.temperature(5),1.8);
    assert.ok(gusts.depth(6)<gusts.depth(4));
    const later=simulate(i=>event(i),{compare:true,n:126});
    assert.ok(later.temperature(110)>later.temperature(72));
    assert.ok(later.temperature(120)<1.8);
    assert.ok(Math.abs(later.temperature(119)-later.temperature(121))<=.11);
});
test('Un scénario sec ou décalé ne prolonge pas les précipitations d’un autre modèle',t=>{
    valley(t);
    const alt=simulate((i,id)=>event(i,id&&((i%2===0)!==(id===F.snowGuidance.skyIds[0]))?{mm:0}:{}),{compare:true});
    assert.equal(alt.depth(12),0);
    assert.ok(alt.temperature(6)>1.2);
});
test('Une trace solide ne supprime pas le refroidissement et la transition en altitude reste progressive',t=>{
    valley(t);
    const depth=patch=>simulate(i=>event(i,patch),{compare:true}).depth(6);
    assert.ok(depth({solid:.01})>=depth({solid:0})-.05);
    const mix={t:1.6,wet:1.3,solid:.2,line:240,zero:600};
    assert.ok(Math.abs(depth(mix)-depth({...mix,zero:601}))<.1);
    assert.ok(Math.abs(depth({...mix,line:350,zero:510})-depth({...mix,line:351,zero:510}))<.1);
});
test('Un ICON-CH1 plus doux ne suffit pas à masquer le mélange des autres familles',t=>{
    valley(t);
    const result=simulate((i,id)=>event(i,['meteoswiss_icon_ch1','gfs_seamless'].includes(id)?
        {t:3.1,wet:2.8,line:310,zero:560}:{}),{compare:true});
    assert.ok(result.depth(6)>0);
    assert.equal(result.h.localPhase[6],'mix');
});
test('Le vent AROME HD coupe la contribution de sa famille même après une accalmie',t=>{
    valley(t);
    const result=simulate((i,id)=>event(i,!id||id==='meteofrance_arome_france'?{}:{mm:0}),{compare:true,
        edit:(_,peers)=>{
            const key='wind_speed_10m_meteofrance_arome_france_hd',p='precipitation_meteofrance_arome_france_hd';
            peers.hourly_units[key]='km/h';
            peers.hourly_units[p]='mm';
            peers.hourly[key]=peers.hourly.time.map((_,j)=>j===2?30:2);
            peers.hourly[p]=peers.hourly.time.map(()=>4);
        }});
    assert.equal(result.temperature(2),1.8);
    assert.equal(result.depth(4),0);
});
test('Une pluie durable et irrégulière peut refroidir le fond de vallée, y compris à J6 et J10',t=>{
    valley(t);
    for(const end of [24,72,120,144,240]){
        const run=(extra={})=>simulate(i=>event(i,{mm:i<=end-12?0:i%2?1.7:2.4,...extra}),{n:end,compare:true});
        const sustained=run();
        assert.equal(sustained.depth(end-10),0);
        assert.ok(sustained.depth(end)>0&&sustained.depth(end)<.7*6*(1.7+2.4),'H+'+end);
        assert.equal(run({wind:28}).depth(end),0);
        assert.equal(run({zero:850}).depth(end),0);
    }
});
test('Le froid déjà présent retarde aussi un redoux calme après le cinquième jour',t=>{
    valley(t);
    const run=wind=>simulate(i=>i<150?{t:-4}:{t:2,wind},{n:168,compare:true});
    const calm=run(2);
    assert.ok(calm.temperature(150)<1&&calm.temperature(168)>1.5);
    assert.equal(run(26).temperature(150),2);
});
test('Une limite absente demande deux familles humides distinctes avec des profils compatibles',t=>{
    valley(t);
    const {valleyEffects,skyIds:[fr,de,us,one,two]}=F.snowGuidance;
    const drop=(ids,change={},lead=6)=>{
        let row;
        simulate((i,id)=>event(i,{line:ids.includes(id)?120:null,...(id===de?change:{})}),
            {n:lead,compare:true,edit:(_,m)=>{row=m;}});
        return valleyEffects(row,lead,us,z,{basin:1,rim:900},lead,2,1.5,1.8,null,z+350,4,0,63).drop;
    };
    assert.ok(drop([de,one,two])>0);
    const expiring=i=>drop([de,two],{},i);
    assert.ok(expiring(96)>expiring(110)&&expiring(110)>expiring(119));
    assert.ok(expiring(119)<6);
    assert.equal(expiring(120),0);
    assert.equal(drop([one,two]),0);
    assert.equal(drop([fr]),0);
    for(const change of [{mm:0},{wind:26},{code:67},{line:350},{zero:650},{wet:3}]){
        assert.equal(drop([de,one,two],change),0);
    }
});
test('Le rafraîchissement conserve le début humide de chaque modèle sans ajouter de neige passée',async t=>{
    valley(t);
    const n=9;
    async function refresh(stop){
        let peers;
        const {data}=simulate(i=>event(i,{mm:2}),{n:n-1,compare:true,edit:(_,m)=>{peers=m;}});
        const map=await F.compare([point],async url=>{
            assert.equal(new URL(url).searchParams.get('past_hours'),'5');
            const h=peers.hourly;
            for(const a of Object.values(h))a.unshift(...Array(5).fill(a[0]));
            for(let i=0;i<5;i++)h.time[i]=start+(i-5)*3600;
            if(stop==='time')h.time[4]+=60;
            if(stop==='dry')for(const id of F.snowGuidance.skyIds)h['precipitation_'+id][4]=0;
            if(stop==='warm')for(const id of F.snowGuidance.skyIds)h['freezing_level_height_'+id][0]=z-180;
            return peers;
        },undefined,true,n);
        const row=map.get(point.lat+','+point.lon);
        assert.deepEqual(row.hourly.time,data.hourly.time);
        assert.equal(row.hourly.time.length,n);
        const result=S.series(data,row,start*1000,point);
        assert.equal(result.hours,n-1);
        return S.depth(S.atHour(result,1),z);
    }
    const first=await refresh();
    assert.ok(first>0&&first<2*.7);
    assert.equal(await refresh('time'),0);
    assert.equal(await refresh('dry'),0);
    assert.equal(await refresh('warm'),0);
});
test('La prévision de secours attend le relief même si la requête des modèles échoue',async t=>{
    valley(t);
    let resolve,done=false;
    const terrain=new Promise(r=>{resolve=r;});
    Object.assign(global.MeteoTerrain,{load:()=>terrain,inArea:()=>true});
    const pending=F.compare([point],async()=>{throw Error('Indisponible');},undefined,true)
        .then(m=>{done=true;return m;});
    await new Promise(r=>setImmediate(r));
    assert.equal(done,false);
    resolve(true);
    assert.equal((await pending).size,0);
});
test('Un refus de l’historique facultatif ne décale pas la prévision et les quotas restent respectés',async()=>{
    for(const status of [400,422,429]){
        let calls=0;
        const rows=await F.compare([point],async raw=>{
            calls++;
            if(new URL(raw).searchParams.has('past_hours'))throw Object.assign(Error(),{status});
            return {hourly:{time:[start,start+3600]}};
        },undefined,true,2);
        assert.equal(calls,status===429?1:2);
        if(status===429)assert.equal(rows.size,0);
        else assert.equal([...rows.values()][0].hourly.time[0],start);
    }
});
test('Près de la limite, deux familles humides et une couche mince autorisent un mélange progressif',t=>{
    valley(t);
    const cold={t:.7,wet:.2,mm:2,line:55,zero:100,wind:6};
    const run=(change={},compare=true)=>simulate(()=>({...cold,...change}),{n:2,compare});
    const result=run();
    assert.equal(result.h.localPhase[1],'mix');
    assert.ok(result.depth(1)>0&&result.depth(1)<1.4);
    assert.ok(result.depth(1,450)<result.depth(1));
    assert.ok(result.depth(1,675)>result.depth(1));
    assert.equal(run({},false).depth(1),0);
    for(const patch of [{zero:850},{line:350},{wind:null},{line:null},{zero:null},{wet:null},
        {mm:.1},{mm:0},{t:2.5,wet:1.9},{code:66},{code:57},{code:95}]){
        assert.equal(run(patch).depth(1),0,JSON.stringify(patch));
    }
    const trace=run({solid:.001});
    assert.ok(Math.abs(trace.depth(1)-result.depth(1))<.035);
});
test('La confirmation du mélange respecte les familles, les heures et les profils manquants',()=>{
    const {snowTransition,profile,skyIds}=F.snowGuidance;
    const complete={temp:.6,wet:.1,wind:4,mm:2,snow:0,code:61,zero:z+75,native:z+40,lowering:0};
    const none={...complete,zero:null,native:null};
    const weights=profile(1,{fr:48,one:33,two:120});
    const hints=(...values)=>snowTransition(skyIds.map((_,k)=>values[k]??null),weights,z);
    assert.equal(hints(null,null,null,complete,complete),null);
    assert.equal(hints(complete,{...complete,mm:0}),null);
    assert.equal(hints(none,none,none),null);
    assert.equal(hints(complete,{...complete,code:67}),null);
    assert.equal(hints(complete,none)[1],null);
    assert.ok(hints(complete,complete,none)[2].strength>0);
    const warming={...complete,endZero:z+520};
    assert.equal(hints(warming,warming),null);
    const warmLayer={...complete,zero:z+780};
    assert.equal(hints(complete,complete,warmLayer)[2],null);
    const early=[complete,null,null,complete,null,null];
    assert.ok(snowTransition(early,weights,z));
    assert.equal(snowTransition(early,profile(33,{fr:48,one:33,two:120}),z),null);
});
test('La part de neige décroît progressivement près du zéro humide sous une couche de fusion mince',t=>{
    valley(t);
    const depth=(wet,wind=6)=>simulate(()=>({t:wet+.3,wet,mm:2,line:55,zero:100,wind}),
        {n:1,compare:true}).depth(1);
    const amounts=[.4,.5,.6,.7,.8,.9].map(w=>depth(w));
    // Inspect the net layer after an hour of melt. The warm end may
    // retain only a trace, while +0.6 °C must not be all rain.
    assert.ok(amounts[0]<1.7&&amounts[2]>.3&&amounts.at(-1)>=0);
    for(let i=1;i<amounts.length;i++){
        assert.ok(amounts[i]<amounts[i-1]&&amounts[i-1]-amounts[i]<.4*amounts[0]);
    }
    assert.ok(depth(.2,24)<depth(.2,6));
    assert.equal(depth(.2,38),0);
});
test('Une trace sans profil exige deux familles froides simultanées et une couche compatible',()=>{
    const {snowTransition,profile,skyIds}=F.snowGuidance;
    const wet={mm:2.5,wet:.2,temp:.6,snow:0,wind:4,code:63,native:null,zero:null,lowering:0};
    const flakes={...wet,code:71,snow:.07};
    const layer={...wet,wet:1.9,temp:2.1,zero:z+380};
    const weights=profile(1,{fr:48,one:33,two:120});
    const check=(a,b,c)=>snowTransition(skyIds.map((_,k)=>[a,b,c][k]??null),weights,z);
    assert.ok(check(flakes,wet,layer)[1].strength>.5);
    assert.equal(check(wet,wet,layer),null);
    assert.equal(check(flakes,wet,null),null);
    assert.equal(check(flakes,wet,{...layer,endZero:z+750}),null);
    for(const delta of [{mm:0},{mm:.2},{wind:24},{code:67},{wet:null},{wet:.2,temp:5}]){
        assert.equal(check(flakes,{...wet,...delta},layer),null);
    }
});
test('Sur cinq jours deux épisodes froids se cumulent avant de fondre au redoux',t=>{
    valley(t);
    const run=mm=>simulate(i=>{
        if(i>96)return {t:5,wet:4,zero:970,line:680,mm:3,wind:22};
        if(i>=21&&i<=26||i>=68&&i<=73)return {t:.8,wet:.6,line:55,zero:100,mm,wind:4};
        return {t:-2,wet:-2.2,mm:0,zero:0,line:-100};
    },{n:120,compare:true});
    const normal=run(2);
    assert.ok(normal.depth(26)>2&&normal.depth(80)>normal.depth(26));
    assert.ok(normal.depth(80)>run(1).depth(80));
    assert.equal(normal.depth(120),0);
});
test('Le fond encaissé favorise la neige sous vent faible, avec un profil froid confirmé',t=>{
    valley(t);
    const run=(site,wind,other={})=>simulate(()=>({t:1,wet:.7,mm:.55,line:55,zero:100,wind,...other}),
        {n:6,site,compare:true}).depth(6);
    const open=run(null,4),floor=run(point,4);
    assert.ok(floor>open+.3&&floor<.55*6*1.3);
    assert.equal(run(point,19),run(null,19));
    assert.equal(run(point,4,{zero:850}),0);
    assert.equal(run(point,4,{zero:null,line:null}),0);
    assert.equal(run(point,4,{code:67}),0);
});
test('La transition utilise le refroidissement résiduel du membre sans modifier ses données',()=>{
    const {snowTransition,profile,skyIds}=F.snowGuidance;
    const weights=profile(5,{fr:48,one:33,two:120});
    const wet={mm:2.5,wet:1.3,temp:1.55,wind:4,code:63,native:z+80,zero:z+310,snow:0,lowering:90};
    const run=(cool,basin)=>snowTransition(skyIds.map(()=>({...wet,cool})),weights,z,basin)[0];
    const raw=run(0,1),chilled=run(.7,1);
    assert.ok(chilled.level<raw.level&&chilled.strength>=raw.strength);
    assert.deepEqual(run(0,0),run(.7,0));
});
test('Le contact refroidit progressivement sous le gel en fond calme et le redoux rétablit la fonte',t=>{
    valley(t);
    const mild={t:4,wet:3,wind:25,mm:2,line:350,zero:650};
    const run=(delta={},site=point)=>simulate(i=>i>12?mild:{
        t:-1.3,wet:-1.5,wind:3,mm:i>0?.14:0,solid:1,zero:0,line:-100,...delta
    },{site,compare:true,n:24,edit(data){data.hourly.soil_temperature_0cm.fill(3.6);}});
    const calm=run(),gusts=run({wind:28}),sun=run({sun:3600}),plain=run({},null);
    assert.ok(calm.depth(12)>.6);
    assert.ok(calm.depth(1)<.025);
    assert.equal(calm.depth(24),0);
    assert.equal(plain.depth(12),0);
    assert.equal(gusts.depth(12),plain.depth(12));
    assert.equal(sun.depth(12),plain.depth(12));
});
test('À faible température positive, la protection du fond de vallée cesse avec soleil, vent ou pluie',t=>{
    valley(t);
    function run(delta={},site=point){
        return simulate(i=>({t:.8,wet:.7,wind:3,line:-200,zero:0,
            mm:i===1?10:0,solid:i===1?1:0,...(i>1?delta:{})}),{site,compare:true,n:12});
    }
    const calm=run(),open=run({},null),sun=run({sun:3600}),gusts=run({wind:30});
    assert.ok(calm.depth(12)>open.depth(12));
    assert.ok(calm.depth(12)<calm.depth(1));
    assert.ok(calm.depth(12)>sun.depth(12));
    assert.ok(calm.depth(12)>gusts.depth(12));
    assert.equal(run({t:5,wet:4,mm:4,line:700,zero:850}).depth(12),0);
});
test('La température du sol au démarrage tient compte du froid récent, sans cumul de neige passé',t=>{
    valley(t);
    const run=(gap=false,past=6,mm=.2)=>simulate(i=>({
        t:-2,wet:-2.2,wind:2,mm:i>0?mm:0,solid:1,zero:0,line:-100
    }),{past,n:1,compare:true,edit(data){
        data.hourly.soil_temperature_0cm.fill(4);
        if(gap)data.hourly.wind_speed_10m[past]=null;
    }}).depth(1);
    assert.ok(run()>run(false,0));
    assert.equal(run(true),run(false,0));
    assert.equal(run(false,6,0),0);
});
