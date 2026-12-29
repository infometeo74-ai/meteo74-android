const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const catalog=require('../app/src/main/assets/web/webcam-catalog.js');
const {stations}=require('../app/src/main/assets/web/snow-stations.js');
const {normalizeSearch}=require('../app/src/main/assets/web/core.js');
const src=fs.readFileSync(require.resolve('../app/src/main/assets/web/webcams.js'),'utf8');
const station=id=>stations.find(s=>s.id===id);
const views=id=>catalog.forStation(station(id)).views;

test('Les 116 fiches utilisent uniquement les rattachements explicites du catalogue',()=>{
    assert.equal(stations.length,116);
    assert.equal(stations.filter(s=>views(s.id).length).length,97);
    for(const c of catalog.cameras){
        assert.equal(new Set(c.stationIds).size,c.stationIds.length);
        for(const id of c.stationIds)assert.ok(station(id),id);
    }
    for(const s of stations){
        const expected=catalog.cameras.filter(c=>c.stationIds.includes(s.id));
        assert.deepEqual(views(s.id),expected,s.id);
    }
    assert.deepEqual(catalog.forStation({id:'inconnu',name:'Chamonix'}).views,[]);
});

test('Les caméras routières et les vues hors domaine restent dans la galerie générale',()=>{
    const road=catalog.cameras.filter(c=>catalog.photo(c)?.includes('/live/inforoute/'));
    assert.equal(road.length,35);
    assert.ok(road.every(c=>!c.stationIds.length));
    assert.ok(road.some(c=>c.town==='Lullin'));
    assert.equal(views('lullin-col-du-feu').length,0);
    assert.ok(catalog.cameras.some(c=>c.town==='Cordon'&&c.title.includes('Miaz')&&!c.stationIds.length));
    assert.ok(views('cordon').some(c=>c.title.includes('Darbelin')));
    assert.ok(views('cordon').every(c=>c.town==='Cordon'&&!c.title.includes('Miaz')));
    assert.ok(views('romme').some(c=>c.title.includes('front de neige')));
    assert.ok(views('bellevaux-la-chevrerie').some(c=>c.title.includes('Follys')));
    assert.equal(views('les-contamines-montjoie').length,50);
    const ruelle=views('les-contamines-montjoie').filter(c=>c.town==='Hauteluce');
    assert.equal(ruelle.length,10);
    assert.ok(ruelle.every(c=>!views('les-saisies').includes(c)));
    assert.ok(!views('fond-la-feclaz').some(c=>c.title.includes('Orionde')));
    assert.ok(views('la-plagne').some(c=>c.title.includes('Bijolin')));
});

test('Les domaines composés et les pistes de fond ouvrent leur point de vue précis',()=>{
    assert.deepEqual(views('praz-de-lyssommand').map(c=>c.town),Array(5).fill('Praz de Lys'));
    assert.deepEqual(views('sommand').map(c=>[c.town,c.title]),[['Sommand','Départ des pistes']]);
    assert.deepEqual(views('fond-les-confins').map(c=>c.title),['Plateau des Confins']);
    assert.deepEqual(views('fond-megeve-la-livraz').map(c=>c.title),['La Livraz']);
    assert.equal(views('chamonix-mont-blanc')[0].title,'Le Brévent');
    assert.ok(views('chamonix-mont-blanc').some(c=>c.town==='Argentière'));
    assert.ok(views('chamonix-mont-blanc').some(c=>c.town==='Vallorcine'));
    assert.deepEqual(views('fond-plaine-joux-les-brasses').map(c=>c.town),['Les Brasses']);
    assert.deepEqual(views('passy-plaine-joux').map(c=>c.town),['Passy','Passy']);
    assert.deepEqual(views('abondance').map(c=>c.title),['Télécabine de l’Essert']);
    for(const id of ['fond-praz-de-lyssommand','fond-sommand','fond-orange','lullin-col-du-feu','mont-saxonnex','fond-val-de-tamie'])
        assert.deepEqual(views(id),[]);
});

function setup(){
    const nodes=new Map();
    const $=id=>{
        if(!nodes.has(id))nodes.set(id,{
            value:'',children:[],innerHTML:'',hidden:false,
            addEventListener(type,listener){this['on'+type]=listener;},
            querySelectorAll(){return [];},replaceChildren(){this.innerHTML='';}
        });
        return nodes.get(id);
    };
    const ctx={document:{hidden:false},SnowStations:{stations}};
    vm.runInNewContext(src,ctx);
    const state={returns:0};
    state.gallery=ctx.MeteoWebcams.create({$,icon:()=>'',normalize:normalizeSearch,escape:s=>s,catalog,
        backToStation(){state.returns++;}});
    return {...state,$,returned:()=>state.returns};
}

test('Les vues du secteur se filtrent indépendamment de la galerie générale et restent en place à l’actualisation',()=>{
    const {gallery,$,returned}=setup();
    gallery.enter();
    $('cam-search').value='Annecy';$('cam-area').value='Lac d’Annecy';$('cam-area').onchange();
    const original=$('cam-grid').innerHTML;
    gallery.leave();
    gallery.enter(station('chamonix-mont-blanc'));
    assert.equal($('cam-area-label').hidden,true);
    assert.equal($('cam-back').hidden,false);
    assert.equal($('cam-back-label').textContent,'Chamonix-Mont-Blanc');
    assert.match($('cam-grid').innerHTML,/Le Brévent/);
    assert.doesNotMatch($('cam-grid').innerHTML,/Annecy/);
    $('cam-search').value='mer de glace';$('cam-search').oninput();
    gallery.suspend();gallery.refresh(true);
    assert.equal($('cam-count').textContent,'1 webcam · 1 lieu');
    assert.doesNotMatch($('cam-grid').innerHTML,/Argentière/);
    $('cam-switch').onclick();
    assert.match($('cam-count').textContent,/^685 webcams/);
    assert.equal($('cam-area-label').hidden,false);
    $('cam-switch').onclick();
    assert.match($('cam-count').textContent,/^20 webcams/);
    $('cam-back').onclick();
    assert.equal(returned(),1);
    gallery.leave();gallery.enter();
    assert.equal($('cam-back').hidden,true);
    assert.equal($('cam-switch').hidden,true);
    assert.equal($('cam-search').value,'Annecy');
    assert.equal($('cam-area').value,'Lac d’Annecy');
    assert.equal($('cam-grid').innerHTML,original);
});

test('Une fiche sans webcam ne conserve ni vignette ni mention du domaine précédent',()=>{
    const {gallery,$}=setup();
    gallery.stationPreview(catalog.forStation(station('cordon')));
    assert.match($('snow-camera-grid').innerHTML,/Darbelin/);
    gallery.stationPreview(catalog.forStation(station('lullin-col-du-feu')));
    assert.equal($('snow-cameras').hidden,true);
    assert.equal($('snow-camera-grid').innerHTML,'');
    const html=fs.readFileSync(require.resolve('../app/src/main/assets/web/index.html'),'utf8');
    assert.doesNotMatch(html+src,/cam-nearby|camera-nearby|Webcams des environs|Webcams aux alentours/);
    assert.match(html,/id="snow-webcams" hidden/);
    gallery.enter(station('lullin-col-du-feu'));
    assert.equal($('cam-back').hidden,true);
    assert.equal($('cam-switch').hidden,true);
    $('cam-search').value='Lullin';$('cam-search').oninput();
    assert.match($('cam-grid').innerHTML,/D36/);
    gallery.enter(station('cordon'));
    $('cam-search').value='zzzz';$('cam-search').oninput();
    assert.equal($('cam-empty').hidden,false);
    $('cam-reset').onclick();
    assert.equal($('cam-empty').hidden,true);
    assert.match($('cam-count').textContent,/^685 webcams/);
    assert.equal($('cam-back').hidden,false);
    gallery.enter();
    assert.equal($('cam-back').hidden,true);
});

test('Les filtres départementaux couvrent le catalogue et les nouveaux raccourcis respectent les domaines',()=>{
    const {gallery,$}=setup();
    gallery.enter();
    for(const [name,count] of [['Haute-Savoie',298],['Savoie',164],['Ain',23],['Jura',30],['Doubs',7],['Suisse',129],['Italie',34],['Val d’Arly',9]]){
        $('cam-area').value=name;$('cam-area').onchange();
        assert.equal($('cam-count').textContent.split(' ')[0],String(count),name);
    }
    assert.deepEqual(views('flumet-st-nicolas-la-chapelle').map(c=>c.town),['Flumet']);
    assert.equal(views('la-giettaz')[0].title,'Tête du Torraz');
    assert.equal(views('notre-dame-de-bellecombe').length,4);
    assert.ok(views('monts-jura').some(c=>c.title==='La Vattay'));
    assert.equal(views('fond-les-saisies')[0].title,'Domaine nordique · biathlon');
    assert.ok(views('les-plans-dhotonnes-plateau-de-retord').some(c=>c.title==='Plateau de Retord'));
    for(const c of catalog.cameras.filter(c=>c.imageOnly)){
        const policy=fs.readFileSync(require.resolve('../app/src/main/assets/web/index.html'),'utf8').match(/img-src [^;]+/)[0];
        assert.ok(policy.includes(new URL(catalog.photo(c,true)).origin));
    }
});

test('Le bas de chaque fiche reprend uniquement ses vues, indépendamment des filtres de la galerie',()=>{
    const {gallery,$}=setup();
    $('cam-search').value='Annecy';$('cam-area').value='Lac d’Annecy';
    for(const s of stations){
        const selection=catalog.forStation(s);
        gallery.stationPreview(selection);
        assert.equal($('snow-cameras').hidden,!selection.views.length,s.id);
        const ids=[...$('snow-camera-grid').innerHTML.matchAll(/data-camera="(\d+)"/g)].map(m=>Number(m[1]));
        assert.deepEqual(ids,selection.views.map(c=>catalog.cameras.indexOf(c)),s.id);
        gallery.leave();
        assert.equal($('snow-camera-grid').innerHTML,'');
    }
    gallery.enter();
    assert.equal($('cam-search').value,'Annecy');
    assert.equal($('cam-area').value,'Lac d’Annecy');
    assert.match($('cam-grid').innerHTML,/Annecy/);
});

test('Le filtre nordique reprend les vues directes, sans les panoramas voisins ni les pistes alpines',()=>{
    const {gallery,$}=setup();
    gallery.enter();
    $('cam-area').value='nordic';$('cam-area').onchange();
    const ids=new Set([...$('cam-grid').innerHTML.matchAll(/data-camera="(\d+)"/g)].map(m=>Number(m[1])));
    for(const s of stations.filter(s=>s.kind==='fond')){
        const selection=catalog.forStation(s);
        for(const cam of selection.views)assert.ok(ids.has(catalog.cameras.indexOf(cam)),s.id);
    }
    assert.ok(views('fond-val-ferret').every(c=>/Val Ferret/.test(c.title)));
    assert.ok(views('courmayeur').every(c=>!ids.has(catalog.cameras.indexOf(c))));
    assert.equal(views('fond-vallee-de-chamonix').length,2);
    assert.ok(views('fond-plaine-joux-les-brasses').every(c=>/Foyer nordique/.test(c.title)));
    assert.deepEqual(views('fond-chateau-doex'),[]);
    $('cam-search').value='Naves';$('cam-search').oninput();
    assert.match($('cam-grid').innerHTML,/Tovet/);
    assert.equal($('cam-count').textContent,'1 webcam · 1 lieu');
    gallery.leave();
});

test('Les images des nouveaux diffuseurs sont autorisées par la politique de la WebView',()=>{
    const html=fs.readFileSync(require.resolve('../app/src/main/assets/web/index.html'),'utf8');
    const policy=html.match(/connect-src [^;]+/)[0];
    for(const cam of catalog.cameras.filter(c=>c.image&&!c.imageOnly)){
        for(const large of [false,true]){
            const u=new URL(catalog.photo(cam,large));
            if(u.hostname==='appassets.androidplatform.net'){assert.match(u.pathname,/^\/live\/(?:naves|inforoute\/(?:74|39)\/[1-9]\d*)\.jpg$/);continue;}
            if(u.hostname==='backend.roundshot.com'){
                assert.match(u.pathname,/^\/cams\/(?:\d+|[0-9a-f]{32})\/(thumbnail|medium)$/);
                assert.ok(policy.includes('https://*.roundshot.com'));
            }else assert.ok(policy.includes(u.origin),u.origin);
        }
    }
});

test('Le filtre LIVE se combine avec le secteur et la recherche, sans fuite vers les fiches',()=>{
    const {gallery,$}=setup();
    function shown(){
        return [...$('cam-grid').innerHTML.matchAll(/data-camera="(\d+)"/g)].map(m=>catalog.cameras[m[1]]);
    }
    gallery.enter();
    assert.equal(($('cam-grid').innerHTML.match(/cam-live-badge/g)||[]).length,38);
    assert.doesNotMatch($('cam-grid').innerHTML,/iframe|\.m3u8|<video/);
    $('cam-live-filter').onclick();
    assert.equal(shown().length,38);
    assert.ok(shown().every(c=>c.live));
    $('cam-area').value='Haute-Savoie';$('cam-area').onchange();
    assert.equal(shown().length,7);
    $('cam-search').value='Cordon';$('cam-search').oninput();
    assert.equal(shown().length,1);
    assert.deepEqual(shown()[0].stationIds,[]);
    gallery.leave();gallery.enter(station('cordon'));
    assert.equal(shown().length,4);
    assert.equal($('cam-live-filter').hidden,true);
    assert.doesNotMatch($('cam-grid').innerHTML,/cam-live-badge|Les Miaz/);
    gallery.leave();gallery.enter();
    assert.equal(shown().length,1);
    assert.match(shown()[0].title,/Les Miaz/);
    $('cam-reset').onclick();
    $('cam-search').value='live les gets';$('cam-search').oninput();
    assert.equal(shown().length,2);
    assert.ok(shown().every(c=>c.live&&c.stationIds.includes('les-gets')));
    gallery.leave();gallery.enter(station('les-arcs-bourg-st-maurice'));
    $('cam-live-filter').onclick();
    assert.equal(shown().length,3);
    assert.ok(shown().every(c=>c.live&&c.stationIds.includes('les-arcs-bourg-st-maurice')));
});
