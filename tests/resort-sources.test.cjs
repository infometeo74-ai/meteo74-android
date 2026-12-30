const test=require('node:test');
const assert=require('node:assert/strict');
const now=Date.parse('2026-12-20T09:00:00Z'),date='2026-12-20',old='2026-12-19';
const {signal}=new AbortController();
const merge=import('../supabase/functions/meteo74-neige/merge.mjs');
const net=import('../supabase/functions/meteo74-neige/documents.mjs');
const base={date,publisher:'Office',scope:'Secteur',snow:[],trails:{open:1,total:2},routes:[{type:'trails',status:'open'},{type:'trails',status:'planned'}]};
test('Une seule édition pour les compteurs, une autre date possible pour la neige',async()=>{
    const {combine}=await merge;
    const r=combine([base,{date,publisher:'Grand domaine',lifts:{open:30,total:50},snow:[]},
        {date:old,publisher:'Pisteurs',snow:[{cm:0}],freshCm:0,seasonStart:'2026-12-17',seasonEnd:'2027-04-04'}],null,now);
    assert.deepEqual(r.trails,{open:1,total:2,planned:1});
    assert.equal(r.lifts,null);
    assert.equal(r.snowDate,old);
    assert.equal(r.snowPublisher,'Pisteurs');
    assert.equal(r.freshCm,0);
    assert.equal(r.seasonFrom,'2026-12-17');
    assert.equal(r.seasonStart,undefined);
    assert.equal(r.seasonEnd,'2027-04-04');
});
test('Les pannes ne renouvellent jamais une ouverture enregistrée et le changement de jour ferme la liste',async()=>{
    const {combine}=await merge;
    const {displayReport}=await import('../supabase/functions/meteo74-neige/reports.mjs');
    const recent=combine([base],null,now);
    assert.equal(combine([null],recent,now+60000),null);
    const snowOnly={date,snow:[{cm:25}]};
    const r=combine([snowOnly],recent,now+60000);
    assert.equal(r.checked_at,recent.checked_at);
    assert.equal(displayReport(r,now+90*60000).trails,null);
    const expired=combine([snowOnly],recent,now+90*60000);
    assert.equal(expired.trails,null);
    assert.equal(expired.snow[0].cm,25);
    const tomorrow=combine([snowOnly],recent,Date.parse('2026-12-20T23:01:00Z'));
    assert.equal(tomorrow.trails,null);
    assert.equal(tomorrow.lastOpening.date,date);
    assert.equal(tomorrow.lastOpening.trails.open,1);
});
test('Une mesure future ou périmée ne devient pas actuelle à la réouverture des pistes',async()=>{
    const {combine}=await merge;
    const {displayReport}=await import('../supabase/functions/meteo74-neige/reports.mjs');
    for(const snowDate of ['2026-12-21','2026-12-16']){
        const r={...base,snowDate,snow:[{cm:50}],checked_at:new Date(now).toISOString()};
        assert.deepEqual(combine([r],null,now).snow,[]);
        assert.deepEqual(displayReport(r,now).snow,[]);
        assert.equal(displayReport(r,now).trails.open,1);
    }
});
test('Les domaines partageant des documents ne chargent chaque URL qu’une fois même en échec',async()=>{
    const {documents}=await net;
    let calls=0;
    const doc=documents(null,null,async url=>{
        calls++;
        return url.endsWith('ok')?Response.json({n:1}):new Response('absent',{status:503});
    });
    const good='https://station.example/ok',bad='https://station.example/absent';
    const out=await Promise.all([doc.text(good,signal),doc.json(good,signal),doc.json(good,signal)]);
    assert.equal(out[1].n,1);
    assert.equal(out[1],out[2]);
    for(let i=0;i<2;i++)await assert.rejects(doc.text(bad,signal));
    assert.equal(calls,2);
});
test('Les fichiers LiftRadar respectent une heure entre requêtes et réutilisent leur ETag',async()=>{
    const {documents}=await net;
    let calls=0;
    const request=async(url,params)=>{
        calls++;
        if(calls===1)return Response.json({n:30},{headers:{etag:'"v1"'}});
        assert.equal(params.headers['If-None-Match'],'"v1"');
        return new Response(null,{status:304});
    };
    const shared={},url='https://liftradar.eu/json/fr/exemple.json';
    for(const delta of [0,20*60000,3600000]){
        const data=await documents(null,shared,request,now+delta).json(url,signal);
        assert.equal(data.n,30);
    }
    await assert.rejects(documents(null,null,request,now).json(url,signal));
    assert.equal(calls,2);
});
test('Le détail de Praz-sur-Arly doit concorder avec les chiffres du même relevé',async()=>{
    const {prazDetails}=await import('../supabase/functions/meteo74-neige/praz.mjs');
    const stamp=new Date(now).toISOString();
    const report={publisher:'LiftRadar',reportedAt:stamp,trails:{open:1,total:2}};
    const payload={id:'praz-sur-arly',country:'fr',fetched_at:stamp,slopes:[{name:'Forêt',colour:'blue',status:'preparation'},{name:'Crête',status:'open'}]};
    const doc={json:async()=>payload};
    const data=await prazDetails(report,doc,signal,now);
    assert.deepEqual(data.routes.map(r=>r.status),['planned','open']);
    payload.slopes[0].status='open';
    assert.deepEqual((await prazDetails(report,doc,signal,now)).routes,[]);
    payload.updated_at='2026-12-19T13:00:00Z';
    assert.equal(await prazDetails(report,doc,signal,now),report);
});
test('Une visite à Praz-sur-Arly conserve le détail local récent sans le remplacer par tout l’Espace Diamant',async()=>{
    const {collect}=await import('../supabase/functions/meteo74-neige/collect.mjs');
    const {today}=await import('../supabase/functions/meteo74-neige/reports.mjs');
    const t=Date.now(),date=today(t);
    const previous={...base,scope:'Praz-sur-Arly',checked_at:new Date(t-60000).toISOString(),date};
    let visits=0;
    const doc=async()=>{visits++;return null;};
    const value=await collect('praz-sur-arly',{kind:'depth'},doc,null,previous,false);
    assert.equal(visits,0);
    assert.equal(value,previous);
});
test('Praz de Lys et Sommand conservent les pistes locales et complètent la neige séparément',async()=>{
    const {collect}=await import('../supabase/functions/meteo74-neige/collect.mjs');
    const {today}=await import('../supabase/functions/meteo74-neige/reports.mjs');
    const stamp=today(Date.now()).split('-').reverse().join('/');
    const text=textContent=>({textContent});
    const depth={querySelector:q=>q==='img'?{getAttribute:()=>'/image_neige.png'}:text('83 cm')};
    const level={querySelector:()=>text('Haut Fleury - 1970 m'),querySelectorAll:()=>[depth]};
    const doc=async()=>({querySelector:()=>text(stamp),querySelectorAll:q=>
        q==='.bloc_meteo .meteo_card'?[level]:[]});
    doc.json=async url=>{
        if(url.includes('/name/'))return {name:'praz-de-lys-sommand',season:'WINTER',id:'a'.repeat(36)};
        if(url.includes('staticPoiData'))return {items:[{data:{id:45,name:'Test',type:'TRAIL',trailType:'DOWNHILL_SKIING'}}]};
        return {items:[{id:45,openingStatus:'OPEN'}]};
    };
    const id='praz-de-lyssommand',source=require('../supabase/functions/meteo74-neige/feeds.json')[id];
    for(const bulk of [true,false]){
        const r=await collect(id,source,doc,null,null,bulk,null);
        assert.equal(r.trails.open,1);
        assert.equal(r.routes[0].name,'Test');
        assert.equal(r.publisher,'Praz de Lys – Sommand');
        assert.equal(r.snowPublisher,'Lumiplan');
        assert.deepEqual(r.snow,[{name:'Haut Fleury',altitude:1970,cm:83}]);
    }
});
