(function(root){
'use strict';
const minute=60000;
const formatter=new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Paris'});

// Coordinates are relative to the centre of the viewport, in CSS pixels.
function viewer($,dialog){
    const stage=$('cam-stage'),img=$('cam-large'),fit=$('cam-fit');
    if(!stage?.style)return ()=>{};
    const pointers=new Map(),clamp=(v,r)=>Math.max(-r,Math.min(r,v));
    let w=0,h=0,x=0,y=0,z=1,start=1,max=8,tap,timer,mode='start';
    function paint(){
        if(!w)return;
        z=Math.min(max,Math.max(1,z));
        x=clamp(x,Math.max(0,(w*z-stage.clientWidth)/2));
        y=clamp(y,Math.max(0,(h*z-stage.clientHeight)/2));
        img.style.transform='translate('+(stage.clientWidth/2+x-w*z/2)+'px,'+(stage.clientHeight/2+y-h*z/2)+'px) scale('+z+')';
        fit.textContent=z<=1.001?'Agrandir':'Vue entière';
        $('cam-minus').disabled=z<=1.001;
        $('cam-plus').disabled=z>=max-.001;
    }
    function layout(){
        if(!dialog.open||!img.naturalWidth||!stage.clientWidth||!stage.clientHeight)return;
        const scale=Math.min(stage.clientWidth/img.naturalWidth,stage.clientHeight/img.naturalHeight);
        const old=w;
        w=img.naturalWidth*scale;h=img.naturalHeight*scale;
        img.style.width=w+'px';img.style.height=h+'px';
        start=Math.min(9,Math.max(1,stage.clientHeight*.72/h,stage.clientWidth*.72/w));
        max=Math.min(32,Math.max(8,start*2,2/scale));
        if(mode==='start')z=start;
        if(old){x*=w/old;y*=w/old;}
        paint();
    }
    function zoom(factor,a=0,b=0,dx=0,dy=0){
        if(!w)return;
        mode='manual';
        const scale=Math.min(max,Math.max(1,z*factor))/z;
        x=a+(x-a)*scale+dx;y=b+(y-b)*scale+dy;z*=scale;
        paint();
    }
    function toggle(a=0,b=0){zoom(z>1.001?1/z:Math.max(2,start),a,b);}
    fit.onclick=()=>toggle();
    $('cam-minus').onclick=()=>zoom(1/1.5);
    $('cam-plus').onclick=()=>zoom(1.5);
    img.addEventListener('load',layout);
    new ResizeObserver(layout).observe(stage);
    function point(e){
        const r=stage.getBoundingClientRect();
        return [e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2];
    }
    function gesture(){
        const [a,b]=pointers.values();
        return b?[(a[0]+b[0])/2,(a[1]+b[1])/2,Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))]:[...a,1];
    }
    stage.onpointerdown=e=>{
        if(e.button!==0||pointers.size>=2)return;
        stage.setPointerCapture(e.pointerId);
        const p=point(e);pointers.set(e.pointerId,p);
        tap=pointers.size===1?p:null;
        if(!tap){clearTimeout(timer);timer=null;}
    };
    stage.onpointermove=e=>{
        if(!pointers.has(e.pointerId))return;
        const [a,b,d]=gesture(),p=point(e);
        if(tap&&Math.hypot(p[0]-tap[0],p[1]-tap[1])<5)return;
        tap=null;pointers.set(e.pointerId,p);
        const [u,v,r]=gesture();
        zoom(r/d,a,b,u-a,v-b);
    };
    stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=e=>{
        if(!pointers.delete(e.pointerId))return;
        if(tap&&e.type==='pointerup'&&!img.hidden){
            if(timer){clearTimeout(timer);timer=null;toggle(...tap);}
            else timer=setTimeout(()=>{
                timer=null;
                if(dialog.open&&!dialog.classList.contains('cam-playing'))dialog.classList.toggle('cam-clean');
            },270);
        }
        tap=null;
    };
    stage.onwheel=e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.002),...point(e));};
    stage.onkeydown=e=>{
        const moves={ArrowLeft:[50,0],ArrowRight:[-50,0],ArrowUp:[0,50],ArrowDown:[0,-50]};
        if(moves[e.key])zoom(1,0,0,...moves[e.key]);
        else if(e.key==='+'||e.key==='=')zoom(1.5);
        else if(e.key==='-')zoom(1/1.5);
        else if(e.key==='0')zoom(1/z);
        else return;
        e.preventDefault();
    };
    return ()=>{
        clearTimeout(timer);timer=tap=null;pointers.clear();
        dialog.classList.remove('cam-clean');mode='start';w=h=x=y=0;z=1;
    };
}

// Merge in projected pixels. Keep all members, including colocated cameras.
function clusters(entries,project){
    const groups=entries.map(entry=>({...project(entry.camera),items:[entry]}));
    // Keep each group's nearest predecessor. Stable indices preserve the
    // original tie order, including several cameras at the same location.
    const limit=42*42;
    const distance=new Float64Array(groups.length),neighbor=new Int32Array(groups.length);
    function consider(i,j){
        const a=groups[i],b=groups[j],dx=b.x-a.x,dy=b.y-a.y,d=dx*dx+dy*dy;
        if(d<distance[i]||(d===distance[i]&&j<neighbor[i])){
            distance[i]=d;neighbor[i]=j;
        }
    }
    function nearest(i){
        distance[i]=limit;neighbor[i]=-1;
        for(let j=0;j<i;j++)if(groups[j])consider(i,j);
    }
    for(let i=0;i<groups.length;i++)nearest(i);
    while(true){
        let first=-1,best=limit;
        for(let i=1;i<groups.length;i++)if(distance[i]<best){first=i;best=distance[i];}
        if(first<0)break;
        const second=neighbor[first];
        const a=groups[first],b=groups[second];
        const weight=a.items.length/(a.items.length+b.items.length);
        b.x+=(a.x-b.x)*weight;b.y+=(a.y-b.y)*weight;
        b.items.push(...a.items);groups[first]=null;distance[first]=limit;
        // Only the merged centroid moved. Unaffected pairs keep their distance.
        nearest(second);
        for(let i=second+1;i<groups.length;i++){
            if(!groups[i])continue;
            if(neighbor[i]===first||neighbor[i]===second)nearest(i);
            else consider(i,second);
        }
    }
    return groups.filter(Boolean);
}

function cameraMap($,icon,open){
    const el=$('cam-map'),panel=$('cam-panel'),wrap=$('cam-map-card');
    let map,markers,entries=[],frame,refreshLabels;
    const point=({camera:c})=>[c.lat,c.lon];
    function dismiss(){panel.hidden=true;panel.replaceChildren();}
    function fit(list=entries,limit=14){
        if(!map||!list.length)return;
        dismiss();
        map.fitBounds(list.map(point),{paddingTopLeft:[50,25],paddingBottomRight:[48,35],maxZoom:limit,animate:false});
    }
    function select(group){
        const list=group.items;
        if(list.length===1){open(list[0].id);return;}
        const spread=L.latLngBounds(list.map(point));
        if(!spread.getNorthEast().equals(spread.getSouthWest())&&map.getZoom()<15&&map.getBoundsZoom(spread,false,[104,75])>map.getZoom()+.5){
            fit(list,15);return;
        }
        dismiss();
        for(const {camera,id} of list.slice().sort((a,b)=>a.text.localeCompare(b.text,'fr'))){
            const button=document.createElement('button');
            button.type='button';button.textContent=camera.town+' · '+camera.title+(camera.live?' · LIVE':'');
            button.onclick=()=>open(id);
            panel.append(button);
        }
        panel.hidden=false;panel.scrollTop=0;
        panel.scrollIntoView({block:'nearest'});
    }
    function paint(){
        markers.clearLayers();
        const zoom=map.getZoom();
        for(const g of clusters(entries,c=>map.project([c.lat,c.lon],zoom))){
            const n=g.items.length,c=g.items[0].camera;
            const name=n===1?c.town+' · '+c.title:n+' webcams · '+[...new Set(g.items.map(e=>e.camera.town))].slice(0,3).join(', ');
            const pin=L.divIcon({className:'cam-pin'+(n>1?' cam-group':c.live?' cam-live-pin':''),iconSize:[36,36],
                html:n===1?icon('camera'):'<span>'+n+'</span>'});
            const marker=L.marker(map.unproject([g.x,g.y],zoom),{icon:pin,title:name,riseOnHover:true})
                .on('click',()=>select(g)).addTo(markers);
            marker.getElement()?.setAttribute('aria-label',name+(n===1&&c.live?' · vidéo en direct':''));
        }
        refreshLabels();
    }
    function init(){
        map=L.map(el,{minZoom:6,maxZoom:17,zoomSnap:.1,zoomDelta:1,zoomAnimation:false,scrollWheelZoom:false,
            maxBounds:[[44.5,4.4],[47.6,8.2]],maxBoundsViscosity:.85});
        map.attributionControl.setPrefix(false);
        const pane=map.createPane('base');pane.style.zIndex=200;pane.style.pointerEvents='none';
        refreshLabels=root.MeteoMapPlaces.attach(map,'base');
        markers=L.layerGroup().addTo(map);
        map.on('movestart click',dismiss);
        map.whenReady(()=>map.on('zoomend',paint));
        $('cam-fit-map').onclick=()=>fit();
    }
    return {
        update(list){
            if(!root.L||!root.MeteoMapPlaces||!wrap)return;
            cancelAnimationFrame(frame);dismiss();
            entries=list;wrap.hidden=!entries.length;
            if(wrap.hidden)return;
            frame=requestAnimationFrame(()=>{
                if(!el.clientWidth)return;
                if(!map)init();
                map.invalidateSize({pan:false});fit();paint();
            });
        },
        leave(){
            if(!map&&!frame)return;
            cancelAnimationFrame(frame);
            map?.remove();map=null;frame=0;entries=[];
        }
    };
}

// Some cameras use only a pass or ski sector as their location. Companion
// index for municipalities without a named camera, from the catalog points
// inside the commune contours (Etalab, Licence Ouverte 2.0, December 2026).
// https://geo.api.gouv.fr/departements/74/communes?format=geojson&geometry=contour
// Check against the current catalog. This never changes ski-area assignments.
const sectorsByTown={
    74014:["46.064,6.633","45.9927,6.7286","46.005,6.693","46.022,6.666","46.01,6.681",
        "46.025,6.644","46.021,6.671","46.03,6.676","46.0345,6.6768","46.0407,6.6679",
        "46.0311,6.6974","46.026,6.638","46.03164,6.69842","46.01303,6.67799",
        "46.02846,6.69655","46.0247,6.70141","46.02721,6.66585","46.02963,6.69599"], // Arâches-la-Frasse
    74068:["46.06102,5.86565"], // Chêne-en-Semine
    74074:["46.12146,5.91894"], // Chevrier
    74082:["46.12053,6.16907"], // Collonges-sous-Salève
    74123:["45.6985,6.27211"], // Faverges-Seythenex
    74282:["45.963,6.325","45.9638,6.3251"], // Fillière
    74212:["45.94662,6.40045"], // Glières-Val-de-Borne
    74193:["46.12933,6.17293","46.12821,6.1736","46.1282,6.17359","46.12927,6.17353"], // La Muraz
    74148:["45.789,6.104","45.7938,6.1061"], // Leschaux
    74159:["45.986,6.7051"], // Magland
    74183:["46.162,6.557"], // Mieussy
    74185:["46.15427,6.19328"], // Monnetier-Mornex
    74196:["46.03091,6.57526"], // Nancy-sur-Cluses
    74205:["46.19862,6.46408"], // Onnion
    74228:["46.07464,6.09089","46.07418,6.08339"], // Saint-Blaise
    74276:["46.1478,6.5923","46.14621,6.58211","46.1468,6.5647","46.14255,6.59167","46.14417,6.59392"], // Taninges
    74291:["46.03242,5.89028"], // Vanzy
    74294:["46.13139,6.70469","46.13419,6.72554","46.133,6.711"], // Verchaix
    74296:["46.08032,6.0537"], // Vers
    74311:["46.164,6.443"], // Viuz-en-Sallaz
    74310:["45.797,6.104","45.80827,6.10133"], // Viuz-la-Chiésaz
};
const distanceFormat=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:1});
function closeCameras(entry,entries,normalize){
    const place=entry?.place;
    if(!place?.name||place.name==='Ma position'||!Number.isFinite(place.latitude)||!Number.isFinite(place.longitude))return [];
    const key=normalize(place.name),code=entry.townCode||root.PlacePhoto?.match(place)?.code;
    const points=sectorsByTown[code],nearest=new Map();
    const rad=Math.PI/180,lat=place.latitude*rad;
    for(const {camera:c,id} of entries){
        // A temporary outage, or a LIVE player without a still, does not
        // turn a local camera into a missing one.
        if(entry.station&&c.stationIds?.includes(entry.station.id))return [];
        if(points?.includes(c.lat+','+c.lon))return [];
        if(!Number.isFinite(c.lat)||!Number.isFinite(c.lon))continue;
        const dy=(c.lat-place.latitude)*rad,dx=(c.lon-place.longitude)*rad;
        const a=Math.sin(dy/2)**2+Math.cos(lat)*Math.cos(c.lat*rad)*Math.sin(dx/2)**2;
        const km=12742*Math.asin(Math.sqrt(Math.min(1,a)));
        if(km>20)continue;
        const town=normalize(c.town);
        if(town===key||code&&root.PlacePhoto?.match({name:c.town,latitude:c.lat,longitude:c.lon})?.code===code)return [];
        // Different views at the same site should not fill the whole strip.
        if(!nearest.has(town)||km<nearest.get(town).km)nearest.set(town,{camera:c,id,km});
    }
    return [...nearest.values()].sort((a,b)=>a.km-b.km).slice(0,6).map(row=>({
        ...row,distance:row.km<.1?'moins de 100 m':distanceFormat.format(row.km)+' km'
    }));
}

function create({$,icon,escape,openDialog,catalog,normalize,backToStation}){
    const {cameras,photo}=catalog;
    const grid=$('cam-grid'),area=$('cam-area'),search=$('cam-search'),dialog=$('cam-dialog');
    const resetViewer=viewer($,dialog);
    const player=root.MeteoWebcamLive?.create($);
    const liveFilter=$('cam-live-filter');
    const locations=cameraMap($,icon,id=>detail(id));
    const cmp=new Intl.Collator('fr',{sensitivity:'base',numeric:true});
    const groups=[...new Set(cameras.map(c=>c.area))].sort(cmp.compare);
    const searchText=text=>normalize(text).replace(/\bst\b/g,'saint').replace(/\bste\b/g,'sainte');
    // Only the operator's ski area views belong to the station search index.
    const stationsByCamera=new Map();
    for(const station of root.SnowStations?.stations||[]){
        const selection=catalog.forStation?.(station);
        if(!selection)continue;
        for(const view of selection.views){
            if(!stationsByCamera.has(view))stationsByCamera.set(view,[]);
            stationsByCamera.get(view).push(station);
        }
    }
    const entries=cameras.map((camera,id)=>{
        const sites=stationsByCamera.get(camera)||[];
        const nordic=sites.some(s=>s.kind==='fond')||/ski de fond|domaine nordique/i.test(camera.title);
        const text=searchText([camera.town,camera.title,camera.area,camera.department,
            ...sites.map(s=>s.name),nordic?'ski de fond nordique':''].join(' '));
        return {camera,id,text,nordic};
    }).sort((a,b)=>cmp.compare(a.camera.town,b.camera.town)||cmp.compare(a.camera.title,b.camera.title));
    const byCamera=new Map(entries.map(entry=>[entry.camera,entry]));
    let origin=null,stationOnly=false,liveOnly=false;
    area.innerHTML='<option value="">Tous les secteurs</option><option value="nordic">Ski de fond</option><option>Haute-Savoie</option><option>Savoie</option><option>Ain</option><option>Jura</option><option>Doubs</option><option>Suisse</option><option>Italie</option>'+groups.map(g=>'<option>'+escape(g)+'</option>').join('');

    const cache=new Map(),pending=new Map(),nearby=new Set(),queue=new Map();
    const imageData=new WeakMap(),cardRequests=new WeakMap();
    const dashboardTiles=new Set(),watched=new WeakSet();
    let visible=false,suspended=false,observer=null,loading=0,active=null,revision=0;
    const awake=()=>visible&&!suspended&&!document.hidden;
    const fresh=data=>data&&Date.now()>=data.at&&Date.now()-data.at<5*minute;

    function dated(time){
        if(!time)return 'Heure de l’image non communiquée';
        return (Date.now()-time>24*60*minute?'Image ancienne · ':'Image du ')+formatter.format(time);
    }

    async function load(camera,large,force){
        const url=photo(camera,large),old=cache.get(url);
        if(!force&&fresh(old)){
            cache.delete(url);cache.set(url,old);return old;
        }
        if(pending.has(url))return pending.get(url).task;
        const ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),16000);
        const task=(async()=>{
            let data;
            if(camera.imageOnly){
                // These municipalities publish embeddable JPEGs without cross-origin response headers.
                const direct=new URL(url);
                direct.searchParams.set('t',String(force?Date.now():Math.floor(Date.now()/(5*minute))));
                data={url:direct.href,time:null};
            }else{
                const res=await fetch(url,{signal:ctl.signal,credentials:'omit',cache:'no-store'});
                if(!res.ok||!res.headers.get('Content-Type')?.startsWith('image/'))throw Error('Image indisponible');
                const blob=await res.blob(),stamp=Date.parse(res.headers.get('Last-Modified'));
                if(!blob.size||ctl.signal.aborted)throw Error('Image indisponible');
                data={blob,time:Number.isFinite(stamp)?stamp:null};
                if(data.time&&old?.time&&data.time<old.time)throw Error('Image antérieure');
            }
            data.at=Date.now();data.source=url;
            cache.delete(url);cache.set(url,data);
            // Only encoded files are cached. Offscreen cards release their decoded image.
            if(cache.size>24)cache.delete(cache.keys().next().value);
            return data;
        })().finally(()=>{
            clearTimeout(timeout);
            if(pending.get(url)?.ctl===ctl)pending.delete(url);
        });
        pending.set(url,{ctl,task});return task;
    }

    function detach(img){
        const current=imageData.get(img);
        if(current?.objectURL)URL.revokeObjectURL(current.objectURL);
        imageData.delete(img);img.removeAttribute('src');img.hidden=true;
    }

    async function display(img,data){
        if(imageData.get(img)?.data===data&&!img.hidden)return;
        detach(img);
        const objectURL=data.blob?URL.createObjectURL(data.blob):null;
        const current={data,objectURL};
        imageData.set(img,current);img.src=objectURL||data.url;
        try{
            await img.decode();
            if(imageData.get(img)===current)img.hidden=false;
        }catch(error){
            if(imageData.get(img)===current){
                if(cache.get(data.source)===data)cache.delete(data.source);
                detach(img);
            }
            throw error;
        }
    }

    async function card(button,force){
        const c=cameras[Number(button.dataset.camera)],time=button.querySelector('time'),img=button.querySelector('img');
        if(!c.image)return;
        const label=data=>dashboardTiles.has(button)&&!data.time?'Heure non précisée':dated(data.time);
        const request={};cardRequests.set(button,request);
        const live=()=>awake()&&button.isConnected&&nearby.has(button)&&cardRequests.get(button)===request;
        const old=imageData.get(img)?.data||cache.get(photo(c))||cache.get(photo(c,true));
        try{
            // Some operators supply a broken thumbnail alongside a valid
            // large image. Retry when either fetching or decoding fails.
            const large=dashboardTiles.has(button)&&!!button.classList?.contains('dl-l');
            for(const full of [large,!large]){
                try{
                    const data=await load(c,full,force);
                    if(!live())return;
                    await display(img,data);
                    if(live())time.textContent=label(data);
                    return;
                }catch(error){
                    if(!live()||navigator.onLine===false||full!==large||photo(c)===photo(c,true))throw error;
                }
            }
        }catch{
            if(!live())return;
            if(old){
                try{
                    await display(img,old);
                    if(live())time.textContent=label(old)+' · enregistrée';
                    return;
                }catch{}
            }
            if(live())time.textContent='Image momentanément indisponible';
        }
    }

    function pump(){
        while(awake()&&loading<4&&queue.size){
            const [button,force]=queue.entries().next().value;
            queue.delete(button);loading++;
            card(button,force).finally(()=>{loading--;pump();});
        }
    }

    let cardGrid=grid,placeSignature='';
    function forgetCards(){
        observer?.disconnect();observer=null;nearby.clear();queue.clear();
        for(const img of cardGrid.querySelectorAll('img[src]'))detach(img);
        for(const button of dashboardTiles)detach(button.querySelector('img'));
        dashboardTiles.clear();
    }

    function render(){
        if(!visible||cardGrid!==grid)return;
        const terms=searchText(search.value).split(' ').filter(Boolean);
        const pool=stationOnly?origin.entries:entries;
        liveFilter.hidden=stationOnly&&!pool.some(e=>e.camera.live);
        liveFilter.setAttribute?.('aria-pressed',String(liveOnly));
        const list=pool.filter(({camera,text,nordic})=>(!liveOnly||camera.live)
            &&(area.value==='nordic'?nordic:!area.value||camera.department===area.value||camera.area===area.value)
            &&terms.every(t=>t==='live'||t==='direct'?camera.live:text.includes(t)));
        locations.update(list);
        const places=new Set(list.map(item=>item.camera.town)).size;
        $('cam-count').textContent=list.length+' webcam'+(list.length>1?'s':'')+(places?' · '+places+' lieu'+(places>1?'x':''):'');
        $('cam-empty').hidden=list.length!==0;
        renderCards(grid,list);
    }

    // Only one screen is visible. Share lazy loading, cache and fullscreen viewer.
    function renderCards(target,list){
        forgetCards();
        cardGrid=target;
        target.onclick=selectCard;
        target.innerHTML=list.map(({camera:c,id,distance})=>
            '<button class="cam-card" data-camera="'+id+'" aria-label="'+(c.live?'Voir en direct':'Agrandir la webcam')+' · '+escape(c.town+' · '+c.title+(distance?' · '+distance:''))+'">'+
            '<span class="cam-image'+(c.image?'':' cam-video-only')+'">'+(c.image?icon('camera'):'<span class="cam-play-icon"></span>')+'<img hidden alt="" decoding="async" referrerpolicy="no-referrer">'+
            (c.live?'<span class="cam-live-badge">LIVE</span>':'')+
            (distance?'<span class="cam-distance">'+distance+'</span>':'')+'</span>'+
            '<span class="cam-text"><b>'+escape(c.town)+'</b><span>'+escape(c.title)+'</span><time>'+(c.image?'Chargement…':'Vidéo en direct')+'</time></span></button>'
        ).join('');
        watchCards(target.children);
    }

    // A tile always keeps its own still image ready as a fallback. The
    // dashboard controls the separate video player and its tighter viewport.
    function releaseCard(button){
        nearby.delete(button);queue.delete(button);cardRequests.delete(button);
        detach(button.querySelector('img'));
    }
    function watchCards(buttons){
        if(!observer&&'IntersectionObserver' in root){
            const current=new IntersectionObserver(changes=>{
                if(current!==observer||!visible)return;
                const intersections=new Map(changes.map(row=>[row.target,row.isIntersecting]));
                for(const [target,isIntersecting] of intersections){
                    if(!watched.has(target))continue;
                    if(isIntersecting){
                        nearby.add(target);queue.set(target,false);
                    }else releaseCard(target);
                }
                pump();
            },{rootMargin:'160px'});
            observer=current;
        }
        for(const button of buttons){
            if(!cameras[Number(button.dataset.camera)].image)continue;
            if(observer){watched.add(button);observer.observe(button);}
            else{nearby.add(button);queue.set(button,false);}
        }
        pump();
    }

    async function detail(id,force=false){
        const c=cameras[id],gen=++revision,img=$('cam-large'),status=$('cam-time');
        const live=()=>awake()&&revision===gen&&dialog.open;
        const preview=(active===id&&imageData.get(img)?.data)||cache.get(photo(c,true))||cache.get(photo(c));
        const opening=active!==id||!dialog.open;
        if(opening)resetViewer();
        active=id;
        $('cam-title').textContent=c.town;$('cam-location').textContent=c.title+' · '+c.area;
        $('cam-credit').href=c.source;
        $('cam-credit').textContent=c.source?.startsWith('https://www.lescontamines.net/webcam_live-')?'Direct sur le site ↗':'Source de l’image';
        openDialog('cam-dialog');
        if(opening)player?.open(c);
        if(!c.image){detach(img);status.textContent='';return;}
        status.textContent=preview?dated(preview.time):'Chargement de l’image…';
        if(preview){
            try{await display(img,preview);}catch{}
            if(!live())return;
        }else detach(img);
        try{
            const data=await load(c,true,force);
            if(!live())return;
            await display(img,data);
            if(live())status.textContent=dated(data.time);
        }catch{
            if(!live())return;
            if(preview){
                try{await display(img,preview);}catch{}
            }
            if(live())status.textContent=preview&&!img.hidden?dated(preview.time)+' · dernière image enregistrée, actualisation impossible':'Image momentanément indisponible.';
        }
    }

    // A station shortcut is temporary. Keep the previous gallery search and
    // sector separate from the views reached from the station's detail page.
    function clearOrigin(){
        if(!origin)return;
        area.value=origin.area;search.value=origin.search;liveOnly=origin.liveOnly;
        origin=null;stationOnly=false;
    }
    function showGallery(restrict){
        stationOnly=!!(restrict&&origin);
        if(origin){area.value='';search.value='';liveOnly=false;}
        $('cam-back').hidden=!origin||!backToStation;
        $('cam-back-label').textContent=origin?.name||'';
        $('cam-scope').textContent=stationOnly?'Webcams de la station':'Haute-Savoie et alentours';
        $('cam-switch').hidden=!origin;
        $('cam-switch').textContent=stationOnly?'Toutes les webcams':'Vues de la station';
        $('cam-area-label').hidden=stationOnly;
        search.placeholder=stationOnly?'Filtrer les points de vue':'Ville, station ou point de vue';
        render();
    }
    $('cam-back').onclick=()=>{if(origin)backToStation?.();};
    $('cam-switch').onclick=()=>showGallery(!stationOnly);
    search.addEventListener('input',()=>render());
    area.onchange=()=>render();
    function selectCard(e){const button=e.target.closest('[data-camera]');if(button)detail(Number(button.dataset.camera));}
    liveFilter.onclick=()=>{liveOnly=!liveOnly;render();};
    $('cam-reset').onclick=()=>{area.value='';search.value='';liveOnly=false;showGallery(false);};
    $('cam-retry').onclick=()=>{if(active!==null)detail(active,true);};
    dialog.addEventListener('close',()=>{if(!dialog.open){player?.close();revision++;active=null;resetViewer();detach($('cam-large'));}});
    function suspend(){
        player?.suspend();
        suspended=true;revision++;queue.clear();
        for(const button of nearby)cardRequests.delete(button);
        for(const job of pending.values())job.ctl.abort();
        pending.clear();
    }
    return {
        attachDashboardCamera(tile,camera){
            const entry=byCamera.get(camera);
            if(!entry||dashboardTiles.has(tile))return;
            visible=true;suspended=false;
            dashboardTiles.add(tile);
            tile.dataset.camera=String(entry.id);
            watchCards([tile]);
        },
        enlargeDashboardCamera(tile){
            if(!dashboardTiles.has(tile)||!nearby.has(tile))return;
            const c=cameras[Number(tile.dataset.camera)];
            if(c.image&&photo(c)!==photo(c,true)){queue.set(tile,false);pump();}
        },
        detachDashboardCamera(tile){
            if(!dashboardTiles.delete(tile))return;
            watched.delete(tile);observer?.unobserve(tile);
            releaseCard(tile);
            if(!dashboardTiles.size)this.leave(true);
        },
        openDashboardCamera(camera){
            const entry=byCamera.get(camera);
            if(entry&&dashboardTiles.size)return detail(entry.id);
        },
        placePreview(entry,force=false){
            const section=$('detail-cameras'),target=$('detail-camera-grid');
            const list=closeCameras(entry,entries,searchText);
            const signature=list.map(e=>e.id+':'+e.distance).join('|');
            if(visible&&cardGrid===target&&signature===placeSignature){
                this.refresh(force);
                return;
            }
            if(visible)this.leave();
            section.hidden=!list.length;
            if(!list.length)return;
            visible=true;suspended=false;placeSignature=signature;
            $('detail-camera-title').textContent=list.length===1?'Webcam à proximité':'Webcams à proximité';
            renderCards(target,list);
            target.scrollLeft=0;
        },
        stationPreview({views=[]}={}){
            const section=$('snow-cameras');
            if(visible)this.leave();
            section.hidden=!views.length;
            if(!views.length)return;
            visible=true;suspended=false;
            $('snow-camera-title').textContent=(views.length===1?'Webcam':'Webcams')+' · '+views.length;
            renderCards($('snow-camera-grid'),views.map(c=>byCamera.get(c)));
        },
        enter(station){
            clearOrigin();
            if(station&&catalog.forStation){
                const {views}=catalog.forStation(station);
                if(views.length)origin={name:station.name,entries:views.map(camera=>byCamera.get(camera)).filter(Boolean),
                    area:area.value,search:search.value,liveOnly};
            }
            visible=true;suspended=false;showGallery(!!origin);
        },
        suspend,
        refresh(force=false){
            if(!visible||document.hidden)return;
            suspended=false;
            // Keep the search, scroll position and open preview while refreshing only visible images.
            if(dialog.open&&active!==null&&!player?.playing()){
                const current=imageData.get($('cam-large'))?.data;
                if(force||!fresh(current)||current.source!==photo(cameras[active],true))detail(active,force);
            }
            for(const button of nearby){
                const current=imageData.get(button.querySelector('img'))?.data;
                if(force||!fresh(current))queue.set(button,force);
            }
            pump();
        },
        leave(keepPhotos=false){
            visible=false;suspend();locations.leave();forgetCards();cardGrid.replaceChildren();
            if(cardGrid===$('detail-camera-grid'))$('detail-cameras').hidden=true;
            else if(cardGrid!==grid)$('snow-cameras').hidden=true;
            cardGrid=grid;
            clearOrigin();
            if(!keepPhotos)cache.clear();
            if(dialog.open)dialog.close();
        }
    };
}
root.MeteoWebcams={create,clusters};
})(globalThis);
