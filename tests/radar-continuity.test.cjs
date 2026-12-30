const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const playback=require('../app/src/main/assets/web/radar-playback.js');
const player=fs.readFileSync(require.resolve('../app/src/main/assets/web/radar-player.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const period=playback.observationDuration;
const national=time=>'fr/'+time+'.bin';
const extended=time=>'fr/'+time+'.fusion.bin';

// Run the real player and its animation clock. Only the map, I/O and GPU are doubles.
// Wall time (catalogues) and display time (RAF) can advance independently.
function setup(withSatellite=false,withMotion=false,estimate=withMotion){
    const s={now:Date.UTC(2026,11,20,10),elapsed:1000,requests:[],prepared:[],closed:[],renders:[],quality:new Set(),swissCalls:0};
    s.times=Array.from({length:9},(_,i)=>s.now/1000-(8-i)*300);
    const elements=new Map(),raf=new Map(),timeouts=new Map();
    let sequence=0;
    const node=()=>({
        style:{},dataset:{},classList:{toggle(){}},addEventListener(){},appendChild(){},
        setAttribute(k,v){this[k]=v;},getAttribute(k){return this[k];},
        getContext:()=>({clearRect(){}})
    });
    const $=id=>{if(!elements.has(id))elements.set(id,node());return elements.get(id);};
    const handlers=new Map();let zoom=9;
    const map={
        setView(){return this;},createPane:node,getPane:node,on(events,fn){for(const e of events.split(" "))handlers.set(e,fn);},closePopup(){},invalidateSize(){},
        attributionControl:{setPrefix(){},addAttribution(){}},
        getBounds:()=>({}),getSize:()=>({x:320,y:480}),getPixelBounds:()=>({min:{x:0,y:0}}),getZoom:()=>zoom,unproject:([x,y])=>({x,y}),latLngToLayerPoint:p=>p
    };
    const ctx={
        URL,AbortController,document:{createElement:node},Date:class extends Date{static now(){return s.now;}},
        performance:{now:()=>s.elapsed},L:{map:()=>map,circleMarker(){},DomUtil:{setPosition(){s.positions=(s.positions||0)+1;}}},
        MeteoMapPlaces:{attach(){}},fetch:async()=>{throw Error('offline');},
        setInterval(fn){s.poll=fn;},
        setTimeout(fn){timeouts.set(++sequence,fn);return sequence;},clearTimeout:id=>timeouts.delete(id),
        requestAnimationFrame(fn){raf.set(++sequence,fn);return sequence;},cancelAnimationFrame:id=>raf.delete(id),
        SwissRadar:{loadFrames:async()=>{s.swissCalls++;return s.times.map(time=>({url:'ch-'+time,time}));}},
        FranceRadar:{covers:()=>true,loadFrames:async()=>{
            if(s.hold)await s.hold;
            return s.times.map(time=>({url:national(time),operaUrl:s.quality.has(time)?extended(time):undefined,time}));
        }},
        RadarColors:{intensityBands:[]},
        RadarPlayback:{...playback,createPainter:()=>({
            clear(){},motionAvailable:()=>withMotion,
            show(a,b,fade,flow){
                s.renders.push({a:a.key,b:b?.key,fade});
                if(withMotion)s.gpu=[a.serial,b?.serial,flow];
            }
        })},
        RadarRender:{engine:send=>m=>{
            if(m.type==='prepare')s.prepared.push(m.view);
            if(m.type!=='frame')return;
            const key=m.frame.time;
            s.requests.push(m.frame);
            const finish=()=>send(s.fails?.(m.frame)?{type:'error',key,id:m.id}:{
                type:'frame',key,id:m.id,serial:m.serial,
                image:{close(){s.closed.push(key);}}});
            if(s.defer?.(m.frame))s.finish=finish;
            else finish();
        }}
    };
    if(withMotion){
        ctx.OffscreenCanvas=ctx.createImageBitmap=()=>{};
        ctx.Worker=class {
            frames=new Map();
            handle=ctx.RadarRender.engine(data=>{
                if(data.type==='frame'){
                    this.frames.set(data.key,data);
                    data.moves=[];
                    for(const t of [data.key-300,data.key+300]){
                        const other=this.frames.get(t);if(!other)continue;
                        const [a,b]=t<data.key?[other,data]:[data,other];
                        data.moves.push({from:a.key,to:b.key,before:a.serial,after:b.serial,field:a.serial+'-'+b.serial});
                    }
                }
                this.onmessage({data});
            });
            postMessage(m){queueMicrotask(()=>this.handle(m));}
        };
    }
    if(withSatellite){
        ctx.RadarCloudLayer={create:()=>({
            prepare(){},show(time){s.cloudTime=time;},reposition(){},stop(){},poll(){},isEnabled:()=>true
        })};
    }
    s.zoom=()=>{zoom++;handlers.get('zoom')?.();handlers.get('moveend')?.();};
    s.panFrame=()=>handlers.get('move')?.();
    ctx.window=ctx;
    vm.runInNewContext(player,ctx);
    const radar=ctx.MeteoRadar.create({$,place:()=>null,storage:{get:(k,v)=>k==='radar.motion'?estimate:k==='radar.common'?true:v,set(){}},icon:()=>''});
    s.tick=async(ms=0)=>{
        s.elapsed+=ms;
        const jobs=[...raf.values()];raf.clear();
        assert.equal(jobs.length,1,'une seule horloge de lecture');
        jobs[0](s.elapsed);await flush();
        return Number($('radar-range').value);
    };
    s.enter=radar.enter;
    s.start=async()=>{s.enter();await flush();await s.tick();};
    s.expire=async()=>{
        for(const [id,fn] of [...timeouts]){timeouts.delete(id);fn();}
        await flush();
    };
    s.latest=$('radar-last');
    s.speed=$('radar-speed');
    s.play=$('radar-play');
    s.range=$('radar-range');
    return s;
}

test('Un relevé retrouvé pendant une lacune démarre son fondu sans récupérer le temps d’attente',async()=>{
    for(const clouds of [false,true]){
        const s=setup(clouds),[first,late]=s.times;
        s.defer=f=>f.time===late;
        s.enter();await flush();await s.expire();
        await s.tick();
        for(let i=0;i<7;i++)assert.equal(await s.tick(100),first);
        s.finish();await flush();
        assert.equal(await s.tick(16),first);
        assert.deepEqual(s.renders.at(-1),{a:first,b:late,fade:0});
        if(clouds)assert.equal(s.cloudTime,first);
        assert.equal(await s.tick(16),first+Math.round(16*300/period));
    }
});

test('Une pause du navigateur à vitesse 4× ne fait pas sauter la majeure partie du relevé',async()=>{
    const s=setup(true);await s.start();
    s.speed.onchange({target:{value:'4'}});
    const start=await s.tick(),before=await s.tick(16),after=await s.tick(500);
    assert.equal(before-start,Math.round(64*300/period));
    assert.ok(after>before&&after-before<=Math.ceil(120*300/period));
    assert.equal(Math.round(s.cloudTime),after);
});

test('La présence des nuages ne change ni la durée du dernier relevé ni le retour en début de boucle',async()=>{
    const clear=setup(),cloudy=setup(true);
    await clear.start();await cloudy.start();
    for(let i=0;i<74;i++)assert.equal(await clear.tick(period/8),await cloudy.tick(period/8));
});

test('Les deux textures et leur mouvement restent ensemble pendant une correction de la paire active',async()=>{
    const s=setup(false,true),[first,second]=s.times;
    await s.start();
    for(let i=0;i<4;i++)await s.tick(100);
    assert.deepEqual(s.gpu,[1,2,'1-2']);
    s.defer=f=>f.time===second;
    s.quality.add(first);s.quality.add(second);
    s.now+=300000;s.poll();await flush();await s.tick(16);
    assert.deepEqual(s.gpu,[1,2,'1-2']);
    s.finish();await flush();await s.tick(16);
    assert.deepEqual(s.gpu,[1,2,'1-2']);
    assert.deepEqual(s.closed,[]);
    for(let i=0;i<4;i++)await s.tick(100);
    assert.deepEqual(s.gpu,[11,3,'11-3']);
    assert.deepEqual(s.closed,[first,second]);
});

test('Le curseur progresse entre les mesures et la pause retrouve la plus proche',async()=>{
    const ticksPerPeriod=50; // roughly 60 Hz
    for(const steps of [112,138]){
        const s=setup();await s.start();
        const first=s.times[0],lastObserved=first+300*Math.round(steps/ticksPerPeriod);
        let previous=first;
        for(let i=1;i<=steps;i++){
            const t=await s.tick(period/ticksPerPeriod);
            assert.ok(t>previous,'curseur immobile au pas '+i);
            assert.ok(Math.abs(t-(first+i*300/ticksPerPeriod))<=1,'temps affiché décalé au pas '+i);
            previous=t;
        }
        s.play.onclick();
        assert.equal(await s.tick(),lastObserved);
        assert.equal(s.play['aria-pressed'],'false');
        assert.equal(s.renders.at(-1).a,lastObserved);
        assert.equal(s.renders.at(-1).fade,0);
    }
});

test('Un décalage de catalogue de cinq minutes conserve le fondu et les images communes',async()=>{
    const s=setup();await s.start();
    for(let i=0;i<10;i++)await s.tick(period/8);
    const [expired,current,next]=s.times,added=s.times.at(-1)+300;
    const before=s.renders.at(-1);
    assert.deepEqual([before.a,before.b],[current,next]);
    s.requests.length=0;s.times=[...s.times.slice(1),added];
    s.now+=300000;s.poll();await flush();
    const cursor=await s.tick(period/8),after=s.renders.at(-1);
    assert.equal(s.prepared.length,1);
    assert.deepEqual(s.closed,[expired]);
    assert.deepEqual(s.requests.map(f=>f.time),[added]);
    assert.deepEqual([after.a,after.b],[current,next]);
    assert.ok(after.fade>before.fade&&after.fade<.5);
    assert.ok(Math.abs(cursor-current-300*3/8)<=1);
    assert.equal(Number(s.range.max),added);
});

test('La grille OPERA étendue tardive remplace uniquement le relevé national de même heure',async()=>{
    const s=setup(),target=s.times[6];
    await s.start();
    for(let i=0;i<10;i++)await s.tick(period/8);
    const before=s.renders.at(-1);
    assert.equal(s.requests.find(f=>f.time===target).operaUrl,national(target));
    let arrive;
    s.requests.length=0;s.quality.add(target);
    s.hold=new Promise(resolve=>{arrive=resolve;});
    s.now+=300000;s.poll();await flush();await s.expire();
    assert.deepEqual(s.requests,[]);
    arrive();await flush();
    const cursor=await s.tick(period/8),after=s.renders.at(-1);
    assert.equal(s.prepared.length,1);
    assert.deepEqual(s.requests.map(f=>[f.time,f.url,f.operaUrl,f.nationalUrl]),[[target,extended(target),extended(target),national(target)]]);
    assert.deepEqual(s.closed,[target]);
    assert.equal(s.swissCalls,0);
    assert.deepEqual([after.a,after.b],[before.a,before.b]);
    assert.ok(after.fade>before.fade&&after.fade<.5);
    assert.ok(Math.abs(cursor-before.a-300*3/8)<=1);
});

test('La paire affichée reste visible pendant le remplacement de son premier relevé',async()=>{
    const s=setup(),current=s.times[1],next=s.times[2];
    await s.start();
    for(let i=0;i<10;i++)await s.tick(period/8);
    s.defer=f=>f.time===current;
    s.quality.add(current);s.now+=300000;s.poll();await flush();
    assert.equal(s.requests.at(-1).url,extended(current));
    assert.ok(Math.abs(await s.tick(period/8)-current-300*3/8)<=1);
    assert.deepEqual(s.closed,[]);
    s.finish();await flush();
    assert.deepEqual(s.closed,[current]);
    assert.equal(await s.tick(period/8),current+150);
    const {a,b,fade}=s.renders.at(-1);
    assert.deepEqual([a,b,fade],[current,next,.5]);
});

test('Un échec de la grille étendue conserve la mesure nationale et relance uniquement la dernière image',async()=>{
    const s=setup(),latest=s.times.at(-1);
    await s.start();s.latest.onclick();await s.tick();
    s.requests.length=0;s.quality.add(latest);
    s.fails=f=>f.url===extended(latest);
    s.now+=300000;s.poll();await flush();
    assert.equal(await s.tick(),latest);
    assert.deepEqual(s.requests.map(f=>f.url),[extended(latest)]);
    assert.deepEqual(s.closed,[]);
    s.fails=null;s.now+=60000;s.poll();await flush();
    assert.deepEqual(s.requests.map(f=>f.url),[extended(latest),extended(latest)]);
    assert.deepEqual(s.closed,[latest]);
    assert.equal(s.prepared.length,1);
    assert.equal(await s.tick(),latest);
    assert.equal(s.play['aria-pressed'],'false');
    assert.equal(s.swissCalls,0);
});

test('Une lacune et le retour en début de boucle ne fabriquent aucun instant intermédiaire',async()=>{
    const s=setup();
    s.times=[s.times[0],s.times[2]];
    await s.start();
    for(let i=1;i<=16;i++){
        const cursor=await s.tick(period/8);
        const wrapping=i*period/8>=period+playback.interval(-600,300,true).duration;
        assert.equal(cursor,i<8||wrapping?s.times[0]:s.times[1]);
        assert.equal(s.renders.at(-1).fade,0);
    }
});

for(const delayed of [false,true]){
    test('La grille étendue récupère un relevé national en échec '+(delayed?'après':'avant')+' son arrivée',async()=>{
        const s=setup(),missing=s.times[6];
        let arrive;
        s.fails=f=>f.url===national(missing);
        if(delayed)s.defer=s.fails;
        s.enter();await flush();
        s.quality.add(missing);
        s.hold=new Promise(resolve=>{arrive=resolve;});
        s.now+=300000;s.poll();await flush();await s.expire();
        assert.deepEqual(s.requests.filter(f=>f.time===missing).map(f=>f.operaUrl),[national(missing)]);
        arrive();await flush();
        if(delayed){
            assert.equal(s.requests.length,s.times.length);
            s.finish();await flush();
        }
        assert.equal(s.prepared.length,1);
        assert.deepEqual(s.requests.slice(s.times.length).map(f=>[f.time,f.operaUrl]),[[missing,extended(missing)]]);
        assert.equal(s.swissCalls,0);
    });
}

test('Le radar défile au-delà de la dernière image satellite et la touche de fin reste accessible',async()=>{
    const s=setup(true);
    s.satellite=s.times.at(-3);
    await s.start();
    let max=0,wraps=0,previous=s.times[0];
    for(let i=0;i<80;i++){
        const now=await s.tick(period/8);
        assert.equal(Math.round(s.cloudTime),now);
        if(now<previous)wraps++;
        previous=now;max=Math.max(max,now);
    }
    assert.equal(wraps,1);
    assert.ok(max>s.satellite);
    assert.equal(max,s.times.at(-1));
    assert.equal(Number(s.range.max),s.times.at(-1));
    s.latest.onclick();
    assert.equal(await s.tick(),s.times.at(-1));
    assert.equal(s.play['aria-pressed'],'false');
});

for(const clouds of [false,true])test('Le zoom garde la lecture (nuages '+clouds+') et libère les anciennes images quand la nouvelle carte est prête',async()=>{
    const s=setup(clouds);
    await s.start();
    const before=await s.tick(100);
    s.defer=()=>true;
    s.zoom();await flush();
    assert.equal(s.prepared.length,2);
    assert.equal(s.closed.length,0);
    assert.ok(await s.tick(100)>before);
    s.play.onclick();
    assert.equal(s.closed.length,s.times.length);
});

for(const i of [0,1]){
    test('Un téléchargement lent ne bloque pas la boucle ni le retour à l’heure exacte · position '+i,async()=>{
        const s=setup(),late=s.times[i];
        s.defer=f=>f.time===late;
        s.enter();await flush();await s.expire();
        const seen=new Set();
        for(let step=0;step<40;step++){
            seen.add(await s.tick(period/8));
            const {a,b,fade}=s.renders.at(-1);
            assert.notEqual(a,late);
            if(fade>0)assert.equal(b-a,300);
        }
        assert.ok(seen.size>8);
        assert.ok(!seen.has(late));
        const before=s.renders.at(-1);
        s.finish();await flush();await s.tick();
        assert.deepEqual(s.renders.at(-1),before);
        for(let step=0;step<100;step++)await s.tick(period/8);
        assert.ok(s.renders.some(frame=>frame.a===late));
        assert.equal(s.requests.filter(f=>f.time===late).length,1);
    });
}

test('Le fondu par défaut est continu sans déplacement estimé même si WebGL est disponible',async()=>{
    const s=setup(false,true,false);await s.start();
    assert.equal(s.prepared[0].motion,false);
    await s.tick(100);
    assert.ok(s.renders.at(-1).fade>0);
    assert.equal(s.gpu[2],null);
});

test('Le déplacement du parent Leaflet n’entraîne pas de repositionnement des surfaces à chaque geste',async()=>{
    const s=setup();await s.start();
    const positions=s.positions;
    for(let i=0;i<20;i++)s.panFrame();
    assert.equal(s.positions,positions);
    s.zoom();
    assert.ok(s.positions>positions);
});
