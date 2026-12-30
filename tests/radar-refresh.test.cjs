const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const player=fs.readFileSync(require.resolve('../app/src/main/assets/web/radar-player.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const national=time=>'fr/'+time+'.bin';
const extended=time=>'fr/'+time+'.fusion.bin';
const rainCatalog=times=>({host:'https://demo.rainviewer.com',radar:{past:times.map(time=>({time,path:'/v2/radar/'+time}))}});

// The historical OPERA scenarios exercise the explicit priority option.
function setup(preferences={},liveStations){
    preferences={'radar.common':true,'radar.snow':false,...preferences};
    const state={now:Date.UTC(2026,11,20,10),franceCalls:0,swissCalls:0,rainCalls:0,moves:0,requests:[],prepared:[],images:[],samples:[],catalogs:[]};
    const timers=new Map();
    let timerId=0;
    const web=new Map(),node=()=>({
        style:{},dataset:{},setAttribute(k,v){this[k]=v;},addEventListener(){},appendChild(){},classList:{toggle(){}},
        getContext:()=>({clearRect(){}})
    });
    const $=id=>{if(!web.has(id))web.set(id,node());return web.get(id);};
    const views={
        local:[5,45,7,47,9],national:[-1,43,9,50,6],wide:[-12,32,28,58,4],
        london:[-1,51,.1,52,9],rome:[11,41,13.3,43,9]
    };
    state.viewport=views.local;
    state.move=key=>{state.viewport=views[key];state.moved();};
    const map={
        on(event,fn){if(event==='click')state.inspect=fn;if(event.includes('moveend'))state.moved=fn;},closePopup(){},invalidateSize(){},createPane:node,getPane:node,
        setView(center,zoom){state.moves++;state.target={center,zoom};return this;},
        getBounds(){
            const [west,south,east,north]=state.viewport;
            return {getWest:()=>west,getEast:()=>east,getSouth:()=>south,getNorth:()=>north};
        },
        attributionControl:{setPrefix(){},addAttribution(){}},
        getSize:()=>({x:320,y:480}),getPixelBounds:()=>({min:{x:0,y:0},max:{x:320,y:480}}),getZoom:()=>state.viewport[4],
        unproject:([x,y])=>({x,y}),latLngToLayerPoint:p=>p,project:()=>({x:160,y:240})
    };
    const ctx={
        URL,AbortController,Date:{now:()=>state.now},document:{createElement:node},
        setTimeout(fn,ms){timers.set(++timerId,{fn,ms});return timerId;},clearTimeout:id=>timers.delete(id),
        L:{map:(id,options)=>{state.mapOptions=options;return map;},circleMarker(){},DomUtil:{setPosition(){}}},MeteoMapPlaces:{attach(){}},fetch:async()=>{throw Error();},
        RadarColors:{intensityBands:[]},RadarPlayback:{...require('../app/src/main/assets/web/radar-playback.js'),createPainter:()=>({clear(){},show(){}})},
        RadarRender:{engine:send=>message=>{
            if(message.type==='prepare')state.prepared.push(message.view);
            if(message.type==='catalog')state.catalogs.push(message);
            if(message.type==='sample')state.samples.push(message);
            if(message.type==='frame'){
                state.requests.push(message.frame.time);state.images.push(message.frame);
                const finish=()=>send({type:state.imageError?'error':'frame',key:message.frame.time,id:message.id,image:{},modelFailed:state.noModel});
                if(state.holdFrame===message.frame.time)state.finish=finish;else finish();
            }
        }},
        setInterval(fn){state.poll=fn;},requestAnimationFrame(fn){state.tick=fn;return 1;},cancelAnimationFrame(){},
        proj4:require('../app/src/main/assets/web/vendor/proj4.js'),
        FranceRadar:{covers:require('../app/src/main/assets/web/france-radar.js').covers,loadFrames:async()=>{
            state.franceCalls++;
            if(state.hold)await state.hold;
            if(state.franceError)throw Error();
            return (state.franceTimes||state.times).map(time=>({
                url:national(time),operaUrl:state.crop74===time?'fr/'+time+'.74.bin':extended(time),time
            }));
        }},
        SwissRadar:{loadFrames:async()=>{
            state.swissCalls++;
            if(state.swissError)throw Error();
            return state.times.map(time=>({url:'image-'+time,time}));
        }}
    };
    ctx.window=ctx;
    vm.runInNewContext(player,ctx);
    state.times=[state.now/1000-300,state.now/1000];
    state.$=$;state.saved={};
    state.radar=ctx.MeteoRadar.create({$,liveStations,place:()=>null,storage:{get:(k,v)=>preferences[k]??v,set(k,v){state.saved[k]=v;}},icon:()=>'',
        fetchJSON:async()=>{state.rainCalls++;return state.europe;}
    });
    state.toggle=async(key,checked)=>{
        const el=$('radar-'+key);
        el.checked=checked;el.onchange({target:el});await flush();
        assert.equal(state.saved['radar.'+key],checked);
    };
    state.expire=async ms=>{
        for(const [id,timer] of timers)if(timer.ms===ms){timers.delete(id);timer.fn();}
        await flush();
    };
    return state;
}
test('Le radar reste sous le doigt et une actualisation ne recentre pas la carte',async()=>{
    const s=setup();
    let release;s.hold=new Promise(resolve=>{release=resolve;});
    s.radar.enter();await flush();
    assert.equal(s.mapOptions.inertia,false);
    assert.equal(s.mapOptions.bounceAtZoomLimits,false);
    const moves=s.moves;
    release();await flush();
    assert.equal(s.moves,moves);
    s.$('radar-play').onclick();
    s.times.push(s.now/1000+300);s.now+=300000;
    await s.radar.refresh();await flush();
    assert.equal(s.moves,moves);
    assert.equal(s.$('radar-play')['aria-pressed'],'false');
});

function stationFeed(){
    return {
        rows:[],calls:[],
        async get(force){this.calls.push(force);if(this.fail)throw Error('offline');await this.wait;},
        radarStations(){return this.rows;},
        onRadarChange(fn){this.changed=fn;},
        report(t){this.rows=[{id:'mf-col',time:t*1000,tempUse:'reference',values:{temp:0}}];this.changed([[t,t+1800]]);}
    };
}
test('Une température tardive corrige les seules images compatibles sans attendre un nouveau catalogue',async()=>{
    const feed=stationFeed(),s=setup({'radar.snow':true},feed),t=s.now/1000;
    let release;feed.wait=new Promise(resolve=>{release=resolve;});
    s.times=[t-600,t-300,t];
    s.radar.enter();await flush();
    assert.deepEqual(s.requests,s.times);
    s.$('radar-play').onclick();
    s.now+=13000;release();feed.report(t-100);await flush();
    assert.equal(s.prepared.length,1);
    assert.equal(s.franceCalls,1);
    assert.equal(s.moves,1);
    assert.deepEqual(s.requests,[...s.times,t]);
    assert.equal(s.catalogs.length,1);
    assert.equal(s.catalogs[0].stations[0].values.temp,0);
    assert.equal(s.$('radar-play')['aria-pressed'],'false');
    feed.report(t+10);feed.report(t-2500);await flush();
    assert.equal(s.catalogs.length,1);
    s.radar.leave();feed.report(t-300);await flush();
    assert.equal(s.catalogs.length,1);
});
test('Une lecture en cours au moment de la mesure reçoit une seconde passe et garde son heure',async()=>{
    const feed=stationFeed(),s=setup({'radar.snow':true},feed),t=s.now/1000;
    s.holdFrame=t;
    s.radar.enter();await flush();
    feed.report(t-50);await flush();
    assert.equal(s.catalogs.length,1);
    assert.deepEqual(s.requests,s.times);
    s.holdFrame=null;s.finish();await flush();
    assert.deepEqual(s.requests,[...s.times,t]);
    assert.equal(s.prepared.length,1);
});
test('Le suivi des températures reste indépendant du catalogue et respecte la veille et la couche neige',async()=>{
    const feed=stationFeed(),s=setup({},feed),t=s.now/1000;
    s.radar.enter();await flush();
    assert.equal(feed.calls.length,0);
    feed.fail=true;
    await s.toggle('snow',true);
    assert.equal(feed.calls.length,1);
    assert.equal(s.prepared.at(-1).snow,true);
    s.now+=30000;s.poll();await flush();
    assert.equal(feed.calls.length,1);
    s.now+=30000;s.poll();await flush();
    assert.equal(feed.calls.length,2);
    assert.equal(s.franceCalls,1);
    s.radar.suspend();s.now+=30000;feed.report(t);s.poll();await flush();
    assert.equal(s.catalogs.length,0);
    assert.equal(feed.calls.length,2);
    feed.fail=false;
    await s.radar.resume();await flush();
    assert.equal(feed.calls.length,3);
    assert.equal(s.prepared.at(-1).stations[0].values.temp,0);
    await s.toggle('snow',false);
    s.now+=60000;s.poll();feed.report(t);await flush();
    assert.equal(s.catalogs.length,0);
    assert.equal(feed.calls.length,3);
});

test('radar resumes on the current catalogue without downloading obsolete frames or moving the map',async()=>{
    const s=setup();
    s.radar.enter();await flush();
    assert.deepEqual(s.requests,s.times);
    s.$('radar-play').onclick();
    s.radar.suspend();s.now+=4*3600000;s.poll();await flush();
    assert.equal(s.franceCalls,1);
    s.times=[s.now/1000-300,s.now/1000];s.requests=[];
    s.radar.resume();s.radar.resume();await flush();
    assert.equal(s.franceCalls,2);
    assert.equal(s.swissCalls,0);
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
    s.radar.suspend();s.franceError=true;s.now+=4*3600000;s.radar.resume();await flush();
    assert.equal(s.$('radar-time').textContent,'—');
    assert.equal(s.$('retry-radar').hidden,false);
    assert.equal(s.requests.length,2);
    s.franceError=false;s.now+=60000;s.times=[s.now/1000];s.poll();await flush();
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
    s.europe=rainCatalog([now+600,now-86400,now,now,now-600]);
    await s.toggle('common',false);
    s.requests=[];s.move('wide');await flush();
    assert.deepEqual(s.requests,[now-600,now]);
});

test('En pause le cadrage et la mesure OPERA sont conservés entre deux mosaïques',async()=>{
    const s=setup(),t=s.now/1000;
    s.times=[t-300,t];
    s.radar.enter();await flush();
    s.$('radar-play').onclick();
    s.europe=rainCatalog([t-1200,t-600,t]);
    s.images=[];s.move('wide');await flush();
    assert.equal(s.moves,1);
    assert.equal(s.$('radar-range').value,t-300);
    assert.equal(s.$('radar-play')['aria-pressed'],'false');
    assert.equal(s.images[0].localUrl,undefined);
    assert.equal(s.images[0].operaUrl,extended(t-300));
    assert.ok(s.images[0].url.endsWith('/'+(t-600)));
    assert.ok(s.images[0].nextUrl.endsWith('/'+t));
    assert.equal(s.images[1].operaUrl,extended(t));
    assert.equal(s.prepared.at(-1).common,true);
    await s.toggle('common',false);
    assert.equal(s.prepared.at(-1).common,false);
    assert.equal(s.$('radar-range').value,t-600);
    s.images=[];s.move('national');await flush();
    assert.equal(s.moves,1);
    assert.equal(s.$('radar-range').value,t-300);
    assert.equal(s.images[0].url,extended(t-300));
    assert.equal(s.images[0].operaUrl,extended(t-300));
    assert.equal(s.images.length,2);
    assert.equal(s.images[0].surface.time,t-300);
    await s.toggle('common',true);
    assert.equal(s.images.length,4);
    assert.ok(s.images.slice(2).every(f=>!f.surface));
    assert.equal(s.swissCalls,1);
    assert.equal(s.moves,1);
});
test('Dézoomer puis revenir à la vue locale ne recentre jamais la carte en cours de lecture',async()=>{
    const s=setup();
    s.radar.enter();await flush();s.move('national');await flush();
    assert.equal(s.moves,1);
    assert.equal(s.franceCalls,1);
    assert.equal(s.rainCalls,0);
    s.move('wide');await flush();
    assert.equal(s.prepared.at(-1).provider,'europe');
    assert.equal(s.rainCalls,1);
    s.move('local');await flush();
    assert.equal(s.prepared.at(-1).z,9);
    assert.equal(s.moves,1);
    assert.equal(s.$('radar-play')['aria-pressed'],'true');
    assert.equal(s.prepared.at(-1).provider,'france');
});


test('Seuls les relevés OPERA définissent les heures et la grille nationale dans les trois vues',async()=>{
    const s=setup({'radar.fusion':true}),t=s.now/1000;
    // Swiss and European catalogues both contain the missing timestamp.
    s.franceTimes=[t-600,t];s.crop74=t-600;
    s.europe=rainCatalog([t-600,t-300,t]);
    s.swissError=true;
    for(const [area,provider] of [['local','france'],['national','france'],['wide','europe']]){
        s.images=[];
        if(area==='local')s.radar.enter();
        else s.move(area);
        await flush();
        assert.equal(s.prepared.at(-1).provider,provider);
        assert.equal(s.prepared.at(-1).cadence,300);
        assert.deepEqual(s.images.map(f=>f.time),s.franceTimes);
        // A departmental crop cannot replace the national layer.
        assert.deepEqual(s.images.map(f=>f.operaUrl),[national(t-600),extended(t)]);
        assert.deepEqual(s.images.map(f=>f.nationalUrl),[undefined,national(t)]);
        for(const f of s.images){
            assert.equal(f.localUrl,undefined);
            if(provider==='europe')assert.match(f.url,/rainviewer/);
            else assert.equal(f.url,f.operaUrl);
        }
        assert.equal(s.$('radar-compare').checked,false);
        assert.equal(s.swissCalls,0);
        assert.equal(s.rainCalls,provider==='europe'?1:0);
    }
});

test('Le fondu, la grille commune et la comparaison au toucher restent indépendants en pause',async()=>{
    const s=setup();
    s.radar.enter();await flush();s.$('radar-play').onclick();
    await s.toggle('blend',false);
    assert.equal(s.prepared.at(-1).blend,false);
    const count=s.images.length;
    const touch=async()=>{
        s.tick(1000);
        s.inspect({latlng:{lat:45.99,lng:5.81}});
        await flush();
        return s.samples.at(-1);
    };
    const first=await touch();
    assert.equal(first.compare,false);
    assert.equal(first.frame.operaUrl,extended(s.times[0]));
    await s.toggle('compare',true);
    assert.equal(s.samples.length,1);
    assert.equal(s.$('radar-compare').checked,true);
    const second=await touch();
    assert.equal(second.compare,true);
    assert.equal(second.frame,first.frame);
    await s.toggle('compare',false);
    assert.equal((await touch()).compare,false);
    assert.equal(s.images.length,count);
    assert.equal(s.swissCalls,0);
    await s.toggle('common',false);
    assert.equal(s.swissCalls,1);
    assert.equal(s.images.at(-1).operaUrl,undefined);
    assert.equal(s.images.at(-1).url,'image-'+s.times.at(-1));
    await s.toggle('common',true);
    assert.equal(s.images.at(-1).url,extended(s.times.at(-1)));
    assert.equal(s.prepared.at(-1).common,true);
    await s.toggle('blend',true);
    assert.equal(s.prepared.at(-1).blend,true);
    assert.equal(s.$('radar-play')['aria-pressed'],'false');
    assert.equal(s.moves,1);
});

test('La vue France conserve OPERA même si les sources d’origine et la comparaison sont activées',async()=>{
    const s=setup({'radar.common':false,'radar.compare':true});
    s.radar.enter();await flush();
    assert.equal(s.swissCalls,1);
    assert.equal(s.franceCalls,0);
    s.swissError=true;s.images=[];
    s.move('national');await flush();
    assert.equal(s.$('radar-compare').checked,true);
    assert.deepEqual(s.images.map(f=>f.url),s.times.map(extended));
    assert.equal(s.franceCalls,1);
    assert.equal(s.swissCalls,1);
    assert.equal(s.rainCalls,0);
});

test('Un échec OPERA est signalé sans afficher une autre source et permet de réessayer',async()=>{
    const s=setup();
    s.franceError=true;s.radar.enter();await flush();
    s.move('national');await flush();
    assert.deepEqual(s.requests,[]);
    assert.equal(s.swissCalls,0);
    assert.equal(s.rainCalls,0);
    assert.match(s.$('radar-badge').textContent,/Radar indisponible/);
    assert.equal(s.$('retry-radar').hidden,false);
    s.franceError=false;await s.$('retry-radar').onclick();await flush();
    assert.deepEqual(s.requests,s.times);
    assert.equal(s.images.at(-1).operaUrl,extended(s.times.at(-1)));
    assert.equal(s.$('retry-radar').hidden,true);
});

test('Un catalogue OPERA tardif ne réactive pas la grille commune après sa désactivation',async()=>{
    for(const disabled of [true,false]){
        const s=setup();
        let done;
        s.hold=new Promise(resolve=>{done=resolve;});
        s.radar.enter();await flush();await s.expire(3000);
        assert.deepEqual(s.requests,[]);
        assert.equal(s.swissCalls,0);
        if(disabled)await s.toggle('common',false);
        done();await flush();
        assert.deepEqual(s.requests,s.times);
        assert.equal(s.images.at(-1).url,disabled?'image-'+s.times.at(-1):extended(s.times.at(-1)));
        assert.equal(s.swissCalls,disabled?1:0);
        assert.equal(s.moves,1);
    }
});

test('Europe démarre sur OPERA puis complète le fond si RainViewer arrive en retard',async()=>{
    for(const leave of [false,true]){
        const s=setup(),t=s.now/1000;
        let done;
        s.europe=new Promise(resolve=>{done=resolve;});
        s.radar.enter();await flush();s.$('radar-play').onclick();
        s.images=[];s.move('wide');await flush();await s.expire(150);
        assert.deepEqual(s.images.map(f=>f.time),s.times);
        assert.deepEqual(s.images.map(f=>f.operaUrl),s.times.map(extended));
        assert.ok(s.images.every(f=>f.url===undefined));
        if(leave){s.move('national');await flush();}
        s.images=[];
        done(rainCatalog([t-600,t]));await flush();
        if(leave){
            assert.deepEqual(s.images,[]);
            assert.equal(s.prepared.at(-1).provider,'france');
        }else{
            assert.equal(s.prepared.length,2);
            assert.deepEqual(s.images.map(f=>f.operaUrl),s.times.map(extended));
            assert.deepEqual(s.images.map(f=>f.mosaicTime),[t-600,t]);
            assert.ok(s.images[0].nextUrl.endsWith('/'+t));
        }
        assert.equal(s.swissCalls,0);
        assert.equal(s.$('radar-range').value,t-300);
        assert.equal(s.$('radar-play')['aria-pressed'],'false');
        assert.equal(s.moves,1);
    }
});

test('Une liste OPERA trouée conserve uniquement les observations déjà reçues dans le créneau',async()=>{
    const s=setup(),t=s.now/1000;
    s.times=[t-900,t-600,t-300,t];
    s.radar.enter();await flush();
    s.images=[];s.now+=300000;
    s.franceTimes=[t-600,t,t+300];s.poll();await flush();
    assert.deepEqual(s.images.map(f=>f.time),[t+300]);
    assert.equal(s.$('radar-range').min,t-600);
    assert.equal(s.$('radar-range').max,t+300);
    s.franceTimes=[t-600,t-300,t,t+300];s.now+=300000;s.poll();await flush();
    assert.deepEqual(s.images.map(f=>f.time),[t+300]);
    assert.equal(s.swissCalls,0);
});

test('Changement de cadrage pendant une panne du catalogue, puis expiration du cache',async()=>{
    const s=setup();
    s.radar.enter();await flush();
    s.franceError=true;
    s.images=[];s.move('national');await flush();
    assert.equal(s.franceCalls,1);
    assert.deepEqual(s.images.map(f=>f.operaUrl),s.times.map(extended));
    s.images=[];s.now+=300000;s.move('wide');await flush();
    assert.equal(s.franceCalls,2);
    assert.deepEqual(s.images.map(f=>f.operaUrl),s.times.map(extended));
    assert.match(s.$('radar-message').textContent,/Actualisation du radar impossible/);
    s.images=[];s.now+=10800000;s.move('national');await flush();
    assert.deepEqual(s.images,[]);
    assert.match(s.$('radar-badge').textContent,/Radar indisponible/);
    assert.equal(s.swissCalls,0);
});

test('Le mini-radar et le radar local partagent la source choisie et le même catalogue récent',async()=>{
    for(const common of [true,false]){
        const s=setup({'radar.common':common});
        const list=await s.radar.localFrames(new AbortController().signal,false);
        assert.equal(list.at(-1).url,common?extended(s.times[1]):'image-'+s.times[1]);
        assert.equal(s.requests.length,0);
        s.radar.enter();await flush();
        assert.equal(s.franceCalls,common?1:0);
        assert.equal(s.swissCalls,common?0:1);
        assert.equal(s.images.at(-1).url,list.at(-1).url);
        s.radar.leave();
    }
});

test('Un déplacement sans zoom étend la couverture puis le recentrage retrouve la position',async()=>{
    const s=setup();
    s.europe=rainCatalog(s.times);
    s.radar.enter();await flush();
    s.$('radar-play').onclick();
    const time=s.$('radar-range').value;
    for(const [area,provider] of [['london','europe'],['local','france'],['rome','europe']]){
        s.move(area);await flush();
        assert.equal(s.prepared.at(-1).provider,provider);
        assert.equal(s.prepared.at(-1).z,9);
        assert.equal(s.$('radar-range').value,time);
        assert.equal(s.$('radar-play')['aria-pressed'],'false');
        assert.equal(s.moves,1);
    }
    s.$('recenter').onclick();
    assert.equal(s.moves,2);
    assert.equal(s.target.zoom,8);
    assert.deepEqual([...s.target.center],[46.02,6.38]);
});

test('Sans préférence enregistrée le radar régional et la tuile prennent le même produit au sol',async()=>{
    const s=setup({'radar.common':undefined});
    s.radar.enter();await flush();
    assert.equal(s.$('radar-common').checked,false);
    assert.equal(s.prepared.at(-1).provider,'swiss');
    assert.equal(s.franceCalls,0);
    const list=await s.radar.localFrames(new AbortController().signal,false,{latitude:46.13,longitude:6.27});
    assert.deepEqual(s.images.map(f=>f.url),list.map(f=>f.url));
    assert.ok(list.every(f=>!f.operaUrl&&f.url==='image-'+f.time));
    const remote=await s.radar.localFrames(new AbortController().signal,false,{latitude:48.86,longitude:2.35});
    assert.ok(remote.every(f=>f.operaUrl===extended(f.time)));
});
test('En cas de panne suisse le mode automatique garde les heures réelles du catalogue de secours',async()=>{
    const s=setup({'radar.common':undefined});
    s.swissError=true;s.franceTimes=s.times.map(t=>t-300);
    s.radar.enter();await flush();
    assert.deepEqual(s.images.map(f=>f.time),s.franceTimes);
    assert.ok(s.images.every(f=>f.backup&&f.operaUrl===extended(f.time)));
    assert.match(s.$('radar-message').textContent,/secours/);
    s.swissError=false;s.images=[];
    await s.radar.refresh();await flush();
    assert.deepEqual(s.images.map(f=>f.url).sort(),s.times.map(t=>'image-'+t).sort());
    assert.ok(s.images.every(f=>!f.backup));
});
test('Une carte dézoomée rattache uniquement les estimations de surface à la même échéance',async()=>{
    const s=setup({'radar.common':undefined}),t=s.now/1000;
    s.viewport=[-1,43,9,50,6];
    s.franceTimes=[t-600,t-300,t];
    s.radar.enter();await flush();
    assert.deepEqual(s.images.map(f=>f.surface?.time),[undefined,t-300,t]);
    assert.deepEqual(s.images.map(f=>f.time),s.franceTimes);
});
test('La neige est visible par défaut et le choix explicite de la désactiver reste prioritaire',async()=>{
    const s=setup({'radar.snow':undefined,'radar.common':undefined});
    s.radar.enter();await flush();
    assert.equal(s.$('radar-snow').checked,true);
    assert.equal(s.prepared.at(-1).snow,true);
    await s.toggle('snow',false);
    const next=setup(s.saved);
    next.radar.enter();await flush();
    assert.equal(next.$('radar-snow').checked,false);
    assert.equal(next.prepared.at(-1).snow,false);
});
test('Une panne de modèle est réessayée même à catalogue radar inchangé',async()=>{
    const s=setup({'radar.snow':true,'radar.common':false});
    s.noModel=true;s.radar.enter();await flush();
    const attempts=s.prepared.length;
    s.noModel=false;s.now+=300000;s.poll();await flush();
    assert.ok(s.prepared.length>attempts);
    const total=s.prepared.length;
    s.now+=300000;s.poll();await flush();
    assert.equal(s.prepared.length,total);
});
