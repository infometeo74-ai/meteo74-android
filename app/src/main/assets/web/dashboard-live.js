/* Dashboard content only. The board owns all tile gestures and navigation. */
(function(root){
'use strict';
const names=new Intl.Collator('fr',{sensitivity:'base',numeric:true});
const number=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:1});
const clock=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'});
const cameraId=c=>c.town+' · '+c.title;
const validSize=size=>['s','m','l'].includes(size)?size:'m';
const altitude=s=>Number.isFinite(s.alt)?number.format(Math.round(s.alt))+' m':'';
const quality=s=>s.tempUse||root.ObservationField?.tempUse?.(s);
const readings=(snapshot,at)=>root.MeteoStationsPanel.observations(snapshot,null,at);
function create({webcams,observations,liveStations,switchView,icon,escape:esc,storage,toast,sensorsChanged}){
    const mounted=new Map();
    const cameras=new Map(root.MeteoWebcamCatalog.cameras.map(c=>[cameraId(c),c]));
    const stationNames=new Map();
    const saved=storage?.get('dashboard-station-names',[]);
    for(const pair of Array.isArray(saved)?saved.slice(-48):[]){
        if(Array.isArray(pair)&&pair.length===2&&pair.every(v=>typeof v==='string'))stationNames.set(...pair);
    }
    function remember(s){
        if(!s||stationNames.get(s.id)===s.name)return;
        stationNames.set(s.id,s.name);
        if(stationNames.size>48)stationNames.delete(stationNames.keys().next().value);
        storage?.set('dashboard-station-names',[...stationNames]);
    }
    function current(){
        return new Map(readings(liveStations.peek(),Date.now()).map(({s})=>[s.id,s]));
    }
    function choices(kind){
        if(kind==='cam')return [...cameras.values()].sort((a,b)=>
            Number(!!b.live)-Number(!!a.live)||names.compare(a.town,b.town)||names.compare(a.title,b.title)
        ).map(c=>({id:cameraId(c),name:c.town,sub:[c.live?'LIVE':'',c.title,c.area].filter(Boolean).join(' · ')}));
        if(kind!=='sensor')return [];
        return readings(liveStations.peek(),Date.now())
            .sort((a,b)=>Number(!!a.s.outside)-Number(!!b.s.outside))
            .map(({s,network})=>({id:s.id,name:s.name,sub:[network,altitude(s),quality(s)==='indicative'?'Indicatif':'',s.id].filter(Boolean).join(' · ')}));
    }
    function cameraHtml(c,size){
        if(!c)return '<div class="dl-empty">Webcam indisponible</div>';
        const badge=c.live?'<span class="dl-live">LIVE</span>':icon('camera');
        return '<div class="dl-camera dl-'+size+(c.image?'':' dl-stream')+'" data-feed="idle">'+
            '<img alt="" hidden decoding="async" referrerpolicy="no-referrer">'+
            (c.live?'<div class="dl-player" aria-hidden="true"></div>':'')+
            '<div class="dl-controls">'+badge+'</div>'+
            '<div class="dl-caption"><strong>'+esc(c.town)+'</strong><span>'+esc(c.title)+'</span>'+
            '<time>'+(c.image?'Chargement…':'')+'</time></div></div>';
    }

    // Still images may be prefetched just outside the viewport. Video streams
    // are separate and only exist while this exact tile is actually visible.
    const feeds=new Map();
    let editing=false;
    const visible=root.IntersectionObserver&&new root.IntersectionObserver(rows=>{
        // A layout pass can report both the old and new rectangle together.
        // Resolve its final state before disposing a playing stream.
        const changed=new Set();
        for(const row of rows){
            const r=feeds.get(row.target);
            if(!r)continue;
            r.inView=row.isIntersecting&&row.intersectionRatio>=.01;
            changed.add(r);
        }
        for(const r of changed)reconcile(r);
    },{rootMargin:'0px 0px -64px 0px',threshold:[0,.01]});
    function badge(r,state,text){
        r.element.dataset.feed=state;
        r.element.querySelector('.dl-live').textContent=text;
    }
    function stop(r){
        clearTimeout(r.timer);r.timer=null;
        r.stream?.close();r.stream=null;
        badge(r,'idle',r.camera.image?'Photo':'Vidéo');
    }
    function reconcile(r,force=false){
        if(!r.inView||editing||paused||!r.element.isConnected||root.document.hidden||
           root.document.querySelector?.('dialog[open]')){
            stop(r);return;
        }
        if(root.navigator?.onLine===false){
            stop(r);badge(r,'failed','Hors ligne');return;
        }
        if(r.stream||r.timer&&!force)return;
        clearTimeout(r.timer);r.timer=null;
        const box=r.element.querySelector('.dl-player');
        r.stream=root.MeteoWebcamLive.stream(box,r.camera,{
            preview:true,
            waiting:()=>badge(r,'waiting','Connexion…'),
            ready:provider=>{
                if(!provider)r.failures=0;
                badge(r,provider?'provider':'playing',provider||'LIVE');
            },
            failed(){
                r.stream=null;
                badge(r,'failed',r.camera.image&&!r.element.querySelector('img').hidden?'Photo · direct indisponible':'Direct indisponible');
                // Leave the actual photo visible while the broadcaster recovers.
                const delay=Math.min(120000,10000*2**Math.min(4,r.failures++));
                r.timer=setTimeout(()=>{r.timer=null;if(feeds.has(r.element))reconcile(r);},delay);
            }
        });
    }
    function reconcileAll(force=false){
        for(const r of feeds.values())reconcile(r,force);
    }
    function watch(r){
        if(!r.camera.live||feeds.has(r.element)||!root.MeteoWebcamLive?.stream)return;
        r.failures=0;
        feeds.set(r.element,r);
        if(visible)visible.observe(r.element);
        else{r.inView=true;reconcile(r);}
    }
    function unwatch(r){
        if(!feeds.delete(r.element))return;
        visible?.unobserve(r.element);
        r.inView=false;stop(r);
    }
    function setEditing(value){
        if(editing===value)return;
        editing=value;reconcileAll();
    }
    // A modal can fully obscure the page without changing intersections.
    if(root.MutationObserver){
        const dialogs=new root.MutationObserver(()=>reconcileAll());
        for(const d of root.document.querySelectorAll('dialog')){
            dialogs.observe(d,{attributes:true,attributeFilter:['open']});
        }
    }
    root.addEventListener?.('online',()=>reconcileAll(true));
    root.addEventListener?.('offline',()=>reconcileAll());
    function measures(s,size){
        if(size==='s')return '';
        const values=s.values,metrics=[
            ['wind','Vent','wind','km/h'],['humidity','Humidité','drop','%'],
            ['gust','Rafales','wind','km/h'],['rain','Pluie 1 h','drop','mm'],['pressure','Pression','pressure','hPa']
        ].filter(([key])=>Number.isFinite(values[key])).slice(0,size==='m'?2:3);
        if(!metrics.length)return '';
        return '<div class="dl-measures">'+metrics.map(([key,label,symbol,unit])=>
            '<span><small>'+icon(symbol)+label+'</small><b>'+number.format(values[key])+' '+unit+'</b></span>'
        ).join('')+'</div>';
    }
    function paint(node,record,sites){
        const {ref,size}=record,s=sites.get(ref);
        remember(s);
        const title=esc(s?.name||stationNames.get(ref)||ref);
        const time=s?clock.format(s.time)+(s.windowEnd?' – '+clock.format(s.windowEnd):''):'';
        const indicative=s&&quality(s)==='indicative';
        const network=s?esc(s.source.split(' · ')[0]):'Station météo';
        const html='<div class="dl-station dl-'+size+'">'+
            '<div class="dl-network">'+icon('thermometer')+'<span>'+network+'</span></div>'+
            '<strong>'+title+'</strong>'+
            (s?'<div class="dl-values"><span class="dl-temp">'+number.format(s.values.temp)+'<sup> °C</sup></span>'+
                measures(s,size)+'</div><div class="dl-stamp"><time>'+time+'</time>'+
                (indicative?'<span>Indicatif</span>':altitude(s)?'<span>'+altitude(s)+'</span>':'')+'</div>':
                '<div class="dl-missing">Relevé récent indisponible</div>')+'</div>';
        if(record.html!==html){node.innerHTML=html;record.html=html;}
    }
    let paused=false,revision=0;
    function remove(node){
        const previous=mounted.get(node);
        if(!previous)return;
        mounted.delete(node);
        if(previous.camera){unwatch(previous);webcams.detachDashboardCamera(previous.element);}
        node.replaceChildren();
    }
    function render(node,tile){
        const {kind,ref}=tile,size=validSize(tile.size),previous=mounted.get(node);
        if(kind==='cam'&&previous?.camera&&previous.ref===ref&&node.firstElementChild){
            if(previous.size!==size){
                previous.element.classList.replace('dl-'+previous.size,'dl-'+size);
                if(size==='l')webcams.enlargeDashboardCamera?.(previous.element);
                previous.size=size;
            }
            return;
        }
        if(previous?.kind===kind&&previous.ref===ref&&previous.size===size&&node.firstElementChild){
            if(kind==='sensor')paint(node,previous,current());
            return;
        }
        remove(node);
        const record={kind,ref,size};
        mounted.set(node,record);
        if(kind==='cam'){
            record.camera=cameras.get(ref);
            node.innerHTML=cameraHtml(record.camera,size);
            record.element=node.firstElementChild;
            if(record.camera&&!paused){
                webcams.attachDashboardCamera(record.element,record.camera);
                watch(record);
            }
        }else paint(node,record,current());
    }
    function open(tile){
        if(tile.kind==='cam'){
            const camera=cameras.get(tile.ref);
            if(!camera)return toast('Webcam indisponible.');
            for(const r of feeds.values())stop(r);
            return webcams.openDashboardCamera(camera);
        }
        const site=current().get(tile.ref);
        if(!site)return toast('Aucun relevé récent pour cette station.');
        switchView('map');
        if(!observations.focusStation(site))toast('Ce relevé n’est plus disponible sur la carte.');
    }
    async function refresh(force=false){
        paused=false;
        const token=++revision;
        let hasCamera=false,hasSensor=false;
        for(const record of mounted.values()){
            if(record.camera){
                webcams.attachDashboardCamera(record.element,record.camera);
                watch(record);hasCamera=true;
            }else if(record.kind==='sensor')hasSensor=true;
        }
        if(hasCamera){webcams.refresh(force);reconcileAll(force);}
        if(!hasSensor)return;
        // The application also requests these readings for its weather cards.
        // liveStations coalesces concurrent requests and owns their expiry.
        function repaint(){
            const sites=current();
            for(const [node,record] of mounted)if(record.kind==='sensor')paint(node,record,sites);
        }
        repaint();
        try{await liveStations.get(force);}catch{}
        if(!paused&&token===revision){repaint();sensorsChanged?.();}
    }
    function suspend(){
        paused=true;revision++;
        for(const record of mounted.values())if(record.camera){
            unwatch(record);webcams.detachDashboardCamera(record.element);
        }
    }
    return {choices,render,open,refresh,suspend,remove,editing:setEditing};
}
root.DashboardLive={create};
})(globalThis);
