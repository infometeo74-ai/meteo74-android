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
