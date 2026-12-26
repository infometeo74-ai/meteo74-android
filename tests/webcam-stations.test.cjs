const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const catalog=require('../app/src/main/assets/web/webcam-catalog.js');
const {stations}=require('../app/src/main/assets/web/snow-stations.js');
const {normalizeSearch}=require('../app/src/main/assets/web/core.js');
const src=fs.readFileSync(require.resolve('../app/src/main/assets/web/webcams.js'),'utf8');
const station=id=>stations.find(s=>s.id===id);
const views=id=>catalog.forStation(station(id)).views;

test('Webcams du catalogue sans doublons et couverture des 114 fiches',()=>{
    for(const s of stations){
        const {views,nearby}=catalog.forStation(s);
        assert.ok(views.length,s.id);
        assert.equal(typeof nearby,'boolean');
        assert.equal(new Set(views).size,views.length);
        assert.ok(views.every(c=>catalog.cameras.includes(c)),s.id);
    }
});

test('Les domaines composés et les pistes de fond ouvrent leur point de vue précis',()=>{
    assert.deepEqual(views('praz-de-lyssommand').map(c=>c.town),['Praz de Lys','Sommand']);
    assert.deepEqual(views('fond-les-confins').map(c=>c.title),['Plateau des Confins']);
    assert.deepEqual(views('fond-megeve-la-livraz').map(c=>c.title),['La Livraz']);
    assert.equal(views('chamonix-mont-blanc')[0].title,'Le Brévent');
    assert.ok(views('chamonix-mont-blanc').some(c=>c.town==='Argentière'));
    assert.ok(views('chamonix-mont-blanc').some(c=>c.town==='Vallorcine'));
    assert.deepEqual(views('fond-plaine-joux-les-brasses').map(c=>c.town),['Les Brasses']);
    assert.deepEqual(views('passy-plaine-joux').map(c=>c.town),['Passy','Passy']);
    assert.deepEqual(views('abondance').map(c=>c.town),['Abondance','Abondance']);
    for(const id of ['cordon','fond-orange','lullin-col-du-feu','mont-saxonnex','fond-val-de-tamie'])
        assert.equal(catalog.forStation(station(id)).nearby,true);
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
    assert.equal($('cam-nearby').hidden,true);
    assert.equal($('cam-back-label').textContent,'Chamonix-Mont-Blanc');
    assert.match($('cam-grid').innerHTML,/Le Brévent/);
    assert.doesNotMatch($('cam-grid').innerHTML,/Annecy/);
    $('cam-search').value='brevent';$('cam-search').oninput();
    gallery.suspend();gallery.refresh(true);
    assert.equal($('cam-count').textContent,'1 webcam · 1 lieu');
    assert.doesNotMatch($('cam-grid').innerHTML,/Argentière/);
    $('cam-switch').onclick();
    assert.match($('cam-count').textContent,/^347 webcams/);
    assert.equal($('cam-area-label').hidden,false);
    $('cam-switch').onclick();
    assert.match($('cam-count').textContent,/^14 webcams/);
    $('cam-back').onclick();
    assert.equal(returned(),1);
    gallery.leave();gallery.enter();
    assert.equal($('cam-back').hidden,true);
    assert.equal($('cam-switch').hidden,true);
    assert.equal($('cam-search').value,'Annecy');
    assert.equal($('cam-area').value,'Lac d’Annecy');
    assert.equal($('cam-grid').innerHTML,original);
});

test('Les vues voisines sont signalées, la galerie complète reste joignable après une recherche sans résultat',()=>{
    const {gallery,$}=setup();
    gallery.enter(station('cordon'));
    assert.equal($('cam-nearby').hidden,false);
    assert.match($('cam-grid').innerHTML,/Combloux/);
    $('cam-search').value='zzzz';$('cam-search').oninput();
    assert.equal($('cam-empty').hidden,false);
    $('cam-reset').onclick();
    assert.equal($('cam-nearby').hidden,true);
    assert.equal($('cam-empty').hidden,true);
    assert.match($('cam-count').textContent,/^347 webcams/);
    assert.equal($('cam-back').hidden,false);
    gallery.enter();
    assert.equal($('cam-back').hidden,true);
});

test('Les filtres départementaux couvrent le catalogue et les nouveaux raccourcis respectent les domaines',()=>{
    const {gallery,$}=setup();
    gallery.enter();
    for(const [name,count] of [['Haute-Savoie',166],['Savoie',72],['Ain',11],['Jura',15],['Doubs',2],['Suisse',62],['Italie',19],['Val d’Arly',8]]){
        $('cam-area').value=name;$('cam-area').onchange();
        assert.equal($('cam-count').textContent.split(' ')[0],String(count),name);
    }
    assert.deepEqual(views('flumet-st-nicolas-la-chapelle').map(c=>c.town),['Flumet']);
    assert.equal(views('la-giettaz')[0].title,'Tête du Torraz');
    assert.equal(views('notre-dame-de-bellecombe').length,3);
    assert.ok(views('monts-jura').some(c=>c.title==='La Vattay'));
    assert.equal(views('fond-les-saisies')[0].title,'Domaine nordique · biathlon');
    assert.equal(catalog.forStation(station('les-plans-dhotonnes-plateau-de-retord')).nearby,false);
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
        if(ids.length)assert.equal($('snow-camera-nearby').hidden,!selection.nearby,s.id);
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
        if(!selection.nearby)for(const cam of selection.views)assert.ok(ids.has(catalog.cameras.indexOf(cam)),s.id);
    }
    assert.ok(views('fond-val-ferret').every(c=>/Val Ferret/.test(c.title)));
    assert.ok(views('courmayeur').every(c=>!ids.has(catalog.cameras.indexOf(c))));
    assert.equal(views('fond-vallee-de-chamonix').length,2);
    assert.ok(views('fond-plaine-joux-les-brasses').every(c=>/Foyer nordique/.test(c.title)));
    assert.ok(catalog.forStation(station('fond-chateau-doex')).nearby);
    $('cam-search').value='Naves';$('cam-search').oninput();
    assert.match($('cam-grid').innerHTML,/Tovet/);
    assert.equal($('cam-count').textContent,'1 webcam · 1 lieu');
    gallery.leave();
});

test('Les images des nouveaux diffuseurs sont autorisées par la politique de la WebView',()=>{
    const html=fs.readFileSync(require.resolve('../app/src/main/assets/web/index.html'),'utf8');
    const policy=html.match(/connect-src [^;]+/)[0];
    for(const cam of catalog.cameras.filter(c=>!c.imageOnly)){
        for(const large of [false,true]){
            const u=new URL(catalog.photo(cam,large));
            if(u.hostname==='appassets.androidplatform.net'){assert.equal(u.pathname,'/live/naves.jpg');continue;}
            if(u.hostname==='backend.roundshot.com'){
                assert.match(u.pathname,/^\/cams\/\d+\/(thumbnail|medium)$/);
                assert.ok(policy.includes('https://*.roundshot.com'));
            }else assert.ok(policy.includes(u.origin),u.origin);
        }
    }
});
