const test=require('node:test');
const assert=require('node:assert/strict');
const catalog=require('../supabase/functions/meteo74-neige/nordic.json');
const parser=import('../supabase/functions/meteo74-neige/nordic.mjs');
const now=Date.parse('2026-12-20T08:15:00Z');
const id='fond-plateau-des-glieres';
const [site]=catalog[id];
const hours={start:'2026-12-20T07:00:00Z',end:'2026-12-20T16:00:00Z'};
const depth=(amount,updated_at='2026-12-20T07:15:00Z')=>({
    label:{fr:'Station'},updated_at,altitude:{unit:'meters',amount:1450},
    snow_height:{unit:'centimeters',amount},snow_quality:{label:{fr:'Fraîche'}}
});
const rows=(site,status,extra={})=>[{uuid:site.uuid,status,...extra},...site.routes.map(([uuid])=>({uuid,status:100}))];

test('Le plan nordique sépare pistes ouvertes, prévues et inconnues et les horaires locaux',async()=>{
    const {readNordic}=await parser;
    const data=rows(site,200,{opening:hours,message_start_date:hours.start,message_end_date:hours.end,
        message_content:{fr:'8.5km de pistes tracées quotidiennement'}});
    data[1].status=200;
    data[2].status=300;
    data[3].status=500;
    data[4].status=200;
    data[4].opening={...hours,start:'2026-12-20T10:00:00Z'};
    const r=readNordic(id,data,now);
    assert.equal(r.areaStatus,'partial');
    assert.equal(r.dateKind,'consulted');
    assert.equal(r.hours,'08:00 – 17:00');
    assert.equal(r.trails.open,1);
    assert.equal(r.trails.planned,2);
    assert.equal(r.trails.total,site.routes.length-1);
    assert.equal(r.routes[2].status,'unknown');
    assert.equal(r.routes[3].status,'planned');
    assert.equal(r.routes[0].difficulty,'red');
    assert.equal(r.routes[0].lengthKm,3.1);
    assert.equal(r.lifts,null);
    assert.equal(r.scope,'8,5 km de pistes tracées');
    assert.equal(r.km,null);
});

test('Les mesures datées et la dernière chute sont distinctes, les valeurs périmées ou futures écartées',async()=>{
    const {readNordic}=await parser;
    const data=rows(site,200,{snow_reports:[depth(30,'2026-12-19T23:15:00Z'),depth(45,'2026-12-11T08:00:00Z'),
        depth(100,'2026-12-30T08:00:00Z'),depth(-2)],last_snow_fall:'2026-12-19T23:00:00+01:00',last_snow_fall_height:15});
    const r=readNordic(id,data,now);
    assert.deepEqual(r.snow,[{name:'Station',altitude:1450,cm:30,quality:'Fraîche'}]);
    assert.equal(r.snowDate,'2026-12-20');
    assert.equal(r.snowPublishedAt,'2026-12-19T23:15:00Z');
    assert.equal(r.lastSnowDate,'2026-12-19');
    assert.equal(r.lastSnowCm,15);
    assert.equal(r.freshCm,undefined);
    data[0].last_snow_fall='2026-12-30T12:00:00Z';
    data[0].snow_reports=[depth(0)];
    const zero=readNordic(id,data,now);
    assert.equal(zero.snow[0].cm,0);
    assert.equal(zero.lastSnowCm,undefined);
});

test('Les messages actifs distinguent un foyer ouvert et une boucle provisoire des pistes permanentes',async()=>{
    const {readNordic}=await parser;
    const data=rows(site,200,{message_start_date:hours.start,message_end_date:hours.end,
        message_content:{fr:'Nous ouvrons le Foyer de fond.'}});
    assert.equal(readNordic(id,data,now).areaStatus,'closed');
    data[0].message_content.fr='Ouverture partielle du domaine. Une boucle de 1 km a été damée.';
    const r=readNordic(id,data,now);
    assert.equal(r.areaStatus,'partial');
    assert.match(r.scope,/1 km/);
    assert.equal(r.trails.open,0);
    assert.equal(readNordic(id,data,Date.parse(hours.end)+1).scope,null);
});

test('Morzine et Avoriaz conservent leurs états par secteur',async()=>{
    const {readNordic}=await parser;
    const key='fond-morzineavoriaz';
    const [morzine,avoriaz]=catalog[key];
    const data=[...rows(morzine,110),...rows(avoriaz,500)];
    data.at(-1).status=200;
    const r=readNordic(key,data,now);
    assert.equal(r.areaStatus,'partial');
    assert.equal(r.routes.at(-1).sector,'Avoriaz');
    assert.equal(r.routes[0].sector,'Morzine');
    assert.equal(r.credits.length,2);
    assert.equal(r.trails.open,1);
});

test('La Livraz suit la boucle nordique du plan de Megève, même en présence du tracé alpin homonyme',async()=>{
    const {readNordic}=await parser;
    const key='fond-megeve-la-livraz';
    const [area]=catalog[key];
    const nordic='c17c2b58-1e0e-4bae-8457-f115a00dcf57';
    const data=rows(area,200).filter(r=>r.uuid!==nordic);
    data.push({uuid:'97d96c57-36dc-4c1e-a231-f1b57ac9bf38',name:'Livraz',status:200});
    assert.equal(readNordic(key,data,now).routes.find(r=>r.name==='Livraz').status,'unknown');
    const current=readNordic(key,[...data,{uuid:nordic,name:'Livraz',status:200,opening:hours}],now);
    assert.deepEqual(current.routes.filter(r=>r.status==='open').map(r=>[r.name,r.lengthKm,r.difficulty]),
        [['Livraz',1,'green']]);
    assert.equal(current.trails.total,area.routes.length);
    assert.equal(current.trails.open,1);
});

test('Une piste sans état ne constitue pas un zéro confirmé pour tout le domaine',async()=>{
    const {readNordic}=await parser;
    const data=rows(site,200);
    data.pop();
    const report=readNordic(id,data,now);
    assert.equal(report.trails,null);
    assert.equal(report.routes.at(-1).status,'unknown');
    assert.equal(report.areaStatus,'partial');
});

test('Les Alpes du Léman ont leur propre décompte des remontées et des pistes',async()=>{
    const {readNordic}=await parser;
    for(const key of ['bellevaux-hirmentaz','les-haberes']){
        const [area]=catalog[key];
        const data=rows(area,200);
        const firstLift=area.routes.findIndex(row=>row[4]==='lifts');
        data[firstLift+1].status=200;
        const r=readNordic(key,data,now);
        assert.equal(r.publisher,'Alpes du Léman');
        assert.equal(r.lifts.open,1);
        assert.equal(r.trails.open,0);
        assert.equal(r.trails.total+r.lifts.total,area.routes.length);
    }
});

test('Données absentes ou ouverture dépassée sans autre état ne donnent aucune fausse ouverture',async()=>{
    const {readNordic}=await parser;
    assert.equal(readNordic('absent',[],now),null);
    assert.equal(readNordic(id,[],now),null);
    assert.equal(readNordic(id,[{uuid:site.uuid,status:200,opening:hours}],Date.parse(hours.end)+1),null);
});

test('Les stations partagent un POST qui ne mélange pas les domaines',async t=>{
    const {nordicReport}=await parser;
    const other='fond-le-semnoz';
    const [closed]=catalog[other];
    const request=t.mock.method(globalThis,'fetch',async(url,options)=>{
        assert.equal(options.method,'POST');
        const {uuids}=JSON.parse(options.body);
        assert.equal(uuids.length,new Set(uuids).size);
        assert.ok(uuids.includes(closed.uuid)&&uuids.includes(site.uuid));
        return Response.json([{uuid:closed.uuid,status:110},{uuid:site.uuid,status:200}]);
    });
    const [a,b]=await Promise.all([nordicReport(id),nordicReport(other)]);
    assert.equal(a.areaStatus,'open');
    assert.equal(b.areaStatus,'closed');
    assert.equal(request.mock.callCount(),1);
});
