'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {normalizeSearch}=require('../app/src/main/assets/web/core.js');
const {distance,observations,directory,filter,localFirst}=require('../app/src/main/assets/web/stations-panel.js');
const romma=require('../app/src/main/assets/web/romma-links.js');
const infoclimat=require('../app/src/main/assets/web/infoclimat-links.js');
const point={name:'Reignier-Ésery',latitude:46.1333,longitude:6.2667};
const now=Date.parse('2026-12-20T08:18:00Z');
const sample={id:'a',name:'Ésery',source:'Météo-France · LiveStation',lat:46.1333,lon:6.2667,alt:497,time:now,values:{temp:0}};
const abroad={...sample,id:'b',name:'Aéroport',source:'MétéoSuisse',outside:true,lon:6.12,lat:46.24,values:{temp:-1.8}};
function find(rows,query,network=''){return filter(rows,query,network,normalizeSearch);}
test('Le répertoire présente de vraies mesures récentes, y compris au point de congélation',()=>{
    const others=[{tempUse:'excluded'},{time:now-91*60000},{time:now+60001},{lat:null},{time:NaN},{values:{temp:null}},{values:{temp:99}},{values:{wind:3}}];
    const rows=observations({stations:[sample,...others.map((row,id)=>({...sample,id:'bad-'+id,...row}))]},point,now);
    assert.deepEqual(rows.map(row=>row.s.values.temp),[0]);
    assert.deepEqual(observations(null,point,now),[]);
    assert.deepEqual(observations({stations:[sample]},null,now+91*60000),[]);
});
test('Un capteur n’apparaît qu’une fois et son dernier relevé peut l’exclure',()=>{
    const old={...sample,time:now-20*60000,values:{temp:2.5}};
    assert.deepEqual(observations({stations:[sample,old]},point,now).map(row=>row.s),[sample]);
    assert.deepEqual(observations({stations:[old,{...sample,tempUse:'excluded'}]},point,now),[]);
});
test('Les observations se trient par proximité, sans sélectionner automatiquement un capteur étranger',()=>{
    const rows=observations({stations:[abroad,sample]},point,now);
    assert.deepEqual(rows.map(r=>r.name),['Ésery','Aéroport']);
    assert.equal(rows[0].km,0);
    assert.equal(rows[1].s.outside,true);
    assert.deepEqual(find(rows,'','@74').map(r=>r.name),['Ésery']);
    assert.ok(rows[1].km>16&&rows[1].km<17);
    assert.equal(distance({},abroad),null);
    assert.equal(observations({stations:[abroad,sample]},null,now)[0].name,'Aéroport');
});
test('La recherche accepte accents, mots séparés, nom de la source et filtre du réseau',()=>{
    const rows=observations({stations:[sample,abroad]},point,now);
    assert.equal(find(rows,'esery liveStation','Météo-France').length,1);
    assert.equal(find(rows,'esery','MétéoSuisse').length,0);
    assert.equal(find(rows,'aero')[0].name,'Aéroport');
});
test('Les répertoires externes sont des liens distincts, sans température recopiée',()=>{
    const rows=directory(romma,infoclimat);
    assert.equal(find(rows,'','ROMMA').length,39);
    assert.equal(find(rows,'','Infoclimat').length,25);
    assert.equal(new Set(rows.map(r=>r.url)).size,rows.length);
    assert.ok(rows.every(r=>!r.s&&!r.values));
    assert.deepEqual(directory([{name:'Non autorisé',url:'https://example.org/'}],[]),[]);
    assert.deepEqual(directory([{name:'Sans HTTPS',url:'http://www.romma.fr/'}],[]),[]);
    assert.equal(localFirst(rows,point,normalizeSearch)[0].name,point.name);
    assert.match(find(rows,'reignier')[0].url,/STATIC0283/);
});
test('Vent, rafales et direction restent distincts des thermomètres et acceptent le calme',()=>{
    const {windText}=require('../app/src/main/assets/web/stations-panel.js');
    const station={...sample,id:'owm-2136',name:'Windbird 2136',town:'Samoëns',source:'OpenWindMap',values:{wind:0,gust:3.25,dir:0}};
    const withWind={...abroad,values:{wind:4,dir:360,temp:1}};
    const invalid=[null,-1,Infinity,undefined,NaN,399].map((wind,i)=>({...sample,id:'bad'+i,values:{wind}}));
    const data={stations:[sample,station,station,withWind,...invalid]};
    const rows=observations(data,point,now,true);
    assert.deepEqual(rows.map(x=>x.s.id),['owm-2136','b']);
    assert.equal(find(rows,'samoens','OpenWindMap')[0].name,'Windbird 2136');
    assert.deepEqual(observations(data,point,now).map(x=>x.s.id),['a','b']);
    assert.deepEqual(observations(data,point,now+90*60000,true),[]);
    assert.deepEqual(windText(station.values),{mean:'0 km/h',peak:'Max. 3,25 km/h',from:''});
    assert.equal(windText(withWind.values).from,'N');
    assert.deepEqual(windText({wind:9,dir:270,gust:6}),{mean:'9 km/h',peak:'',from:'O'});
    assert.equal(windText({wind:10,dir:null}).from,'');
});
test('Les stations personnelles restent des liens vérifiés et le Praz est signalé comme archive',()=>{
    const rows=directory(romma,infoclimat,true);
    const personal=find(rows,'','Weather Underground');
    assert.ok(personal.length===20&&personal.every(r=>/^https:\/\/www\.wunderground\.com\/dashboard\/pws\/I[A-Z0-9]+$/.test(r.url)));
    assert.match(find(rows,'Mieussy','Weather Underground')[0].url,/IMIEUS13$/);
    assert.ok(find(rows,'Megeve','Weather Underground').length);
    assert.equal(find(rows,'Bonneville','Météo Bonneville').length,1);
    assert.match(find(rows,'praz de lys','Infoclimat')[0].name,/Archives/);
    assert.equal(find(rows,'Roselette','Holfuy')[0].url,'https://holfuy.com/fr/weather/1325');
    assert.equal(rows.length,86);
    assert.equal(new Set(rows.map(({url})=>url)).size,rows.length);
});
test('Les températures différées ne deviennent jamais des mesures actuelles',()=>{
    const {delayedRows}=require('../app/src/main/assets/web/stations-panel.js');
    const day=86400000;
    const readings=[{time:now-8*day,temp:1,quality:1},{time:now-day,temp:0,quality:9},
        {time:now+1,temp:5,quality:1},{time:now-1000,temp:-10,quality:2}];
    const station={...sample,time:now-day,readings};
    const data={mode:'deferred',stations:[station]};
    assert.deepEqual(observations(data,point,now),[]);
    assert.deepEqual(delayedRows(data,point,now)[0].series,[readings[1]]);
    assert.deepEqual(delayedRows(data,point,now+9*day),[]);
    assert.deepEqual(delayedRows({...data,mode:'live'},point,now),[]);
});
