const test=require('node:test');
const assert=require('node:assert/strict');
const root='../supabase/functions/meteo74-observations/';
const area=require(root+'territory.json'),feed=import(root+'openwindmap.mjs');
const now=Date.parse('2026-12-29T20:56:20Z'),minute=60000;
const site={idBalise:2184,station_type:'OPENWINDMAP',external_device_id:'184',en_maintenance:0,
    nom:'Mieussy Atterro',latitude:46.130947,longitude:6.526611,altitude:593};
const row=(id=184,time=now-minute)=>({id,meta:{name:'Atterrissage de Mieussy "La Ferme"'},
    location:{latitude:46.131212,longitude:6.526008,success:true},status:{state:'on'},
    measurements:{date:new Date(time).toISOString(),wind_speed_avg:1.25,wind_speed_max:3.75,wind_heading:22.5}});

test('Les balises transmettent uniquement le vent natif en km/h et degrés, avec la date de mesure',async()=>{
    const {windStations}=await feed;
    const sensor=row();
    sensor.measurements.temperature=14;
    sensor.measurements.pressure=891;
    sensor.status.date=new Date(now).toISOString();
    const calm=row(2041);
    calm.measurements.wind_speed_avg=calm.measurements.wind_speed_max=0;
    const [a,b]=windStations({data:[sensor,calm]},[site],area,now);
    assert.deepEqual(a,{id:'owm-184',name:sensor.meta.name,town:'Mieussy',lat:46.131212,lon:6.526008,alt:593,time:now-minute,
        source:'OpenWindMap',values:{wind:1.25,gust:3.75,dir:22.5}});
    assert.deepEqual(b.values,{wind:0,gust:0});
    assert.equal(b.alt,null);
    const missing=row();
    missing.measurements.wind_speed_max=null;missing.measurements.wind_heading=null;
    assert.deepEqual(windStations({data:[missing]},[site],area,now)[0].values,{wind:1.25});
});

test('Seul le dernier relevé valide de chaque balise active du 74 est retenu',async()=>{
    const {windStations}=await feed;
    const active=row(184,now-2*minute),latest=row(184,now-minute);
    active.measurements.wind_speed_avg=3;
    const invalid=[null,{},row(0),row('184'),row(1,now+minute+1),row(2,now-90*minute),
        {...row(3),location:{latitude:46.2,longitude:6.14,success:true}},
        {...row(4),location:{latitude:null,longitude:6.526008,success:true}},
        {...row(5),status:{state:'off'}},{...row(6),status:{state:null}},
        {...row(7),measurements:{...row().measurements,date:'2026-12-29T20:50:00'}},
        ...[null,-1,351,'8',Infinity,NaN].map((v,i)=>({...row(8+i),measurements:{...row().measurements,wind_speed_avg:v}}))];
    for(const rows of [[latest,active],[active,latest]]){
        const valid=windStations({data:invalid.concat(rows)},[site],area,now);
        assert.deepEqual(valid.map(r=>[r.id,r.time,r.values.wind]),[['owm-184',now-minute,1.25]]);
    }
    const bad=row();
    bad.measurements.wind_speed_max=.5;bad.measurements.wind_heading=361;
    assert.deepEqual(windStations({data:[bad]},[site],area,now)[0].values,{wind:1.25});
    const maintenance={...site,en_maintenance:1};
    for(const sites of [[maintenance,site],[site,maintenance]])
        assert.deepEqual(windStations({data:[latest]},sites,area,now),[]);
});

test('Un échec GPS exige un point fixe FFVL du même appareil à moins de 100 mètres',async()=>{
    const {windStations}=await feed;
    const sensor=row(326);
    sensor.meta.name='Pioupiou 326';
    sensor.location={latitude:45.751142,longitude:6.32155,success:false};
    const fixed={...site,external_device_id:'326',latitude:45.751443,longitude:6.321783,altitude:512,nom:'Marlens'};
    const read=sites=>windStations({data:[sensor]},sites,area,now);
    assert.deepEqual(read([]),[]);
    assert.deepEqual(read([site]),[]);
    assert.deepEqual(read([{...fixed,station_type:'ADISON'}]),[]);
    assert.deepEqual(read([{...fixed,latitude:45.755}]),[]);
    const [s]=read([fixed]);
    assert.deepEqual([s.name,s.lat,s.lon,s.alt,s.positionSource],['Marlens',45.751443,6.321783,512,'FFVL']);
    assert.equal(s.town,'Val de Chaise');
    sensor.location.longitude=null;
    assert.deepEqual(read([fixed]),[]);
});

test('La commune est distincte du nom et ne suit pas une balise déplacée de 100 mètres',async()=>{
    const {windStations}=await feed;
    const sensor=row(2041);
    sensor.meta.name='Pointe des Brasses';
    const read=(id,meters)=>{
        const latitude=46.16719,longitude=6.44470+meters*180/(Math.PI*6371000*Math.cos(latitude*Math.PI/180));
        const located={...sensor,id,location:{latitude,longitude,success:true}};
        return windStations({data:[located]},[],area,now)[0];
    };
    const s=read(2041,99.9);
    assert.equal(s.name,'Pointe des Brasses');
    assert.equal(s.town,'Viuz-en-Sallaz');
    assert.equal('town' in read(2041,100.1),false);
    assert.equal('town' in read(123456,0),false);
    const border=row(817);
    border.meta.name='Refuge du col de Balme';
    border.location={latitude:46.02669,longitude:6.97005,success:true};
    const [balme]=windStations({data:[border]},[],area,now);
    assert.equal(balme.name,border.meta.name);
    assert.equal('town' in balme,false);
});

test('Une altitude contradictoire ou distante est omise sans modifier le vent',async()=>{
    const {windStations}=await feed;
    const sensor=row(2041);
    sensor.meta.name='Pointe des Brasses 1503m';
    sensor.location={latitude:46.167192,longitude:6.4447,success:true};
    const fixed={...site,external_device_id:'2041',latitude:46.167192,longitude:6.4447,altitude:1413};
    const read=site=>windStations({data:[sensor]},[site],area,now)[0];
    assert.equal(read(fixed).name,'Pointe des Brasses');
    assert.equal(read(fixed).alt,null);
    assert.equal(read({...fixed,altitude:1503,longitude:6.42}).alt,null);
    assert.equal(read({...fixed,altitude:1503}).alt,1503);
    sensor.meta.name='<script>test</script>';
    assert.equal(read(fixed).name,fixed.nom);
});

test('Une seule requête groupée sans données du téléphone, erreur HTTP contrôlée',async()=>{
    const {openWindMap}=await feed;
    let queries=0;
    const stations=await openWindMap(area,[site],async(url,options)=>{
        ++queries;
        assert.equal(url,'https://api.openwindmap.org/v1/live/all');
        assert.equal(options.redirect,'error');
        assert.deepEqual(options.headers,{Accept:'application/json'});
        return Response.json({data:[row(),row(200)]});
    },()=>now);
    assert.equal(queries,1);assert.equal(stations.length,2);
    await assert.rejects(openWindMap(area,[site],async()=>new Response(null,{status:429})),{status:429});
    await assert.rejects(openWindMap(area,[site],async()=>Response.json({error:'bad'})),/indisponible/);
});

test('Le lot partagé isole les réponses, les pannes et les délais de reprise propres au vent',async()=>{
    const {openWindMap}=await feed;
    const {collectFeeds,readFeeds}=await import(root+'quick-feeds.mjs');
    let queries=0,status=200,at=now;
    const response=async()=>{
        queries++;
        return status===200?Response.json({data:[row()]}):new Response(null,{status});
    };
    const live=[['FFVL',async()=>[{id:'ff-32',time:at,values:{temp:0}}]]];
    const wind=[['OpenWindMap',()=>openWindMap(area,Promise.resolve([site]),response,()=>at)]];
    const all=[...live,...wind];
    let snapshot;
    async function check(minutes){
        at=now+minutes*minute;
        snapshot=await collectFeeds(all,snapshot,at);
        const main=readFeeds(live,snapshot,at);
        assert.deepEqual(main.stations.map(s=>s.id),['ff-32']);
        assert.deepEqual(main.missing,[]);
        return readFeeds(wind,snapshot,at);
    }
    const first=await check(0);
    assert.deepEqual(first.stations.map(s=>s.id),['owm-184']);
    assert.deepEqual(first.missing,[]);
    status=503;
    await check(1);await check(2);
    assert.equal(queries,1);
    const failed=await check(3);
    assert.deepEqual(failed.stations,first.stations);
    assert.deepEqual(failed.missing,['OpenWindMap']);
    await check(4);
    assert.equal(queries,2);
    status=429;
    await check(5);await check(14);
    assert.equal(queries,3);
    await check(15);
    assert.equal(queries,4);
    assert.deepEqual((await check(90)).stations,[]);
});
