const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const player=fs.readFileSync(require.resolve('../app/src/main/assets/web/radar-player.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));

function setup(){
    const state={now:Date.UTC(2026,11,20,10),calls:0,moves:0,requests:[],prepared:[],images:[]};
    const web=new Map(),node=()=>({
        style:{},dataset:{},setAttribute(k,v){this[k]=v;},addEventListener(){},appendChild(){},classList:{toggle(){}},
        getContext:()=>({clearRect(){}})
    });
    const $=id=>{if(!web.has(id))web.set(id,node());return web.get(id);};
    const map={
        on(){},closePopup(){},invalidateSize(){},createPane:node,getPane:node,
        setView(){state.moves++;return this;},fitBounds(){state.moves++;},
        attributionControl:{setPrefix(){},addAttribution(){}},
        getSize:()=>({x:320,y:480}),getPixelBounds:()=>({min:{x:0,y:0}}),getZoom:()=>9,unproject:()=>({})
    };
    const ctx={
        URL,AbortController,setTimeout:(fn,ms)=>state.hold&&ms===3000?setImmediate(fn):setTimeout(fn,ms),clearTimeout,Date:{now:()=>state.now},document:{createElement:node},
        L:{map:()=>map,circleMarker(){}},MeteoMapPlaces:{attach(){}},fetch:async()=>{throw Error();},
        RadarColors:{intensityBands:[]},RadarPlayback:{...require('../app/src/main/assets/web/radar-playback.js'),createPainter:()=>({clear(){}})},
        RadarRender:{engine:send=>message=>{
            if(message.type==='prepare')state.prepared.push(message.view);
            if(message.type==='frame'){
                state.requests.push(message.frame.time);state.images.push(message.frame);
                send({type:state.imageError?'error':'frame',key:message.frame.time,id:message.id,image:{}});
            }
        }},
        setInterval(fn){state.poll=fn;},requestAnimationFrame:()=>1,cancelAnimationFrame(){},
        FranceRadar:{loadFrames:async()=>{
            if(state.hold)await state.hold;
            if(state.franceError)throw Error();
            return (state.franceTimes||state.times).map(time=>({url:'fr-'+time,operaUrl:'local-'+time,time}));
        }},
        SwissRadar:{loadFrames:async()=>{
            state.calls++;
            if(state.error)throw Error();
            return state.times.map(time=>({url:'image-'+time,time}));
        }}
    };
    ctx.window=ctx;
    vm.runInNewContext(player,ctx);
    state.times=[state.now/1000-300,state.now/1000];
    state.$=$;state.saved={};
    state.radar=ctx.MeteoRadar.create({$,place:()=>null,storage:{get:(_,v)=>v,set(k,v){state.saved[k]=v;}},icon:()=>'',fetchJSON:async()=>state.europe});
    return state;
}

test('radar resumes on the current catalogue without downloading obsolete frames or moving the map',async()=>{
    const s=setup();
    s.radar.enter();await flush();
    assert.deepEqual(s.requests,s.times);
    s.$('radar-play').onclick();
    s.radar.suspend();s.now+=4*3600000;s.poll();await flush();
    assert.equal(s.calls,1);
    s.times=[s.now/1000-300,s.now/1000];s.requests=[];
    s.radar.resume();s.radar.resume();await flush();
    assert.equal(s.calls,2);
    assert.deepEqual(s.requests,s.times);
    assert.equal(s.moves,1);
    assert.equal(s.$('radar-range').max,s.now/1000);
    s.radar.refresh();await flush();
    assert.equal(s.prepared.length,2);
    assert.equal(s.requests.length,2);
    assert.equal(s.$('radar-play')['aria-pressed'],'false');
    s.$('radar-snow').onchange({target:{checked:true}});await flush();
    s.radar.refresh();await flush();
    assert.equal(s.prepared.at(-1).renewModel,true);
    assert.equal(s.moves,1);
});

test('a repeated radar catalogue ages visibly, rejects time regressions and recovers after failure',async()=>{
    const s=setup();
    s.radar.enter();await flush();
    s.now+=31*60000;s.poll();await flush();
    assert.match(s.$('radar-message').textContent,/Données anciennes/);
    const last=s.times.at(-1);
    s.times=[last-600];s.now+=60000;s.poll();await flush();
    assert.equal(s.$('radar-range').max,last);
    assert.match(s.$('radar-message').textContent,/Actualisation du radar impossible/);
    s.radar.suspend();s.error=true;s.now+=4*3600000;s.radar.resume();await flush();
    assert.equal(s.$('radar-time').textContent,'—');
    assert.equal(s.$('retry-radar').hidden,false);
    assert.equal(s.requests.length,2);
    s.error=false;s.now+=60000;s.times=[s.now/1000];s.poll();await flush();
    assert.equal(s.$('radar-range').max,s.now/1000);
    assert.equal(s.$('retry-radar').hidden,true);
    assert.doesNotMatch(s.$('radar-message').textContent,/anciennes|impossible/);
});

test('unavailable frames are retried even when the list does not change',async()=>{
    const s=setup();s.imageError=true;
    s.radar.enter();await flush();
    assert.equal(s.$('retry-radar').hidden,false);
    s.imageError=false;s.now+=60000;s.poll();await flush();
    assert.deepEqual(s.requests.slice(2).sort(),s.times);
    assert.equal(s.$('retry-radar').hidden,true);
});

test('Europe ignores future, expired and duplicate observations',async()=>{
    const s=setup(),now=s.now/1000;
    s.radar.enter();await flush();
    s.europe={host:'https://tilecache.rainviewer.com',radar:{past:[now+600,now-86400,now,now,now-600].map(time=>({time,path:'/v2/radar/'+time}))}};
    s.$('radar-common').checked=false;s.$('radar-common').onchange();await flush();
    s.requests=[];s.$('radar-europe').onclick();await flush();
    assert.deepEqual(s.requests,[now-600,now]);
});

test('En pause le cadrage et la mesure régionale sont conservés entre deux mosaïques',async()=>{
    const s=setup(),t=s.now/1000;
    s.times=[t-300,t];
    s.radar.enter();await flush();
    s.$('radar-play').onclick();
    s.europe={host:'https://demo.rainviewer.com',radar:{past:[t-1200,t-600,t].map(time=>({time,path:'/v2/radar/'+time}))}};
    s.images=[];s.$('radar-europe').onclick();await flush();
    assert.equal(s.moves,1);
    assert.equal(s.$('radar-range').value,t-300);
    assert.equal(s.$('radar-play')['aria-pressed'],'false');
    assert.equal(s.images[0].localUrl,'image-'+(t-300));
    assert.equal(s.images[0].operaUrl,'local-'+(t-300));
    assert.ok(s.images[0].url.endsWith('/'+(t-600)));
    assert.ok(s.images[0].nextUrl.endsWith('/'+t));
    assert.equal(s.images[1].localUrl,'image-'+t);
    assert.equal(s.prepared.at(-1).common,true);
    s.$('radar-common').checked=false;s.$('radar-common').onchange();await flush();
    assert.equal(s.prepared.at(-1).common,false);
    assert.equal(s.$('radar-range').value,t-600);
    s.images=[];s.$('radar-france').onclick();await flush();
    assert.equal(s.moves,1);
    assert.equal(s.$('radar-range').value,t-300);
    assert.equal(s.images[0].localUrl,undefined);
    s.$('radar-common').checked=true;s.$('radar-common').onchange();await flush();
    assert.equal(s.images.at(-2).localUrl,'image-'+(t-300));
    assert.equal(s.moves,1);
});
test('En lecture la vue complète reste disponible pour chaque pays',async()=>{
    const s=setup();
    s.radar.enter();await flush();s.$('radar-france').onclick();await flush();
    assert.equal(s.moves,2);
    assert.equal(s.$('radar-play')['aria-pressed'],'true');
    assert.equal(s.prepared.at(-1).provider,'france');
});

test('Seules les images de même date sont croisées dans les trois vues',async()=>{
    const s=setup(),t=s.now/1000;
    s.franceTimes=[t-600,t];
    s.radar.enter();await flush();
    assert.equal(s.prepared[0].fusion,true);
    assert.equal(s.prepared[0].blend,true);
    assert.equal(s.images[0].operaUrl,'local-'+(t-600));
    assert.equal(s.images[0].url,undefined);
    assert.equal(s.images[1].operaUrl,undefined);
    assert.equal(s.images[1].url,'image-'+(t-300));
    assert.equal(s.images[2].operaUrl,'local-'+t);
    s.images=[];s.$('radar-france').onclick();await flush();
    assert.equal(s.images[0].localUrl,undefined);
    assert.equal(s.images[1].localUrl,'image-'+(t-300));
    assert.equal(s.images[1].url,undefined);
    assert.equal(s.images[2].localUrl,'image-'+t);
    assert.equal(s.images[2].url,'fr-'+t);
    assert.equal(s.images[2].operaUrl,'local-'+t);
    s.europe={host:'https://demo.rainviewer.com',radar:{past:[t-600,t].map(time=>({time,path:'/v2/radar/'+time}))}};
    s.images=[];s.$('radar-europe').onclick();await flush();
    assert.equal(s.images[0].localUrl,undefined);
    assert.equal(s.images[0].operaUrl,'local-'+(t-600));
    assert.equal(s.images[1].localUrl,'image-'+(t-300));
    assert.equal(s.images[1].operaUrl,undefined);
    assert.equal(s.images[2].localUrl,'image-'+t);
    assert.equal(s.images[2].operaUrl,'local-'+t);
    assert.match(s.images[1].url,/rainviewer/);
});
test('Les réglages du fondu et du croisement sont indépendants et conservent la pause',async()=>{
    const s=setup();
    s.radar.enter();await flush();s.$('radar-play').onclick();
    const toggle=async(key,checked)=>{
        const el=s.$('radar-'+key);
        el.checked=checked;el.onchange();await flush();
        assert.equal(s.saved['radar.'+key],checked);
    };
    await toggle('blend',false);
    assert.equal(s.prepared.at(-1).fusion,true);
    assert.equal(s.prepared.at(-1).blend,false);
    await toggle('common',false);
    assert.equal(s.$('radar-fusion').disabled,true);
    assert.equal(s.images.at(-1).operaUrl,undefined);
    await toggle('common',true);
    assert.equal(s.$('radar-fusion').checked,true);
    await toggle('fusion',false);
    assert.equal(s.images.at(-1).operaUrl,undefined);
    assert.equal(s.prepared.at(-1).common,true);
    await toggle('blend',true);
    assert.equal(s.prepared.at(-1).fusion,false);
    assert.equal(s.$('radar-play')['aria-pressed'],'false');
    assert.equal(s.moves,1);
});
test('Un échec du catalogue OPERA laisse le radar suisse disponible et réessayable',async()=>{
    const s=setup();
    s.franceError=true;s.radar.enter();await flush();
    assert.deepEqual(s.requests,s.times);
    assert.equal(s.images[0].operaUrl,undefined);
    s.franceError=false;s.radar.refresh();await flush();
    assert.equal(s.images.at(-1).operaUrl,'local-'+s.times.at(-1));
});
test('Un catalogue tardif complète la vue active sans rétablir un ancien réglage',async()=>{
    for(const disabled of [true,false]){
        const s=setup();
        let done;
        s.hold=new Promise(resolve=>{done=resolve;});
        s.radar.enter();await flush();await flush();
        assert.deepEqual(s.requests,s.times);
        assert.equal(s.images[0].operaUrl,undefined);
        if(disabled){s.$('radar-fusion').checked=false;s.$('radar-fusion').onchange();await flush();}
        done();await flush();
        assert.equal(s.images.at(-1).operaUrl,disabled?undefined:'local-'+s.times.at(-1));
        assert.equal(s.moves,1);
    }
});
