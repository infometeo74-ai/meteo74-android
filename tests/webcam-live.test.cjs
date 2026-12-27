const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const {cameras}=require('../app/src/main/assets/web/webcam-catalog.js');
const read=name=>fs.readFileSync(require.resolve('../app/src/main/assets/web/'+name),'utf8');
const src=read('webcam-live.js');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const streams=cameras.filter(c=>c.live);
const find=type=>streams.find(c=>c.live.type===type);

test('Les liens et lecteurs sont distincts et les sources sont limitées dans la WebView',()=>{
    const html=read('index.html');
    assert.doesNotMatch(html,/<iframe|<video|<script[^>]+hls\.light/);
    assert.equal(streams.length,38);
    assert.equal(streams.filter(c=>c.stationIds.length).length,15);
    assert.equal(new Set(streams.flatMap(c=>c.stationIds)).size,11);
    assert.equal(new Set(streams.map(c=>c.live.id||c.live.url)).size,streams.length);
    assert.equal(cameras.filter(c=>!c.image).length,5);
    for(const c of streams){
        const {live}=c;
        assert.equal(new URL(live.source).protocol,'https:');
        assert.ok(!c.image?.includes('/inforoute/'));
        if(live.type==='youtube'){
            assert.match(live.id,/^[\w-]{11}$/);
            continue;
        }
        const u=new URL(live.url);
        assert.equal(u.protocol,'https:');
        if(live.type==='player')assert.equal(u.origin+u.pathname,'https://v.angelcam.com/iframe');
        else if(live.type==='mjpeg')assert.equal(u.href,'https://camnaves.ccva-savoie.com/');
        else{
            assert.equal(live.type,'hls');
            assert.match(u.pathname,/\.m3u8$/);
            for(const rule of ['connect-src','media-src']){
                const hosts=html.match(new RegExp(rule+' [^;]+'))[0].split(' ');
                assert.ok(hosts.includes(u.origin)||hosts.includes(u.origin.replace(/^https:\/\/[^.]+\./,'https://*.')),u.origin);
            }
        }
    }
});

function setup(){
    const nodes={},pending=new Set(),created=[];
    function make(tag){
        const node={tagName:tag.toUpperCase(),classList:{add(){},remove(){},toggle(){}},
            setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];},
            replaceChildren(...list){this.children=list;},load(){},pause(){this.paused=true;},async play(){this.played=true;}};
        created.push(node);
        return node;
    }
    const $=id=>nodes[id]??=make('div');
    $('cam-dialog').open=true;
    const context={navigator:{onLine:true},document:{hidden:false,createElement:make,head:{append(){}}},
        setTimeout(cb){pending.add(cb);return cb;},clearTimeout(cb){pending.delete(cb);}};
    vm.runInNewContext(src,context);
    return {$,context,player:context.MeteoWebcamLive.create($),pending,created};
}

test('Aucun lecteur pour une photo, un seul pour une vidéo, arrêt sur retour et mise en veille',()=>{
    const {$,player,created,pending}=setup();
    const box=$('cam-player');
    player.open(cameras.find(c=>!c.live));
    assert.equal(player.playing(),false);
    assert.ok(created.every(n=>n.tagName==='DIV'));
    player.open(find('youtube'));
    const [frame]=box.children;
    assert.equal(frame.tagName,'IFRAME');
    assert.equal(new URL(frame.src).origin,'https://www.youtube-nocookie.com');
    assert.doesNotMatch(frame.sandbox,/allow-top-navigation|allow-popups/);
    frame.onload();
    assert.equal(pending.size,0);
    $('cam-mode').onclick();
    assert.equal(box.children.length,0);
    $('cam-mode').onclick();
    assert.notEqual(box.children[0],frame);
    player.suspend();
    assert.equal(player.playing(),false);
    assert.equal(box.children.length,0);
    player.open(find('mjpeg'));
    const [mjpeg]=box.children;
    assert.equal(mjpeg.tagName,'IMG');
    player.close();
    assert.equal(mjpeg.src,undefined);
    assert.equal(pending.size,0);
    assert.ok(box.hidden);
});

test('Les pannes laissent les commandes de secours et les anciennes réponses restent sans effet',()=>{
    const {$,player,pending,context}=setup();
    player.open(find('player'));
    assert.equal($('cam-mode').hidden,true);
    const old=$('cam-player').children[0];
    [...pending][0]();
    assert.match($('cam-video-status').textContent,/indisponible/);
    assert.equal($('cam-mode').hidden,false);
    $('cam-mode').onclick();
    old.onerror();
    assert.equal(player.playing(),true);
    player.close();
    context.navigator.onLine=false;
    player.open(find('youtube'));
    assert.equal(player.playing(),false);
    assert.match($('cam-video-status').textContent,/hors connexion/);
});

test('Un chargement différé du décodeur ne démarre rien après fermeture',async()=>{
    const {player,created,context}=setup();
    player.open(find('hls'));
    const video=created.find(n=>n.tagName==='VIDEO');
    player.close();
    context.Hls={isSupported:()=>true};
    created.find(n=>n.tagName==='SCRIPT').onload();
    await flush();
    assert.ok(video.paused&&!video.played&&!video.src);
});

test('Le direct HLS démarre muet et refuse une liste de lecture terminée',async()=>{
    const {player,$,context}=setup();
    let hls;
    context.Hls=class {
        static Events={ERROR:'error',MANIFEST_PARSED:'manifest',LEVEL_LOADED:'level'};
        static isSupported(){return true;}
        constructor(){hls=this;}
        on(name,cb){this[name]=cb;}
        attachMedia(video){this.video=video;}
        loadSource(url){this.url=url;}
        destroy(){this.destroyed=true;}
    };
    player.open(find('hls'));await flush();
    assert.equal(hls.url,find('hls').live.url);
    hls.manifest();
    assert.ok(hls.video.muted&&hls.video.played);
    hls.level(null,{details:{live:true}});
    assert.ok(player.playing());
    hls.level(null,{details:{live:false}});
    assert.ok(hls.destroyed&&hls.video.paused);
    assert.equal(player.playing(),false);
    assert.ok($('cam-player').hidden);
});

test('Les tuiles HLS simultanées partagent leur décodeur et libèrent leur propre vidéo',async()=>{
    const {context,created,pending}=setup();
    const box=()=>context.document.createElement('div');
    const boxes=[box(),box()];
    const count={ready:0,failed:0};
    const options={preview:true,waiting(){},ready(){count.ready++;},failed(){count.failed++;}};
    const sessions=boxes.map((b,i)=>context.MeteoWebcamLive.stream(b,streams.filter(c=>c.live.type==='hls')[i],options));
    const scripts=created.filter(n=>n.tagName==='SCRIPT');
    assert.equal(scripts.length,1);
    const decoders=[];
    context.Hls=class {
        static Events={ERROR:'error',MANIFEST_PARSED:'manifest',LEVEL_LOADED:'level'};
        static isSupported(){return true;}
        constructor(options){this.options=options;decoders.push(this);}
        on(name,cb){this[name]=cb;}
        attachMedia(video){this.video=video;}
        loadSource(url){this.url=url;}
        destroy(){this.destroyed=true;}
    };
    scripts[0].onload();await flush();
    assert.equal(decoders.length,2);
    for(const d of decoders){
        d.manifest();d.video.onplaying();
        assert.ok(d.video.playsInline&&d.video.muted&&d.video.autoplay&&d.video.played&&!d.video.controls);
        assert.equal(d.options.startLevel,0);
    }
    assert.equal(count.ready,2);
    sessions[0].close();
    assert.ok(decoders[0].destroyed&&decoders[0].video.paused);
    assert.ok(!decoders[1].destroyed);
    decoders[0].error(null,{fatal:true});
    assert.equal(count.failed,0);
    decoders[1].level(null,{details:{live:false}});
    assert.equal(count.failed,1);
    assert.equal(pending.size,0);
    assert.ok(boxes.every(b=>!b.children.length));
});

test('Les cadres LIVE démarrent en mode muet et ignorent les messages d’un tiers',()=>{
    const {context}=setup();
    const box=context.document.createElement('div'),events={};
    context.location={origin:'https://appassets.androidplatform.net'};
    context.addEventListener=(name,cb)=>events[name]=cb;
    context.removeEventListener=name=>delete events[name];
    let failed=false,plays=0;
    const options={preview:true,waiting(){},ready(provider){if(!provider)plays++;},failed(){failed=true;}};
    for(const camera of streams.filter(c=>['player','youtube'].includes(c.live.type))){
        const stream=context.MeteoWebcamLive.stream(box,camera,options);
        const frame=box.children[0],url=new URL(frame.src);
        assert.equal(url.searchParams.get('autoplay'),'1');
        assert.equal(url.searchParams.get(camera.live.type==='youtube'?'mute':'muted'),'1');
        frame.contentWindow={postMessage(){}};
        plays=0;
        frame.onload();
        assert.equal(plays,0);
        if(camera.live.type==='youtube'){
            const ready={event:'onStateChange',info:1};
            events.message({source:frame.contentWindow,origin:url.origin,data:ready});
            assert.equal(plays,1);
            const data=JSON.stringify({event:'onError',info:100});
            events.message({source:frame.contentWindow,origin:'https://example.net',data});
            events.message({source:{},origin:url.origin,data});
            assert.equal(failed,false);
            events.message({source:frame.contentWindow,origin:url.origin,data});
            assert.equal(failed,true);failed=false;
            assert.equal(box.children.length,0);
        }
        stream.close();
        assert.equal(events.message,undefined);
    }
});
