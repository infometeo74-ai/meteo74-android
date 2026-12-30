const test=require('node:test');
const assert=require('node:assert/strict');
const api=import('../supabase/functions/meteo74-observations/live-quality.mjs');
const now=Date.parse('2026-12-20T09:12:53Z');
const site=(id,temp,minutes=1,alt=446)=>({id,time:now-minutes*60000,values:{temp,humidity:65},lon:6.25,lat:46.13,alt});

test('Les températures aberrantes des capteurs de proximité ne polluent pas la carte, le vent et l’humidité sont conservés',async()=>{
    const {currentStations}=await api;
    const rows=currentStations([site('mf-1',2.7,24),site('mf-2',1.1,18),site('sc-3',16.2,2),site('ff-4',1),site('sc-5',3)],now);
    assert.deepEqual(rows.map(s=>s.tempUse),['reference','reference','excluded','local','indicative']);
    assert.deepEqual(rows[2].values,{humidity:65});
});
test('Une inversion ne rend pas les stations invalides, les sommets et les relevés trop anciens ne servent pas à exclure',async()=>{
    const {currentStations}=await api;
    for(const different of [site('mf-2',-5,0,1100),site('mf-3',-5,45),site('mf-4',-5,75)]){
        const stations=currentStations([site('crea-1',-3),different,site('sc-5',8),site('mf-6',23)],now);
        assert.equal(stations[2].tempUse,'indicative');
        assert.equal(stations[3].values.temp,23);
    }
});
test('Les stations du cache gardent leur heure, une observation plus ancienne ne remplace jamais un zéro',async()=>{
    const {mergeSites,currentStations}=await api;
    const before=[site('mf-1',0,8),site('smn-GVE',1,27),site('ff-2',4,91)];
    const rows=mergeSites(before,[site('mf-1',8,20),site('ff-3',0,-2)],now);
    assert.equal(rows.length,2);
    assert.equal(rows[0].values.temp,0);
    assert.equal(rows[1].time,before[1].time);
    assert.equal(currentStations([...rows,...rows],now).length,2);
});
test('Nivôse conserve le bulletin complet à heure égale et refuse les rapprochements ambigus',async()=>{
    const {mergeSites}=await api;
    const cached={...site('mf-74056421',-.9,52,2758),source:'Météo-France · Nivôse via Météo NPDC',values:{temp:-.9}};
    const full={...cached,values:{temp:-.9,wind:0,humidity:39}};
    assert.equal(mergeSites([full],[cached],now)[0],full);
    assert.equal(mergeSites([cached],[full],now)[0],full);
    for(const delta of [{source:'Météo-France · LiveStation'},{lat:45},{alt:2700},{time:cached.time-60000},
        {values:{temp:-.8,wind:3}},{values:{temp:-.9,wind:null}}]){
        assert.equal(mergeSites([{...full,...delta}],[cached],now)[0],cached);
    }
    const other={...cached,values:{temp:-.9,humidity:48}};
    assert.equal(mergeSites([full],[other],now)[0],other);
});
test('La correction compare le modèle à la même altitude et à la minute de la mesure',async()=>{
    const {stationForecasts,attachModel}=await import('../supabase/functions/meteo74-observations/station-model.mjs');
    const start=Math.floor(now/3600000)*3600-3600;
    const series={temperature_2m:Array.from({length:13},(_,i)=>i-4),time:Array.from({length:13},(_,i)=>start+i*900)};
    const row={latitude:46.13,longitude:6.25,elevation:446,minutely_15_units:{temperature_2m:'°C'},minutely_15:series};
    let calls=0;
    const fetcher=async url=>{
        calls++;
        assert.equal(new URL(url).searchParams.get('elevation'),'446');
        return Response.json(row);
    };
    const points=[{Id_station:1,Latitude:46.13,Longitude:6.25,Altitude:446}];
    const forecast=await stationForecasts(points,null,now,fetcher);
    await stationForecasts(points,forecast,now+3600000,fetcher);
    assert.equal(calls,1);
    const s={...site('mf-1',0),time:1000*(start+3600+6*60)};
    assert.equal(attachModel(s,forecast).modelTemp,.4);
    assert.equal(attachModel(s,forecast).values.temp,0);
    assert.equal(attachModel({...s,time:1000*(start-1),modelTemp:8},forecast).modelTemp,undefined);
    assert.equal(attachModel({...s,time:1000*(start+3600)},forecast).modelTemp,0);
    row.elevation=595;
    const shifted=await stationForecasts(points,null,now,fetcher);
    assert.equal(attachModel(s,shifted).modelTemp,undefined);
});

const peers=[
    {...site('mf-A',9.9,5,1830),lon:6.37},
    {...site('mf-B',7.2,7,1600),lon:6.08},
    {...site('slf-C',6.4,8,2070),lon:6.57}
];
test('Pic chaud isolé en altitude : mesure consultable sans influence sur la carte',async()=>{
    const {currentStations}=await api;
    const field=require('../app/src/main/assets/web/observations-field.js');
    for(const id of ['crea-X','ff-X']){
        const sensor=site(id,19.6,id==='crea-X'?53:3,1850);
        const [checked]=currentStations([sensor,...peers],now);
        assert.equal(checked.tempUse,'indicative');
        assert.deepEqual(checked.values,sensor.values);
        assert.equal(field.temperatureSite(checked,now),null);
        const [updated]=currentStations([sensor,...peers,site(id,8,0,1850)],now);
        assert.ok(field.temperatureSite(updated,now));
    }
});
test('Confirmation locale, inversion, altitude, distance, doublons et fraîcheur des témoins',async()=>{
    const {currentStations}=await api;
    const sensor=site('crea-X',19.6,3,1850);
    for(const group of [
        [...peers,{...site('smn-D',18,8,1900),lon:6.3}],
        peers.slice(0,2),
        peers.map(s=>({...s,alt:950})),
        peers.map(s=>({...s,lon:s.lon+0.5})),
        peers.map(s=>({...s,time:now-65*60000})),
        [...peers.slice(0,2),{...peers[0],id:'metar-D'}]
    ])assert.equal(currentStations([sensor,...group],now)[0].tempUse,'reference');
    for(const s of [site('crea-X',-4,2,1850),site('mf-X',19.6,2,1850),site('crea-X',11,2,1850)])
        assert.equal(currentStations([s,...peers],now)[0].tempUse,'reference');
});
