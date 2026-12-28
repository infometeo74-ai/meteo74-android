const test=require('node:test');
const assert=require('node:assert/strict');
const {gzipSync}=require('node:zlib');
const root='../supabase/functions/meteo74-observations/';
const area=require(root+'territory.json'),feed=import(root+'quick-feeds.mjs');
const minute=60000,now=Date.parse('2026-12-28T21:16:00Z');

test('Le miroir Sensor.Community ne conserve que les capteurs extérieurs récents du secteur avec leur date UTC',async()=>{
    const {outdoorSensors}=await feed;
    const {currentStations}=await import(root+'live-quality.mjs');
    const station={location:{id:99,latitude:'46.13',longitude:'6.27',altitude:'480',indoor:0},
        timestamp:'2026-12-28 21:15:00',sensordatavalues:[{value_type:'temperature',value:'0.0'}]};
    const row=(id,data)=>({...station,location:{...station.location,id,...data}});
    const data=[station,row(2,{indoor:1}),row(3,{latitude:'46.9',longitude:'7.71'}),row(4,{longitude:'-74.21'}),
        {...row(5,{}),timestamp:'2026-12-28 19:45:00'},row(6,{indoor:null})];
    let calls=0;
    const current=currentStations(await outdoorSensors(area,async url=>{
        calls++;
        if(url.includes('filter/box'))throw Error('timeout');
        assert.ok(url.endsWith('/static/v2/data.json'));
        return Response.json(data);
    },()=>now),now);
    assert.equal(calls,2);
    assert.deepEqual(current.map(s=>[s.id,s.time,s.values.temp,s.tempUse]),[['sc-99',now-minute,0,'indicative']]);
    await assert.rejects(outdoorSensors(area,async()=>{calls++;return new Response(null,{status:429});},()=>now));
    assert.equal(calls,3);
});

test('Le flux NOAA compressé relaie un bulletin récent, sans doublon avec une station nationale',async()=>{
    const {airports}=await feed;
    const {currentStations}=await import(root+'live-quality.mjs');
    const csv=['raw_text,station_id,observation_time,latitude,longitude,temp_c,wind_dir_degrees,wind_speed_kt,wind_gust_kt,altim_in_hg,elevation_m',
        '"METAR LFLP, TEST",LFLP,2026-12-28T21:00:00Z,45.93,6.106,0,180,4,,30.16,455',
        'METAR LSGG,LSGG,2026-12-28T18:00:00Z,46.24,6.12,10,90,4,8,30.16,414',
        'METAR LFXA,LFXA,2026-12-28T21:00:00Z,45.9765,5.3293,6,VRB,2,,30.16,250',
        'METAR KGLX,KGLX,2026-12-28T21:00:00Z,29,-90,26,0,0,,30.16,10'].join('\r\n');
    const records=await airports(area,async url=>url.endsWith('csv.gz')?new Response(gzipSync(csv)):
        new Response(null,{status:502}),()=>now);
    assert.equal(records.length,2);
    assert.deepEqual(records[0].values,{temp:0,wind:7.4,dir:180,qnh:1021.3});
    const national={...records[1],id:'mf-01089001',values:{temp:6.4}};
    assert.deepEqual(currentStations([...records,national],now).map(s=>s.id),['metar-LFLP','mf-01089001']);
});

test('Seul le réseau en échec est recontacté après une minute, sans rajeunir ses observations',async()=>{
    const {collectFeeds,readFeeds}=await feed;
    let a=0,b=0,down=false;
    const feeds=[['A',async()=>{a++;return [{time:now}];}],['B',async()=>{b++;if(down)throw Error('offline');return [{time:now}];}]];
    let data=await collectFeeds(feeds,null,now);
    down=true;
    data=await collectFeeds(feeds,data,now+3*minute);
    assert.deepEqual(readFeeds(feeds,data,now+3*minute),{stations:[{time:now},{time:now}],missing:['B']});
    down=false;
    data=await collectFeeds(feeds,data,now+4*minute);
    assert.deepEqual([a,b],[2,3]);
    assert.deepEqual(readFeeds(feeds,data,now+4*minute).missing,[]);
    assert.equal(readFeeds(feeds,data,now+91*minute).stations.length,0);
});

test('Le point terrestre de Mouline reste local et la plateforme du Léman reste indicative après contrôle',async()=>{
    const {currentStations}=await import(root+'live-quality.mjs');
    const sites=['unil-1437','lexplore-459'].map(id=>({id,lat:46.5,lon:6.6,alt:400,time:now,values:{temp:5.2}}));
    assert.deepEqual(currentStations(sites,now).map(s=>s.tempUse),['local','indicative']);
});
