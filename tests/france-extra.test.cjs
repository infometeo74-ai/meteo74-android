const test=require('node:test');
const assert=require('node:assert/strict');
const area=require('../supabase/functions/meteo74-observations/territory.json');
const lib=import('../supabase/functions/meteo74-observations/france-extra.mjs');
const now=Date.UTC(2026,11,20,9,13);
const cran={Id_station:74093001,Nom_usuel:'CRAN-GEVRIER',Longitude:6.107833,Latitude:45.910833,Altitude:426};
const col={Id_station:73132003,Nom_usuel:'COL-DES-SAISIES',Longitude:6.535333,Latitude:45.755,Altitude:1614};
const ugine={Id_station:73303005,Nom_usuel:'UGINE',Longitude:6.421,Latitude:45.759167,Altitude:539};
const cessy={Id_station:1071001,Nom_usuel:'CESSY',Longitude:6.080333,Latitude:46.310333,Altitude:507};
const far={Id_station:1014002,Nom_usuel:'ARBENT',Longitude:5.669,Latitude:46.278167,Altitude:534};
const report=(site,temp,minutes=7)=>({
    location:{inseeId:String(site.Id_station).padStart(8,'0'),lat:site.Latitude,lon:site.Longitude},
    timestamps:{validityTime:new Date(now-minutes*60000).toISOString(),referenceTime:new Date(now).toISOString()},
    temperature:{air:temp,unit:'°C',ground10cm:27},humidity:{unit:'%',relative:93},rain:{amount6Min:0,unit:'mm'}
});
test('Le 74 reste prioritaire, suivi de la Savoie et de l’Ain dans un rayon de 50 km, sans doublons',async()=>{
    const {frenchRegionalSites}=await lib;
    const stations=[far,col,cessy,ugine,{...cessy,Id_station:'01071001'},cran,cran,null,{...col,Id_station:73132004,Altitude:null}];
    const sites=frenchRegionalSites({stations},area);
    assert.deepEqual(sites.map(s=>String(s.Id_station)),['74093001','73303005','73132003','01071001','01014002']);
    assert.ok(sites.slice(1).every(s=>s.outside&&s.borderKm<=50));
    assert.equal(cessy.Id_station,1071001);
});
test('Seules les périodes d’activité dont la fermeture est confirmée sont écartées',async()=>{
    const {frenchRegionalSites}=await lib;
    const douvaine={Id_station:74105002,Nom_usuel:'DOUVAINE SA',Latitude:46.302333,Longitude:6.318333,Altitude:470,Date_ouverture:'2009-03-18'};
    const giez={Id_station:'74135001',Nom_usuel:'GIEZ',Latitude:45.762667,Longitude:6.255333,Altitude:478,Date_ouverture:'2008-06-01'};
    const pleney={Id_station:74191003,Nom_usuel:'LE PLENEY',Latitude:46.168333,Longitude:6.692833,Altitude:1515,Date_ouverture:'1995-10-01'};
    const registry={stations:[douvaine,giez,pleney]};
    assert.deepEqual(frenchRegionalSites(registry,area,Date.UTC(2026,9,8)),registry.stations);
    assert.deepEqual(frenchRegionalSites(registry,area,Date.UTC(2026,11,7)),[douvaine,giez]);
    assert.deepEqual(frenchRegionalSites(registry,area,now),[]);
    const unknown=[{...douvaine,Date_ouverture:'2026-12-10'},{...giez,Date_ouverture:null},{...pleney,Date_ouverture:'?'}];
    assert.deepEqual(frenchRegionalSites({stations:[...registry.stations,...unknown]},area,now),unknown);
});
test('Les réseaux horaires restent disponibles pour la température et la neige, sans requête six minutes',async()=>{
    const {frenchRegionalSites}=await lib;
    const {meteoFrance,nearbySnow}=await import('../supabase/functions/meteo74-observations/normalize.mjs');
    const aig={Id_station:74056405,Nom_usuel:'AIGUILLES ROUGES-NIVOSE',Latitude:45.986333,Longitude:6.896833,Altitude:2365,Date_ouverture:'1983-01-25',Pack:'ETENDU'};
    const allant={Id_station:73139401,Nom_usuel:'ALLANT-NIVOSE',Latitude:45.663833,Longitude:6.211833,Altitude:1684,Date_ouverture:'2008-10-01',Pack:'ETENDU'};
    const thonon={Id_station:74281001,Nom_usuel:'THONON-INRAE',Latitude:46.366667,Longitude:6.455,Altitude:376,Date_ouverture:'1935-09-01',Pack:'ETENDU'};
    assert.deepEqual(frenchRegionalSites({stations:[aig,allant,thonon]},area,now),[]);
    const row=s=>({NUM_POSTE:s.Id_station,NOM_USUEL:s.Nom_usuel,LAT:s.Latitude,LON:s.Longitude,ALTI:s.Altitude,AAAAMMJJHH:2026122009});
    const hourly=meteoFrance([{...row(aig),T:-2,NEIGETOT:32},{...row(thonon),T:4,RR1:0}],area);
    assert.deepEqual(hourly.map(r=>r.values),[{temp:-2,snow:32},{temp:4,rain:0}]);
    assert.equal(nearbySnow([{...row(allant),NEIGETOT:17}],area,'73')[0].values.snow,17);
    for(const changed of [{Pack:'RADOME'},{Date_ouverture:'2026-12-01'},{Nom_usuel:'AUTRE POSTE'},{Id_station:74056406}]){
        const stations=[{...aig,...changed}];
        assert.deepEqual(frenchRegionalSites({stations},area,now),stations);
    }
});
test('Une erreur du relais, le type ou le réseau seul ne justifient pas de retirer une station',async()=>{
    const {frenchRegionalSites}=await lib;
    const ev={Id_station:74116004,Nom_usuel:"COL D'EVIRES",Latitude:46.047167,Longitude:6.264,Altitude:789,Date_ouverture:'2020-01-17',Pack:'ETENDU'};
    const nova={Id_station:73191001,Nom_usuel:'NOVALAISE',Latitude:45.597333,Longitude:5.776833,Altitude:460,Date_ouverture:'1956-07-01',Pack:'ETENDU'};
    const ain={Id_station:1384003,Nom_usuel:'ST RAMBERT CG01',Latitude:45.950333,Longitude:5.461,Altitude:296,Date_ouverture:'2001-12-01',Pack:'ETENDU'};
    const sites=frenchRegionalSites({stations:[ev,nova,ain]},area,now);
    assert.deepEqual(sites.map(s=>String(s.Id_station)).sort(),['01384003','73191001','74116004']);
});
test('Le thermomètre extérieur utilise l’heure de validité, conserve le zéro et signale sa distance à la limite du département',async()=>{
    const {frenchRegionalLive}=await lib;
    const s=frenchRegionalLive(col,report(col,-1.1),area,now);
    assert.equal(s.id,'mf-73132003');
    assert.equal(s.time,now-7*60000);
    assert.deepEqual(s.values,{temp:-1.1,humidity:93});
    assert.ok(s.outside&&s.borderKm>=6&&s.borderKm<=6.5);
    assert.equal(frenchRegionalLive(cessy,report(cessy,0),area,now).values.temp,0);
    const local=frenchRegionalLive(cran,report(cran,1.6),area,now);
    assert.deepEqual(local.values,{temp:1.6,humidity:93});
    assert.ok(!local.outside);
});
test('Les observations incohérentes, absentes, non datées ou périmées ne sont pas retenues',async()=>{
    const {frenchRegionalLive}=await lib;
    const obs=report(col,1);
    for(const row of [null,report(col,null),report(col,61),report(col,2,91),report(col,2,-2),
        {...obs,temperature:{unit:'K',air:1}},report(cran,4),{...obs,timestamps:{referenceTime:new Date(now).toISOString()}},
        {...obs,location:{...obs.location,lat:45.9}},{...obs,location:{...obs.location,lon:null}}]){
        assert.equal(frenchRegionalLive(col,row,area,now),null);
    }
    assert.ok(frenchRegionalLive(far,report(far,1),area,now).borderKm>15);
    const beyond={...far,Latitude:46.92};
    assert.equal(frenchRegionalLive(beyond,report(beyond,1),area,now),null);
    assert.equal(frenchRegionalLive(cran,{...report(cran,2),location:{...report(cran,2).location,lon:6.8}},area,now),null);
});

// Météo-France via DWD, 28 Déc 2026 21 UTC, ISIN23 LFPW, bulletin 446.
// Only retain the first 592 bits per station through descriptor 012101.
// Independently decoded with ecCodes as 279.25 K / 279.55 K respectively.
const meythet='0ef526a2acaa2422aa101010101010101010101010100fd58e54067b478a37e9f0216610b34cc235f6b8fc5000006264008613f801000104300298068297f4dfdffffffff0096fff6d15';
const amberieu='0ef120a6a122a924a2aa9010101010101010101010100fd58e54067bde9235948a19640cbc4cc0084ef4fc5000007ffe008613fffffe01043fff9be282e7ec9feffffffff0096fff6d33';
const synopTime=Date.UTC(2026,11,28,21);
const file='Z__C_EDZW_20261228210000_bda01%2Csynop_bufr_999999_999999__MW_446.bin';
function message(...stations){
    const header=Buffer.from('4255465200065c04000016000055000000000006b4260007ea0c1c15000000001400000680c760163d143a04180d0c04180000062600','hex');
    // Simulate variable replication counts with non-byte-aligned gaps.
    const bits=stations.map(hex=>BigInt('0x'+hex).toString(2).padStart(592,'0')).join('00010110101');
    const body=Buffer.from((bits+'0000000').match(/.{8}/g).map(s=>parseInt(s,2)));
    header.writeUIntBE(58+body.length,4,3);
    header.writeUInt16BE(stations.length,34);
    header.writeUIntBE(4+body.length,50,3);
    return Buffer.concat([header,body,Buffer.from('7777')]);
}
async function decode(data,when=synopTime+15*60000){
    const {frenchSynop}=await lib;
    const urls=[];
    const stations=await frenchSynop(area,when,async url=>{
        urls.push(url);
        return new Response(url.endsWith('.bin')?data:
            '<a href="../'+file+'"><a href="'+file.replace('210000','200000')+'"><a href="'+file+'">');
    });
    assert.deepEqual(urls,['https://opendata.dwd.de/weather/weather_reports/synoptic/international/',
        'https://opendata.dwd.de/weather/weather_reports/synoptic/international/'+file]);
    return stations;
}
test('SYNOP · Ambérieu complète l’Ain sans doubler les relevés en direct d’Annecy',async()=>{
    const rows=await decode(message(meythet,amberieu),synopTime+65*60000);
    const ain=rows.find(s=>s.id==='mf-01089001'),annecy=rows.find(s=>s.id==='mf-74182001');
    assert.equal(rows.length,2);
    assert.deepEqual(ain.values,{temp:6.4});
    assert.equal(ain.alt,250);
    assert.equal(ain.time,synopTime);
    assert.ok(ain.outside&&ain.borderKm>37&&ain.borderKm<38);
    assert.match(ain.source,/SYNOP via DWD/);
    assert.deepEqual(annecy.values,{temp:6.1});
    assert.ok(!annecy.outside);
    const {mergeSites}=await import('../supabase/functions/meteo74-observations/live-quality.mjs');
    const direct={...annecy,values:{temp:6.1,humidity:92}};
    const unique=mergeSites([],[direct,...rows],synopTime+600000);
    assert.equal(unique.length,2);
    assert.equal(unique[0].values.humidity,92);
});
test('SYNOP · contrôle du poste, de l’heure, de la hauteur et des unités avant intégration',async()=>{
    for(const offset of [7,13,22,27,36,37,38,54,54+23,54+27,54+30,54+33,54+38,54+69,54+72]){
        const data=message(amberieu);
        data[offset]^=0x40;
        assert.deepEqual(await decode(data),[],String(offset));
    }
    assert.deepEqual(await decode(message(amberieu).subarray(0,-1)),[]);
    const zero=amberieu.slice(0,-4)+(27315).toString(16);
    assert.equal((await decode(message(zero)))[0].values.temp,0);
    assert.deepEqual(await decode(message(amberieu,zero)),[]);
    const {frenchSynop}=await lib;
    assert.deepEqual(await frenchSynop(area,synopTime,async()=>new Response('absent',{status:503})),[]);
});
