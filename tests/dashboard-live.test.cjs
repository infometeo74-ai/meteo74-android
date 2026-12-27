const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const dir='../app/src/main/assets/web/';
const catalog=require(dir+'webcam-catalog');
const panel=require(dir+'stations-panel');
const script=name=>fs.readFileSync(require.resolve(dir+name),'utf8');
const read=(id,change={})=>({id,name:'Annecy–Meythet',source:'Météo-France · LiveStation',
    alt:455,time:Date.now()-30000,lat:45.93,lon:6.09,values:{temp:5.9,wind:2.9,humidity:95,gust:5.8},...change});

function setup(){
    const log=[],saved=new Map(),nodes=new Map();
    const element=()=>({dataset:{},children:[],isConnected:true,addEventListener(){},replaceChildren(){this.innerHTML='';},
        removeAttribute(key){delete this[key];},querySelectorAll(){return [];},querySelector(key){return this[key]??=element();}});
    const $=id=>{if(!nodes.has(id))nodes.set(id,element());return nodes.get(id);};
    const node=element();
    Object.defineProperty(node,'firstElementChild',{get(){return this.innerHTML?this.querySelector('.content'):null;}});
    const ctx={
        $,icon:()=>'',escape:s=>s,normalize:s=>s.toLowerCase(),catalog,
        openDialog(id){$(id).open=true;log.push(id);},
        liveStations:{peek:()=>ctx.data,get:async force=>log.push(force)},
        storage:{get:(k,d)=>saved.get(k)??d,set:(k,v)=>saved.set(k,v)},
        observations:{focusStation:s=>{log.push(s.id);return true;}},
        switchView:view=>log.push(view),toast:s=>log.push(s)
    };
    $('cam-dialog').close=()=>{$('cam-dialog').open=false;};
    const root={document:{hidden:false},MeteoWebcamCatalog:catalog,MeteoStationsPanel:panel,
        MeteoWebcamLive:{create:()=>({open:c=>log.push(c.live?.type),suspend(){},playing:()=>true})},
        // Keep thumbnails offscreen until observed. Opening a video-only tile
        // must never fetch an unrelated image or load a video ahead of time.
        IntersectionObserver:class{observe(){} unobserve(){} disconnect(){}},
        fetch(){throw Error('unplanned request');}
    };
    vm.runInNewContext(script('webcams'),root);
    vm.runInNewContext(script('dashboard-live'),root);
    ctx.webcams=root.MeteoWebcams.create(ctx);
    return {api:root.DashboardLive.create(ctx),ctx,log,node,$};
}

test('Caméras du tableau de bord · référence stable, choix LIVE et ouverture du bon lecteur au toucher',async()=>{
    const {api,node,log,$}=setup();
    const choices=api.choices('cam');
    assert.equal(choices.length,catalog.cameras.length);
    assert.equal(new Set(choices.map(c=>c.id)).size,choices.length);
    assert.equal(choices.filter(c=>c.sub.startsWith('LIVE · ')).length,catalog.cameras.filter(c=>c.live).length);
    const choice=choices.find(c=>c.name==='Genève'&&c.sub.includes('SIG'));
    const tile={kind:'cam',ref:choice.id,size:'s'};
    api.render(node,tile);api.render(node,tile);
    assert.match(node.innerHTML,/dl-stream/);
    assert.match(node.innerHTML,/LIVE/);
    assert.deepEqual(log,[]);
    api.suspend();await api.refresh();
    await api.open(tile);
    assert.deepEqual(log,['cam-dialog','hls']);
    assert.equal($('cam-title').textContent,'Genève');
    assert.equal($('cam-dialog').open,true);
    api.remove(node);
    assert.equal(node.innerHTML,'');
    assert.equal($('cam-dialog').open,false);
});

test('Les capteurs partagent le filtre de qualité du panneau et la mesure choisie ouvre la carte',async()=>{
    const {api,ctx,node,log}=setup();
    ctx.data={stations:[read('mf-a'),read('mf-old',{time:Date.now()-91*60000}),read('mf-bad',{tempUse:'excluded'})]};
    assert.deepEqual(api.choices('sensor').map(c=>c.id),['mf-a']);
    const tile={kind:'sensor',ref:'mf-a',size:'l'};
    api.render(node,tile);
    for(const text of ['Annecy–Meythet','5,9','95 %','455 m','2,9 km/h','5,8 km/h'])assert.ok(node.innerHTML.includes(text));
    api.open(tile);
    assert.deepEqual(log,['map','mf-a']);
    ctx.data={stations:[read('mf-a',{values:{temp:0,humidity:0},tempUse:'indicative'})]};
    await api.refresh(true);
    assert.match(node.innerHTML,/0 %/);
    assert.match(node.innerHTML,/Indicatif/);
    assert.doesNotMatch(node.innerHTML,/5,9|Rafales/);
    ctx.data={stations:[]};await api.refresh(false);
    assert.match(node.innerHTML,/Annecy–Meythet/);
    assert.match(node.innerHTML,/Relevé récent indisponible/);
    api.open(tile);assert.match(log.at(-1),/Aucun relevé récent/);
});

test('Un chargement tardif ne peut pas écraser la nouvelle tuile ou la mettre à jour en arrière-plan',async()=>{
    const {api,ctx,node}=setup();
    let done;
    ctx.liveStations.get=()=>new Promise(resolve=>{done=resolve;});
    ctx.data={stations:[read('mf-a')]};
    const tile={kind:'sensor',ref:'mf-a',size:'m'};
    api.render(node,tile);
    let task=api.refresh(false);
    api.suspend();
    ctx.data={stations:[]};
    done();await task;
    assert.match(node.innerHTML,/5,9/);
    task=api.refresh(true);
    api.render(node,{kind:'cam',size:'s',ref:'Salève · Téléphérique · vue sur le Genevois'});
    done();await task;
    assert.match(node.innerHTML,/Salève/);
    assert.doesNotMatch(node.innerHTML,/Météo-France/);
});

test('Arrêt hors de la zone visible et durant l’édition, sans relance lors des déplacements et redimensionnements',async()=>{
    const {ctx,node}=setup();
    const visible=new Set(),timeouts=new Set(),callbacks=[];
    const streams=[];
    const root={document:{hidden:false},MeteoWebcamCatalog:catalog,
        setTimeout(cb){timeouts.add(cb);return cb;},
        clearTimeout(cb){timeouts.delete(cb);},
        IntersectionObserver:class{
            constructor(cb){callbacks.push(cb);}
            observe(target){visible.add(target);}
            unobserve(target){visible.delete(target);}
        },
        MeteoWebcamLive:{stream(box,c,options){
            const s={camera:c,options,close(){this.closed=true;}};
            streams.push(s);options.waiting();return s;
        }}
    };
    vm.runInNewContext(script('dashboard-live'),root);
    const api=root.DashboardLive.create(ctx);
    const tile={kind:'cam',ref:'Genève · Jet d’eau · Vue des SIG',size:'m'};
    api.render(node,tile);
    const target=node.firstElementChild;
    target.classList={replace(){}};
    const intersect=(...states)=>callbacks[0](states.map(state=>({target,isIntersecting:state,intersectionRatio:state?1:0})));
    assert.ok(visible.has(target));
    assert.equal(streams.length,0);
    intersect(true);
    assert.equal(streams.length,1);
    assert.equal(streams[0].options.preview,true);
    streams[0].options.ready();
    assert.equal(target.dataset.feed,'playing');
    intersect(false,true);
    api.render(node,{...tile,size:'s'});
    await api.refresh(true);
    assert.equal(streams.length,1);
    assert.equal(streams[0].closed,undefined);
    api.editing(true);
    assert.ok(streams[0].closed);
    api.editing(false);
    assert.equal(streams.length,2);
    intersect(false);
    assert.ok(streams[1].closed);
    intersect(true);
    streams[2].options.failed();
    assert.equal(target.dataset.feed,'failed');
    assert.equal(timeouts.size,1);
    await api.refresh(false);
    assert.equal(streams.length,3);
    await api.refresh(true);
    assert.equal(streams.length,4);
    assert.equal(timeouts.size,0);
    api.suspend();
    assert.ok(streams[3].closed);
    intersect(true);
    assert.equal(streams.length,4);
    assert.equal(visible.size,0);
    await api.refresh(false);
    intersect(true);
    assert.equal(streams.length,5);
    api.remove(node);
    assert.ok(streams[4].closed);
    assert.equal(visible.size,0);
});
