/* Autoplay the most recent 30 minutes from Suisse & Alpes while on screen.
   The latest scan is always painted before fetching the preceding ones. */
(function(root){
'use strict';
function locationOf(entry){
    const point=entry?.station?.areas?.[0]?.points?.[0];
    const p=entry?.place||(point&&{name:entry.station.name,latitude:point[0],longitude:point[1]});
    return p&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&Math.abs(p.latitude)<85&&Math.abs(p.longitude)<=180?p:null;
}
function recent(rows,now){
    const valid=[...new Map(rows.filter(f=>Number.isFinite(f.time)&&f.time<=now+60)
        .map(f=>[f.time,f])).values()].sort((a,b)=>a.time-b.time);
    const latest=valid.at(-1)?.time;
    if(!latest||now-latest>1800)return [];
    return valid.filter(f=>latest-f.time<=1800).slice(-7);
}
function create({$,icon,storage,radar,open}){
    const card=$('local-radar'),container=$('local-map'),button=$('local-play'),retry=$('local-retry');
    const label=$('local-time'),title=$('local-name'),expand=$('local-open');
    const progress=document.createElement('span');
    progress.className='local-progress';progress.hidden=true;progress.setAttribute('aria-hidden','true');
    card.append(progress);
    const format=new Intl.DateTimeFormat('fr-FR',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Paris'});
    const stamp=t=>format.format(t*1000);
    const now=()=>Date.now()/1000;
    let place,key='',map,shade,layer,painter,schedule;
    let visible=!root.IntersectionObserver,run,revision=0,checked=0;
    let pending=false,playing=false,raf=0,wants=true,editingMode=false;
    const active=()=>visible&&!!place&&!document.hidden&&!editingMode;
    const resized=r=>r?.w&&container.clientWidth&&(r.w!==container.clientWidth||r.h!==container.clientHeight);
    const showTime=t=>{
        const text=(now()-run.rows.at(-1).time>900?'Retard · ':'')+stamp(t);
        if(label.textContent!==text)label.textContent=text;
    };
    function controls(){
        const busy=playing&&pending;
        progress.hidden=!playing||busy;
        button.setAttribute('aria-busy',String(busy));
        button.setAttribute('aria-pressed',String(playing));
        button.innerHTML=icon(busy?'refresh':playing?'pause':'play');
        const single=run?.latest&&run.rows.length<2;
        button.setAttribute('aria-label',single?'Une seule observation disponible':playing?'Mettre en pause':'Animer les 30 dernières minutes');
        button.disabled=!run?.latest||single;
    }
    function halt(){
        cancelAnimationFrame(raf);raf=0;playing=false;pending=false;progress.hidden=true;
    }
    // Keep only small, rendered tile bitmaps between loops. The decoder owns
    // several full-size observation grids, even on a half-width phone tile.
    function disposeWorker(r){
        r.worker?.terminate();r.fallback?.({type:'stop'});
        r.send=null;r.worker=null;r.fallback=null;r.loading.clear();
    }
    function retire(r){
        if(r===run&&r.terrainDone&&r.latest&&!pending&&!r.loading.size)disposeWorker(r);
    }
    function release(keepImages=false){
        halt();
        if(!run)return;
        run.ctl.abort();disposeWorker(run);
        if(!keepImages)for(const m of run.images.values())m.image.close?.();
        run=null;
    }
    function suspend(){
        const r=run;
        if(!r?.latest){release();return;}
        halt();disposeWorker(r);controls();
        if(wants){painter.show(r.latest);showTime(r.latest.key);}
    }
    function unavailable(text='Radar indisponible'){
        release();checked=0;painter?.clear();
        label.textContent=text;button.hidden=true;retry.hidden=false;
    }
    function init(){
        map=L.map(container,{zoomControl:false,zoomAnimation:false,fadeAnimation:false,
            dragging:false,touchZoom:false,scrollWheelZoom:false,doubleClickZoom:false,
            boxZoom:false,keyboard:false,trackResize:false}).setView([place.latitude,place.longitude],9);
        map.attributionControl.setPrefix(false);
        map.createPane('base').style.zIndex=200;
        const surface=map.createPane('observations');
        surface.style.zIndex=350;
        shade=document.createElement('canvas');shade.className='local-layer';
        layer=document.createElement('div');layer.className='local-layer precip-layer';
        surface.append(shade,layer);painter=RadarPlayback.createPainter(layer);
        schedule=MeteoMapPlaces.attach(map,'base',(_,occupied)=>{
            const {x,y}=map.getSize(),w=title.offsetWidth/2+6;
            occupied.push([0,0,x,40],[0,y-54,108,y],[x-62,y-62,x,y],[x/2-w,y/2-13,x/2+w,y/2+34]);
            return {boxes:[]};
        });
    }
    function frame(r){
        if(!playing||r!==run)return;
        if(!active()){suspend();return;}
        const next=(r.index+1)%r.loop.length;
        const a=r.loop[r.index],b=r.loop[next];
        const interval=RadarPlayback.interval(b.key-a.key,300,next===0);
        const t=performance.now(),fraction=Math.min(1,(t-r.start)/interval.duration);
        const blend=interval.connected?RadarPlayback.fadeFraction(fraction,r.blend):0;
        // Even a completely dry sequence has a time axis. Hold the bar
        // over missing observations rather than interpolating a gap.
        if(r.drawn!==a||interval.connected&&t-r.tickAt>=30){
            const first=r.loop[0].key,last=r.loop.at(-1).key;
            const time=interval.connected?a.key+fraction*(b.key-a.key):a.key;
            progress.style.transform='scaleX('+((time-first)/(last-first))+')';
            r.tickAt=t;
        }
        // Avoid repeated canvas work during the hold between loops and cap
        // the small preview at ~30 fps even on a high-refresh-rate screen.
        if(r.drawn!==a||(t-r.paintedAt>=30&&r.blendAt!==blend)){
            r.drawn=a;r.paintedAt=t;r.blendAt=blend;
            r.visibleIndex=blend>=.5?next:r.index;
            painter.show(a,blend?b:null,blend);showTime(r.loop[r.visibleIndex].key);
        }
        if(fraction===1){r.index=next;r.start=t;}
        raf=requestAnimationFrame(()=>frame(r));
    }
    function pump(r){
        if(!playing||!pending||r!==run)return;
        if(!active()){suspend();return;}
        while(r.queue.length&&r.loading.size<2){
            const f=r.queue.shift();
            r.loading.add(f.time);
            r.send({type:'frame',id:r.id,frame:f,serial:f.time});
        }
        if(r.loading.size)return;
        pending=false;retire(r);
        r.loop=r.rows.map(f=>r.images.get(f.time)).filter(Boolean);
        if(r.loop.length<2){
            r.failed=true;playing=false;controls();showTime(r.latest.key);
            return;
        }
        controls();r.index=0;r.start=performance.now();frame(r);
    }
    function play(r){
        if(!active()||!wants||playing||!r.latest||r.rows.length<2||r.failed)return;
        playing=true;r.drawn=null;
        if(r.loop?.length>1){
            controls();r.start=performance.now();frame(r);return;
        }
        pending=true;controls();
        r.queue=r.rows.filter(f=>!r.images.has(f.time)&&!r.loading.has(f.time)).reverse();
        if(r.queue.length&&!r.send)draw(r);
        else pump(r);
    }
    function latest(r,m){
        r.latest=m;showTime(m.key);painter.show(m);controls();play(r);retire(r);
    }
    function receive(r,m){
        if(run!==r||m.id!==r.id){m.image?.close?.();return;}
        if(m.type==='terrain'||m.type==='terrainError'){
            if(m.image){
                shade.width=m.image.width;shade.height=m.image.height;
                shade.getContext('2d').drawImage(m.image,0,0);m.image.close?.();
            }
            r.terrainDone=true;retire(r);return;
        }
        if(m.type!=='frame'&&m.type!=='error')return;
        if(m.uncovered){
            m.image?.close?.();
            if(m.key===r.rows.at(-1).time){unavailable('Zone non couverte');return;}
        }else if(m.type==='frame')r.images.set(m.key,m);
        if(m.key===r.rows.at(-1).time){
            if(m.type==='error'){unavailable();return;}
            latest(r,m);
        }else{r.loading.delete(m.key);pump(r);}
    }
    function draw(r){
        const {x:w,y:h}=map.getSize(),{x:left,y:top}=map.getPixelBounds().min;
        const view={id:r.id,provider:'swiss',common:r.common,w,h,cssW:w,cssH:h,z:9,left,top,
            cadence:300,blend:r.blend,motion:false,snow:false,preview:true};
        const start=()=>{
            r.terrainDone=false;
            r.send({type:'prepare',view});
            if(r.latest){pump(r);return;}
            const f=r.rows.at(-1);r.send({type:'frame',id:r.id,frame:f,serial:f.time});
        };
        function fallback(){
            if(run!==r)return;
            r.worker?.terminate();r.worker=null;
            r.fallback=RadarRender.engine(m=>receive(r,m));
            r.send=m=>r.fallback(m);
            start();
        }
        if(!root.Worker||!root.OffscreenCanvas||!root.createImageBitmap){fallback();return;}
        try{
            const worker=r.worker=new Worker('radar-worker.js');
            worker.onmessage=e=>{
                if(worker!==r.worker){e.data.image?.close?.();return;}
                receive(r,e.data);
            };
            worker.onerror=e=>{
                e.preventDefault();
                if(run!==r||worker!==r.worker)return;
                if(!r.latest)fallback();
                else{
                    // A missing historical scan must not erase the latest one.
                    disposeWorker(r);r.queue=[];pump(r);
                }
            };
            r.send=m=>worker.postMessage(m);start();
        }catch{fallback();}
    }
    async function refresh(force=false){
        if(!active()||!container.clientWidth||!container.clientHeight)return;
        const common=storage.get('radar.common',true)!==false,blend=storage.get('radar.blend',true)!==false;
        const reuse=run&&!resized(run)&&run.common===common&&run.blend===blend;
        if(!force&&reuse&&now()>=checked&&now()-checked<300){
            if(run.latest&&now()-run.latest.key>1800)unavailable('Radar trop ancien');
            else if(run.latest&&!playing){
                if(!run.loop)showTime(run.latest.key);
                play(run);
            }
            return;
        }
        const prior=reuse?run:null;
        release(!!prior);checked=now();
        const r=run={id:++revision,ctl:new AbortController(),images:prior?.images||new Map(),
            loading:new Set(),common,blend};
        label.textContent='Chargement…';button.hidden=false;retry.hidden=true;controls();
        try{
            $('local-source').textContent=r.common?'Météo-France · OPERA':'MétéoSuisse';
            if(navigator.onLine===false){offline();return;}
            // A new dashboard can settle its columns while the catalogue is
            // in flight. Measure the final tile before requesting any pixels.
            const rows=await radar.localFrames(r.ctl.signal,force);
            if(run!==r)return;
            if(!active()){suspend();return;}
            r.rows=recent(rows,now());
            if(!r.rows.length){unavailable('Radar trop ancien');return;}
            if(!map)init();
            map.invalidateSize({pan:false});map.setView([place.latitude,place.longitude],9,{animate:false});
            const surface=layer.parentNode;
            L.DomUtil.setPosition(surface,map.containerPointToLayerPoint([0,0]));
            const size=map.getSize();
            surface.style.width=size.x+'px';surface.style.height=size.y+'px';
            r.w=size.x;r.h=size.y;schedule();
            if(!prior||resized(prior)){
                painter.clear();shade.width=1;
                for(const m of r.images.values())m.image.close?.();
                r.images.clear();
            }
            const opacity=Number(storage.get('radar.opacity',.75));
            layer.style.opacity=opacity>=.2&&opacity<=1?opacity:.75;
            // A rolling catalogue typically advances by one timestamp. Reuse
            // identical scans only within the same location, raster and style.
            if(prior){
                for(const [key,m] of r.images){
                    const row=r.rows.find(f=>f.time===key),before=prior.rows?.find(f=>f.time===key);
                    if(row&&before&&row.url===before.url&&row.operaUrl===before.operaUrl)continue;
                    m.image.close?.();r.images.delete(key);
                }
                const current=r.images.get(r.rows.at(-1).time);
                if(current){latest(r,current);return;}
            }
            draw(r);
        }catch{if(run===r)unavailable();}
    }
    function stop(){
        if(!place&&!run)return;
        release();key='';place=null;checked=0;wants=true;
        card.hidden=$('local-attribution').hidden=true;
        painter?.clear();
    }
    function offline(){if(place)unavailable('Radar hors connexion');}
    function editing(value){
        if(editingMode===value)return;
        editingMode=value;
        if(value)suspend();
        // The dashboard calls update() with the settled location and size
        // immediately after leaving the editor.
    }
    function update(entry,force=false){
        const p=locationOf(entry);
        if(!p){stop();return;}
        const id=[p.latitude.toFixed(4),p.longitude.toFixed(4),p.name].join('/');
        if(id!==key){
            release();key=id;place=p;wants=true;
            // Do not show the previous site's echoes while a new site is
            // outside the viewport or waiting for connectivity.
            painter?.clear();
            if(shade)shade.width=1;
            label.textContent='Chargement…';
            title.textContent=p.name;
            expand.setAttribute('aria-label','Agrandir le radar local · '+p.name);
            card.hidden=$('local-attribution').hidden=false;
        }
        refresh(force);
    }
    expand.onclick=()=>{if(place)open(place);};
    retry.onclick=()=>refresh(true);
    button.onclick=()=>{
        const r=run;
        if(!r?.latest||r.rows.length<2||!active())return;
        if(playing){
            wants=false;halt();
            if(r.loop?.length>1){
                r.index=r.visibleIndex;
                const current=r.loop[r.index];painter.show(current);showTime(current.key);
            }
            else{disposeWorker(r);showTime(r.latest.key);}
            controls();return;
        }
        wants=true;r.failed=false;
        if(now()-r.latest.key>1800){refresh(true);return;}
        play(r);
    };
    if(root.IntersectionObserver)new IntersectionObserver(entries=>{
        // Moving the radar from its default slot into a custom tile at boot
        // can queue both a hidden and a visible observation in one callback.
        const entry=entries.at(-1);
        visible=entry.isIntersecting&&(entry.intersectionRatio??1)>0;
        if(visible)refresh();
        else suspend();
    },{rootMargin:'0px 0px -64px 0px',threshold:[0,.01]}).observe(card);
    if(root.ResizeObserver)new ResizeObserver(()=>{
        if(active()&&(!run||resized(run)))refresh();
    }).observe(container);
    return {update,stop,offline,editing};
}
const api={locationOf,recent,create};
if(typeof module==='object'&&module.exports)module.exports=api;else root.MeteoHomeRadar=api;
})(globalThis);
