const test=require('node:test');
const assert=require('node:assert/strict');
const root='../supabase/functions/meteo74-neige/';
const {alpineReport}=require(root+'alpine.mjs');
const {collect,bulletinGroup}=require(root+'collect.mjs');
const {displayReport}=require(root+'reports.mjs');
const {combine}=require(root+'merge.mjs');
const feeds=require(root+'feeds.json');
const now=Date.parse('2026-12-30T09:00:00+01:00');
const id='les-brasses',source=feeds[id];
const url='https://liftradar.eu/json/fr/les-brasses.json';
const low={name:"Chaîne d'Or",depth_cm:27,elevation_m:1200},high={name:'Pointe des Brasses',depth_cm:44,elevation_m:1503};
const data={id,country:'fr',region:'Haute-Savoie',fetched_at:'2026-12-30T08:20:00+01:00',status:'open',
    snow:{stations:[high,low]},slopes:{open:1,total:18},lifts:{open:2,total:11},
    source_details:{conditions:[{url:'https://www.mole-brasses.com/',attribution_required:null}]}};
const read=(change={},station=id)=>alpineReport(station,{json:async u=>u===url?{...data,...change}:null},null,now);
test('Les Brasses distingue les jalons et les compteurs, avec heure de consultation et crédits',async()=>{
    assert.equal(source.url,url);
    const r=await read();
    assert.deepEqual(r.snow,[{name:low.name,altitude:1200,cm:27},{name:high.name,altitude:1503,cm:44}]);
    assert.deepEqual(r.trails,data.slopes);
    assert.deepEqual(r.lifts,data.lifts);
    assert.equal(r.dateKind,'consulted');
    const saved=combine([r],null,now);
    assert.equal(saved.snowPublishedAt,'2026-12-30T07:20:00.000Z');
    for(const host of ['creativecommons.org','www.mole-brasses.com','lesbrasses.com','liftradar.eu'])
        assert.ok(saved.credits.some(c=>new URL(c.url).host===host));
    const later=displayReport(saved,now+50*60000);
    assert.equal(later.trails,null);
    assert.equal(later.lifts,null);
    assert.deepEqual(later.snow,r.snow);
});
test('Les Brasses ignore le gabarit vide, le mauvais versant et les dates impossibles',async()=>{
    for(const patch of [{status:'no_report'},{country:'ch'},{id:'plaine-joux'},{region:'Savoie'},
        {fetched_at:null},{fetched_at:'2026-12-31T08:20:00+01:00'},{status_from:'2026-11-30T08:20:00+01:00'}])
        assert.equal(await read(patch),null);
    const empty={snow:{valley_cm:0,mountain_cm:0},slopes:null,lifts:null};
    assert.equal(await read(empty),null);
    for(const station of [{...high,elevation_m:1495},{...high,name:'Plaine Joux'},{...low,depth_cm:'30'},{...low,depth_cm:null}])
        assert.equal(await read({...empty,snow:{stations:[station]}}),null);
    const r=await read({snow:{stations:[low,{...low,depth_cm:12},{...high,depth_cm:0}]}});
    assert.deepEqual(r.snow,[{name:high.name,altitude:1503,cm:0}]);
});
test('Aux Brasses la consultation individuelle et le fond ne relancent jamais le téléchargement',async()=>{
    const r=await read(),previous=combine([r],null,now);
    let calls=0;
    const doc={json:async()=>{calls++;return data;}};
    assert.equal(await collect(id,source,doc,null,previous,false),previous);
    assert.equal(await alpineReport('fond-plaine-joux-les-brasses',doc,null,now),null);
    assert.equal(calls,0);
});
test('Les groupes de collecte couvrent les 100 bulletins une seule fois',()=>{
    const buckets=new Map();
    for(const [id,f] of Object.entries(feeds)){
        const key=bulletinGroup(id,f);
        if(!buckets.has(key))buckets.set(key,[]);
        buckets.get(key).push(id);
        if(f.kind==='region')assert.equal(key,'voisins');
        if(f.kind==='nordic'||f.kind==='leman')assert.equal(key,'nordique');
    }
    assert.equal(buckets.size,4);
    assert.equal(new Set([...buckets.values()].flat()).size,100);
    assert.ok([...buckets.values()].every(group=>group.length<40));
});
test('Les jalons de la carte restent sur leurs versants et n’héritent pas des valeurs du plateau nordique',async()=>{
    const {resortDepths}=require('../supabase/functions/meteo74-observations/normalize.mjs');
    const points=require('../supabase/functions/meteo74-observations/ski-points.json');
    const area=require('../supabase/functions/meteo74-observations/territory.json');
    const {date:day,snow}=await read();
    const sites=resortDepths([{day,station_id:id,snow},{day,station_id:'fond-plaine-joux-les-brasses',snow}],points,area);
    assert.deepEqual(sites.map(s=>[s.alt,s.values.snow]),[[1200,27],[1503,44]]);
});
