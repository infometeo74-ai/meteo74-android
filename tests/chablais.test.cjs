const test = require('node:test');
const assert = require('node:assert/strict');
const parsers = import('../supabase/functions/meteo74-neige/chablais.mjs');
const now = Date.parse('2026-12-20T08:10:00Z');

function node(textContent='',children={},attrs={}){
    return {
        textContent,
        querySelector: key=>children[key]??null,
        querySelectorAll: key=>children[key]??[],
        getAttribute: key=>attrs[key]??null
    };
}
function item(name,status,color,hours){
    return node('',{'.title':node(name),'.status':node(status),'.horaires':node(hours)},{'data-color':color});
}
function group(label,...items){
    return node('',{'.sector-sub-header .title':node(label),'.sector-content .item':items});
}
function sector(name,...groups){
    return node('',{'.sector-name':node(name),'.piste-wrapper':groups});
}
function page(cards=[],extras={}){
    return node('',{'.woody-component-snowflake .snowflake-sector-single':cards,...extras});
}
test('La Chapelle garde les deux secteurs français, distingue la préparation et exclut la luge',async()=>{
    const {fromStationPage}=await parsers;
    const run=item('Piste test','Ouverte','blue');
    const card=sector('Braitaz',group('Pistes',run,run,item('La luge','Ouverte','blue'),item('Retour','En préparation','red')),
        group('Remontées mécaniques',item('Télésiège','En préparation',null,'09:00 - 16:15')));
    const report=fromStationPage('la-chapelle-dabondance',page([card,
        sector('Crêt-Béni',group('Pistes',item('Piste test','Fermée','blue')),group('Liaisons',run)),
        sector('Torgon',group('Pistes',run)),sector('Activités annexes',group('Pistes',run))]),null,now);
    assert.deepEqual(report.trails,{open:1,total:3,listed:true});
    assert.deepEqual(report.lifts,{open:0,total:1,listed:true});
    assert.equal(report.routes[1].difficulty,'red');
    assert.equal(report.routes[2].status,'planned');
    assert.equal(report.routes[2].hours,'09:00 – 16:15');
    assert.equal(report.dateKind,'consulted');
});
test('Le Roc d’Enfer sépare ses versants et ne transforme pas un statut absent en fermeture',async()=>{
    const {fromStationPage}=await parsers;
    const doc=page([sector('Saint Jean d’Aulps',group('Pistes',item('A','Ouverte','green'))),
        sector('La Chèvrerie',group('Pistes',item('B','Non communiqué','blue')))]);
    const saintJean=fromStationPage('saint-jean-daulps',doc,null,now);
    const chevrerie=fromStationPage('bellevaux-la-chevrerie',doc,null,now);
    assert.deepEqual(saintJean.routes.map(r=>r.name),['A']);
    assert.deepEqual(chevrerie.routes.map(r=>r.name),['B']);
    assert.equal(chevrerie.routes[0].status,'unknown');
    assert.equal(chevrerie.trails,null);
});
test('Bernex conserve les zéros publiés, leur altitude et la qualité, sans inventer les hauteurs manquantes',async()=>{
    const {fromStationPage}=await parsers;
    function board(name,value){
        return node('',{
            '[data-snowflake-live="zone-snow-accumulation"]':node(value),
            '[data-snowflake-live="zone-snow-quality"]':node('hard')
        },{'data-snowflake-live-weather':name});
    }
    const doc=page([],{
        '[data-snowflake-live="last-modified"]':node('20 décembre 2026 - 09:00'),
        '.snowflake-zone':[node('Bas - 1000 m'),node('Haut - 1850 m'),node('Versant - 1450 m')],
        '[data-snowflake-live-weather]':[board('Bas','0 cm'),board('Haut','45cm'),board('Versant','– cm'),board('Inconnu','5 cm')]
    });
    const report=fromStationPage('bernex',doc,null,now);
    assert.deepEqual(report.snow,[{name:'Bas',altitude:1000,cm:0,quality:'Dure'},{name:'Haut',altitude:1850,cm:45,quality:'Dure'}]);
    assert.equal(report.date,'2026-12-20');
    assert.equal(fromStationPage('bernex',doc,null,now+90*60000),null);
});
test('Intermaps déduplique par identifiant et isole les pistes nordiques et alpines de chaque station',async()=>{
    const {fromIntermaps}=await parsers;
    const entry=(oid,title,subtitle='')=>({popup:{oid,title,subtitle,status:'open',difficulty:'easy'}});
    const piste=entry(58669,'Piste');
    const data={lastUpdate:'2026-12-20T09:05:01',lifts:[entry(58662,'Téléski'),entry(300,'Hors domaine')],
        slopes:[piste,piste,entry(100,'Piste')],routes:[entry(59064,'Les Gets','Ski de fond'),
            entry(59127,'Sentier','Piétons'),entry(58759,'Avoriaz','Ski de fond')]};
    const alpine=fromIntermaps('avoriaz',data,now);
    assert.equal(alpine.trails.total,1);
    assert.equal(alpine.publishedAt,'2026-12-20T08:05:01.000Z');
    assert.equal(alpine.lifts.total,1);
    assert.equal(alpine.routes[1].difficulty,'blue');
    assert.deepEqual(fromIntermaps('fond-les-gets',data,now).routes.map(r=>r.name),['Les Gets']);
    assert.deepEqual(fromIntermaps('fond-morzineavoriaz',data,now).routes.map(r=>r.name),['Avoriaz']);
    for(const lastUpdate of ['2026-12-20T07:30:00','2026-12-20T09:59:00','2026-12-19T09:00:00',null]){
        assert.equal(fromIntermaps('avoriaz',{...data,lastUpdate},now),null);
    }
});
test('Une station non couverte ne déclenche aucun appel',async()=>{
    const {chablais}=await parsers;
    assert.equal(await chablais('inconnue',()=>assert.fail()),null);
});
test('Les Gets reste disponible quand une des deux pages ne répond pas',async()=>{
    const {chablais}=await parsers;
    const live=page([sector('Chavannes',group('Pistes',item('A','Ouverte','blue')))]);
    const weather=page([],{
        '.snowflake-zone':[node('Bas - 1200 m')],
        '[data-snowflake-live-weather]':[node('',{'[data-snowflake-live="zone-snow-accumulation"]':node('12 cm')},{'data-snowflake-live-weather':'Bas'})]
    });
    const read=path=>chablais('les-gets',async url=>{
        if(!url.endsWith(path))throw Error('Indisponible');
        return path==='live/'?live:weather;
    });
    assert.equal((await read('live/')).trails.open,1);
    const snowOnly=await read('meteo/');
    assert.equal(snowOnly.snow[0].cm,12);
    assert.equal(snowOnly.trails,null);
    assert.equal(snowOnly.sourceUrl,'https://www.lesgets.com/meteo/');
});
test('Une carte récente confirme les préparations du bon secteur sans remplacer une fermeture ou une autre piste',async()=>{
    const {chablais}=await parsers;
    const doc=page([sector('Braitaz',group('Remontées mécaniques',
        item('TC La Panthiaz','En préparation'),item('TS de Braitaz','Fermée'),item('Autre','En préparation')))]);
    const read=async()=>doc;
    const lift=(oid,title)=>({popup:{oid,title,status:'open'}});
    const data={lastUpdate:'2026-12-20T09:05:01',lifts:[lift(59558,'TC LA PANTHIAZ'),lift(59559,'TS DE BRAITAZ'),lift(58662,'AUTRE')]};
    read.json=async()=>data;
    const report=await chablais('la-chapelle-dabondance',read,undefined,now);
    assert.deepEqual(report.routes.map(r=>r.status),['open','closed','planned']);
    assert.equal(report.lifts.open,1);
    assert.equal((await chablais('la-chapelle-dabondance',read,undefined,now+600000)).lifts.open,0);
    data.lifts.push({popup:{oid:59558,title:'TC La Panthiaz',status:'closed'}});
    assert.equal((await chablais('la-chapelle-dabondance',read,undefined,now)).lifts.open,0);
});
function skipassPage(name,lower,upper,comment='',agency='DigiSnow',date='20 décembre 2026 à 09:00'){
    return node('',{
        'h1':node('Enneigement à '+name),
        '.information-block .dateline':node('Dernière mise à jour le '+date),
        '.information-block':node('La dernière chute de neige remonte au 17/12/2026, et il a neigé 13 cm les 7 derniers jours.'),
        '.dateline small a':node(agency),
        '.snow-height.bottom .snow-height-value':node(lower+' cm'),
        '.snow-height.top .snow-height-value':node(upper+' cm'),
        '.snow-report-comment':node(comment)
    });
}
test('Avoriaz conserve la date du relevé de neige indépendamment de la carte et du cumul sur sept jours',async()=>{
    const {chablais,fromSkipass}=await parsers;
    const doc=skipassPage('Avoriaz',91,140,'','DigiSnow','19 décembre 2026 à 18:00');
    const read=async()=>doc;
    read.json=async()=>({lastUpdate:'2026-12-20T09:05:01',lifts:[{popup:{oid:58662,title:'Télésiège',status:'open'}}]});
    const result=await chablais('avoriaz',read,undefined,now);
    assert.deepEqual(result.snow.map(p=>p.cm),[91,140]);
    assert.equal(result.date,'2026-12-20');
    assert.equal(result.snowDate,'2026-12-19');
    assert.equal(result.snowPublishedAt,'2026-12-19T17:00:00.000Z');
    assert.equal(result.lastSnowDate,'2026-12-17');
    assert.equal(result.freshCm,undefined);
    assert.equal(result.lifts.open,1);
    assert.equal(fromSkipass('bernex',doc,now),null);
    assert.equal(fromSkipass('avoriaz',doc,now+2*86400000),null);
    read.json=async()=>{throw Error('Indisponible');};
    const fallback=await chablais('montriond-ardent',read,undefined,now);
    assert.equal(fallback.date,'2026-12-19');
    assert.equal(fallback.lifts,null);
});
test('Les zéros vides et les mentions anciennes sont exclus du relevé de Bernex et de La Chapelle',async()=>{
    const {fromSkipass}=await parsers;
    const bernex=day=>skipassPage('Bernex',0,0,'Observations Neige cummulée à Pré Richard : 30 cm Mis à jour le '+day+'/12/2026','ANMSM');
    assert.deepEqual(fromSkipass('bernex',bernex(20),now).snow,[]);
    assert.deepEqual(fromSkipass('bernex',bernex(20),now).accumulation,{name:'Pré Richard',cm:30});
    assert.deepEqual(fromSkipass('bernex',bernex(19),now).snow,[]);
    const chapel=top=>skipassPage("La Chapelle d'Abondance",0,top);
    assert.deepEqual(fromSkipass('la-chapelle-dabondance',chapel(0),now).snow,[]);
    assert.deepEqual(fromSkipass('la-chapelle-dabondance',chapel(50),now).snow.map(p=>p.cm),[0,50]);
});
