const test=require('node:test');
const assert=require('node:assert/strict');
const area=require('../supabase/functions/meteo74-observations/territory.json');
const api=import('../supabase/functions/meteo74-observations/paquet.mjs');
const step=360000,anchor=Date.UTC(2026,11,30,0,18),now=anchor+10*60000;
const site={Id_station:74087001,Nom_usuel:'CONTAMINE-SUR-ARVE',Latitude:46.128667,Longitude:6.34,Altitude:452};
const id=String(site.Id_station);
const stamp=t=>new Date(t).toISOString().replace('.000Z','Z');
const features=(station=id)=>Array.from({length:10},(_,i)=>({
    type:'Feature',geometry:{type:'Point',coordinates:[site.Longitude,site.Latitude]},
    properties:{geo_id_insee:station,validity_time:stamp(anchor-i*step),reference_time:stamp(anchor+60000),
        rr_per:i===3?1.5:0,t:277.15,ff:2,dd:30,raf10:4,pres:96000,pmer:101320,u:90}
}));
function args(station=id){
    const report={location:{inseeId:station},timestamps:{validityTime:stamp(anchor)},rain:{unit:'mm',amount6Min:0}};
    const row={id:'mf-'+station,time:anchor,values:{temp:3.7},source:'Météo-France · LiveStation'};
    return {key:'synthetic',now,area,sites:[{...site,Id_station:Number(station)}],
        stations:[row],gauges:[{id:station,station:row,report}],readings:{}};
}
const run=async(o,fetcher)=>(await api).recoverPaquet({...o,fetcher});

test('Paquet Météo-France ne fait aucun appel sans clé, sans trou, hors du 74 ou après expiration du délai',async()=>{
    let calls=0;
    for(const override of [{key:null},{key:'  '},{gauges:[]},{signal:AbortSignal.abort()},
        {sites:[{...site,outside:true}]},{sites:[{...site,Id_station:73087001}]}]){
        assert.deepEqual(await run({...args(),...override},()=>{calls++;}),{added:0,repaired:0});
    }
    assert.equal(calls,0);
});
test('Une heure à cheval sur minuit exige dix horaires de mesure, même si les heures de publication se répètent',async()=>{
    const o=args();
    const calls=[];
    const out=await run(o,async(url,init)=>{calls.push({url,init});return Response.json(features());});
    assert.deepEqual(out,{added:0,repaired:1});
    assert.equal(calls.length,1);
    const [{url,init}]=calls;
    assert.equal(url,'https://public-api.meteofrance.fr/public/DPPaquetObs/v2/paquet/infrahoraire-6m?id_station=74087001&format=geojson');
    assert.equal(init.redirect,'error');
    assert.deepEqual(init.headers,{apikey:o.key});
    assert.deepEqual(o.stations[0].values,{temp:3.7,rain:1.5});
    assert.deepEqual(o.readings[id],features().reverse().map(f=>[Date.parse(f.properties.validity_time),f.properties.rr_per]));
    assert.match(o.stations[0].source,/^Météo-France .*Paquet/);
});
test('Une donnée absente, incompatible ou ambiguë laisse le cumul inconnu et ne modifie pas le cache',async()=>{
    for(const change of [
        rows=>rows.pop(),
        rows=>rows.push(rows[1]),
        rows=>rows[2].geometry.coordinates[0]+=.01,
        rows=>rows[1].properties.geo_id_insee='74087002',
        rows=>rows[2].properties.validity_time=stamp(anchor-60000),
        rows=>rows[4].properties.validity_time=stamp(anchor-4*step).slice(0,-1),
        rows=>rows[5].properties.rr_per=null,
        rows=>rows[2].properties.rr_per=-1,
        rows=>rows[1].properties.rr_per='0',
        rows=>rows[0].properties.rr_per=1,
        rows=>rows.forEach((f,i)=>{if(i)f.properties.rr_per=80;})
    ]){
        const o=args(),rows=features();
        o.readings[id]=[[anchor,0]];
        change(rows);
        assert.deepEqual(await run(o,async()=>Response.json(rows)),{added:0,repaired:0});
        assert.deepEqual(o.readings[id],[[anchor,0]]);
        assert.deepEqual(o.stations[0].values,{temp:3.7});
    }
});
test('Une station absente retrouve ses unités et la date réelle du bulletin complet',async()=>{
    const o={...args(),gauges:[],stations:[]};
    const rows=features().reverse();
    assert.deepEqual(await run(o,async()=>Response.json({type:'FeatureCollection',features:rows})),{added:1,repaired:0});
    const [s]=o.stations;
    assert.equal(s.id,'mf-'+id);
    assert.equal(s.time,anchor);
    assert.equal(s.alt,452);
    assert.match(s.source,/^Météo-France .*Paquet/);
    assert.deepEqual(s.values,{temp:4,wind:7.2,dir:30,gust:14.4,humidity:90,pressure:1013.2,stationPressure:960,rain:1.5});
});
test('Le secours écarte les thermomètres invalides ou périmés et ne transforme pas les champs nuls en zéro',async()=>{
    const o={...args(),gauges:[],stations:[]};
    for(const edit of [{t:null},{t:100},{t:'273.15'},{validity_time:stamp(anchor-16*step)},
        {validity_time:stamp(anchor+3*step)},{validity_time:'2026-02-30T00:18:00Z'}]){
        const [row]=features();
        Object.assign(row.properties,edit);
        await run(o,async()=>Response.json([row]));
    }
    assert.equal(o.stations.length,0);
    const [row]=features();
    Object.assign(row.properties,{t:273.15,ff:null,dd:null,u:null,pres:null,pmer:null,raf10:null,fxi10:5});
    await run(o,async()=>Response.json([row]));
    assert.deepEqual(o.stations[0].values,{temp:0,gust:18});
});
test('Une panne étendue utilise un seul paquet national à l’heure prévue et filtre le catalogue',async()=>{
    const o={...args(),stations:[],gauges:[],sites:Array.from({length:6},(_,i)=>({...site,Id_station:site.Id_station+i}))};
    o.readings['74087002']=features('74087002').slice(1).map(f=>[Date.parse(f.properties.validity_time),f.properties.rr_per]);
    const urls=[];
    const rows=[...features(),features('74087002')[0],features('74087003')[1],features('74087999')[0]];
    await run(o,async url=>{urls.push(url);return Response.json(rows);});
    assert.deepEqual(urls,['https://public-api.meteofrance.fr/public/DPPaquetObs/v2/paquet/stations/infrahoraire-6m?date=2026-12-30T00:18:00Z&format=geojson']);
    assert.deepEqual(o.stations.map(s=>s.id),['mf-74087001','mf-74087002']);
    assert.ok(o.stations.every(s=>s.time===anchor));
    assert.equal(o.stations[0].values.rain,undefined);
    assert.deepEqual(o.readings[id],[[anchor,0]]);
    assert.equal(o.stations[1].values.rain,1.5);
});
test('Huit requêtes par cycle au plus, arrêt sur quota ou accès refusé, erreurs sans secret',async()=>{
    const items=Array.from({length:20},(_,i)=>args(String(site.Id_station+i)));
    const o={...args(),key:'Bearer secret-test'};
    for(const k of ['sites','stations','gauges'])o[k]=items.flatMap(item=>item[k]);
    for(const status of [401,403,429,500,0]){
        const calls=[];
        const out=await run(o,async(url,opts)=>{
            calls.push([url,opts.headers]);
            if(!status)throw Error(o.key);
            return new Response(o.key,{status});
        });
        assert.deepEqual(out,{added:0,repaired:0});
        assert.equal(calls.length,status===500||!status?8:2);
        assert.ok(calls.every(([url,h])=>!url.includes('secret-test')&&h.Authorization===o.key));
    }
});
