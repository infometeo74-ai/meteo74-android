const test=require('node:test');
const assert=require('node:assert/strict');
const root='../supabase/functions/meteo74-observations/';
const area=require(root+'territory.json');
const feed=import(root+'quick-feeds.mjs');
const minute=60000,now=Date.parse('2026-12-29T22:04:00Z');
const point={lat:45.928167,lon:6.094,alt:455};
const row=(id,age=0)=>({id,...point,time:now-age*minute,values:{temp:0}});

test('Une absence brève conserve le dernier bulletin de chaque poste, jamais plus de deux cycles',async()=>{
    const {collectFeeds,readFeeds}=await feed;
    for(const [name,id,age] of [['FFVL','ff-1',12],['CREA Mont-Blanc','crea-2',60],['Sensor.Community','sc-3',4]]){
        const old=row(id,age),other=row(id+'1');
        let rows=[old,other];
        const feeds=[[name,async()=>rows]];
        let data=await collectFeeds(feeds,null,now);
        const initial=structuredClone(data);
        rows=[other];
        for(const offset of [3,6,9]){
            const at=now+offset*minute;
            data=JSON.parse(JSON.stringify(await collectFeeds(feeds,data,at)));
            assert.deepEqual(readFeeds(feeds,data,at),{stations:offset<9?[other,old]:[other],missing:[]});
        }
        assert.deepEqual(initial.feeds[name].stations,[old,other]);
        rows=[other,{...old,time:now+12*minute,values:{wind:3}}];
        data=await collectFeeds(feeds,data,now+12*minute);
        assert.deepEqual(readFeeds(feeds,data,now+12*minute).stations,rows);
    }
});

test('Les observations de secours expirent aussi entre deux collectes, même après une panne',async()=>{
    const {collectFeeds,readFeeds}=await feed;
    for(const [name,id,limit] of [['Sensor.Community','sc-1',15],['FFVL','ff-2',30],['CREA Mont-Blanc','crea-3',75]]){
        const old=row(id,limit-5),other=row(id+'1');
        let rows=[old,other];
        const feeds=[[name,async()=>{if(!rows)throw Error('offline');return rows;}]];
        let data=await collectFeeds(feeds,null,now);
        rows=[other];
        data=await collectFeeds(feeds,data,now+3*minute);
        assert.deepEqual(readFeeds(feeds,data,now+4*minute).stations,[other,old]);
        assert.deepEqual(readFeeds(feeds,data,now+5*minute).stations,[other]);
        rows=null;
        data=await collectFeeds(feeds,data,now+6*minute);
        assert.deepEqual(readFeeds(feeds,data,now+6*minute),{stations:[other],missing:[name]});
        assert.deepEqual(readFeeds(feeds,data,now+12*minute).stations,[]);
    }
});

test('FFVL exclut du secours les balises arrêtées, absentes du registre, déplacées ou invalidées',async()=>{
    const {collectFeeds,readFeeds}=await feed;
    const {ffvl}=await import(root+'normalize.mjs');
    let registry=[1,2,3,4,5,6].map(idBalise=>({idBalise,nom:'Poste '+idBalise,departement:74,en_maintenance:0,
        longitude:point.lon,latitude:point.lat,altitude:point.alt}));
    let reports=registry.map(({idBalise})=>({idbalise:idBalise,temperature:0,date:new Date(now).toISOString()}));
    const feeds=[['FFVL',prior=>ffvl(registry,reports,area,now,prior)]];
    let data=await collectFeeds(feeds,null,now);
    assert.equal(data.feeds.FFVL.stations.length,6);
    registry[1].en_maintenance=1;
    registry[2].latitude+=.1;
    registry.pop();
    reports=[reports[0],{...reports[3],temperature:999}];
    data=await collectFeeds(feeds,data,now+3*minute);
    assert.deepEqual(readFeeds(feeds,data,now+3*minute).stations.map(s=>s.id),['ff-1','ff-5']);
    registry.forEach(s=>s.en_maintenance=1);
    data=await collectFeeds(feeds,data,now+6*minute);
    assert.deepEqual(readFeeds(feeds,data,now+6*minute).stations,[]);
});

test('CREA maintient un poste omis mais retire une température explicitement rejetée',async()=>{
    const {collectFeeds,readFeeds}=await feed;
    const {createNetworks}=await import(root+'networks.mjs');
    const sites=[1,2,3].map(id=>({'@iot.id':id,name:id+':temperature_200cm',unitOfMeasurement:{symbol:'degC'},
        Thing:{'@iot.id':id,Locations:[{name:'Poste '+id,location:{coordinates:[point.lon,point.lat,point.alt]}}]}}));
    let streams=sites.map(site=>({'@iot.id':site['@iot.id'],Observations:[{result:0,phenomenonTime:new Date(now-4*minute).toISOString()}]}));
    const api=createNetworks(async url=>({value:url.includes('phenomenonTime')?streams:sites}),(_k,_t,load)=>load(),area);
    const feeds=[['CREA Mont-Blanc',prior=>api.thermometers(now-90*minute,now,prior)]];
    let data=await collectFeeds(feeds,null,now);
    streams.pop();
    streams[1].Observations[0].result=null;
    data=await collectFeeds(feeds,data,now+3*minute);
    assert.deepEqual(readFeeds(feeds,data,now+3*minute).stations.map(s=>s.id),['crea-1','crea-3']);
});

test('Sensor.Community écarte les sondes intérieures et remplace chaque bulletin en entier',async()=>{
    const {collectFeeds,readFeeds,outdoorSensors}=await feed;
    let reports=[1,2,3].map(id=>({location:{id,longitude:point.lon,latitude:point.lat,indoor:0},
        timestamp:'2026-12-29 22:03:00',sensordatavalues:[{value_type:'temperature',value:0},{value_type:'humidity',value:95}]}));
    const feeds=[['Sensor.Community',prior=>outdoorSensors(area,async()=>Response.json(reports),()=>now,prior)]];
    let data=await collectFeeds(feeds,null,now);
    reports[0].sensordatavalues.pop();
    reports[1].location.indoor=1;
    reports.pop();
    data=await collectFeeds(feeds,data,now+3*minute);
    const rows=readFeeds(feeds,data,now+3*minute).stations;
    assert.deepEqual(rows.map(s=>[s.id,s.values]),[['sc-1',{temp:0}],['sc-3',{temp:0,humidity:95}]]);
});

test('Un refus explicite interdit la reprise par le miroir ou le cache',async()=>{
    const {collectFeeds,readFeeds,outdoorSensors}=await feed;
    for(const status of [401,403]){
        let calls=0;
        const name='Sensor.Community',old={feeds:{[name]:{stations:[row('sc-1')],next:now}}};
        const feeds=[[name,prior=>outdoorSensors(area,async()=>{calls++;return new Response(null,{status});},()=>now,prior)]];
        const data=await collectFeeds(feeds,old,now);
        assert.equal(calls,1);
        assert.deepEqual(readFeeds(feeds,data,now),{stations:[],missing:[name]});
    }
});

test('Annecy–Meythet conserve un bulletin complet récent puis bascule au METAR sans fusionner les heures',async()=>{
    const {currentStations}=await import(root+'live-quality.mjs');
    const mf={...row('mf-74182001',16),source:'Météo-France',values:{temp:5.2,wind:6.5,gust:7.6,humidity:90,rain:0}};
    const metar={...row('metar-LFLP',4),source:'METAR',values:{temp:5,wind:9.3,qnh:1024}};
    for(const [station,at,expected] of [[mf,now,mf],[mf,now+5*minute,metar],
        [{...mf,time:now-20*minute},now,metar],[{...mf,values:{temp:5.2}},now,metar]]){
        const rows=currentStations([metar,station],at);
        assert.equal(rows.length,1);
        assert.equal(rows[0].id,mf.id);
        assert.equal(rows[0].source,expected.source);
        assert.equal(rows[0].time,expected.time);
        assert.deepEqual(rows[0].values,expected.values);
    }
});
