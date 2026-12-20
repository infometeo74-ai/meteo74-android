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
    assert.equal(find(rows,'','Infoclimat').length,21);
    assert.equal(new Set(rows.map(r=>r.url)).size,rows.length);
    assert.ok(rows.every(r=>!r.s&&!r.values));
    assert.deepEqual(directory([{name:'Non autorisé',url:'https://example.org/'}],[]),[]);
    assert.deepEqual(directory([{name:'Sans HTTPS',url:'http://www.romma.fr/'}],[]),[]);
    assert.equal(localFirst(rows,point,normalizeSearch)[0].name,point.name);
    assert.match(find(rows,'reignier')[0].url,/STATIC0283/);
});
