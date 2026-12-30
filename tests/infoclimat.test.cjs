const test=require('node:test');
const assert=require('node:assert/strict');
const area=require('../supabase/functions/meteo74-observations/territory.json');
const load=()=>import('../supabase/functions/meteo74-observations/infoclimat.mjs');
const now=()=>Date.parse('2026-12-20T00:15:00Z');
const site={id:'STATIC0999',name:'Site test',lon:6.25,lat:46.14,alt:460,author:'Auteur',license:'CC BY'};
const config={token:'dummy-fixture',sites:[site],area,now};
const packet=(temperature,dh_utc='2026-12-20 00:10:00',id_station=site.id)=>({id_station,dh_utc,temperature});

test('StatIC reste inactif sans clé, sélection autorisée, attribution, coordonnées ou licence compatible',async()=>{
    const {sharedInfoclimat}=await load();
    let calls=0;
    for(const opt of [{token:''},{sites:null},{sites:[]},{sites:[{...site,license:'CC BY-NC'}]},
        {sites:[{...site,license:'CC BY-NC'}],nonCommercial:true},
        {sites:[{...site,license:'fermée'}]},{sites:[{...site,lat:48}]},{sites:[{...site,alt:null}]},
        {sites:[{...site,author:''}]},{sites:[{...site,id:'MF74182001'}]}]){
        const data=await sharedInfoclimat({...config,...opt,fetcher:()=>calls++});
        assert.deepEqual(data.stations,[]);
    }
    assert.equal(calls,0);
});
test('StatIC groupe les sites, conserve le zéro, la date UTC et les crédits publics, sans exposer de clé',async()=>{
    const {sharedInfoclimat}=await load();
    const other={...site,id:'000ZZ',license:'Etalab',internal:'private'};
    const sites=JSON.stringify([site,site,other,{...site,id:'STATIC0770',license:'CC BY-NC'}]);
    const fetcher=async(url,opt)=>{
        assert.equal(url.origin+url.pathname,'https://www.infoclimat.fr/opendata/');
        assert.equal(opt.redirect,'error');
        assert.equal(url.searchParams.get('token'),config.token);
        assert.equal(url.searchParams.get('start'),'2026-12-19');
        assert.equal(url.searchParams.get('end'),'2026-12-20');
        assert.deepEqual(url.searchParams.getAll('stations[]'),[site.id,other.id]);
        return Response.json({hourly:{
            [site.id]:[packet('0'),packet(20,'2026-12-19 23:59:00'),packet(21,'2026-12-20 00:14:00',other.id)],
            [other.id]:[packet('-3.7','2026-12-19 23:59:00',other.id)],
            STATIC0770:[packet(30)]
        }});
    };
    const data=await sharedInfoclimat({...config,sites,nonCommercial:true,fetcher});
    assert.equal(data.partial,false);
    assert.deepEqual(data.stations.map(s=>[s.id,s.values.temp,s.time]),[
        ['ic-STATIC0999',0,now()-5*60000],['ic-000ZZ',-3.7,now()-16*60000]
    ]);
    assert.equal(data.stations[1].source,'Infoclimat · StatIC · Auteur · Etalab');
    assert.doesNotMatch(JSON.stringify(data),/private|dummy-fixture/);
});
test('StatIC ignore les heures futures, périmées, invalides et les températures non numériques',async()=>{
    const {sharedInfoclimat}=await load();
    const records=[packet(12,'2026-12-20 01:00:00'),packet(11,'2026-12-19 22:44:00'),packet(11,'bad'),
        ...[false,true,null,'',' ',[],{},'absent','2°C',-99,56].map(t=>packet(t))];
    const fetcher=async()=>Response.json({hourly:{[site.id]:records}});
    assert.deepEqual(await sharedInfoclimat({...config,fetcher}),{stations:[],partial:true});
});
test('StatIC refuse les réponses erronées sans exposer les paramètres de l’API',async()=>{
    const {sharedInfoclimat}=await load();
    for(const fetcher of [async url=>{throw Error(String(url));},async()=>new Response('Wrong IP'),async()=>Response.json({}),async()=>new Response(null,{status:403})]){
        await assert.rejects(sharedInfoclimat({...config,fetcher}),{message:'Infoclimat indisponible'});
    }
});
