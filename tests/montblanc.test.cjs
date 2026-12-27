const test=require('node:test');
const assert=require('node:assert/strict');
const modulePromise=import('../supabase/functions/meteo74-neige/montblanc.mjs');
const now=Date.parse('2026-12-20T08:03:00Z'); // 09:03 in Haute-Savoie
const cm=value=>({value,unit:'CENTIMETER'});
const text=textContent=>({textContent});

function resortPage(generatedAt='2026-12-20T08:00:00'){
    const trails=[
        {id:2,name:'Verte',openingStatus:'OPEN',trailType:'DOWNHILL_SKIING',trailLevel:'GREEN'},
        {id:3,name:'Rouge',openingStatus:'FORECAST',trailType:'DOWNHILL_SKIING',trailLevel:'RED'},
        {id:4,name:'Luge',openingStatus:'OPEN',trailType:'SLEDDING_HILL'},
        {id:5,name:'Hors bilan',openingStatus:'OPEN',trailType:'DOWNHILL_SKIING',countInTotals:false}
    ];
    const lift={id:1,type:'SKI_LIFT',name:'Télésiège',openingStatus:'OPEN',
        openingTimesTh:[{beginTime:'09:00',endTime:'17:00'}],openingTimesReal:[{beginTime:'09:20',endTime:'16:45'}]};
    const domaineRequest={generatedAt,
        sectors:{sector:{lifts:[lift,lift],trails}},
        snowZones:{snowZone:{name:'Balme',altitude:{value:2000,unit:'METER'},snowTotalDepth:cm(61),
            freshSnowFallDepth24H:cm(0),lastSnowFallDepth:cm(14),lastSnowFallDate:'2026-12-18'}},
        availability:{openingDate:'2026-12-19',closingDate:'2027-04-04'}};
    const zone={name:'Le Tour - Vallorcine',slug:'balme',content:[{seasonType:'winter',domaineRequest}]};
    const data='7:'+JSON.stringify(['$',{contentResults:[zone,{...zone,slug:'brevent',name:'Brévent'}]}])+'\n';
    return [data.slice(0,20),data.slice(20)].map(p=>'<script>self.__next_f.push('+JSON.stringify([1,p])+')</script>').join('');
}

test('Vallorcine · secteur de Balme, pistes alpines, remontées distinctes et horaires réels',async()=>{
    const {naturalReport}=await modulePromise;
    const r=naturalReport('vallorcine',resortPage(),now);
    assert.equal(r.scope,'Le Tour - Vallorcine');
    assert.equal(r.date,'2026-12-20');
    assert.equal(r.publishedAt,'2026-12-20T08:00:00.000Z');
    assert.match(r.credits[0].url,/montblancnaturalresort/);
    assert.deepEqual(r.trails,{open:1,total:2,listed:true});
    assert.deepEqual(r.lifts,{open:0,total:1,listed:true});
    assert.equal(r.routes[0].status,'planned');
    assert.equal(r.routes[0].hours,'09:20 – 16:45');
    assert.equal(r.routes[1].difficulty,'green');
    assert.equal(r.seasonEnd,'2027-04-04');
    assert.equal(r.freshCm,0);
    assert.equal(r.lastSnowCm,14);
    assert.equal(r.snow[0].cm,61);
    assert.equal(naturalReport('vallorcine',resortPage(),now+20*60_000).lifts.open,1);
});

test('Les bulletins périmés, futurs, illisibles ou d’un autre domaine sont ignorés',async()=>{
    const {naturalReport}=await modulePromise;
    for(const stamp of ['2026-12-19T23:59:00','2026-12-20T06:00:00','2026-12-20T09:00:00','inconnu']){
        assert.equal(naturalReport('vallorcine',resortPage(stamp),now),null);
    }
    assert.equal(naturalReport('les-houches',resortPage(),now),null);
    assert.equal(naturalReport('megeve','<script>self.__next_f.push(x)</script>',now),null);
});

test('La panne d’un office ne masque pas les données de l’exploitant',async()=>{
    const {montblanc}=await modulePromise;
    const documentFor=async()=>{throw Error('Indisponible')};
    documentFor.text=async()=>resortPage();
    assert.equal((await montblanc('chamonix-mont-blanc',documentFor,null,now)).trails.total,2);
    assert.equal(await montblanc('saint-gervais-les-bains',documentFor,null,now),null);
    assert.equal(await montblanc('autre',documentFor,null,now),null);
});

test('Les Contamines · mesure automatique datée, conservation de zéro en bas de station',async()=>{
    const {montblanc}=await modulePromise;
    const row={querySelectorAll:()=>[text('VILLAGE 1160m'),text('❄ 0cm')]};
    const gauge={id:'snowRuelle',textContent:'Neige totale 83cm Neige fraiche (dernières 24h00) +22.1cm',
        querySelector:s=>text(s==='h1'?'Mesure automatique à 1600m':'2026-12-20 08:49')};
    const doc=async url=>url.endsWith('meteo.html')?{querySelectorAll:s=>s.includes('tblNeige')?[row]:[gauge]}:null;
    const result=await montblanc('les-contamines-montjoie',doc,null,now);
    assert.deepEqual(result.snow,[{name:'VILLAGE',altitude:1160,cm:0},{name:'RUELLE',altitude:1600,cm:83,freshCm:22.1,freshEnd:Date.parse('2026-12-20T07:49Z')}]);
    assert.equal(result.trails,null);
    assert.equal(result.freshCm,undefined);
});

test('Passy · deux hauteurs par zone, une ouverture prévue, remontées distinctes et contrôle de fraîcheur',async()=>{
    const {montblanc}=await modulePromise;
    const item=(name,status)=>({className:'--color-v',querySelector:s=>text(s==='.name'?name:status)});
    const table=(id,depth)=>({id,getAttribute:()=>id,querySelector:key=>({
        parentElement:{querySelector:()=>text(key.endsWith('--snow')?depth:key.endsWith('--snowquality')?'Dure':'NC')}
    })});
    const block={querySelector:()=>text('20/12/2026, à 08:57'),querySelectorAll:s=>s.startsWith('figure')?
        [table('station','30 cm'),table('sommet','40 cm')]:[item('Barmus','Fermé')]};
    const tab={closest:()=>block,querySelectorAll:()=>[item('Bambi','Ouvert (10:00 – 15:00)')]};
    const doc=async()=>({querySelector:()=>tab,getElementById:id=>text(id)});
    const r=await montblanc('passy-plaine-joux',doc,null,now);
    assert.deepEqual(r.snow.map(p=>[p.cm,p.quality]),[[30,'Dure'],[40,'Dure']]);
    assert.equal(r.routes[0].status,'planned');
    assert.equal(r.lifts.total,1);
    assert.equal(r.trails.open,0);
    assert.equal((await montblanc('passy-plaine-joux',doc,null,now+2*3600_000)).trails,null);
    assert.equal(await montblanc('passy-plaine-joux',doc,null,now+24*3600_000),null);
});

test('Saint-Gervais · une publication du jour trop ancienne conserve uniquement les hauteurs',async()=>{
    const {montblanc}=await modulePromise;
    const point={...text('20 cm'),getAttribute:()=>'1400 m'};
    const station={
        querySelector:s=>s==='.snowflake-last-modified'?text('Mise à jour : 20 décembre 2026 - 06:12'):s.includes('-min-')?point:null,
        querySelectorAll:()=>{throw Error('Les statuts d’ouverture sont périmés')}
    };
    const doc=async url=>url.includes('saintgervais')?station:null;
    const id='saint-gervais-les-bains';
    const result=await montblanc(id,doc,null,now);
    assert.deepEqual(result.snow,[{name:'Le Bettex',altitude:1400,cm:20}]);
    assert.deepEqual(result.routes,[]);
    assert.equal(await montblanc(id,doc,null,now+24*3600_000),null);
});

function portesDocument(){
    const items=(type,name,beginTime)=>({type,total:1,open:1,items:[{
        id:name,name,type,openingStatus:'OPEN',openingTimes:[{beginTime,endTime:'15:00'}],
        ...(type==='TRAIL'?{trailType:'DOWNHILL_SKIING',trailLevel:'BLUE'}:{})
    }]});
    const sectors=[
        {name:'PORTES DU MONT-BLANC Remontées mécaniques',pois:[items('SKI_LIFT','TC Jaillet','08:50'),items('OTHER','Caisse','08:30')]},
        {name:'PORTES DU MONT-BLANC Pistes',pois:[items('TRAIL','Stade','09:00'),items('LINK','Liaison','09:00')]},
        {name:'SECTEUR  CORDON',pois:[items('SKI_LIFT','Télécorde','10:00'),items('TRAIL','Lutins','10:00')]}
    ];
    const name='Portes du Mont-Blanc';
    const zones=[{name:'Sommet du Torraz',day:[
        {type:'SNOW_TOTAL_DEPTH',unit:'cm',value:105},
        {type:'LAST_SNOWFALL_DATE',value:'2026-12-19T13:00:00'},
        {type:'LAST_SNOWFALL_DEPTH',unit:'cm',value:12}
    ]}];
    const doc=async()=>null;
    doc.json=async()=>({timezone:'Europe/Paris',sections:[
        {type:'POI',resorts:[{name,sectors}]},{type:'WEATHER',resorts:[{name,zones}]}
    ]});
    return doc;
}

test('Portes du Mont-Blanc · les remontées, pistes et points neige de Combloux excluent Cordon',async()=>{
    const {montblanc}=await modulePromise;
    const r=await montblanc('combloux',portesDocument(),null,now);
    assert.deepEqual(r.routes.map(x=>x.name),['TC Jaillet','Stade']);
    assert.deepEqual(r.lifts,{open:1,total:1,listed:true});
    assert.equal(r.trails.open,1);
    assert.equal(r.snow[0].cm,105);
    assert.equal(r.lastSnowCm,12);
    assert.equal(r.freshCm,undefined);
    assert.equal(r.dateKind,'consulted');
});

test('Cordon · remontée et piste prévues avant 10 h, pas de neige attribuée du Torraz',async()=>{
    const {montblanc}=await modulePromise;
    const doc=portesDocument();
    const r=await montblanc('cordon',doc,null,now);
    assert.deepEqual(r.routes.map(x=>x.name),['Télécorde','Lutins']);
    assert.deepEqual(r.lifts,{open:0,total:1,listed:true});
    assert.equal(r.routes[0].status,'planned');
    assert.equal(r.routes[0].hours,'10:00 – 15:00');
    assert.equal(r.snow.length,0);
    const open=await montblanc('cordon',doc,null,now+3600000);
    assert.equal(open.trails.open,1);
    assert.equal(open.lifts.open,1);
});

test('Les Contamines · le résumé automatique du Signal et son détail ne créent pas deux postes',async()=>{
    const {montblanc}=await modulePromise;
    const table=[['VILLAGE 1160 m','❄ 20 cm'],['SIGNAL 1880m','❄ 87 cm +23cm']].map(values=>({querySelectorAll:()=>values.map(text)}));
    const box={getAttribute:()=> "window.location='#snowSignal'",querySelector:()=>text('❄ Mesure auto. Signal 1870m')};
    const gauge={id:'snowSignal',textContent:'Neige totale 90cm Neige fraiche (dernières 24h00) +27.6cm',
        querySelector:s=>text(s==='h1'?'Mesure automatique à 1780m':'2026-12-20 08:49')};
    const documentFor=async url=>url.endsWith('meteo.html')?{querySelectorAll:q=>
        q.includes('tblNeige')?table:q.includes('mesureAuto')?[box]:[gauge]}:null;
    const result=await montblanc('les-contamines-montjoie',documentFor,null,now);
    assert.deepEqual(result.snow,[{name:'VILLAGE',altitude:1160,cm:20},{name:'SIGNAL',altitude:1870,cm:90,freshCm:27.6,freshEnd:Date.parse('2026-12-20T07:49Z')}]);
    gauge.querySelector=s=>text(s==='h1'?'Mesure automatique à 1780m':'2026-12-19 08:49');
    assert.deepEqual((await montblanc('les-contamines-montjoie',documentFor,null,now)).snow[1],{name:'SIGNAL',altitude:1880,cm:87});
});

async function etapeReport(stamps,at=now){
    const {montblanc}=await modulePromise;
    const table=[{querySelectorAll:()=>[text('ETAPE 1450m'),text('❄ 35cm')]}];
    const gauges=stamps.map(([stamp,amount='3,9',alt=1450])=>({
        id:'snowEtape',textContent:'Neige totale 39cm Neige fraîche (dernières 24h00) +'+amount+'cm',
        querySelector:s=>text(s==='h1'?'Mesure automatique à '+alt+'m':stamp)
    }));
    const doc=async url=>url.endsWith('meteo.html')?{querySelectorAll:q=>
        q.includes('tblNeige')?table:q.includes('mesureAuto')?[]:gauges}:null;
    return montblanc('les-contamines-montjoie',doc,null,at);
}
test('Les Contamines · le cache conserve la fenêtre propre à la balise, avec un zéro et un horodatage distinct du bulletin',async()=>{
    const {combine}=await import('../supabase/functions/meteo74-neige/merge.mjs');
    const {displayReport}=await import('../supabase/functions/meteo74-neige/reports.mjs');
    const points=[['2026-12-20 08:57','0'],['2026-12-20 08:51'],['2026-12-20 09:04','4.5']];
    for(const stamps of [points,points.slice().reverse()]){
        const report=await etapeReport(stamps);
        const cached=JSON.parse(JSON.stringify(combine([report],null,now)));
        assert.equal(cached.snowDate,'2026-12-20');
        assert.deepEqual(displayReport(cached,now).snow,[{name:'ETAPE',altitude:1450,cm:39,
            freshCm:0,freshEnd:Date.parse('2026-12-20T07:57Z')}]);
    }
    const summer=await etapeReport([['2026-06-08 01:05']],Date.parse('2026-06-08T00:00Z'));
    assert.equal(summer.snow[0].freshEnd,Date.parse('2026-06-07T23:05Z'));
    assert.equal(summer.snow[0].freshCm,3.9);
});
test('Les Contamines · les heures impossibles ou ambiguës et les mesures contradictoires laissent le bulletin au sol intact',async()=>{
    const cases=[
        [[['2026-12-20'],['2026-12-20 25:00'],['2026-12-20 01:70'],['2026-12-19 23:59'],['2026-12-20 09:04']],now],
        [[['2026-12-20 08:00','2'],['2026-12-20 08:00','3']],now],
        [[['2026-12-20 08:00','2',1700]],now],
        [[['2026-03-29 02:15']],Date.parse('2026-03-29T04:30Z')],
        [[['2026-10-25 02:15']],Date.parse('2026-10-25T04:30Z')]
    ];
    for(const [stamps,at] of cases){
        assert.deepEqual((await etapeReport(stamps,at)).snow,[{name:'ETAPE',altitude:1450,cm:35}]);
    }
});

test('Le relevé retenu pour la carte est le plus proche de l’heure de fin, la fiche conserve le dernier',async()=>{
    const {combine}=await import('../supabase/functions/meteo74-neige/merge.mjs');
    const {freshStations,resortDepths}=await import('../supabase/functions/meteo74-observations/normalize.mjs');
    const area=require('../supabase/functions/meteo74-observations/territory.json');
    const sites=require('../supabase/functions/meteo74-observations/ski-points.json');
    const end=Date.parse('2026-12-20T08:00:00Z'),minute=60000;
    const report=(offset,freshCm,prior)=>combine([{date:'2026-12-20',snow:[
        {name:'ETAPE',altitude:1450,cm:39,freshCm,freshEnd:end+offset*minute}]
    }],prior,end+offset*minute);
    const start=report(-1,3.9);
    const late=report(39,5,report(19,4.1,start));
    assert.equal(late.snow[0].freshCm,5);
    assert.deepEqual(late.snow[0].freshAtHour,{freshCm:3.9,freshEnd:end-minute});
    const rows=resortDepths([{station_id:'les-contamines-montjoie',day:late.snowDate,snow:late.snow}],sites,area);
    assert.equal(freshStations(rows,end+40*minute)[0].values.fresh,3.9);
    assert.equal(freshStations(rows,end+61*minute)[0].values.fresh,5);
    const next=report(61,5.3,late);
    assert.equal(next.snow[0].freshAtHour,undefined);
    assert.equal(next.snow[0].freshCm,5.3);
});
