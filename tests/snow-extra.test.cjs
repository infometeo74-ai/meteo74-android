'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const area=require('../supabase/functions/meteo74-observations/territory.json');
const swiss=import('../supabase/functions/meteo74-observations/swiss.mjs');
const time=Date.UTC(2026,11,28,14,10);
const stamp=['14:10','14:00','13:50','13:40','13:30','13:20'];
const csv=(values,code='DOL')=>['station_abbr;reference_timestamp;rre150z0;htoauts0',
    ...values.map((v,i)=>[code,'28.12.2026 '+stamp[i],.1,v].join(';'))].join('\n');

test('Neige au sol automatique suisse, quatre mesures consécutives sans saut ni signal ambigu',async()=>{
    const {swissDepth}=await swiss;
    const valid=csv([48,47,47,46]);
    assert.equal(swissDepth(valid,'DOL',time),48);
    assert.equal(swissDepth(csv([0,0,0,0]),'DOL',time),0);
    for(const values of [[0,2,2,2],[48,50,45,46],[48,48,48],[-1,-1,-1,-1],[1,1,1,1],
        [4,4,'',4],[3.5,3.5,3,3],[1001,1001,1001,1001]]){
        assert.equal(swissDepth(csv(values),'DOL',time),null);
    }
    assert.equal(swissDepth(valid+'\nDOL;28.12.2026 14:10;0;46','DOL',time),null);
    assert.equal(swissDepth(valid,'GVE',time),null);
    assert.equal(swissDepth(valid,'DOL',time+600000),null);
    assert.equal(swissDepth(valid.replace('htoauts0','hns000d0'),'DOL',time),null);
});

test('Le même fichier alimente la pluie et les indications neige, sans mélanger les deux flux',async()=>{
    const {swissStations}=await swiss;
    const catalog='station_abbr;station_name;station_height_masl;station_coordinates_wgs84_lat;station_coordinates_wgs84_lon\nDOL;La Dôle;1670;46.424794;6.099453';
    const current='Station/Location;Date;tre200s0\nDOL;202612281410;-1.2';
    const files=[catalog,current,csv([48,48,48,48,47,47])],snow=[];
    const sites=await swissStations(area,(_,__,load)=>load(),{
        now:()=>time+600000,hourlyRain:true,snow,fetcher:async()=>new Response(files.shift())});
    assert.equal(files.length,0);
    assert.deepEqual(sites[0].values,{temp:-1.2,rain:.6});
    assert.equal(snow.length,1);
    assert.deepEqual(snow[0].values,{snow:48});
    assert.equal(snow[0].time,time);
    assert.equal(snow[0].alt,1670);
    assert.equal(snow[0].indicative,true);
    assert.match(snow[0].source,/MétéoSuisse/);
});

test('Un capteur automatique ne remplace jamais un relevé manuel au même site et à la même altitude',async()=>{
    const {supplementSnow}=await swiss;
    const site={id:'smn-DOL',alt:1670,lat:46.424794,lon:6.099453,time,indicative:true,values:{snow:48}};
    const manual={...site,id:'manual',indicative:false,time:time-8*3600000,values:{snow:49}};
    assert.deepEqual(supplementSnow([manual],[site],time),[manual]);
    assert.deepEqual(supplementSnow([], [site,site],time),[site]);
    const other={...manual,alt:1570};
    assert.deepEqual(supplementSnow([other],[site],time),[other,site]);
    for(const t of [time-1,time+45*60000])assert.deepEqual(supplementSnow([],[site],t),[]);
    assert.deepEqual(supplementSnow([],[{...site,alt:null},{...site,time:NaN}],time),[]);
});

test('Stations du Jura, hauteur totale horaire en cm dans la limite de 50 km, zéros inclus',async()=>{
    const {nearbySnow}=await import('../supabase/functions/meteo74-observations/normalize.mjs');
    const station={NUM_POSTE:39413001,NOM_USUEL:'LA PESSE',ALTI:1133,LAT:46.302833,LON:5.843,AAAAMMJJHH:2026122804,NEIGETOT:9,QNEIGETOT:9};
    const [row]=nearbySnow([station],area,'39');
    assert.equal(row.values.snow,9);
    assert.equal(row.time,Date.UTC(2026,11,28,4));
    assert.equal(row.alt,1133);
    assert.equal(nearbySnow([{...station,NEIGETOT:0}],area,'39')[0].values.snow,0);
    for(const bad of [{LAT:47.043833,LON:5.427333},{QNEIGETOT:2},{ALTI:null},{NEIGETOT:null},{NUM_POSTE:73000001}])
        assert.deepEqual(nearbySnow([{...station,...bad}],area,'39'),[]);
});
