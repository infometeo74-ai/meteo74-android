/* Météo74 radar playback. Network and raster preparation are independent of the animation clock. */
(function(root){
'use strict';
// The three maps share the clock of the two measurement grids. RainViewer
// is a dated background outside those grids, never a third vote in a blend.
function sharedFrames(provider,native,swiss,france,now){
    const ch=new Map(swiss.map(f=>[f.time,f.url])),fr=new Map(france.map(f=>[f.time,f]));
    const times=[...new Set([...ch.keys(),...fr.keys()])].filter(t=>t>=now-10800&&t<=now+60).sort((a,b)=>a-b);
    if(!times.length)return native;
    return times.filter(t=>t>=times.at(-1)-7200).slice(-25).map(time=>{
        const national=fr.get(time),operaUrl=national?.operaUrl||national?.url;
        const f={time,operaUrl,localUrl:provider==='swiss'?undefined:ch.get(time)};
        if(provider==='swiss')f.url=ch.get(time);
        else if(provider==='france'){
            // Only download one OPERA product, even on the France map.
            f.url=operaUrl?.endsWith('.fusion.bin')?operaUrl:national?.url;
        }else{
            const prev=native.find(m=>m.time===time-300),next=native.find(m=>m.time===time+300);
            const item=native.find(m=>m.time===time)||native.filter(m=>m.time<time&&time-m.time<=600).at(-1);
            if(item){f.url=item.url;f.mosaicTime=item.time;}
            if(prev&&next&&item===prev)f.nextUrl=next.url;
        }
        return f;
    });
}
function create({$,C,storage,icon,escape,fetchJSON,place,liveStations}) {
    const speeds=[.5,1,2,4], storedSpeed=Number(storage.get('radar.speed',1));
    let speed=speeds.includes(storedSpeed)?storedSpeed:1, snow=storage.get('radar.snow',false)===true;
    const storedOpacity=Number(storage.get('radar.opacity',.75));let opacity=storedOpacity>=.2&&storedOpacity<=1?storedOpacity:.75;
    // The old opt-out applied to the departmental overlay only. Enable the
    // new cross-border product once, then honour the user's choice.
    if(!storage.get('radar.crossBorder',false)){
        storage.set('radar.common',true);storage.set('radar.fusion',true);storage.set('radar.crossBorder',true);
    }
    let common=storage.get('radar.common',true)!==false,comparisonTime=null;
    let blend=storage.get('radar.blend',true)!==false,fusion=storage.get('radar.fusion',true)!==false;
    const crossing=()=>common&&fusion;
    const catalogs={swiss:{list:[],at:0},france:{list:[],at:0}};
    let nativeFrames=[];
    const cadence=()=>provider==='europe'&&(!crossing()||!frames.some(f=>f.localUrl||f.operaUrl))?600:300;
    let map,marker,paint,shade,painter,clouds,paintView,shadeView,worker,local,metaAbort,view;
    let provider='swiss',frames=[],active=false,suspended=false,wants=true,metadataAt=0,metaSeq=0,sequence=0;
    let index=0,progress=0,raf=0,lastTick=null,buffering=true,sampleToken=0,terrainFailed=false,serial=0,lastLabel=null;
    let franceOverview=false,framing=false,metadataFailed=false,messageTime=null;
    const ready=new Map(),pending=new Map(),failed=new Set(),dirty=new Set();
    const ui=(id,value)=>{if($(id).textContent!==value)$(id).textContent=value;};
    const visible=()=>active&&!suspended&&!document.hidden;
    const timeFormat=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'});
    const clock=t=>timeFormat.format(t*1000);
    const dated=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
    const latestAge=()=>Date.now()/1000-frames.at(-1)?.time;
    function catalogDue(){
        const age=Date.now()-metadataAt;
        const retry=metadataFailed||failed.size>0||latestAge()>1800||!!ready.get(frames.at(-1)?.time)?.partial;
        return !metadataAt||age<0||age>=(retry?60000:300000);
    }
    function controls(){
        $('radar-play').innerHTML=icon(wants?'pause':'play');$('radar-play').setAttribute('aria-label',wants?'Mettre en pause':'Lancer l’animation');
        $('radar-play').setAttribute('aria-pressed',String(wants));$('radar-play').disabled=!frames.length;
        $('radar-common').checked=common;$('radar-blend').checked=blend;
        $('radar-fusion').checked=crossing();$('radar-fusion').disabled=!common;
        $('radar-range').disabled=frames.length<2;$('radar-speed').value=String(speed);$('radar-snow').checked=snow;$('radar-opacity').value=String(Math.round(opacity*100));
    }
    function legend(){
        for(const name of ['swiss','france','europe']){
            const selected=provider===name,button=$('radar-'+name);
            button.classList.toggle('active',selected);button.setAttribute('aria-pressed',String(selected));
        }
        const bands=RadarColors.intensityBands;
        const row=(label,kind)=>{
            const smooth=blend&&bands.length>0;
            const style=smooth?'opacity:'+opacity+';background:'+RadarColors.gradient(kind==='snow'):'opacity:'+(opacity*245/255);
            const steps=smooth?'':bands.map(b=>'<span style="background:'+b[kind]+'"></span>').join('');
            return '<div class="scale-row"><b>'+label+'</b><i class="band-key" style="'+style+'">'+steps+'</i></div>';
        };
        const ticks=bands.map(b=>'<span>'+(b.from===0?'&lt;0,1':b.from===50?'50+':b.from.toLocaleString('fr-FR'))+'</span>').join('');
        $('radar-legend').innerHTML=row('mm/h','rain')+(snow?row('Neige probable','snow'):'')+'<div class="scale-caption">'+ticks+'</div>';
        const sources={
            swiss:'<a href="https://opendatadocs.meteoswiss.ch/d-radar-data/d1-precipitation-radar-products">MétéoSuisse</a>'+(snow?' · <a href="https://open-meteo.com/">Open-Meteo</a>':''),
            france:'<a href="https://www.eumetnet.eu/observations/weather-radar-network/">Météo-France · EUMETNET OPERA</a>'+(snow?' · <a href="https://open-meteo.com/">Open-Meteo</a>':''),
            europe:'<a href="https://www.rainviewer.com/">RainViewer</a>'
        };
        $('radar-source').innerHTML=sources[provider]+(provider!=='swiss'&&common?' · MétéoSuisse':'')+
            (crossing()&&provider!=='france'?' · <a href="https://eumetnet.github.io/openradardata-documentation/1-ORD-API-overview/">OPERA</a>':'')+
            (provider==='europe'&&snow?' · <a href="https://open-meteo.com/">Open-Meteo</a>':'');
    }
    function messages(time=frames[index]?.time){
        if(!frames.length)return;
        messageTime=time;const current=ready.get(time);
        const notes=[];
        if(metadataFailed)notes.push('Actualisation du radar impossible.');
        if(latestAge()>1800)notes.push('Données anciennes · dernière observation du '+dated.format(frames.at(-1).time*1000)+'.');
        if(failed.size)notes.push('Certaines images sont indisponibles.');
        if(terrainFailed)notes.push('Relief partiellement indisponible.');
        if(current?.partial)notes.push('Couverture partielle à cette heure.');
        if(snow&&current?.phaseReady===false)notes.push('Type de précipitations indisponible sur une partie de la carte.');
        notes.push(cadence()===600?'Mosaïque toutes les 10 min. Les heures de mesure peuvent varier.':'Relevés toutes les 5 min. Les hachures indiquent une absence de données.');
        if(provider==='europe'&&crossing()&&current){
            if(current.interpolated)notes.push('Hors couverture, estimation entre deux mosaïques.');
            else if(current.mosaicTime!==time&&current.mosaicTime)notes.push('Hors couverture, mosaïque de '+clock(current.mosaicTime)+'.');
        }
        if(crossing()&&current?.regional){
            notes.push(current.paired?'MétéoSuisse et OPERA sont comparés là où les deux couvrent le même point.':'Croisement indisponible à cette heure.');
        }else if(!crossing())notes.push(common?'Priorité à MétéoSuisse. Croisement désactivé.':'Sources séparées. Les intensités peuvent différer.');
        notes.push(snow?'Violet si neige probable. Touchez un écho pour voir la limite ou une transition incertaine.':'Touchez la carte pour lire l’intensité.');
        if(blend&&wants)notes.push('≈ Entre deux relevés, le mouvement est estimé. La pause affiche le relevé le plus proche.');
        if(!wants&&comparisonTime&&comparisonTime!==time)notes.push('Relevé de '+clock(comparisonTime)+' indisponible. Heure affichée · '+clock(time)+'.');
        ui('radar-message',notes.join(' '));
    }
    function send(message){if(worker)worker.postMessage(message);else if(local)Promise.resolve().then(()=>local(message));}
    function enableFallback(){
        worker?.terminate();worker=null;local=RadarRender.engine(receive);
        if(view&&visible())prepare(true);
    }
    function startRenderer(){
        if(worker||local)return;
        if(root.Worker&&root.OffscreenCanvas&&root.createImageBitmap){
            try{worker=new Worker('radar-worker.js');worker.onmessage=e=>receive(e.data);worker.onerror=e=>{e.preventDefault();enableFallback();};return;}catch{}
        }
        enableFallback();
    }
    function position(canvas,area){
        if(!area||!canvas)return;
        const a=map.latLngToLayerPoint(area.nw),b=map.latLngToLayerPoint(area.se);
        L.DomUtil.setPosition(canvas,a);canvas.style.width=Math.max(1,b.x-a.x)+'px';canvas.style.height=Math.max(1,b.y-a.y)+'px';
    }
    function reposition(){position(paint,paintView);position(shade,shadeView);clouds?.reposition();}
    function surface(pane,name,tag='canvas'){const c=document.createElement(tag);c.className='radar-surface '+name;c.setAttribute('aria-hidden','true');pane.appendChild(c);return c;}
    function initMap(){
        const chosen=place(),p=chosen||{latitude:46.02,longitude:6.38};map=L.map('map',{minZoom:4,maxZoom:14,zoomSnap:.05,zoomAnimation:false,fadeAnimation:false}).setView([p.latitude,p.longitude],8);
        for(const [name,z] of [['base',200],['relief',300],['clouds',310],['department',320],['radar',350]]){const pane=map.createPane(name);pane.style.zIndex=z;pane.style.pointerEvents='none';}
        map.attributionControl.setPrefix(false);
        const refreshPlaces=MeteoMapPlaces.attach(map,'base');
        if(refreshPlaces)$('radar-clouds').addEventListener('change',refreshPlaces);
        map.attributionControl.addAttribution('Relief <a href="https://registry.opendata.aws/terrain-tiles/">Mapzen</a>');
        paint=surface(map.getPane('radar'),'precip-layer','div');paint.style.opacity=opacity;painter=RadarPlayback.createPainter(paint);shade=surface(map.getPane('relief'),'relief-layer');
        clouds=root.RadarCloudLayer?.create({$,storage,map,position,clock,current:()=>view,visible,schedule,
            node:surface(map.getPane('clouds'),'cloud-layer','div')});
        marker=L.circleMarker([p.latitude,p.longitude],{radius:5,color:'#fff',weight:2,fillColor:'#164967',fillOpacity:1,interactive:false});
        if(chosen)marker.addTo(map);
        fetch('assets/haute-savoie.geojson').then(r=>r.json()).then(feature=>{
            const polygons=feature.geometry.type==='Polygon'?[feature.geometry.coordinates]:feature.geometry.coordinates;
            const world=[[-85,-540],[-85,540],[85,540],[85,-540]];
            const rings=polygons.flatMap(p=>p.map(r=>r.map(([lon,lat])=>[lat,lon])));
            const pane='department',interactive=false;
            L.polygon([world,...rings],{pane,interactive,stroke:false,fillColor:'#2a4056',fillOpacity:.12,fillRule:'evenodd',smoothFactor:.3}).addTo(map);
            L.geoJSON(feature,{pane,interactive,style:{pane,color:'#356071',opacity:.82,weight:1.7,fill:false,smoothFactor:.3}}).addTo(map);
        }).catch(()=>{ui('radar-message','Contour départemental indisponible.');});
        map.on('move zoom resize',reposition);
        map.on('dragstart zoomstart',()=>{if(!framing)franceOverview=false;});
        map.on('resize',()=>{if(visible()&&provider==='france'&&franceOverview)frameZone();});
        map.on('moveend resize',()=>{if(visible()&&frames.length)prepare();});map.on('click',inspect);
        startRenderer();legend();controls();
    }
    let preview=null;
    function dropPreview(){
        if(preview)for(const data of preview.images.values())data.image.close?.();
        preview=null;
    }
    function closeImages(keep=false){
        if(!keep)dropPreview();
        for(const data of ready.values())data.image.close?.();
        ready.clear();pending.clear();failed.clear();dirty.clear();
    }
    function previewCovers(g){
        const old=preview?.view||view;
        if(!old||!wants||!clouds?.isEnabled()||(!preview&&ready.size!==frames.length))return false;
        // Only reuse a previous sequence if the same observations cover
        // the new centre. Leaflet keeps the old footprint georeferenced.
        const factor=2**(old.z-g.z);
        const x=(g.left+g.cssW/2)*factor,y=(g.top+g.cssH/2)*factor;
        return x>=old.left&&x<=old.left+old.cssW&&y>=old.top&&y<=old.top+old.cssH;
    }
    function viewGeometry(){
        const p=map.getPixelBounds(),size=map.getSize(),padX=Math.ceil(size.x*.13),padY=Math.ceil(size.y*.13),z=map.getZoom();
        const left=p.min.x-padX,top=p.min.y-padY,cssW=size.x+padX*2,cssH=size.y+padY*2;
        const scale=Math.min(root.devicePixelRatio||1,1.6,800/cssW,650/cssH),w=Math.max(32,Math.round(cssW*scale)),h=Math.max(32,Math.round(cssH*scale));
        return {left,top,cssW,cssH,w,h,z,nw:map.unproject([left,top],z),se:map.unproject([left+cssW,top+cssH],z)};
    }
    function prepare(force=false,renewModel=false,fromCatalog=false){
        if(!visible()||!frames.length||!map)return;
        // On return from the background consult the catalogue before loading hours-old images.
        if(!force&&!view&&catalogDue())return;
        const geom=viewGeometry(),bounds=map.getPixelBounds();
        if(!force&&view&&view.z===geom.z&&view.cssW===geom.cssW&&view.cssH===geom.cssH&&
            bounds.min.x>=view.left&&bounds.min.y>=view.top&&bounds.max.x<=view.left+view.cssW&&bounds.max.y<=view.top+view.cssH)return;
        // Keep the clock inside its pair while rebuilding a zoomed view.
        if(view&&view.blend!==blend||!wants)progress=0;
        const keep=!force&&previewCovers(geom);
        if(keep&&!preview){preview={images:new Map(ready),view};ready.clear();}
        closeImages(keep);lastLabel=null;terrainFailed=false;
        if(!keep){lastTick=null;buffering=true;}
        const stations=snow?liveStations?.radarStations?.()||[]:[];
        const motion=!!(worker&&blend&&painter.motionAvailable?.());
        const g={...geom,id:++sequence,provider,snow,common,blend,motion,fusion:crossing(),cadence:cadence(),stations,renewModel,firstTime:frames[0].time,lastTime:frames[frames.length-1].time};view=g;
        send({type:'prepare',view:g});pump();schedule();if(!fromCatalog)clouds?.prepare(g);
    }
    function pump(){
        if(!visible()||!view)return;
        const budget=wants?frames.length:Math.min(3,frames.length);
        // Missing frames take priority over upgrades of already visible observations.
        for(let pass=0;pass<2&&pending.size<3;pass++)for(let d=0;d<budget&&pending.size<3;d++){
            const f=frames[(index+d)%frames.length];
            if(!f||pending.has(f.time)||failed.has(f.time))continue;
            if(pass===0?ready.has(f.time):!dirty.has(f.time))continue;
            dirty.delete(f.time);pending.set(f.time,f);
            send({type:'frame',id:view.id,frame:f,serial:++serial});
        }
    }
    function retryFrame(data,f){
        return data&&(data.partial||data.regional&&crossing()&&!data.paired&&f.operaUrl&&(provider==='swiss'||f.localUrl));
    }
    function updateFrames(list,byTime,retry=false){
        if(preview&&list.some(f=>!preview.images.has(f.time)||!sameFrame(f,byTime.get(f.time))))dropPreview();
        const keep=new Set(list.map(f=>f.time));
        for(const [key,data] of ready)if(!keep.has(key)){data.image.close?.();ready.delete(key);}
        for(const t of dirty)if(!keep.has(t))dirty.delete(t);
        for(const f of list){
            const data=ready.get(f.time),old=pending.get(f.time)||byTime.get(f.time);
            if(old&&!sameFrame(f,old))failed.delete(f.time);
            if(old&&(data||pending.has(f.time))&&(!sameFrame(f,old)||retry&&retryFrame(data,f)))dirty.add(f.time);
        }
        frames=list;
        send({type:'catalog',id:view.id,times:[...keep],stations:snow?liveStations?.radarStations?.():null});
        view.firstTime=list[0].time;view.lastTime=list.at(-1).time;pump();schedule();
    }
    function nextIndex(from){for(let d=1;d<frames.length;d++){const j=(from+d)%frames.length;if(!failed.has(frames[j].time))return j;}return from;}
    function showReading(m){
        // Keep the map fixed for comparisons. On small screens the reading can
        // be taller than half the map, so fit it between the controls instead.
        const area=map.getContainer().getBoundingClientRect();
        const left=$('map').querySelector('.leaflet-control-zoom').getBoundingClientRect().right+5;
        const right=$('recenter').getBoundingClientRect().left-5;
        const top=area.top+6,bottom=$('radar-badge').getBoundingClientRect().top-5;
        const reading=L.popup({autoPan:false,className:'radar-popup',
            maxWidth:Math.min(235,Math.floor(right-left)-24),maxHeight:Math.floor(bottom-top)-24
        }).setLatLng(sampleLocation).setContent(popup(m)).openOn(map);
        const node=reading.getElement(),box=node.getBoundingClientRect();
        const x=Math.max(left,Math.min(box.left,right-box.width))-box.left;
        const y=Math.max(top,Math.min(box.top,bottom-box.height))-box.top;
        if(x||y){
            node.style.marginLeft=x+'px';
            node.style.marginBottom=(parseFloat(getComputedStyle(node).marginBottom)-y)+'px';
            node.classList.add('radar-popup-shifted');
        }
        // Mark the exact coordinate with the same tint as the reading. At
        // continental zoom a single map pixel represents several radar cells.
        const point=L.circleMarker(sampleLocation,{radius:5,weight:1.75,color:'#fff',interactive:false,
            fillColor:m.rate>0?RadarColors.tint(100*m.rate,m.details?.kind==='snow',blend):'#607283',
            fillOpacity:m.rate>0?1:.5}).addTo(map);
        const close=()=>reading.remove();
        readingOpen=true;
        map.on('movestart resize',close);
        reading.once('remove',()=>{readingOpen=false;point.remove();map.off('movestart resize',close);});
    }
    function popup(m){
        const d=m.details,source=m.source||provider;
        const product={swiss:'MétéoSuisse',france:'OPERA',europe:'Mosaïque RainViewer',fusion:'Radars croisés'}[source];
        let value='Mesure indisponible',dot='';
        if(m.rate===0)value=source==='swiss'?'Aucune précipitation détectée':'Aucun écho visible';
        else if(m.rate>0){
            value='≈ '+C.fmt(m.rate,2)+' mm/h';
            dot='<i style="background:'+RadarColors.tint(100*m.rate,d?.kind==='snow',blend)+'"></i>';
        }
        const pair=m.comparison,rows=['<b>'+dot+value+'</b>',(m.interpolated?'Estimation RainViewer':product)+' · '+clock(m.time)];
        if(pair?.status==='single'){
            rows.push('Une seule source');
        }else if(pair&&Math.max(pair.swiss,pair.france)>0){
            if(pair.status==='gap')rows.push('<span class="radar-contrast">Écart entre radars</span>');
            else if(pair.status==='quality')rows.push('Qualité OPERA faible');
            else if(pair.status==='range'||pair.status==='remote'){
                rows.push(pair.status==='remote'?'Radar suisse éloigné':'Poids suisse réduit à distance');
                if(pair.quality===0)rows.push('Qualité OPERA faible');
            }
            const line=(name,v)=>'<span class="radar-pair">'+name+' <em>'+C.fmt(v,2)+' mm/h</em></span>';
            rows.push(line('MétéoSuisse',pair.swiss)+line('OPERA',pair.france));
        }
        if(m.phase)rows.push('<strong>'+escape(m.phase)+'</strong>');
        if(Number.isFinite(d?.line))rows.push('Limite '+escape(d.name)+' ≈ '+C.fmt(Math.round(d.line/50)*50)+' m');
        if(Number.isFinite(d?.alt))rows.push('Terrain ≈ '+C.fmt(Math.round(d.alt/10)*10)+' m');
        if(Number.isFinite(d?.wet))rows.push('T° humide ≈ '+C.fmt(d.wet,1)+' °C');
        const s=d?.station;
        if(s)rows.push('<small>'+escape(s.name)+' · '+C.fmt(s.temp,1)+' °C'+(s.humidity!=null?' · '+C.fmt(s.humidity)+' %':'')+
            '<br>'+escape(s.source)+' · '+C.fmt(s.alt)+' m · '+clock(s.time/1000)+'</small>');
        return '<div class="radar-reading">'+rows.join('<br>')+'</div>';
    }
    function receive(m){
        if(!m||m.type==='ready')return;
        if(!view||m.id!==view.id||!visible()){m.image?.close?.();return;}
        if(m.type==='sample'){
            if(m.token!==sampleToken||!sampleLocation)return;
            showReading(m);return;
        }
        if(m.type==='terrain'){shade.width=view.w;shade.height=view.h;shade.getContext('2d').drawImage(m.image,0,0);m.image.close?.();shadeView=view;position(shade,shadeView);terrainFailed=!m.complete;messages();return;}
        if(m.type==='terrainError'){terrainFailed=true;messages();return;}
        pending.delete(m.key);
        if(!frames.some(frame=>frame.time===m.key)){m.image?.close?.();pump();return;}
        if(m.type==='frame'){
            const old=ready.get(m.key);
            if(old){
                old.image.close?.();
                if(!wants&&m.key===frames[index]?.time){
                    renewReading=readingOpen||renewReading;map.closePopup();++sampleToken;
                }
            }
            ready.set(m.key,m);
            if(renewReading&&!wants&&m.key===frames[index]?.time)readPoint(index);
            for(const move of m.moves||[]){
                const first=ready.get(move.from),second=ready.get(move.to);
                if(first?.serial===move.before&&second?.serial===move.after)first.move=move;
            }
            m.moves=null;
        }else if(m.type==='error'&&dirty.has(m.key)){
            // A newer URL became available while this request was in flight.
            pump();schedule();return;
        }else if(m.type==='error'&&ready.has(m.key)){
            // Keep the last valid measurement if just the enhanced version failed.
            ready.get(m.key).partial=true;
        }else if(m.type==='error'){
            failed.add(m.key);if(frames[index]?.time===m.key&&failed.size<frames.length){index=nextIndex(index);progress=0;lastTick=null;buffering=true;}
            if(failed.size===frames.length){dropPreview();painter.clear();paintView=null;ui('radar-time','—');fail('Images radar indisponibles');return;}
        }
        pump();schedule();messages();
    }
    function fail(message){lastLabel=null;ui('radar-badge',message);$('retry-radar').hidden=false;ui('radar-message',message+'. Touchez Réessayer pour relancer le chargement.');}
    function schedule(){if(!raf&&visible())raf=requestAnimationFrame(tick);}
    function bufferedAhead(){
        let count=0;
        for(let d=0;d<frames.length;d++){
            const time=frames[(index+d)%frames.length].time;
            if(failed.has(time))continue;
            if(!ready.has(time))break;
            count++;
        }
        return count;
    }
    function pair(from=index){
        // The radar always owns the full timeline, even with no satellite.
        const images=preview?.images||ready;
        const f=frames[from],j=nextIndex(from);
        const n=frames[j],gap=n.time-f.time;
        const interval=RadarPlayback.interval(gap,view.cadence,j<=from);
        if(clouds?.isEnabled()&&j<=from)interval.duration=220;
        return {f,j,n,gap,...interval,a:images.get(f.time),b:images.get(n.time)};
    }
    function tick(now){
        raf=0;if(!visible()||!frames.length||!view)return;
        const count=frames.length-failed.size,remaining=count-ready.size;
        if(preview&&(!wants||!remaining||bufferedAhead()>=Math.min(count,4)))dropPreview();
        let segment=pair();
        if(!segment.a||wants&&progress>0&&segment.connected&&!segment.b){
            if(remaining>0){lastLabel=null;ui('radar-badge','Préparation · '+ready.size+'/'+count);}
            lastTick=null;return; // A worker message wakes the player.
        }
        if(wants&&count>1&&!segment.b)buffering=true;
        let elapsed=lastTick===null?0:Math.min(120,Math.max(0,now-lastTick))*speed;
        if(preview)buffering=false;
        if(wants&&buffering){
            const period=RadarPlayback.observationDuration*view.cadence/300;
            buffering=!RadarPlayback.bufferSufficient(bufferedAhead(),remaining,count,period,speed,blend);
            elapsed=0;
        }
        let running=wants&&count>1&&!buffering&&!!segment.b;
        lastTick=running?now:null;
        if(running){
            let timeInPair=progress*segment.duration+elapsed;
            // Carry the exact time across observations so dropping a display refresh never stops the clock.
            while(timeInPair>=segment.duration){
                timeInPair-=segment.duration;index=segment.j;segment=pair();pump();
                if(!segment.b){buffering=true;running=false;lastTick=null;timeInPair=0;break;}
            }
            progress=timeInPair/segment.duration;
        }
        const {a,b,f,n}=segment;
        const adjacent=segment.connected&&!!b;
        const presenting=running||wants&&buffering&&progress>0;
        const fade=presenting&&adjacent?RadarPlayback.fadeFraction(progress,blend):0;
        const rendering=preview?.view||view;
        if(paintView!==rendering){paintView=rendering;position(paint,rendering);}
        const continuous=presenting&&adjacent&&blend;
        const flow=continuous&&a.move?.to===n.time&&a.move.after===b.serial?a.move.field:null;
        const upcoming=flow?(preview?.images||ready).get(frames[nextIndex(segment.j)].time):null;
        painter.show(a,adjacent?b:null,fade,flow,upcoming);
        // Keep the slider on the same display clock as the animation. Exact
        // timestamps remain available on pause, inspection and across gaps.
        const time=fade>=.5?n.time:f.time;
        const cursor=continuous?Math.round(f.time+progress*(n.time-f.time)):time;
        clouds?.show(continuous?f.time+progress*(n.time-f.time):time,continuous);
        const range=$('radar-range');if(+range.value!==cursor)range.value=cursor;
        const minute=continuous?Math.round(cursor/60)*60:time;
        const waiting=wants&&buffering&&count>1;
        const state=waiting?'Préparation · '+ready.size+'/'+count:running?(continuous?'Relecture ≈ ':'Relecture · '):view.cadence===600?'Mosaïque · ':'Mesure · ';
        const key=state+minute;
        if(lastLabel!==key){
            lastLabel=key;
            const label=clock(minute);
            ui('radar-time',label);ui('radar-badge',waiting?state:state+label);
            range.setAttribute('aria-valuetext',(continuous?'Heure estimée ':'')+label);
        }
        if(messageTime!==time)messages(time);
        if(running)schedule();
    }
    function nearest(time){let best=0;for(let i=1;i<frames.length;i++)if(Math.abs(frames[i].time-time)<Math.abs(frames[best].time-time))best=i;return best;}
    function displayedIndex(){
        if(!frames.length)return 0;
        const p=pair();
        return p.connected&&p.b&&RadarPlayback.fadeFraction(progress,blend)>=.5?p.j:index;
    }
    function seek(i){dropPreview();++sampleToken;comparisonTime=frames[i].time;failed.delete(frames[i].time);index=i;progress=0;lastTick=null;buffering=true;wants=false;controls();messages();pump();schedule();}
    let sampleLocation=null,readingOpen=false,renewReading=false;
    function readPoint(i){
        renewReading=false;
        const pt=map.project(sampleLocation,view.z);
        send({type:'sample',id:view.id,token:++sampleToken,frame:frames[i],lon:sampleLocation.lng,lat:sampleLocation.lat,
            x:(pt.x-view.left)/view.cssW,y:(pt.y-view.top)/view.cssH});
    }
    function inspect(e){
        if(!view||paintView!==view||!ready.get(frames[index]?.time))return;
        const i=displayedIndex();
        seek(i);sampleLocation=e.latlng;readPoint(i);
    }
    function discardExpired(){
        if(!frames.length||latestAge()<=10800&&latestAge()>=-60)return;
        if(view)send({type:'stop'});
        clouds?.stop();view=null;closeImages();frames=[];index=0;progress=0;map.closePopup();painter.clear();paintView=null;
        for(const id of ['radar-time','radar-first','radar-last'])ui(id,'—');
        controls();
    }
    // Supplementary observations must not hold up an otherwise available radar.
    async function bounded(task,ms){
        let timer;
        try{return await Promise.race([task,new Promise(resolve=>{timer=setTimeout(resolve,ms);})]);}
        catch{return null;}finally{clearTimeout(timer);}
    }
    async function radarList(name,signal,force){
        const cache=catalogs[name],seq=metaSeq;
        if(!force&&cache.list.length&&Date.now()-cache.at<180000&&Date.now()>=cache.at)return cache.list;
        const service=name==='swiss'?SwissRadar:FranceRadar;
        const list=await service.loadFrames(fetchJSON,signal);
        if(!list.length||list.at(-1).time<cache.list.at(-1)?.time)throw Error('Catalogue en retard');
        if(!signal.aborted&&seq===metaSeq){cache.list=list;cache.at=Date.now();}
        return list;
    }
    function matchSources(list){
        if(crossing())return sharedFrames(provider,list,catalogs.swiss.list,catalogs.france.list,Date.now()/1000);
        const ch=new Map(catalogs.swiss.list.map(f=>[f.time,f.url]));
        return list.map(f=>({time:f.time,url:f.url,localUrl:common&&provider!=='swiss'?ch.get(f.time):undefined}));
    }
    function sameFrame(a,b){
        return a.time===b?.time&&a.url===b.url&&a.localUrl===b.localUrl&&a.operaUrl===b.operaUrl&&
            a.mosaicTime===b.mosaicTime&&a.nextUrl===b.nextUrl;
    }
    function applyList(list,force=false){
        const changed=list.length!==frames.length||list.some((f,i)=>!sameFrame(f,frames[i]));
        const partial=frames.some(f=>retryFrame(ready.get(f.time),f));
        if(changed||!view||force||failed.size||partial){
            const old=(!wants?comparisonTime:null)??frames[index]?.time??comparisonTime,oldNext=frames[nextIndex(index)]?.time;
            const byTime=new Map(frames.map(f=>[f.time,f])),first=list[0].time,last=list[list.length-1].time;
            const renewModel=force&&snow;
            const reuse=view&&view.common===common&&view.fusion===crossing()&&view.blend===blend&&view.snow===snow&&!renewModel&&!(force&&terrainFailed)&&
                !(snow&&Math.floor(last/3600)!==Math.floor(view.lastTime/3600));
            failed.clear();frames=list;index=old?nearest(old):0;
            if(wants)comparisonTime=null;
            if(old&&old!==frames[index].time){map.closePopup();++sampleToken;}
            if(old!==frames[index].time||oldNext!==frames[nextIndex(index)]?.time){progress=0;lastTick=null;buffering=true;}
            const range=$('radar-range');range.min=first;range.max=last;range.step='1';
            ui('radar-first',clock(first));ui('radar-last',clock(last));controls();
            if(reuse&&view.cadence===cadence()){
                updateFrames(list,byTime,true);
            }else {map.closePopup();++sampleToken;if(!progress)range.value=frames[index].time;prepare(true,renewModel,true);}
        }
    }
    async function metadata(force=false){
        if(!visible())return;
        if(!force&&(metaAbort||!catalogDue())){if(!view&&!metaAbort)prepare();return;}
        discardExpired();
        metaAbort?.abort();const controller=new AbortController();metaAbort=controller;const seq=++metaSeq;
        if(!view){ui('radar-badge','Chargement du radar…');ui('radar-message','Préparation de l’animation…');}$('retry-radar').hidden=true;
        try{
            let list;
            const partners=Promise.allSettled([
                provider!=='swiss'&&common?radarList('swiss',controller.signal,force):null,
                provider!=='france'&&crossing()?radarList('france',controller.signal,force):null
            ]);
            const waitForPartners=bounded(partners,3000);
            const readings=snow&&liveStations?bounded(liveStations.get(force),3000):null;
            let unavailable=false;
            try{
                if(provider!=='europe')list=await radarList(provider,controller.signal,true);
                else{
                    const data=await fetchJSON('https://api.rainviewer.com/public/weather-maps.json',controller.signal,18000),host=new URL(data.host);
                    if(host.protocol!=='https:'||!(host.hostname==='rainviewer.com'||host.hostname.endsWith('.rainviewer.com')))throw Error();
                    const now=Date.now()/1000,unique=new Map();
                    for(const f of data.radar?.past||[]){
                        if(Number.isInteger(f?.time)&&f.time>=now-10800&&f.time<=now+60&&/^\/v2\/radar\/[a-zA-Z0-9_-]+$/.test(f.path))
                            unique.set(f.time,{time:f.time,url:host.origin+f.path});
                    }
                    list=[...unique.values()].sort((a,b)=>a.time-b.time).slice(-13);
                }
            }catch(e){
                if(!crossing()||controller.signal.aborted)throw e;
                list=nativeFrames;unavailable=true;
            }
            const [complete]=await Promise.all([waitForPartners,readings]);
            if(seq!==metaSeq||!visible())return;
            if(!unavailable&&(!list.length||list.at(-1).time<nativeFrames.at(-1)?.time)){
                if(!crossing())throw Error('Catalogue en retard');
                list=nativeFrames;unavailable=true;
            }
            nativeFrames=list;
            list=matchSources(nativeFrames);
            if(!list.length&&!complete){
                await partners;
                if(seq!==metaSeq||!visible())return;
                list=matchSources(nativeFrames);
            }
            if(!list.length||list.at(-1).time<Date.now()/1000-10800||list.at(-1).time<frames.at(-1)?.time)throw Error();
            metadataAt=Date.now();metadataFailed=unavailable;
            applyList(list,force);
            clouds?.prepare(view,force);
            messages();
            // Start the main radar promptly. A slower catalogue can still join the
            // current sequence, without changing its time, playback state or area.
            if(!complete)partners.then(()=>{
                if(seq!==metaSeq||!visible()||!frames.length)return;
                const updated=matchSources(nativeFrames);
                if(!updated.length||updated.length===frames.length&&updated.every((f,i)=>sameFrame(f,frames[i])))return;
                applyList(updated);clouds?.prepare(view);
                messages();
            });
        }catch(e){
            if(!controller.signal.aborted&&seq===metaSeq&&visible()){
                metadataAt=Date.now();metadataFailed=true;
                discardExpired();
                if(!frames.length)fail('Radar indisponible');
                else{
                    if(!view)prepare();
                    messages();$('retry-radar').hidden=false;
                }
            }
        }
        finally{if(seq===metaSeq)metaAbort=null;}
    }
    function cancelWork(keepCloudCache=false){
        clouds?.stop(keepCloudCache);
        cancelAnimationFrame(raf);raf=0;lastTick=null;metaAbort?.abort();metaAbort=null;++metaSeq;
        if(view){send({type:'stop'});view=null;}closeImages();++sampleToken;
    }
    function enter(){
        const entering=!active;active=true;suspended=false;if(!map)initMap();map.invalidateSize({pan:false});
        if(entering){wants=true;controls();}metadata();schedule();
    }
    function leave(){active=false;renewReading=false;cancelWork();map?.closePopup();}
    function suspend(){if(suspended)return;suspended=true;cancelWork();}
    function resume(force=false){if(!active||document.hidden)return;if(suspended){suspended=false;map?.invalidateSize({pan:false});}const task=metadata(force);schedule();return task;}
    function frameZone(){
        if(!map)return;
        framing=true;
        try{
            if(provider==='france'){
                // Fit the mainland at a fractional zoom. Corsica remains in the observation grid.
                map.fitBounds([[42.32,-5.14],[51.10,8.23]],{padding:[4,4],animate:false});
                franceOverview=true;
            }else if(provider==='europe'){
                map.fitBounds([[39,-8],[60,25]],{padding:[5,5],animate:false});
            }else{
                const p=place();map.setView(p?[p.latitude,p.longitude]:[46.02,6.38],8,{animate:false});
            }
        }finally{framing=false;}
    }
    function changeSource(name){
        if(name===provider)return;
        if(frames.length&&(wants||comparisonTime==null))comparisonTime=frames[displayedIndex()]?.time;
        renewReading=!wants&&(readingOpen||renewReading);
        nativeFrames=[];
        cancelWork(true);map.closePopup();provider=name;metadataAt=0;metadataFailed=false;frames=[];index=0;progress=0;paintView=null;painter.clear();
        shadeView=null;shade.getContext('2d').clearRect(0,0,shade.width,shade.height);
        ui('radar-time','—');ui('radar-first','—');ui('radar-last','—');
        franceOverview=false;$('view-radar').dataset.zone=name;map.invalidateSize({pan:false});if(wants)frameZone();
        legend();controls();metadata();
    }
    function refresh(){return resume(true);}
    for(const name of ['swiss','france','europe'])$('radar-'+name).onclick=()=>changeSource(name);
    $('radar-play').onclick=()=>{
        if(wants){seek(displayedIndex());return;}
        wants=true;comparisonTime=null;renewReading=false;++sampleToken;lastTick=null;buffering=true;map?.closePopup();controls();messages();pump();schedule();
    };
    $('radar-last').onclick=()=>{
        if(!frames.length)return;
        map.closePopup();seek(frames.length-1);
    };
    $('radar-range').addEventListener('input',e=>{if(frames.length){map.closePopup();seek(nearest(Number(e.target.value)));}});
    $('radar-speed').onchange=e=>{const n=Number(e.target.value);if(speeds.includes(n)){speed=n;lastTick=null;storage.set('radar.speed',n);schedule();}};
    $('radar-snow').onchange=async e=>{
        snow=e.target.checked;storage.set('radar.snow',snow);map?.closePopup();++sampleToken;legend();
        ui('radar-badge','Actualisation des couches…');
        const id=view?.id;
        if(snow&&liveStations)await bounded(liveStations.get(),2500);
        if(id===view?.id)prepare(true);
    };
    function changeLayer(){
        map?.closePopup();++sampleToken;controls();legend();
        const updated=matchSources(nativeFrames);
        if(!updated.length){metadata(true);return;}
        const before=view;
        applyList(updated);
        if(before===view)prepare(true);
        messages();
        if((common&&provider!=='swiss'&&!catalogs.swiss.list.length)||
            (crossing()&&provider!=='france'&&!catalogs.france.list.length)){
            metadataAt=0;metadata();
        }
    }
    $('radar-blend').onchange=()=>{
        blend=$('radar-blend').checked;storage.set('radar.blend',blend);changeLayer();
    };
    $('radar-common').onchange=()=>{
        common=$('radar-common').checked;storage.set('radar.common',common);changeLayer();
    };
    $('radar-fusion').onchange=()=>{
        fusion=$('radar-fusion').checked;storage.set('radar.fusion',fusion);changeLayer();
    };
    $('radar-opacity').oninput=e=>{opacity=Number(e.target.value)/100;storage.set('radar.opacity',opacity);if(paint){paint.style.opacity=opacity;legend();}};
    $('recenter').onclick=frameZone;$('retry-radar').onclick=refresh;
    setInterval(()=>{if(!visible())return;if(catalogDue())metadata();else clouds?.poll();},30000);
    return {enter,leave,resume,suspend,refresh,placeChanged(){if(map){
        const p=place();
        if(!p){marker.remove();return;}
        marker.setLatLng([p.latitude,p.longitude]).addTo(map);
        if(!active&&provider==='swiss')map.setView([p.latitude,p.longitude],map.getZoom());
    }}};
}
root.MeteoRadar={create,sharedFrames};
})(window);
