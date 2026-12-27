'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../app/src/main/assets/web/core.js');
const catalog=require('../app/src/main/assets/web/snow-stations.js');
const photos=require('../app/src/main/assets/web/places-data.js');
const {search}=require('../app/src/main/assets/web/places-photo.js');
const {create}=require('../app/src/main/assets/web/resort-places.js');
const resorts=create({C,catalog,photos});
const {stationFor,placeFor,isCommune}=resorts;
const station=id=>catalog.stations.find(s=>s.id===id);
const town=name=>search(name)[0];

test('Les communes et leurs stations alpines partagent le même point météo depuis les deux recherches',()=>{
    const ids=[
        'abondance','chatel','la-chapelle-dabondance','les-gets','morzine','saint-jean-daulps',
        'bernex','thollon-les-memises','morillon','samoens','sixt-fer-a-cheval','la-clusaz',
        'le-grand-bornand','manigod','le-reposoir','mont-saxonnex','chamonix-mont-blanc',
        'les-houches','vallorcine','megeve','saint-gervais-les-bains','combloux','cordon',
        'les-contamines-montjoie','praz-sur-arly'
    ];
    const matches=catalog.stations.filter(isCommune);
    assert.deepEqual(matches.map(s=>s.id).sort(),ids.sort());
    const keys=new Set();
    for(const s of matches){
        const p=placeFor(s);
        assert.deepEqual(p,town(s.name),s.id);
        assert.equal(stationFor(p),s);
        assert.equal(stationFor({...p,name:s.name}),s);
        keys.add(C.placeKey(p));
    }
    assert.equal(keys.size,matches.length);
});

test('Un ancien favori ou un nom abrégé retrouve la commune malgré les écarts de coordonnées',()=>{
    for(const [id,name] of [
        ['megeve','MEGEVE'],['chamonix-mont-blanc','Chamonix'],['chamonix-mont-blanc','Chamonix Mt Blanc'],
        ['les-contamines-montjoie','Les Contamines'],['saint-gervais-les-bains','St Gervais'],
        ['saint-jean-daulps',"St Jean d'Aulps"],['la-chapelle-dabondance','La Chapelle dAbondance'],
        ['samoens','Samoens'],['la-clusaz',' La   Clusaz '],['praz-sur-arly','Praz sur Arly']
    ]){
        const s=station(id);
        const [latitude,longitude]=s.areas[0].points[0];
        const saved={name,latitude,longitude};
        assert.equal(stationFor(saved),s,name);
        assert.deepEqual(placeFor(stationFor(saved)),town(s.name));
        assert.deepEqual(saved,{name,latitude,longitude});
    }
});

test('Une photo ou un domaine partagé ne suffit pas à fusionner deux lieux',()=>{
    for(const s of catalog.stations.filter(s=>s.kind==='fond'||!s.report))assert.equal(placeFor(s),null);
    for(const id of ['praz-de-lyssommand','bellevaux-la-chevrerie','bellevaux-hirmentaz','villars-gryon','passy-plaine-joux'])
        assert.equal(placeFor(station(id)),null,id);
    for(const name of ['Bellevaux','Passy','Mégevette','Contamine-sur-Arve','Annecy','Reignier-Ésery'])
        assert.equal(stationFor(town(name)),null,name);
    const megeve=town('Megève');
    for(const p of [null,{}, {...megeve,country_code:'CH'}, {...megeve,country_code:'',country:'Suisse'},
        {...megeve,latitude:46.5}, {...megeve,name:'Megève Rochebrune'}, {...megeve,name:'Combloux'},
        {...megeve,longitude:NaN}])assert.equal(stationFor(p),null);
    assert.equal(placeFor(null),null);
    const unrelated={...station('megeve'),id:'autre',areas:[{points:[[43,4,0]]}]};
    assert.equal(create({C,catalog:{stations:[unrelated]},photos}).stationFor(megeve),null);
});

test('Hors des 279 communes, la station doit porter le même nom et être proche du lieu',()=>{
    for(const [id,name,latitude,longitude,country_code] of [
        ['tignes','Tignes',45.4694,6.9097,'FR'],['courchevel','Courchevel',45.4342,6.6372,'FR'],
        ['avoriaz','Avoriaz',46.1913,6.7744,'FR'],['flaine','Flaine',46.0035,6.6916,'FR'],
        ['champery','Champery',46.1754,6.869,'CH'],['verbier','VERBIER',46.1002,7.2265,'CH'],
        ['courmayeur','Courmayeur',45.7966,6.9689,'IT'],['la-thuile','La Thuile',45.7137,6.951,'IT']
    ]){
        const s=station(id),reference=placeFor(s);
        assert.equal(isCommune(s),false,id);
        assert.equal(reference.country_code,country_code);
        assert.deepEqual([reference.latitude,reference.longitude],s.areas[0].points[0].slice(0,2));
        const place={name,latitude,longitude,country_code};
        assert.equal(stationFor(place),s,id);
        assert.equal(stationFor({...place,name:name+' village'}),null);
        assert.equal(stationFor({...place,latitude:latitude-.1}),null);
        assert.equal(stationFor({...place,country_code:country_code==='FR'?'CH':'FR'}),null);
    }
    assert.equal(stationFor({name:'La Thuile',latitude:45.5331,longitude:6.0556,country_code:'FR'}),null);
    assert.equal(stationFor({name:'Les Arcs',latitude:43.4632,longitude:6.479,country_code:'FR'}),null);
    const sameName={...station('tignes'),id:'autre'};
    const ambiguous=create({C,catalog:{stations:[...catalog.stations,sameName]},photos});
    assert.equal(ambiguous.placeFor(station('tignes')),null);
    assert.equal(ambiguous.stationFor(placeFor(station('tignes'))),null);
    for(const s of catalog.stations.filter(placeFor))assert.equal(stationFor(placeFor(s)),s,s.id);
});

test('Les anciens favoris distants gardent leurs coordonnées, leur rang et leurs sites nordiques distincts',()=>{
    const {reconcile}=require('../app/src/main/assets/web/home.js');
    const byId=new Map(catalog.stations.map(s=>[s.id,s]));
    const p={name:'Tignes',latitude:45.4694,longitude:6.9097,country_code:'FR'};
    const q=town('Les Gets'),r=town('Annecy');
    const old={favorites:[p,q,r],stationIds:['tignes','les-gets','fond-les-gets','fond-champex-lac'],
        order:['ski:tignes',C.placeKey(r),'ski:les-gets','ski:fond-les-gets',C.placeKey(p),C.placeKey(q),'ski:fond-champex-lac']};
    const result=reconcile(old,C,resorts,byId);
    assert.deepEqual(result.favorites,[p,q,r]);
    assert.deepEqual(result.stationIds,['fond-les-gets','fond-champex-lac']);
    assert.deepEqual(result.order,[C.placeKey(p),C.placeKey(r),C.placeKey(q),'ski:fond-les-gets','ski:fond-champex-lac']);
    assert.deepEqual(reconcile(result,C,resorts,byId),result);
});
