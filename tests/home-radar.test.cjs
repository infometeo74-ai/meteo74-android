const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {recent,locationOf}=require('../app/src/main/assets/web/home-radar');
const source=fs.readFileSync(require.resolve('../app/src/main/assets/web/home-radar'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const entry={place:{name:'Reignier-Ésery',latitude:46.1368,longitude:6.2702}};
const station={name:'Les Confins',areas:[{points:[[45.92,6.47,1420]]}]};
const rows=Array.from({length:25},(_,i)=>({time:12000+300*i}));

test('Le radar suit le lieu principal, ou le départ d’un site isolé, sans inventer une position',()=>{
    assert.equal(locationOf({...entry,station}),entry.place);
    assert.deepEqual(locationOf({station}),{name:'Les Confins',latitude:45.92,longitude:6.47});
    assert.equal(locationOf({key:'location'}),null);
    assert.equal(locationOf({station:{}}),null);
    assert.equal(locationOf({place:{latitude:0,longitude:190}}),null);
});
test('Sept mesures au maximum, sans remplir les trous ni afficher une mesure périmée ou future',()=>{
    const now=rows.at(-1).time;
    assert.deepEqual(recent(rows,now),rows.slice(-7));
    assert.deepEqual(recent(rows,now+1801),[]);
    assert.deepEqual(recent([],now),[]);
    assert.deepEqual(recent(rows,now-90),rows.slice(-8,-1));
    const gap=rows.filter((_,i)=>i!==22);
    assert.deepEqual(recent(gap,now),gap.slice(-6));
});
function setup(observed=false){
    const nodes=new Map(),workers=[],shown=[];
    const el=()=>({style:{},clientWidth:320,clientHeight:195,setAttribute(k,v){this[k]=v;},
        append(...children){for(const node of children)node.parentNode=this;}});
    const $=id=>{if(!nodes.has(id))nodes.set(id,el());return nodes.get(id);};
    const map={setView(){return this;},createPane:el,attributionControl:{setPrefix(){}},invalidateSize(){},
        getPixelBounds:()=>({min:{x:12,y:15}}),getSize:()=>({x:$('local-map').clientWidth,y:$('local-map').clientHeight}),containerPointToLayerPoint:()=>[0,0]};
    const state={now:rows.at(-1).time*1000,calls:0,elapsed:0,rows};
    const ctx={document:{createElement:el},Date:{now:()=>state.now},AbortController,navigator:{onLine:true},
        OffscreenCanvas:true,createImageBitmap:true,L:{map:()=>map,DomUtil:{setPosition(){}}},
        MeteoMapPlaces:{attach:()=>()=>{}},performance:{now:()=>state.elapsed},cancelAnimationFrame(){state.tick=null;},requestAnimationFrame:f=>{state.tick=f;return 1;},
        IntersectionObserver:observed?class {
            constructor(cb){state.visible=(...values)=>cb(values.map(v=>({isIntersecting:v,intersectionRatio:v?1:0})));}
            observe(){}
        }:null,
        ResizeObserver:class {
            constructor(cb){state.resize=(w,h)=>{Object.assign($('local-map'),{clientWidth:w,clientHeight:h});cb();};}
            observe(){}
        },
        RadarPlayback:{...require('../app/src/main/assets/web/radar-playback'),createPainter:()=>({clear(){},show(m){shown.push(m.key);}})},
        Worker:class {
            constructor(){this.frames=[];workers.push(this);}
            postMessage(m){if(m.type==='frame')this.frames.push(m);}
            terminate(){this.stopped=true;}
            reply(i,props={}){
                const m=this.frames[i];
                this.onmessage({data:{...m,key:m.frame.time,image:{},...props}});
            }
        }};
    vm.runInNewContext(source,ctx);
    const radar={async localFrames(signal){state.calls++;state.signal=signal;return state.rows;}};
    const view=ctx.MeteoHomeRadar.create({$,icon:id=>id,radar,storage:{get:(_,v)=>v},open:p=>state.open=p});
    return {$,state,workers,view,shown,doc:ctx.document};
}
test('Lecture automatique des sept relevés dans l’ordre dès réception, même sans toucher le bouton',async()=>{
    const {view,workers,$,state,shown}=setup();
    view.update(entry);await flush();
    const w=workers[0];assert.equal(w.frames.length,1);
    w.reply(0);assert.deepEqual(shown,[rows.at(-1).time]);
    assert.equal(w.frames.length,3);
    const play=$('local-play');
    assert.equal(play['aria-pressed'],'true');
    assert.equal(play['aria-busy'],'true');
    view.update(entry);await flush();assert.equal(state.calls,1);
    for(let i=1;i<7;i++)w.reply(i);
    assert.equal(play['aria-busy'],'false');
    assert.equal(new Set(w.frames.map(m=>m.frame.time)).size,7);
    assert.equal(shown.at(-1),rows.at(-7).time);
    for(let i=1;i<8;i++){
        state.elapsed+=850;state.tick();state.elapsed+=34;state.tick();
        assert.equal(shown.at(-1),rows.at(-7+i%7).time);
    }
    play.onclick();assert.equal(play['aria-pressed'],'false');assert.equal(state.tick,null);
    $('local-open').onclick();assert.equal(state.open,entry.place);
    view.stop();assert.equal(w.stopped,true);assert.equal($('local-radar').hidden,true);
});
test('Interruption du chargement, retour automatique puis pause volontaire et reprise',async()=>{
    const {view,workers,$,state,shown}=setup(true);
    view.update(entry);await flush();assert.equal(state.calls,0);
    state.visible(true);await flush();
    const w=workers[0],play=$('local-play');w.reply(0);w.reply(1);
    state.visible(false);assert.equal(w.stopped,true);
    let staleClosed=false;
    w.reply(2,{image:{close(){staleClosed=true;}}});assert.equal(staleClosed,true);
    assert.equal(shown.at(-1),rows.at(-1).time);
    state.visible(true);await flush();
    const w2=workers[1];
    for(let i=0;i<5;i++)w2.reply(i);
    assert.equal(state.calls,1);
    assert.equal(play['aria-pressed'],'true');
    assert.equal(shown.at(-1),rows.at(-7).time);
    state.visible(false);assert.equal(state.tick,null);
    assert.equal(shown.at(-1),rows.at(-1).time);
    state.visible(true);assert.equal(play['aria-pressed'],'true');
    play.onclick();assert.equal(state.tick,null);
    state.visible(false);state.visible(true);view.update(entry);await flush();
    assert.equal(play['aria-pressed'],'false');assert.equal(state.tick,null);
    play.onclick();assert.equal(play['aria-pressed'],'true');
    assert.equal(workers.length,2);
});
test('Le déplacement dans la grille au lancement peut livrer deux intersections groupées',async()=>{
    const {view,state,$,workers}=setup(true);
    view.update(entry);
    state.visible(false,true);await flush();
    assert.equal(state.calls,1);
    workers[0].reply(0);assert.equal($('local-play')['aria-pressed'],'true');
    state.visible(true,false);assert.equal(workers[0].stopped,true);
    assert.equal($('local-play')['aria-pressed'],'false');
});
test('La pause manuelle annule aussi les requêtes en cours sans effacer la dernière carte',async()=>{
    const {view,workers,$,shown}=setup();
    view.update(entry);await flush();
    workers[0].reply(0);$('local-play').onclick();
    assert.equal(workers[0].stopped,true);
    assert.equal(shown.at(-1),rows.at(-1).time);
    $('local-play').onclick();
    for(let i=0;i<6;i++)workers[1].reply(i);
    assert.equal(shown.at(-1),rows.at(-7).time);
    assert.equal($('local-play')['aria-busy'],'false');
});
test('Aucune lecture sur un relevé unique, un doublon ou un historique entièrement manquant',async()=>{
    const {view,workers,$,state,shown}=setup();
    state.rows=[rows.at(-1),rows.at(-1)];
    view.update(entry);await flush();workers[0].reply(0);
    assert.equal($('local-play').disabled,true);assert.equal(workers[0].frames.length,1);
    state.rows=rows;view.update(entry,true);await flush();
    for(let i=0;i<6;i++)workers[1].reply(i,{type:'error'});
    assert.equal($('local-play')['aria-pressed'],'false');
    assert.equal(shown.at(-1),rows.at(-1).time);assert.equal($('local-retry').hidden,true);
    view.update(entry);await flush();assert.equal(workers.length,2);
});
test('Réutilise les six observations communes entre deux catalogues et libère la plus ancienne',async()=>{
    const {view,workers,state,shown}=setup();
    view.update(entry);await flush();
    let closed=0;
    for(let i=0;i<7;i++)workers[0].reply(i,{image:{close(){closed++;}}});
    state.now+=300000;state.rows=[...rows,{time:state.now/1000}];
    view.update(entry);await flush();
    assert.equal(closed,1);
    workers[1].reply(0);
    assert.equal(workers[1].frames.length,1);
    assert.equal(shown.at(-1),rows.at(-6).time);
    view.stop();assert.equal(closed,7);
});
test('Le défilement, l’édition et le changement de taille ne déclenchent pas de travail hors écran',async()=>{
    const {view,workers,$,state,doc}=setup(true);
    view.update(entry);state.visible(true);await flush();
    const first=state.signal;
    state.visible(false);assert.ok(first.aborted);
    view.editing(true);state.visible(true);view.update(entry);await flush();
    assert.equal(state.calls,1);
    view.editing(false);view.update(entry);await flush();
    for(let i=0;i<7;i++)workers[1].reply(i);
    assert.equal($('local-play')['aria-pressed'],'true');
    view.editing(true);state.resize(140,120);view.update(entry);await flush();
    assert.equal(state.calls,2);assert.equal(state.tick,null);
    view.editing(false);view.update(entry);await flush();assert.equal(state.calls,3);
    for(let i=0;i<7;i++)workers[2].reply(i);
    doc.hidden=true;state.tick();assert.equal(state.tick,null);
    state.resize(360,440);assert.equal(state.calls,3);
    doc.hidden=false;view.update(entry);await flush();
    assert.equal(state.calls,4);
    view.stop();view.update(entry);await flush();
    workers[4].reply(0);assert.equal($('local-play')['aria-pressed'],'true');
});
test('Changement de lieu, requête tardive, couverture absente, perte et retour du réseau',async()=>{
    const {view,workers,shown,$}=setup();
    view.update(entry);await flush();
    view.update({station});await flush();
    let closed=false;
    workers[0].reply(0,{image:{close(){closed=true;}}});
    assert.equal(closed,true);
    assert.equal($('local-name').textContent,station.name);
    workers[1].reply(0,{uncovered:true});
    assert.equal($('local-time').textContent,'Zone non couverte');
    assert.equal(shown.length,0);
    $('local-retry').onclick();await flush();
    workers[2].reply(0);view.offline();
    assert.equal($('local-time').textContent,'Radar hors connexion');
    view.update({station},true);await flush();workers[3].reply(0);
    assert.equal($('local-retry').hidden,true);
    assert.equal(shown.length,2);
});
