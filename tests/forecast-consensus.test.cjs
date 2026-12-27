const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../app/src/main/assets/web/core.js');
const M=require('../app/src/main/assets/web/forecast-clouds.js');
const F=require('../app/src/main/assets/web/forecast-model.js');
const ids=['meteofrance_arome_france','icon_seamless','gfs_seamless',
    'meteoswiss_icon_ch1','meteoswiss_icon_ch2','ecmwf_ifs025'];
const start=Date.parse('2026-12-27T09:00:00+01:00')/1000;

// The base starts at local midnight. The comparison starts at 09:00.
// Only the forecast at 11:00 varies, between overcast hours.
function fixture(covers){
    const time=Array.from({length:24},(_,i)=>start+(i-9)*3600);
    const h={time},m={time:time.slice(9,15)},u={};
    const defaults={weather_code:3,cloud_cover:100,cloud_cover_low:0,cloud_cover_mid:100,
        cloud_cover_high:0,precipitation:0,rain:0,showers:0,snowfall:0,sunshine_duration:0};
    for(const [key,value] of Object.entries({...defaults,temperature_2m:6,is_day:1}))h[key]=time.map(()=>value);
    covers.forEach((v,k)=>{
        if(v==null)return;
        for(const [name,value] of Object.entries(defaults)){
            const key=name+'_'+ids[k];
            m[key]=m.time.map(()=>value);
            u[key]=name.startsWith('cloud_cover')?'%':name==='sunshine_duration'?'s':
                name==='weather_code'?'wmo code':name==='snowfall'?'cm':'mm';
        }
        m['cloud_cover_'+ids[k]][2]=v;
        m['cloud_cover_mid_'+ids[k]][2]=v;
        m['weather_code_'+ids[k]][2]=v<15?0:v<85?2:3;
        m['sunshine_duration_'+ids[k]][3]=v<15?3600:0;
    });
    const data={current:{time:start+900},hourly:h,daily:{time:[time[0]],weather_code:[3]}};
    const run=()=>M.check(data,{hourly:m,hourly_units:u});
    return {data,h,m,u,run};
}

function icon(data){
    const hour=C.hours(data,start+7200)[0];
    return C.weatherSymbol(hour.code,hour.isDay,hour.cloud,hour.precip,hour.details);
}

test('Reignier-Ésery · à 11 h le 27 décembre, AROME seul au soleil ne masque pas les nuages',()=>{
    const covers=[0,100,100,91,78,95];
    const {h,run}=fixture(covers);
    const data=run();
    assert.equal(h.comparedSky[11],true);
    assert.equal(h.skyModels,undefined);
    // Swiss coverage is 88.4 %. The lone low reading is bounded to 68.4.
    assert.equal(h.cloud_cover[11],Math.round(.26*68.4+.22*100+.08*100+.36*88.4+.08*95));
    assert.equal(icon(data),'m74-006');
    assert.equal(F.card(data,new Date(start*1000)).values['2026-12-27/morning'].label,'Ciel couvert');
    assert.equal(h.precipitation[11],0);
    assert.equal(data.skyCompared,true);
    const url=new URL(M.url([{lat:46.1368,lon:6.2702}],true));
    for(const id of [...ids,'meteofrance_arome_france_hd'])assert.ok(url.searchParams.get('models').split(',').includes(id));
});

test('une éclaircie d’une heure confirmée entre deux heures couvertes reste visible',()=>{
    const {h,run}=fixture([5,2,7,0,10,95]);
    assert.equal(icon(run()),'m74-001');
    assert.deepEqual(h.weather_code.slice(10,13),[3,0,3]);
});

function sunshine(m,minutes,j=2){
    minutes.forEach((v,k)=>m['sunshine_duration_'+ids[k]][j+1]=v===null?null:v*60);
}
test('Reignier · les éclaircies possibles à 11 h et midi ne deviennent pas du grand soleil',()=>{
    const {h,m,run}=fixture([0,100,100,91,90,98]);
    sunshine(m,[60,0,49,0,47,0]);
    [41,100,100,91,63,99].forEach((v,k)=>m['cloud_cover_'+ids[k]][3]=v);
    sunshine(m,[60,0,57,2,57,0],3);
    sunshine(m,[60,0,60,0,0,0],4);
    const data=run(),hours=C.hours(data,start+7200).slice(0,3);
    assert.deepEqual(hours.map(a=>a.cloud),[89,86,100]);
    assert.deepEqual(hours.map(a=>C.weatherSymbol(a.code,a.isDay,a.cloud,a.precip,a.details)),
        ['m74-005','m74-005','m74-006']);
    assert.deepEqual(h.weather_code.slice(11,14),[3,3,3]);
    assert.equal(F.hourSummary(h,[11,12,13,14,15,16],'hours').label,'Éclaircies possibles');
    assert.equal(F.card(data,new Date((start+3600)*1000)).values['2026-12-27/morning'].icon,'m74-005');
    assert.equal(F.hourSummary(h,[6,7,8,9,10,11],'hours').label,'Ciel couvert');
    M.check(data,null);
    assert.equal(icon(data),'m74-006');
});
test('un ciel très nuageux peut laisser passer le soleil malgré un scénario de pluie minoritaire',()=>{
    const {m,h,run}=fixture(Array(6).fill(88));
    sunshine(m,[60,60,60,59,60,44]);
    rainfall(m,2,.4,51);
    rainfall(m,5,.4,51);
    assert.equal(icon(run()),'m74-005');
    assert.equal(h.disputedRain[11],true);
    assert.equal(h.precipitation[11],0);
});
test('les grilles suisses seules, des données incomplètes ou une courte trouée ne suffisent pas',()=>{
    for(const minutes of [[0,0,0,60,60,0],[null,null,60,null,null,60],[15,15,15,15,15,15],[60,0,60,0,0,0]]){
        const {m,run}=fixture(Array(6).fill(88));
        sunshine(m,minutes);
        assert.equal(icon(run()),'m74-006');
    }
});
test('la nuit, le brouillard, les précipitations et les données décalées restent prioritaires',()=>{
    for(const mode of ['nuit','brouillard','pluie','décalage','unité']){
        const {m,u,h,run}=fixture(Array(6).fill(88));
        sunshine(m,Array(6).fill(60));
        if(mode==='nuit')h.is_day[11]=0;
        if(mode==='décalage')m.time[3]+=60;
        ids.forEach((id,k)=>{
            if(mode==='brouillard')m['weather_code_'+id][2]=45;
            if(mode==='pluie')rainfall(m,k,1);
            if(mode==='unité')u['sunshine_duration_'+id]='min';
        });
        const data=run();
        assert.equal(h.sunThroughCloud?.[11],undefined,mode);
        assert.equal(icon(data),mode==='brouillard'?'m74-074':mode==='pluie'?'m74-016':'m74-006',mode);
    }
});

test('un unique modèle clair ne remplace pas la prévision initiale couverte',()=>{
    const {h,run}=fixture([0]);
    assert.equal(icon(run()),'m74-006');
    assert.equal(h.cloud_cover[11],100);
});

test('les deux résolutions suisses partagent leur poids et GFS peut départager le ciel',()=>{
    const {h,run}=fixture([0,100,100,0,0]);
    run();
    assert.equal(h.cloud_cover[11],Math.round(100*(22+8)/(26+22+8+36)));
    const short=fixture([0,100,100]);
    assert.equal(icon(short.run()),'m74-006');
    const clear=fixture([0,100,0]);
    assert.equal(icon(clear.run()),'m74-001');
});

test('des champs de pluie manquants ne rendent pas les couvertures valides inutilisables',()=>{
    const {h,m,u,run}=fixture([0,100,95,0,null,0]);
    delete m.showers_icon_seamless;
    m.snowfall_gfs_seamless[2]=null;
    m.cloud_cover_meteoswiss_icon_ch1[2]=null;
    u.cloud_cover_ecmwf_ifs025='mm';
    assert.equal(icon(run()),'m74-006');
    assert.equal(h.cloud_cover[11],Math.round((26*75+22*100+8*95)/56));
});

test('le soleil de 11 h à midi dépend du cumul finissant à midi et non de celui de 11 h',()=>{
    for(const duration of [0,3600]){
        const {m,run}=fixture([0,0,0]);
        for(const id of ids.slice(0,3)){
            m['sunshine_duration_'+id][2]=3600-duration;
            m['sunshine_duration_'+id][3]=duration;
        }
        const data=run();
        assert.equal(data.hourly.skySunshine[11],duration);
        assert.equal(icon(data)==='m74-001',duration===3600);
    }
});

test('le vote sur les nuages ne supprime ni les aléas ni les traces confirmées',()=>{
    for(const [code,mm] of [[45,0],[48,0],[67,1],[73,1],[95,1],[3,0.1]]){
        const {h,m,run}=fixture([100,0,0,0,0,0]);
        if(code===3)h.precipitation[11]=h.rain[11]=mm;
        m.weather_code_meteofrance_arome_france[2]=code;
        m.precipitation_meteofrance_arome_france[2]=mm;
        m[(code===73?'snowfall_':'rain_')+ids[0]][2]=mm;
        assert.notEqual(icon(run()),'m74-001');
        assert.equal(h.weather_code[11],code);
        assert.equal(h.precipitation[11],mm);
        assert.equal(h.cloud_cover[11],100);
    }
});

test('deux scénarios opposés à trois ne donnent ni plein soleil ni ciel bouché',()=>{
    for(const [values,expected] of [
        [[0,0,0,100,100,100],44],
        [[100,100,100,0,0,0],56],
        [[2,100,5,100,100,91],66],
        [[100,0],54]
    ]){
        const {h,run}=fixture(values);
        const sky=icon(run());
        assert.equal(h.cloud_cover[11],expected);
        assert.ok(!['m74-001','m74-006'].includes(sky));
        assert.ok(h.cloud_cover[11]>12&&h.cloud_cover[11]<85);
    }
});

test('une famille seule ne renverse le ciel initial ni vers le soleil ni vers le couvert',()=>{
    for(const values of [[100],[null,null,null,100,100],[null,100]]){
        const {h,run}=fixture(values);
        h.cloud_cover[11]=h.cloud_cover_mid[11]=h.weather_code[11]=0;
        assert.equal(icon(run()),'m74-001');
        assert.equal(h.cloud_cover[11],0);
    }
});

test('une comparaison incomplète ne fait pas disparaître le verglas ou la pluie',()=>{
    for(const code of [61,67]){
        const {h,run}=fixture([0,5]);
        h.weather_code[11]=code;
        h.precipitation[11]=h.rain[11]=1;
        run();
        assert.equal(h.weather_code[11],code);
        assert.equal(h.precipitation[11],1);
    }
});

function rainfall(m,k,mm,code=61){
    m['weather_code_'+ids[k]][2]=code;
    m['precipitation_'+ids[k]][2]=m['rain_'+ids[k]][2]=mm;
}

test('un seul scénario pluvieux reste incertain, même en changeant de source',()=>{
    for(const k of [0,1,2,3,5]){
        const {h,m,run}=fixture([100,100,100,100,100,100]);
        rainfall(m,k,15,65);
        if(k===3)rainfall(m,4,14,65);
        run();
        assert.equal(h.disputedRain[11],true);
        assert.equal(h.precipitation[11],0);
        assert.equal(h.weather_code[11],3);
    }
});
test('une trace isolée ne devient ni une certitude de pluie ni du grand soleil',()=>{
    const {h,m,run}=fixture([100,0,0,0,0,0]);
    rainfall(m,0,.1,3);
    assert.notEqual(icon(run()),'m74-001');
    assert.equal(h.disputedRain[11],true);
    assert.equal(h.precipitation[11],0);
});
test('un cumul extrême isolé cède la place à un scénario complet représentatif',()=>{
    for(const high of [true,false]){
        const {h,m,run}=fixture([100,100,100,100,100,100]);
        if(high)rainfall(m,0,15,65);
        for(const k of [1,2,3,4,5])rainfall(m,k,.3,51);
        run();
        assert.deepEqual([h.precipitation[11],h.rain[11],h.snowfall[11],h.weather_code[11]],[.3,.3,0,51]);
    }
});
test('de faibles variations de la température à 5 °C d’écart ne font plus sauter la prévision',()=>{
    function forecast(delta){
        const {h,m,u,run}=fixture([100,100,100,100,100,100]);
        h.temperature_2m.fill(0);
        for(const [k,id] of ids.entries()){
            const key='temperature_2m_'+id;
            m[key]=Array(12).fill(k===0?delta:0);
            u[key]='°C';
        }
        run();
        return h.temperature_2m[11];
    }
    assert.ok(forecast(5)>0&&forecast(5)<=1.5);
    assert.ok(Math.abs(forecast(5.1)-forecast(5))<=.1);
    assert.equal(forecast(-10),-forecast(10));
});

test('une comparaison périmée ou indisponible ne transforme pas le ciel des heures suivantes',()=>{
    const {data,h,run}=fixture([0,0,0]);
    data.current.time=start+3600;
    assert.equal(icon(run()),'m74-006');
    assert.equal(data.skyCompared,false);
    assert.equal(icon(M.check(data,null)),'m74-006');
    assert.equal(h.cloud_cover[11],100);
});

test('la synthèse du jour sec privilégie les heures de jour même après une nuit couverte',()=>{
    const {h,data}=fixture([]);
    h.is_day=h.time.map((t,i)=>Number(i>=8&&i<17));
    h.comparedSky=[];
    data.daily.precipitation_sum=[0];
    for(let i=8;i<17;i++){
        h.cloud_cover[i]=i===15?100:55;
        h.weather_code[i]=i===15?3:2;
        h.comparedSky[i]=true;
    }
    const day=()=>F.summarize(data)['2026-12-27/day'];
    assert.equal(day().label,'Éclaircies');
    data.daily.weather_code[0]=95;
    assert.match(day().label,/Orage/);
    data.daily.weather_code[0]=3;
    h.comparedSky.length=10;
    assert.equal(day().label,'Ciel couvert');
});

test('une pluie minoritaire ou à égalité reste possible sans imposer un fort cumul',()=>{
    for(const values of [[100,100],[100,100,100,100,100,100]]){
        const {h,m,run}=fixture(values);
        rainfall(m,0,15,65);
        if(values.length>2)rainfall(m,1,1);
        run();
        assert.equal(h.disputedRain[11],true);
        assert.equal(h.precipitation[11],0);
    }
});

test('82 % de nuages avec ensoleillement prévu reste un ciel nuageux avec éclaircies',()=>{
    assert.equal(C.condition(2,true,82,0,{sunnyBreaks:true}).label,'Nuageux avec éclaircies');
    assert.equal(C.condition(2,true,82,0,{sunnyBreaks:false}).label,'Nuageux');
    assert.equal(C.condition(3,true,93,0,{sunnyBreaks:true}).label,'Ciel couvert');
});

test('les grilles régionales pèsent plus que les modèles globaux, qui gardent un effet',()=>{
    function cover(readings){
        const {h,run}=fixture(readings);
        run();
        return h.cloud_cover[11];
    }
    const local=cover([10,10,90,10,10,90]),global=cover([90,90,10,90,90,10]);
    assert.equal(local,23);
    assert.equal(global,77);
    assert.ok(local>10&&local<50&&global>50&&global<90);
    // Reverse the same intra-Swiss disagreement. CH1 wins at two hours.
    assert.ok(cover([50,50,50,10,90,50])<cover([50,50,50,90,10,50]));
    assert.equal(cover([50,50,50,40,null,50]),cover([50,50,50,40,40,50]));
    // No single model, even the finest, owns the forecast.
    assert.ok(cover([100,100,100,0,0,100])>=85);
    assert.ok(cover([0,0,0,100,100,0])<=12);
});
test('deux centres régionaux peuvent confirmer une pluie malgré des modèles globaux secs',()=>{
    function forecast(wet){
        const {h,m,run}=fixture([100,100,100,100,100,100]);
        wet.forEach(k=>rainfall(m,k,k===3?1.2:.6));
        run();
        return h;
    }
    const regional=forecast([0,3,4]),broad=forecast([2,5]);
    assert.equal(regional.precipitation[11],1.2);
    assert.equal(regional.rain[11],1.2);
    assert.equal(broad.precipitation[11],0);
    assert.equal(broad.disputedRain[11],true);
    assert.equal(forecast([3,4]).precipitation[11],0);
});
test('un code de pluie sans cumul ne suffit pas face aux prévisions sèches',()=>{
    const {h,m,run}=fixture([75,72,65,68,90,40]);
    h.weather_code[11]=m.weather_code_icon_seamless[2]=61;
    rainfall(m,4,.2,51);
    run();
    assert.equal(h.weather_code[11],2);
    assert.equal(h.precipitation[11],0);
    assert.equal(h.disputedRain[11],true);
});
test('AROME HD remplace la température AROME dans une seule contribution et peut manquer',()=>{
    function temperature(hd,standard,unit='°C'){
        const {h,m,u,run}=fixture([50,50,50,50,50,50]);
        for(const [k,id] of [...ids,'meteofrance_arome_france_hd'].entries()){
            const key='temperature_2m_'+id;
            m[key]=m.time.map(()=>k===6?hd:k===0?standard:6);
            u[key]=k===6?unit:'°C';
        }
        run();
        return h.temperature_2m[11];
    }
    assert.equal(temperature(8,4),6.5);
    assert.equal(temperature(8,4),temperature(8,8));
    assert.equal(temperature(null,4),5.5);
    assert.equal(temperature(8,4,'°F'),temperature(null,4));
});
test('une couche basse confirmée par les mailles régionales résiste à deux modèles globaux',()=>{
    const {h,m,u,run}=fixture([100,100,100,100,100,100]);
    h.cloud_cover_mid[11]=0;
    for(const [k,id] of ids.entries()){
        m['cloud_cover_low_'+id][2]=[2,5].includes(k)?0:98;
        m['cloud_cover_mid_'+id][2]=0;
        m['relative_humidity_2m_'+id]=m.time.map(()=>95);
        u['relative_humidity_2m_'+id]='%';
    }
    assert.equal(icon(run()),'m74-012');
    assert.equal(h.stratusSignal[11],true);
});
