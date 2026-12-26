'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const area=require('../supabase/functions/meteo74-observations/territory.json');
const swiss=import('../supabase/functions/meteo74-observations/swiss.mjs');
const now=Date.UTC(2026,11,20,9,12);
// Same CSV layouts as SwissMetNet, with nonessential columns omitted.
const stations=[
    'station_abbr;station_name;station_height_masl;station_coordinates_wgs84_lat;station_coordinates_wgs84_lon',
    'GVE;Genève / Cointrin;411.0;46.247519;6.127742',
    'MAR;Les Marécottes;990.0;46.118903;7.016597',
    'DOL;La Dôle;1670.0;46.424794;6.099453',
    'BAD;Altitude absente;;46.247519;6.127742'
].join('\r\n');
const header='Station/Location;Date;tre200s0;ure200s0;prestas0;pp0qffs0;pp0qnhs0;dkl010z0;fu3010z0;fu3010z1;rre150z0;ta1tows0;tde200s0';
const line=(code,time='202612200900',temp='3.90')=>[code,time,temp,'93.7','949.1','998.2','997','258','2.50','6.80','3.10','13','-2'].join(';');

async function load(rows,{metadata=stations,clock=now,memo=(_,__,load)=>load(),requests=[]}={}){
    const fetcher=async url=>{
        requests.push(url);
        assert.equal(new URL(url).hostname,'data.geo.admin.ch');
        if(url.endsWith('/ogd-smn_meta_stations.csv'))return new Response(Buffer.from(metadata,'latin1'));
        assert.ok(url.endsWith('/VQHA80.csv'));
        return new Response([header,...rows].join('\n'));
    };
    const {swissStations}=await swiss;
    return swissStations(area,memo,{fetcher,now:()=>clock});
}

test('Les stations frontalières gardent coordonnées, altitude, distance au contour et heure UTC',async()=>{
    const rows=await load(['GVE','MAR','DOL','BAD','XXX'].map(code=>line(code)));
    assert.equal(rows.length,3);
    assert.equal(rows[2].id,'smn-DOL');
    assert.ok(rows[2].borderKm>15&&rows[2].borderKm<50);
    assert.deepEqual(rows[0],{id:'smn-GVE',name:'Genève / Cointrin',outside:true,borderKm:8.6,
        lat:46.247519,lon:6.127742,alt:411,source:'MétéoSuisse · SwissMetNet',time:Date.UTC(2026,11,20,9),
        values:{temp:3.9,humidity:93.7,dir:258,wind:2.5,gust:6.8,stationPressure:949.1,pressure:998.2,qnh:997}});
    assert.equal(rows[1].name,'Les Marécottes');
    assert.equal(rows[1].borderKm,8.7);
});
test('Le dernier relevé à deux mètres conserve zéro et ignore les températures absentes ou hors plage',async()=>{
    for(const missing of ['','-','80','-999']){
        const [gve,mar]=await load([line('GVE',undefined,'0.00'),line('GVE','202612200850','5'),line('MAR',undefined,missing)]);
        assert.equal(gve.values.temp,0);
        assert.equal(mar.values.temp,undefined);
        assert.equal(mar.values.humidity,93.7);
        assert.equal(mar.values.rain,undefined);
    }
});
test('Horodatages anciens, futurs ou incorrects exclus, heures d’été traitées en UTC',async()=>{
    await assert.rejects(load([line('GVE','202612200740'),line('MAR','202612200920'),line('GVE','')]),/récent/);
    const [gve]=await load([line('GVE','202606201120','19.0')],{clock:Date.UTC(2026,5,20,11,31)});
    assert.equal(gve.time,Date.UTC(2026,5,20,11,20));
});
test('Un fichier pour toutes les mesures et un répertoire mis en cache séparément',async()=>{
    const requests=[],cache=new Map();
    let clock=now;
    const memo=async(k,ms,f)=>{
        if(!cache.has(k)||cache.get(k).until<=clock)cache.set(k,{until:clock+ms,value:await f()});
        return cache.get(k).value;
    };
    for(const delta of [0,2,12]){
        clock=now+delta*60000;
        await load([line('GVE'),line('MAR')],{memo,requests,clock});
    }
    assert.equal(requests.filter(u=>u.includes('meta')).length,1);
    assert.equal(requests.filter(u=>u.includes('VQHA80')).length,2);
    await assert.rejects(load([line('GVE')],{metadata:'<html>Erreur</html>'}),/Colonnes/);
});
test('La pluie suisse exige six intervalles complets et synchronisés, même à minuit',async()=>{
 const {swissHour}=await swiss;
 const t=Date.UTC(2026,11,26,0,10);
 const hour=['26.12.2026 00:10','26.12.2026 00:00','25.12.2026 23:50','25.12.2026 23:40','25.12.2026 23:30','25.12.2026 23:20'];
 const csv=values=>['station_abbr;reference_timestamp;rre150z0',...values.map((v,i)=>'GVE;'+hour[i]+';'+v)].join('\n');
 assert.equal(swissHour(csv([0,0,0,0,0,0]),'GVE',t),0);
 assert.equal(swissHour(csv([0,1.1,0,.2,0,2]),'GVE',t),3.3);
 assert.equal(swissHour(csv([1,1,1,1,1]),'GVE',t),null);
 assert.equal(swissHour(csv([1,1,1,'',1,1]),'GVE',t),null);
 assert.equal(swissHour(csv([1,1,1,1,1,1]),'GVE',t+600000),null);
});
