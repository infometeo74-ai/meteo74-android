/* A fixed 30-minute view of the same observations as Suisse & Alpes.
   Only the newest scan is requested until the play button is pressed. */
(function(root){
'use strict';
function locationOf(entry){
    const point=entry?.station?.areas?.[0]?.points?.[0];
    const p=entry?.place||(point&&{name:entry.station.name,latitude:point[0],longitude:point[1]});
    return p&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&Math.abs(p.latitude)<85&&Math.abs(p.longitude)<=180?p:null;
}
function recent(rows,now){
    const valid=rows.filter(f=>Number.isFinite(f.time)&&f.time<=now+60);
    const latest=valid.at(-1)?.time;
    if(!latest||now-latest>1800)return [];
    return valid.filter(f=>latest-f.time<=1800).slice(-7);
}
function create({$,icon,storage,radar,open}){
    const card=$('local-radar'),container=$('local-map'),button=$('local-play'),retry=$('local-retry');
    const label=$('local-time'),title=$('local-name'),expand=$('local-open');
    const format=new Intl.DateTimeFormat('fr-FR',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Paris'});
    const stamp=t=>format.format(t*1000);
    const now=()=>Date.now()/1000;
    let place,key='',map,shade,layer,painter,schedule;
    let visible=!root.IntersectionObserver,run,revision=0,checked=0;
    let pending=false,playing=false,raf=0;
    const showTime=t=>{
        const text=(now()-run.rows.at(-1).time>900?'Retard · ':'')+stamp(t);
        if(label.textContent!==text)label.textContent=text;
    };
    function controls(){
        const busy=playing&&pending;
        button.setAttribute('aria-busy',String(busy));
        button.setAttribute('aria-pressed',String(playing));
        button.innerHTML=icon(busy?'refresh':playing?'pause':'play');
        button.setAttribute('aria-label',playing?(busy?'Annuler le chargement':'Mettre en pause'):'Animer les 30 dernières minutes');
        button.disabled=!run?.latest||run.rows.length<2;
    }
    function halt(){
        cancelAnimationFrame(raf);raf=0;playing=false;pending=false;
    }
    function release(){
        halt();
        if(!run)return;
        run.ctl.abort();run.worker?.terminate();run.fallback?.({type:'stop'});
        for(const m of run.images.values())m.image.close?.();
        run=null;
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
        const next=(r.index+1)%r.loop.length;
        const a=r.loop[r.index],b=r.loop[next];
        const interval=RadarPlayback.interval(b.key-a.key,300,next===0);
        const t=performance.now(),fraction=Math.min(1,(t-r.start)/interval.duration);
        const blend=interval.connected?RadarPlayback.fadeFraction(fraction,r.blend):0;
        r.visibleIndex=blend>=.5?next:r.index;
        painter.show(a,blend?b:null,blend);showTime(r.loop[r.visibleIndex].key);
        if(fraction===1){r.index=next;r.start=t;}
        raf=requestAnimationFrame(()=>frame(r));
    }
    function pump(r){
        if(!playing||!pending||r!==run)return;
        while(r.queue.length&&r.loading.size<2){
            const f=r.queue.shift();
            r.loading.add(f.time);
            r.send({type:'frame',id:r.id,frame:f,serial:f.time});
        }
        if(r.loading.size)return;
        pending=false;
        r.loop=r.rows.map(f=>r.images.get(f.time)).filter(Boolean);
        if(r.loop.length<2){
            playing=false;controls();label.textContent='Historique indisponible · '+stamp(r.latest.key);
            return;
        }
        controls();r.index=0;r.start=performance.now();frame(r);
    }
    function receive(r,m){
        if(run!==r||m.id!==r.id){m.image?.close?.();return;}
        if(m.type==='terrain'){
            shade.width=m.image.width;shade.height=m.image.height;
            shade.getContext('2d').drawImage(m.image,0,0);m.image.close?.();return;
        }
        if(m.type!=='frame'&&m.type!=='error')return;
        if(m.uncovered){
            m.image?.close?.();
            if(m.key===r.rows.at(-1).time){unavailable('Zone non couverte');return;}
        }else if(m.type==='frame')r.images.set(m.key,m);
        if(m.key===r.rows.at(-1).time){
            if(m.type==='error'){unavailable();return;}
            r.latest=m;showTime(m.key);painter.show(m);controls();
        }else{r.loading.delete(m.key);pump(r);}
    }
    function draw(r){
        const {x:w,y:h}=map.getSize(),{x:left,y:top}=map.getPixelBounds().min;
        const view={id:r.id,provider:'swiss',common:r.common,w,h,cssW:w,cssH:h,z:9,left,top,
            cadence:300,blend:r.blend,motion:false,snow:false,preview:true};
        const start=()=>{
            r.send({type:'prepare',view});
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
            worker.onmessage=e=>receive(r,e.data);
            worker.onerror=e=>{
                e.preventDefault();
                if(!r.latest)fallback();else if(run===r)unavailable();
            };
            r.send=m=>worker.postMessage(m);start();
        }catch{fallback();}
    }
    async function refresh(force=false){
        if(!visible||!place||document.hidden)return;
        if(!force&&run&&now()>=checked&&now()-checked<300){
            if(run.latest&&now()-run.latest.key>1800)unavailable('Radar trop ancien');
            else if(run.latest&&!playing&&!run.loop)showTime(run.latest.key);
            return;
        }
        release();checked=now();
        const r=run={id:++revision,ctl:new AbortController(),images:new Map(),loading:new Set(),
            common:storage.get('radar.common',true)!==false,blend:storage.get('radar.blend',true)!==false};
        label.textContent='Chargement…';button.hidden=false;retry.hidden=true;controls();
        try{
            if(!map)init();
            map.invalidateSize({pan:false});map.setView([place.latitude,place.longitude],9,{animate:false});
            const surface=layer.parentNode;
            L.DomUtil.setPosition(surface,map.containerPointToLayerPoint([0,0]));
            const size=map.getSize();
            surface.style.width=size.x+'px';surface.style.height=size.y+'px';
            r.w=size.x;r.h=size.y;schedule();
            painter.clear();shade.width=1;
            const opacity=Number(storage.get('radar.opacity',.75));
            layer.style.opacity=opacity>=.2&&opacity<=1?opacity:.75;
            $('local-source').textContent=r.common?'Météo-France · OPERA':'MétéoSuisse';
            if(navigator.onLine===false){offline();return;}
            const rows=await radar.localFrames(r.ctl.signal,force);
            if(run!==r)return;
            r.rows=recent(rows,now());
            if(!r.rows.length){unavailable('Radar trop ancien');return;}
            draw(r);
        }catch{if(run===r)unavailable();}
    }
    function stop(){
        if(!place&&!run)return;
        release();key='';place=null;checked=0;
        card.hidden=$('local-attribution').hidden=true;
        painter?.clear();
    }
    function offline(){if(place)unavailable('Radar hors connexion');}
    function update(entry,force=false){
        const p=locationOf(entry);
        if(!p){stop();return;}
        const id=[p.latitude.toFixed(4),p.longitude.toFixed(4),p.name].join('/');
        if(id!==key){
            release();key=id;place=p;
            // Do not show the previous site's echoes while a new site is
            // outside the viewport or waiting for connectivity.
            painter?.clear();
            if(shade)shade.width=1;
            if(map)map.setView([p.latitude,p.longitude],9,{animate:false});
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
        if(!r?.latest)return;
        if(playing){
            halt();
            if(r.loop?.length>1){
                r.index=r.visibleIndex;
                const current=r.loop[r.index];painter.show(current);showTime(current.key);
            }
            else showTime(r.latest.key);
            controls();return;
        }
        if(now()-r.latest.key>1800){refresh(true);return;}
        playing=true;
        if(r.loop?.length>1){
            controls();r.start=performance.now();frame(r);
        }else{
            pending=true;controls();label.textContent='Historique…';
            r.queue=r.rows.filter(f=>!r.images.has(f.time)&&!r.loading.has(f.time));
            pump(r);
        }
    };
    if(root.IntersectionObserver)new IntersectionObserver(([entry])=>{
        visible=entry.isIntersecting;
        if(visible)refresh();
        else if(playing){halt();controls();if(run?.latest){painter.show(run.latest);showTime(run.latest.key);}}
    },{rootMargin:'90px 0px'}).observe(card);
    if(root.ResizeObserver)new ResizeObserver(()=>{
        if(visible&&run?.w&&container.clientWidth&&(run.w!==container.clientWidth||run.h!==container.clientHeight))refresh(true);
    }).observe(container);
    return {update,stop,offline};
}
const api={locationOf,recent,create};
if(typeof module==='object'&&module.exports)module.exports=api;else root.MeteoHomeRadar=api;
})(globalThis);
