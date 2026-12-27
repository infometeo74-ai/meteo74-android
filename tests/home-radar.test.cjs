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
function setup(){
    const nodes=new Map(),workers=[],shown=[];
    const el=()=>({style:{},clientWidth:320,clientHeight:195,setAttribute(k,v){this[k]=v;},
        append(...children){for(const node of children)node.parentNode=this;}});
    const $=id=>{if(!nodes.has(id))nodes.set(id,el());return nodes.get(id);};
    const map={setView(){return this;},createPane:el,attributionControl:{setPrefix(){}},invalidateSize(){},
        getPixelBounds:()=>({min:{x:12,y:15}}),getSize:()=>({x:320,y:195}),containerPointToLayerPoint:()=>[0,0]};
    const state={now:rows.at(-1).time*1000,calls:0};
    const ctx={document:{createElement:el},Date:{now:()=>state.now},AbortController,navigator:{onLine:true},
        OffscreenCanvas:true,createImageBitmap:true,L:{map:()=>map,DomUtil:{setPosition(){}}},
        MeteoMapPlaces:{attach:()=>()=>{}},performance:{now:()=>0},cancelAnimationFrame(){},requestAnimationFrame:()=>1,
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
    const radar={async localFrames(){state.calls++;return rows;}};
    const view=ctx.MeteoHomeRadar.create({$,icon:id=>id,radar,storage:{get:(_,v)=>v},open:p=>state.open=p});
    return {$,state,workers,view,shown};
}
test('Seule la dernière image est chargée avant lecture. Annuler puis reprendre ne perd aucune mesure',async()=>{
    const {view,workers,$,state,shown}=setup();
    view.update(entry);await flush();
    const w=workers[0];assert.equal(w.frames.length,1);
    w.reply(0);assert.deepEqual(shown,[rows.at(-1).time]);
    view.update(entry);await flush();assert.equal(state.calls,1);
    const play=$('local-play');
    play.onclick();assert.equal(w.frames.length,3);
    play.onclick();w.reply(1);w.reply(2);assert.equal(w.frames.length,3);
    play.onclick();for(let i=3;i<7;i++)w.reply(i);
    assert.equal(new Set(w.frames.map(m=>m.frame.time)).size,7);
    assert.equal(shown.at(-1),rows.at(-7).time);
    play.onclick();assert.equal(play['aria-pressed'],'false');
    $('local-open').onclick();assert.equal(state.open,entry.place);
    view.stop();assert.equal(w.stopped,true);assert.equal($('local-radar').hidden,true);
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
