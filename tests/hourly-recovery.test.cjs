const test=require('node:test');
const assert=require('node:assert/strict');
const {recoverHourly,missingLocal,nivose}=require('../supabase/functions/meteo74-observations/nivose.mjs');
const {stationNotice}=require('../app/src/main/assets/web/stations-panel.js');
const {normalizeSearch}=require('../app/src/main/assets/web/core.js');
const minute=60000,base=Date.parse('2026-12-30T08:00:00+01:00');
const site={Id_station:74051002,Latitude:46.031833,Longitude:6.0435,Altitude:492,Nom_usuel:'Cercier'};
const live={id:'mf-74051002',time:base+24*minute,lat:site.Latitude,lon:site.Longitude,alt:492,name:'Cercier',source:'Météo-France · LiveStation',values:{temp:3.1}};
const about={identifier:'74051002',geo:{latitude:46.031833,longitude:6.043167,elevation:492}};
const rain='<td data-field="rr_per"><span data-per="6min">0.2 mm</span><span data-per="1h">0 mm</span></td>';
function html(which=about,dateModified='2026-12-30T08:24:00+01:00',cell=rain){
 return '<script type="application/ld+json">'+JSON.stringify({about:which,dateModified})+'</script>'+
  '<table id="table-main"><caption>Mesures pour le Mercredi 30 Décembre 2026</caption><tbody>'+
  '<tr data-freq="1h"><th scope="row">08:00</th><td data-field="t">-0.7 °C</td>'+
  '<td data-field="u">39 %</td><td data-field="ff">3 km/h ( km/h)</td>'+cell+'</tr></tbody></table>Données via Météo-France';
}
async function recover(data=html(),opts={}){
 const station=structuredClone(live),stations=[station];
 const result=await recoverHourly({sites:[site],stations,gauges:[{station}],now:base+35*minute,
  leased:true,fetcher:async url=>{
   assert.equal(url,'https://www.meteo-npdc.fr/observations-meteo/74051002');
   return new Response(data);
  },...opts});
 return {...result,station};
}
test('Le secours horaire isole la pluie à son heure réelle, zéro mesuré compris',async()=>{
 const result=await recover();
 assert.deepEqual(result.station,live);
 assert.deepEqual(result.rainReports.map(s=>[s.time,s.values]),[[base,{rain:0}]]);
 assert.deepEqual(result.reports[0].values,{temp:-.7,wind:3,humidity:39,rain:0});
 assert.deepEqual((await recover(html(),{now:base+42*minute})).rainReports,[]);
 const station={...live,time:base,values:{temp:-.7}};
 const same=await recover(html(),{stations:[station],gauges:[{station}]});
 assert.equal(same.rainReports.length,0);
 assert.equal(station.values.rain,0);
 assert.match(station.rainSource,/NPDC/);
});
test('Un capteur absent retrouve un relevé horaire daté, jamais une prévision',async()=>{
 const stations=[];
 await recover(html(),{stations,gauges:[]});
 assert.deepEqual(stations.map(s=>[s.id,s.time,s.values.temp]),[['mf-74051002',base,-.7]]);
 const noRain=await recover(html(about,undefined,rain.replace('data-per="1h"','data-per="24h"')));
 assert.equal(noRain.rainReports.length,0);
 assert.equal((await recover(html(about,undefined,rain+rain))).rainReports.length,0);
});
test('Une erreur de position, de date, de station ou une réponse tardive empêche le rapprochement',async()=>{
 for(const page of [html().replace('74051002','74051003'),html().replace('6.043167','6.143167'),
    html().replace('492','484'),html().replace('08:24:00','08:36:00'),html().replace('08:24:00','08:23:00'),
    html().replace('08:00</th>','09:00</th>'),html().replace('30 Décembre','29 Décembre')]){
    assert.deepEqual((await recover(page)).reports,[]);
 }
});
test('Réutilisation bornée des pluies déjà vérifiées et des mesures horaires partagées',async()=>{
 let calls=0;
 const fetcher=async()=>{calls++;return new Response(html());};
 const previous=await recover(html(),{fetcher});
 await recover(html(),{previous,fetcher});
 await recover(html(),{leased:false,fetcher});
 assert.equal(calls,1);
 const earlier={...live,values:{rain:1.6},time:base+18*minute};
 const result=await recover(html(),{priorStations:[earlier],fetcher});
 assert.equal(calls,1);
 assert.equal(result.rainReports[0].time,earlier.time);
 assert.deepEqual(result.rainReports[0].values,{rain:1.6});
 assert.equal((await recover(html(),{previous:result,now:base+39*minute,leased:false})).rainReports.length,0);
 assert.deepEqual((await recover(html(),{priorStations:[{...earlier,alt:500}],leased:false})).rainReports,[]);
});
test('La relève reste limitée à quatre sites locaux par cycle et respecte la pause',async()=>{
 let calls=0;
 const sites=Array.from({length:6},(_,i)=>({...site,Id_station:74051000+i})).concat(
   {...site,Id_station:74116004},{...site,Id_station:74050007,outside:true});
 const fetcher=async()=>{calls++;return new Response('',{status:503});};
 const previous=await recover(html(),{sites,stations:[],gauges:[],fetcher});
 assert.equal(calls,4);
 await recover(html(),{sites,stations:[],gauges:[],fetcher,previous});
 assert.equal(calls,6);
});
test('Nivôse reprend le vent et l’humidité de la ligne du thermomètre et écarte les unités douteuses',async()=>{
 const mountain={identifier:'74056421',geo:{latitude:45.909667,longitude:6.958833,elevation:2758}};
 const read=async s=>(await nivose(base,async()=>new Response(s)))[0].values;
 const content=html(mountain,'2026-12-30T08:00:00+01:00','');
 assert.deepEqual(await read(content),{temp:-.7,humidity:39,wind:3});
 assert.deepEqual(await read(content.replace('39 %','103 %').replace('3 km/h','3 m/s')),{temp:-.7});
});
test('Les alertes tiennent compte de la mesure choisie, du réseau et de la recherche',()=>{
 const snapshot={missing:['Météo-France · LiveStation','MétéoSuisse'],supplementalMissing:['LéXPLORE'],
   thermometerGaps:missingLocal([site,{...site,Id_station:74116004}],[live])};
 const notice=(network,query='',wind=false)=>stationNotice(snapshot,wind,network,query,normalizeSearch);
 assert.deepEqual(snapshot.thermometerGaps,['Aiguilles Rouges – Nivôse','Couvercle – Nivôse']);
 assert.doesNotMatch(notice('@74'),/Suisse|LéXPLORE|LiveStation/);
 assert.equal(notice('FFVL'),'');
 assert.equal(notice('@74','Cercier'),'');
 assert.match(notice('@74','couvercle'),/Couvercle/);
 assert.doesNotMatch(notice('@74','',true),/Couvercle/);
 snapshot.thermometerGaps=[];
 assert.equal(notice('@74'),'');
 assert.match(notice('MétéoSuisse'),/Suisse/);
 assert.equal(missingLocal(null,[]),null);
});
