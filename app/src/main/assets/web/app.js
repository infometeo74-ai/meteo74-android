/* Météo74 · Android 0.10.111 · Interface embarquée, données publiques en ligne. */
(()=>{'use strict';
const C=window.MeteoCore,$=id=>document.getElementById(id);
const PRESETS=['Reignier-Ésery','Annecy','Annemasse','Thonon-les-Bains','Chamonix','Sallanches']
    .map(name=>window.PlacePhoto?.search(name)[0]).filter(C.validPlace);
const storage={get(k,f){try{return JSON.parse(localStorage.getItem('meteo74.'+k))??f;}catch{return f;}},set(k,v){try{localStorage.setItem('meteo74.'+k,JSON.stringify(v));return true;}catch{return false;}},remove(k){try{localStorage.removeItem('meteo74.'+k);}catch{}}};
const saved=storage.get('place',null);
const oldFavorites=storage.get('favorites',null);
const oldGPS=p=>p?.name==='Ma position'||p?.admin2==='Position du téléphone';
const previous=Array.isArray(oldFavorites)?oldFavorites:(C.validPlace(saved)&&!oldGPS(saved)?[saved]:[]);
const lastPosition=storage.get('last-position',null);
const following=storage.get('follow-position',false)===true;
// An old saved GPS fix is a stationary favorite until the user selects live location.
const favorites=previous.filter(C.validPlace).map(p=>
    oldGPS(p)?{...p,name:'Position enregistrée',admin2:''}:p);
if(previous.some(oldGPS))storage.set('favorites',favorites);
const state={place:C.validPlace(saved)?saved:null,favorites,following,position:C.validPlace(lastPosition)?lastPosition:null,
    selectedLocation:following&&storage.get('selected-location',oldGPS(saved)),view:'now',data:null,fetchedAt:0,
    searchController:null,searchTimer:null,searchSeq:0,geoMessage:'',geoDenied:false,homeScroll:0};
const paths={edit:'<path d="M15 5l4 4M4 20l5-1L21 7a2.83 2.83 0 0 0-4-4L5 15Z"/>',snowflake:'<path d="M12 2v20M3.4 7l17.2 10M3.4 17L20.6 7M9 4l3 2 3-2M9 20l3-2 3 2M4 10l1-3 3-1M16 18l3-1 1-3M4 14l1 3 3 1M16 6l3 1 1 3"/>',tracks:'<path d="m4 18 6-12m-1 14 7-14m-2 14 6-12"/>',camera:'<rect x="3" y="7" width="18" height="13" rx="3"/><path d="m7 7 2-3h6l2 3"/><circle cx="12" cy="13" r="3"/>',map:'<path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2V5Z"/><path d="M9 3v16m6-14v16"/>',mountain:'<path d="m2 19 7.3-13L14 14l2.6-4.4L22 19H2Z"/><path d="m6.8 10.4 2.5 2.1 2.1-2.1"/>',settings:'<path d="M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1Z"/><circle cx="12" cy="12" r="3"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',moon:'<path d="M20.8 14.5A9 9 0 0 1 9.5 3.2 9 9 0 1 0 20.8 14.5Z"/>',pin:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.2"/>',chevron:'<path d="m9 5 7 7-7 7"/>',star:'<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/>',refresh:'<path d="M20 7v5h-5M4 17v-5h5M5.6 7A7.5 7.5 0 0 1 19 8l1 4M4 12l1 4a7.5 7.5 0 0 0 13.4 1"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.2"/>',wind:'<path d="M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h6a3 3 0 1 1-3 3"/>',drop:'<path d="M12 3S5 10 5 15a7 7 0 0 0 14 0c0-5-7-12-7-12Z"/>',thermometer:'<path d="M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0Zm3-6v9"/>',radar:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12 18 5M12 3v2m9 7h-2m-7 7v2M3 12h2"/><circle cx="12" cy="12" r="1"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v5m10-5v5M3 11h18m-13 5h1m6 0h1"/>',locate:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',play:'<path d="m8 5 11 7-11 7Z"/>',pause:'<path d="M9 5v14m6-14v14"/>',plus:'<path d="M12 5v14M5 12h14"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',sunrise:'<path d="M3 17h18M1 21h22M7 17a5 5 0 0 1 10 0M12 3v5m-3-2 3-3 3 3M3 11l2 2m14 0 2-2"/>',pressure:'<circle cx="12" cy="12" r="9"/><path d="m12 12 4-5M5 12h1m12 0h1M12 5v1M7 18h10"/>',trash:'<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>'};
const icon=name=>'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">'+(paths[name]||paths.info)+'</svg>';
function icons(root=document){root.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));}icons();
function escape(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
// Give the transparent collection a distinct asset URL on devices updating from 0.7.1.
const weatherImage=file=>'assets/weather/hd/'+file+'?v=transparent-1';
function weather(code,day=true,cloud,precip,details){
 const id=C.weatherSymbol(code,day,cloud,precip,details),label=escape(C.condition(code,day,cloud,precip,details).label);
 if(!id)return '<span class="weather-icon weather-unavailable" role="img" aria-label="'+label+'">—</span>';
 return '<img class="weather-icon" src="'+weatherImage(id+'.webp')+'" width="384" height="384" alt="'+label+'" decoding="async">';
}
const collection=$('artwork-collection');
collection.addEventListener('toggle',async()=>{
 const gallery=$('artwork-gallery');
 if(!collection.open||gallery.dataset.loaded)return;
 gallery.dataset.loaded='loading';
 try{
  const response=await fetch('assets/weather/collection.json');
  if(!response.ok)throw Error();
  const entries=await response.json();
  const fragment=document.createDocumentFragment();
  for(const item of entries){
   const figure=document.createElement('figure'),caption=document.createElement('figcaption'),img=new Image();
   caption.textContent=item.label;img.src=weatherImage(item.file);img.width=384;img.height=384;
   img.alt='';img.loading='lazy';img.decoding='async';figure.title=item.label;
   figure.append(caption,img);fragment.append(figure);
  }
  gallery.replaceChildren(fragment);gallery.dataset.loaded='yes';
 }catch{
  delete gallery.dataset.loaded;
  gallery.textContent='Icônes indisponibles.';
 }
});
let focusMessage='';
function notice(msg){
    focusMessage=msg||'';
    const onSnow=state.view==='forecast'&&$('fm-snow')?.getAttribute?.('aria-pressed')==='true';
    $('status').textContent=onSnow?'':focusMessage;
    $('status').hidden=onSnow||!msg;
}
let toastTimer;function toast(msg){$('toast').textContent=msg;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3000);}
function openDialog(id){const d=$(id);if(!d.open)d.showModal();}
function closeDialog(d){d.close();if(d.id==='search-dialog'){clearTimeout(state.searchTimer);state.searchController?.abort();state.searchSeq++;}}
document.querySelectorAll('.close-dialog').forEach(b=>b.addEventListener('click',()=>closeDialog(b.closest('dialog'))));
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeDialog(d);}}));
$('about').onclick=()=>{
    if(vigilance)$('vig-source').href=vigilance.official();
    openDialog('about-dialog');
};
// Prevent Android screenshots of the owner's code and private dashboard.
if(window.Meteo74PrivateScreen){
    const privacy=new MutationObserver(()=>{
        const active=$('owner-dialog')?.open===true;
        window.Meteo74PrivateScreen.postMessage(active?'protect':'release');
    });
    privacy.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
}
$('app-update').onclick=e=>{if(!navigator.userAgent.includes('Meteo74Android/')){e.preventDefault();toast('La mise à jour est disponible dans l’application Android.');}};
// Android owns update checks. Opening settings must not clear a pending update.
function setUpdateAvailable(available){
    const pending=available===true;
    $('update-badge').hidden=!pending;
    $('about').setAttribute('aria-label',pending?'Paramètres, une mise à jour disponible':'Paramètres et mises à jour');
    $('update-idle').hidden=pending;
    $('update-ready').hidden=!pending;
}
const equal=(a,b)=>C.validPlace(a)&&C.validPlace(b)&&C.placeKey(a)===C.placeKey(b);
const stationsById=new Map(SnowStations.stations.map(s=>[s.id,s]));
const resorts=ResortPlaces.create({C,catalog:SnowStations,photos:MeteoPhotos74});
const home=MeteoHome.create({escape,icon});
const savedStations=storage.get('snow.favorites',[]);
Object.assign(state,MeteoHome.reconcile({
    favorites,following,stationIds:Array.isArray(savedStations)?savedStations:[],order:storage.get('home.order',[])
},C,resorts,stationsById));
state.fullCards=storage.get('home.full',false)===true;
function placeEntry(place,key=C.placeKey(place)){
    return {key,place,station:resorts.stationFor(place),townCode:window.PlacePhoto?.match(place)?.code};
}
const entries=()=>[...(state.following?[placeEntry(state.position,'location')]:[]),
    ...state.favorites.map(p=>placeEntry(p))];
const allEntries=()=>MeteoHome.ordered([...entries(),...state.stationIds.map(id=>({key:'ski:'+id,station:stationsById.get(id)}))],state.order);
const homeEntries=()=>MeteoHome.visible(allEntries(),C);
// Hide tiles before merging GPS and ski duplicates. A fixed favourite can
// then stand on its own when its matching GPS tile is hidden.
const cardEntries=()=>MeteoHome.visible(allEntries().filter(e=>!dashboard?.hiddenPlace(e.key)),C);
const paired=id=>state.favorites.find(p=>resorts.stationFor(p)?.id===id);
const isPinned=id=>state.stationIds.includes(id)||!!paired(id);
function storeOrder(keys){
    state.order=keys;
    return storage.set('home.order',keys);
}
function savePlaces(){
    // Never discard an old pin if a full WebView store rejected its new place.
    if(!storage.set('favorites',state.favorites)||
        !storeOrder(allEntries().map(e=>e.key))||
        !storage.set('snow.favorites',state.stationIds)){
        toast('Espace insuffisant pour enregistrer les favoris.');
    }
}
if(!state.selectedLocation&&state.place){
    const station=resorts.stationFor(state.place);
    if(station&&paired(station.id))selectEntry(placeEntry(paired(station.id)));
}
savePlaces();
function chooseRemaining(){
    const next=activeEntry();
    if(next)selectEntry(next);else{state.place=null;state.selectedLocation=false;storage.remove('place');storage.remove('selected-location');}
}
function pinStation(id){
    const station=stationsById.get(id);
    if(!station)return;
    const place=resorts.placeFor(station),remove=isPinned(id);
    if(place){
        if(remove)state.favorites=state.favorites.filter(p=>resorts.stationFor(p)?.id!==id);
        else state.favorites.push(place);
    }else state.stationIds=remove?state.stationIds.filter(k=>k!==id):[...state.stationIds,id];
    savePlaces();
    if(remove){chooseRemaining();radar.placeChanged();}
    renderPlaces();
    if(state.view==='now')loadHome();
    toast(station.name+(remove?' retiré de l’accueil':' ajouté à l’accueil'));
}
const homeNodes=new Map();
const fetchJSON=MeteoWeatherStore.limitForecasts?.(requestJSON,storage)??requestJSON;
const terrain=globalThis.MeteoTerrain;
terrain?.init(fetchJSON);
// Forecast keys round the coordinates to three decimals. On a slope even
// two points sharing that key can have very different ground elevations.
const ground=new Map();
const groundKey=p=>p&&p.latitude+','+p.longitude;
const localHeight=p=>!!p&&terrain?.inArea(p.latitude,p.longitude);
const privatePosition=e=>e.key==='location'||oldGPS(e.place)||e.place?.name==='Position enregistrée';
const visiblePlace=()=>state.view==='detail'?activeEntry():state.view==='now'?homeEntries()[0]:null;
let heightRequest=null,overview;
function cardHeight(p){
    const known=ground.get(groundKey(p))?.value??(p&&globalThis.ForecastHeights?.(p.latitude,p.longitude));
    if(!p||known&&!known.level)return known;
    // Sample only the bundled grid and tiles already in memory. In particular
    // this never sends a GPS fix or a list of favourites to a terrain service.
    const cell=terrain?.sample?.(p.latitude,p.longitude);
    if(!cell||known?.level>=cell.level)return known;
    return {...cell,source:cell.level<=12?'Mapterhorn · aperçu':'Mapterhorn'};
}
function repaintHeight(entry){
    if(state.view==='now')paintHomeEntry(entry);
    else if(state.view==='detail'){
        const node=$('detail-card').firstElementChild;
        if(node)paintCard(node,entry,cached(entry.place));
    }
    if(state.view==='now'||state.view==='detail')nearby?.repaint(entry.key);
}
function prepareOverview(){
    if(overview||!terrain?.load||!entries().some(e=>localHeight(e.place)))return;
    overview=terrain.load().then(loaded=>{
        if(!loaded)overview=null;
        if(!loaded||paused||document.hidden)return;
        const cards=state.view==='now'?entries():[visiblePlace()];
        for(const entry of cards)if(localHeight(entry?.place))repaintHeight(entry);
    }).catch(()=>{overview=null;});
}
function cancelHeight(){
    heightRequest?.controller.abort();heightRequest=null;
}
async function updateHeight(force=false,requested=false){
    const e=visiblePlace(),p=e?.place,key=groundKey(p);
    if(heightRequest&&heightRequest.key!==key)cancelHeight();
    if(paused||document.hidden)return;
    prepareOverview();
    if(heightRequest||!localHeight(p))return;
    // The moving favourite must never initiate an additional location
    // lookup. A tap requests the current fix only, not subsequent fixes.
    if(privatePosition(e)&&!requested)return;
    const previous=ground.get(key);
    if(!force&&previous&&(previous.value&&!previous.value.level||Date.now()-previous.at<300000))return;
    const controller=new AbortController();
    heightRequest={key,controller};
    let value;
    try{value=await terrain.read(p.latitude,p.longitude,controller.signal);}
    catch{/* The model altitude remains available offline. */}
    if(controller.signal.aborted)return;
    heightRequest=null;
    const current=visiblePlace();
    if(paused||document.hidden||groundKey(current?.place)!==key)return;
    if(!C.finite(value?.z)||value.z<=0||value.z>=5000||
        value.level&&previous?.value&&!previous.value.level)value=previous?.value||null;
    if(!previous&&ground.size>=24)ground.delete(ground.keys().next().value);
    ground.set(key,{value,at:Date.now()});
    repaintHeight(current);
}
window.MeteoLearning?.init({storage,fetchJSON,service:MeteoService});
const liveStations=MeteoLiveStations.create({storage,fetchJSON,service:MeteoService});
const sourceNames={reading:'Relevé',local:'Stations locales',region:'Stations régionales',model:'Open-Meteo'};
// Mirror each rising line vertically for the corresponding fall.
const trendLines=[
    'M2 11H29M23 5l6 6-6 6',
    'M2 16l9-5 6 3 13-6M23 5.5 30 8l-2.5 7',
    'M2 19 12 9l6 6L30 3M23 3h7v7',
    'M2 20 13 12l8 5L27 2M20 5l7-3 3 7'
];
const trendNames=['Forte baisse','Baisse','Légère baisse','Stable','Légère hausse','Hausse','Forte hausse'];
function paintTrend(field,trend){
    const badge=field('trend');
    badge.hidden=!trend;
    if(!trend)return;
    const {delta,level,kind}=trend;
    const change=(delta>0?'+':delta<0?'−':'')+C.fmt(Math.abs(delta),1)+' °C';
    badge.dataset.level=level;
    field('trend-line').setAttribute('d',trendLines[Math.abs(level)]);
    field('change').textContent=change;
    badge.setAttribute('aria-label',trendNames[level+3]+', '+change+' en une heure, '+
        (kind==='reading'?'variation mesurée':kind==='local'?'estimation des stations proches':'estimation Open-Meteo'));
}
function explainTemperature(result,entry,height,modelAltitude,trend){
    const panel=$('temp-explain'),rows=$('temp-support');
    panel.hidden=!result||!C.finite(result.temperature);
    if(panel.hidden){rows.replaceChildren();return;}
    const {sites,regional,raw,kind}=result;
    const time=s=>C.clock(s.time/1000,'Europe/Paris');
    const first=sites[0]?.site;
    const count=sites.length;
    $('temp-title').textContent=kind==='reading'?'Relevé de '+first.name+' · '+time(first):
        kind==='local'?count+(count>1?' stations proches':' station proche'):
        kind==='region'?regional.length+' stations régionales':'Source de la température';
    const modelLevel=C.finite(modelAltitude)?' à '+C.fmt(modelAltitude)+' m':'';
    let html=C.finite(raw)?'<p>Open-Meteo · '+C.fmt(raw,1)+' °C'+modelLevel+'</p>':'';
    if(trend){
        const source=trend.kind==='model'?'estimation Open-Meteo':
            (trend.kind==='reading'?'relevés de ':'estimation d’après ')+trend.sites.map(s=>escape(s.name)).join(', ');
        html+='<p>'+trendNames[trend.level+3]+' sur la dernière heure · '+source+'.</p>';
    }
    if(height){
        const mesh=C.finite(height.step)?' · maille de '+C.fmt(height.step,1)+' m':'';
        const slope=C.finite(height.slope)?' · pente '+C.fmt(height.slope)+'°'+
            (C.finite(height.aspect)?' · exposition '+C.direction(height.aspect):''):'';
        html+='<p>Altitude · '+C.fmt(height.z)+' m · '+escape(height.source)+mesh+slope+'</p>';
    }
    for(const {site,km} of sites){
        html+='<div class="temp-line"><span><b>'+escape(site.name)+'</b><small>'+escape(site.source)+' · '+C.fmt(site.alt)+' m · '+C.fmt(km,1)+' km</small></span>'+
            '<span><b>'+C.fmt(site.values.temp,1)+' °C</b><small>'+time(site)+'</small></span></div>';
    }
    rows.innerHTML=html;
    if((!height||height.level)&&privatePosition(entry)&&localHeight(entry.place)){
        const key=groundKey(entry.place),button=document.createElement('button'),info=document.createElement('p');
        const loading=heightRequest?.key===key;
        info.textContent=(ground.has(key)&&!loading?'Altitude précise indisponible. ':'')+
            'Les services de relief recevront les coordonnées du lieu.';
        button.className='text-button';button.type='button';button.disabled=loading;
        button.textContent=loading?'Recherche de l’altitude…':'Préciser l’altitude';
        button.onclick=()=>{
            if(state.view!=='detail'||key!==groundKey(activeEntry()?.place))return;
            button.disabled=true;button.textContent='Recherche de l’altitude…';
            updateHeight(true,true);
        };
        rows.append(info,button);
    }
}
function repaintConditions(){
    if(paused||document.hidden)return;
    const view=state.view;
    if(view==='map')observations.repaintSky?.();
    if(view==='now')cardEntries().forEach(paintHomeEntry);
    if(view==='snow')winter.repaintTemperatures();
    if(view==='detail'){
        const e=activeEntry(),node=$('detail-card').firstElementChild;
        if(e?.place&&node)paintCard(node,e,cached(e.place));
    }
}
function updateTemperatures(force=false){
    const view=state.view;
    if(view==='now'&&!state.stationIds.length&&!entries().some(e=>MeteoLiveStations.region(e.place)))return;
    if(view==='detail'&&!MeteoLiveStations.region(activeEntry()?.place))return;
    const repaint=()=>{
        if(paused||view!==state.view)return;
        repaintConditions();
        if(view==='now'||view==='detail')nearby?.repaint();
    };
    // Local terrain is bundled with the APK. Make the last verified observations
    // usable on a cold start, including when a network request stalls.
    if(liveStations.peek())liveStations.prepare()?.then(repaint);
    return liveStations.get(force).catch(()=>null).then(repaint);
}
const forecasts=MeteoWeatherStore.create({C,clouds:ForecastClouds,storage,fetchJSON,
    ground:p=>cardHeight(p)?.z,
    onCurrent:key=>{
        if(paused||document.hidden)return;
        if(state.view==='now')for(const entry of cardEntries()){
            if(entry.place&&C.placeKey(entry.place)===key)paintHomeEntry(entry);
        }
        if(state.view==='detail'){
            const entry=activeEntry(),node=$('detail-card').firstElementChild;
            if(entry?.place&&node&&C.placeKey(entry.place)===key)paintCard(node,entry,cached(entry.place));
        }
    },
    reading:(p,data)=>liveStations.temperature({...p,elevation:cardHeight(p)?.z??data.elevation},data.current)
});
const {cached,errors}=forecasts;
let gridPending;
async function ensureWeather(p,force){
    const row=await forecasts.ensureWeather(p,force);
    if(!paused&&['now','detail'].includes(state.view)&&forecasts.latest&&
        !forecasts.latest(p,row)&&MeteoLiveStations.region(p)&&!gridPending&&observations.ensureCardModel){
        // Share one map refresh for every favourite. Never hold the current
        // conditions, station readings or the manual refresh button behind it.
        gridPending=observations.ensureCardModel().then(()=>{
            if(paused||document.hidden)return;
            repaintConditions();
            if(state.view==='detail'&&state.data&&state.place)renderFocus(state.place,cached(state.place));
        }).catch(()=>{}).finally(()=>{gridPending=null;});
    }
    return row;
}
function cardConditions(p,row){
    if(!p||!forecasts.conditions)return row?.data;
    const data=forecasts.conditions(p,row);
    if(data&&!data.current.hourlyEstimate)return data;
    const elevation=cardHeight(p)?.z??data?.elevation??p.elevation;
    const grid=observations.cardModel?.({...p,elevation});
    if(!grid)return data;
    // The hourly grid supplies model values at this altitude. The live
    // thermometer correction is applied once, below, as on a normal card.
    const current={...data?.current,...grid,hourlyEstimate:true};
    return {current,timezone:'Europe/Paris',elevation};
}
const currentSky=window.MeteoCurrentSky?.create({changed:repaintConditions});
const skyAt=(c,lat,lon)=>currentSky?.at(c,lat,lon)??c;
let refreshSequence=0;
function makeCard(key,clickable) {
    const node=$('weather-card').content.firstElementChild.cloneNode(true);
    if(clickable)node.querySelector('.apparent-reading').remove();
    icons(node);
    if(clickable){
        const hit=document.createElement('button');
        hit.type='button';hit.className='card-hit';hit.dataset.key=key;
        const meta=document.createElement('div'),strip=document.createElement('div');
        meta.className='home-meta';strip.className='resort-strip';
        node.querySelector('.card-heading').prepend(meta);
        // Stack the symbol below the readings on home tiles only. Reuse
        // the original field nodes for both towns and ski areas.
        const scene=node.querySelector('.weather-scene'),panel=document.createElement('div');
        const alert=document.createElement('button');
        panel.className='place-panel';
        alert.type='button';alert.className='place-alert';alert.hidden=true;
        const field=name=>node.querySelector('[data-field="'+name+'"]');
        panel.append(node.querySelector('.hero-top'),field('temperature'),field('condition'),
            field('feels'),field('bounds'),field('symbol'),alert);
        scene.replaceChildren(panel);
        node.append(strip,hit);
    }
    return node;
}
function paintCard(node,entry,record) {
    const following=entry.key==='location',p=entry.place;
    const field=n=>node.querySelector('[data-field="'+n+'"]');
    window.PlacePhoto?.apply(node,entry);
    const town=p?.name||'Ma position';
    field('town').textContent=node.classList.contains('compact')&&entry.station?MeteoHome.shortName(town):town;
    field('following').hidden=!following||town==='Ma position';
    const hit=node.querySelector('.card-hit');
    if(hit)hit.setAttribute('aria-label','Météo détaillée · '+(following&&town!=='Ma position'?'Ma position, ':'')+town);
    const d=record?.data,now=cardConditions(p,record),a=d?.daily,di=d?todayIndex(d):-1;
    const hour=!!now?.current?.hourlyEstimate;
    const c=hour?now.current:skyAt(C.skyNow(now),p?.latitude,p?.longitude);
    const hasSky=C.finite(c?.weather_code);
    const height=cardHeight(p),elevation=height?.z??now?.elevation??p?.elevation;
    const candidate=p&&liveStations.temperature({...p,elevation},c);
    const temp=C.finite(candidate?.temperature)?candidate:null;
    const measured=temp?.kind==='reading';
    const stale=hour||(!c&&measured);
    node.classList.toggle('is-night',c?.is_day===0);
    node.classList.toggle('stale-data',!!stale);
    node.dataset.sky=MeteoHome.sky(hasSky?c:null);
    const bounds=field('bounds');
    bounds.hidden=di<0||!C.finite(a.temperature_2m_min[di])||!C.finite(a.temperature_2m_max[di]);
    bounds.innerHTML=bounds.hidden?'':(hit?'':'Prév. ')+
        '<span class="low">↓ '+C.fmt(a.temperature_2m_min[di])+'°</span>  <span class="high">↑ '+C.fmt(a.temperature_2m_max[di])+'°</span>';
    // The forecasts already target the requested elevation. Never apply
    // a second lapse rate to their temperatures when repainting this card.
    const observed=measured?temp.sites[0].site.time/1000:c?.time;
    const date=C.date(observed,now?.timezone,{day:'numeric',month:'short'})+' · '+C.clock(observed,now?.timezone);
    field('date').textContent=measured?date+' · Relevé':hour?'Estimation · '+date:c?date:'';
    const label=temp?C.fmt(temp.temperature,1):'—';
    field('temperature').innerHTML=label+'<sup>°</sup>';
    node.classList.toggle('long-temp',label.length>=4);
    if(!hit){
        const trend=!stale&&temp&&now?liveStations.hourTrend(temp,now):null;
        paintTrend(field,trend);
        explainTemperature(temp,entry,height,now?.elevation,trend);
        const regional=MeteoLiveStations.region(entry.place);
        $('temp-method').hidden=!regional&&!localHeight(entry.place);
        $('temp-near').hidden=!regional;
    }else if(temp)hit.setAttribute('aria-label',hit.getAttribute('aria-label')+', '+label+' °C, '+sourceNames[temp.kind]);
    // The symbol's alt text describes the sky on the detail page. Keep
    // loading and error messages visible when there is no symbol.
    const condition=field('condition');
    condition.hidden=!hit&&(!!c||measured);
    if(!hasSky)condition.textContent=measured?'Température relevée':c?'Température estimée':
        !p?'Recherche de la position…':errors.get(C.placeKey(p))||'Chargement…';
    else condition.textContent=hit?C.condition(c.weather_code,c.is_day!==0,c.cloud_cover,c.precipitation,c).label:'';
    const level=C.finite(elevation)?C.fmt(elevation)+' m':'';
    if(!hit)field('apparent').textContent=C.finite(c?.apparent_temperature)?C.fmt(c.apparent_temperature)+'°':'—';
    field('feels').textContent=following&&state.geoMessage?state.geoMessage:(hit&&C.finite(c?.apparent_temperature)?'Ressenti '+C.fmt(c.apparent_temperature)+'°':'');
    node.dataset.altitude=level;
    field('symbol').innerHTML=hasSky?weather(c.weather_code,c.is_day!==0,c.cloud_cover,c.precipitation,c):'';
    field('wind').textContent=C.finite(c?.wind_speed_10m)?C.fmt(c.wind_speed_10m)+' km/h':'—';
    field('humidity').textContent=C.finite(c?.relative_humidity_2m)?C.fmt(c.relative_humidity_2m)+' %':'—';
    field('range').textContent=level||'—';
}
function paintHomeEntry(entry) {
    const node=homeNodes.get(entry.key);
    if(!node)return;
    const s=entry.station;
    if(s&&!entry.place){
        window.PlacePhoto?.apply(node,entry);
        const status=winter.paintHome(node,s);
        node.dataset.sky=MeteoHome.sky(status.current);
        node.dataset.altitude=C.fmt(s.areas[0].points[0][2])+' m';
    }else paintCard(node,entry,entry.place&&cached(entry.place));
    home.decorate(node,entry,s&&winter.homeInfo(s),node.parentElement===$('home-primary')&&entry.key===homeEntries()[0]?.key);
}
function paintResort(station){
    const button=$('detail-resort');
    button.hidden=!station;
    if(!station){button.replaceChildren();return;}
    const summary=home.snowLine(winter.homeInfo(station),true);
    button.innerHTML='<span>'+icon('mountain')+'Neige et pistes'+icon('chevron')+'</span>'+
        (summary?'<span class="resort-strip">'+summary+'</span>':'');
}
function detailBulletin(entry,force){
    paintResort(entry.station);
    if(!entry.station){winter.stopHome();return;}
    return winter.loadHomeReports([entry.station],force,s=>{
        if(state.view==='detail'&&activeEntry()?.station?.id===s.id)paintResort(s);
    });
}
$('detail-resort').onclick=()=>{
    const station=activeEntry()?.station;
    if(station)switchView('snow',station.id);
};
function renderPlaces() {
    const favorites=homeEntries(),list=cardEntries(),live=new Set(list.map(e=>e.key));
    const targets=dashboard?.prepare(list,allEntries());
    for(const [k,node] of homeNodes)if(!live.has(k)){node.remove();homeNodes.delete(k);}
    list.forEach((e,i)=>{
        let node=homeNodes.get(e.key);
        if(!node){node=makeCard(e.key,true);homeNodes.set(e.key,node);}
        const target=targets?.get(e.key);
        if(targets&&!target){node.remove();return;}
        const container=target?.node||$(i?'home-others':'home-primary'),position=target?0:Math.max(0,i-1);
        node.classList.toggle('compact',target?target.size==='s':i>0&&!state.fullCards);
        node.classList.toggle('ski-hero',!!e.station&&!e.place);
        if(container.children[position]!==node)container.insertBefore(node,container.children[position]||null);
        let nordic=node.querySelector('.nordic-link');
        if(e.nordic){
            if(!nordic){
                nordic=document.createElement('button');nordic.className='nordic-link';
                nordic.innerHTML=icon('tracks')+'Ski de fond'+icon('chevron');
                node.append(nordic);
            }
            nordic.dataset.key='ski:'+e.nordic.id;
            nordic.setAttribute('aria-label','Ski de fond · '+e.nordic.name);
        }else nordic?.remove();
        paintHomeEntry(e);
    });
    if(state.view==='now'){arrangeWeather(favorites[0]);homeWarnings();}
    $('home-empty').hidden=list.length>0||!!targets;
    $('home-cards').hidden=!list.length&&!targets;
    $('home-others').classList.toggle('is-compact',!targets&&!state.fullCards);
    $('home-invite').hidden=!!targets||list.length!==1;
    $('home-full').checked=state.fullCards;
    $('favorites-list').innerHTML=favorites.map((e,i)=>home.controls(e,i,favorites.length)).join('');
    if(state.view==='now')updateHeight();
}
function arrangeWeather(first){
    const detail=state.view==='detail';
    const local=detail||state.view==='now'&&(first||dashboard?.custom());
    document.body.classList.toggle('weather-page',!!local);
    document.body.classList.toggle('brief-home',!!local&&!detail);
    if(!local||detail)homeRadar?.stop();
    if(!nearby)return;
    if(!local){nearby.stop();return;}
    if(!detail&&!paused){
        updateTileAlerts(first,cardEntries());
        updateHomeRadar(first);
    }
}
function selectEntry(e){
    if(!e)return;
    state.selectedLocation=e.key==='location';state.place=e.place;
    storage.set('selected-location',state.selectedLocation);
    if(state.place)storage.set('place',state.place);
}
function activeEntry() {
    const list=entries();
    return list.find(e=>state.selectedLocation?e.key==='location':e.key!=='location'&&equal(e.place,state.place))||list[0]||null;
}
function openEntry(key){
    if(key.startsWith('ski:')&&stationsById.has(key.slice(4))){switchView('snow',key.slice(4));return;}
    const entry=entries().find(e=>e.key===key);
    if(!entry)return;
    if(!entry.place){startFollowing();return;}
    selectEntry(entry);radar.placeChanged();
    switchView('detail');
}
$('home-cards').onclick=e=>{const b=e.target.closest('[data-key]');if(b)openEntry(b.dataset.key);};
$('manage-places').onclick=()=>dashboard?dashboard.edit():openDialog('places-dialog');
$('home-add').onclick=$('board-first').onclick=()=>dashboard?dashboard.picker():openDialog('add-dialog');
$('home-invite').onclick=$('manage-add').onclick=()=>{
    if($('places-dialog').open)closeDialog($('places-dialog'));
    openDialog('add-dialog');
};
$('home-full').onchange=e=>{
    state.fullCards=e.target.checked;storage.set('home.full',state.fullCards);renderPlaces();
};
$('favorites-list').onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.open){closeDialog($('places-dialog'));openEntry(b.dataset.open);return;}
    if(b.dataset.move){
        const {id,move}=b.dataset;
        const visible=homeEntries(),byKey=new Map(visible.map(e=>[e.key,e]));
        const moved=MeteoHome.move(visible,id,move).flatMap(k=>{
            const nordic=byKey.get(k).nordic;
            return nordic?[k,'ski:'+nordic.id]:[k];
        });
        // Preserve the saved slot of a village temporarily hidden by GPS.
        const displayed=new Set(moved);
        let cursor=0;
        storeOrder(allEntries().map(e=>displayed.has(e.key)?moved[cursor++]:e.key));
        renderPlaces();
        const row=[...$('favorites-list').querySelectorAll('[data-move]')].find(el=>el.dataset.id===id&&el.dataset.move===move);
        const focus=row?.disabled?row.closest('.favorite-row').querySelector('[data-move]:not(:disabled)'):row;
        focus?.focus({preventScroll:true});focus?.scrollIntoView({block:'nearest'});
        if(state.view==='now')loadHome();
        return;
    }
    const key=b.dataset.delete;if(!key)return;
    const nordic=homeEntries().find(e=>e.key===key)?.nordic;
    if(nordic&&key!=='location')state.stationIds=state.stationIds.filter(id=>id!==nordic.id);
    if(key.startsWith('ski:')){pinStation(key.slice(4));if(!homeEntries().length)closeDialog($('places-dialog'));return;}
    if(key==='location'){
        locationWatch.stop();state.following=false;state.position=null;state.geoMessage='';state.geoDenied=false;
        storage.set('follow-position',false);storage.remove('last-position');
    }else state.favorites=state.favorites.filter(p=>C.placeKey(p)!==key);
    savePlaces();chooseRemaining();
    renderPlaces();radar.placeChanged();
    if(state.view==='now')loadHome();
    if(!homeEntries().length)closeDialog($('places-dialog'));
};
async function requestJSON(url,signal,timeout=30000,headers){const ctl=new AbortController(),abort=()=>ctl.abort();if(signal?.aborted)ctl.abort();else signal?.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,timeout);try{const r=await fetch(url,{headers,cache:'no-store',signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer'});if(!r.ok)throw Object.assign(Error(r.status===429?'Service occupé. Réessayez plus tard.':'Le service météo ne répond pas.'),{status:r.status,retryAfter:r.headers?.get?.('Retry-After')});const data=await r.json();if(data.error)throw Error('Données indisponibles pour cette commune.');return data;}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}}
function homeWarnings(force=false){
    if(!vigilance||paused||state.view!=='now')return;
    const refs=new Set(dashboard?.weatherRefs()||[]);
    const rows=[...cardEntries(),...allEntries().filter(e=>refs.has(e.key))];
    for(const station of dashboard?.stations?.()||[])rows.push({station});
    const ids=dashboard?.sensors?.();
    if(ids?.size)for(const sensor of liveStations.peek()?.stations||[])if(ids.has(sensor.id))rows.push(sensor);
    vigilance.show('home',rows,force);
}
async function loadHome(force=false) {
    updateHeight(force);
    const seq=++refreshSequence,shown=cardEntries(),primary=homeEntries()[0];
    const refs=new Set([primary?.key,...shown.map(e=>e.key),...(dashboard?.weatherRefs()||[])]);
    const wanted=allEntries().filter(e=>e.place&&refs.has(e.key));
    const list=[...new Map(wanted.map(e=>[C.placeKey(e.place),e])).values()];
    if(state.view==='now'){
        homeWarnings(force);
        updateTileAlerts(primary,shown,force);
        updateHomeRadar(primary,force);
        dashboard?.refresh(force);
    }
    let i=0;
    async function next(){
        while(i<list.length&&seq===refreshSequence){
            const e=list[i++];await ensureWeather(e.place,force);
            if(seq!==refreshSequence)return;
            for(const current of wanted){
                if(C.placeKey(current.place)!==C.placeKey(e.place))continue;
                paintHomeEntry(current);
                dashboard?.repaint(current.key);
                if(state.view==='now')nearby?.repaint(current.key);
            }
        }
    }
    const temperatures=updateTemperatures(force);
    const snow=winter.loadHome(shown.filter(e=>e.station&&!e.place).map(e=>e.station),force,s=>{
        if(seq!==refreshSequence)return;
        const entry=cardEntries().find(e=>e.station?.id===s.id);
        if(entry){paintHomeEntry(entry);nearby?.repaint(entry.key);}
        dashboard?.repaint(s.id);
    },[...list.filter(e=>e.station).map(e=>e.station),...(dashboard?.stations()||[])]);
    await Promise.all([temperatures,snow,...Array.from({length:Math.min(list.length,3)},next)]);
    if(seq===refreshSequence){
        const failed=list.filter(e=>errors.has(C.placeKey(e.place)));
        notice(!failed.length?'':!navigator.onLine?'Sans réseau · dernières prévisions enregistrées.':
            failed.some(e=>cached(e.place))?'Dernières prévisions enregistrées.':'Prévisions indisponibles.');
    }
}
function renderFocus(p,record){
    state.data=record?.data||null; state.fetchedAt=record?.fetchedAt||0;
    const e=placeEntry(p,state.selectedLocation?'location':C.placeKey(p));
    if($('temp-explain').dataset.place!==e.key){
        $('temp-explain').open=false;
        $('temp-explain').dataset.place=e.key;
    }
    const node=$('detail-card').firstElementChild||makeCard(e.key,false);
    if(!node.parentElement)$('detail-card').append(node);
    paintCard(node,e,record);$('forecast-place').textContent=p.name+' ▾';
    if(state.view==='detail')nearby?.repaint();
    if(record){
        const expanded=new Set([...$('daily-list').querySelectorAll('details[open]')].map(row=>row.dataset.time));
        renderWeather();
        for(const row of $('daily-list').querySelectorAll('details'))if(expanded.has(row.dataset.time))row.open=true;
    }
    else{
        const label=errors.has(C.placeKey(p))?'Prévisions indisponibles':'Chargement des prévisions…';
        for(const id of ['hourly','daily-list'])$(id).innerHTML='<p class="empty-text">'+escape(label)+'</p>';
        for(const id of ['details','sun-track','outlook','period-list'])$(id).replaceChildren();
        $('detail-periods').hidden=true;
    }
    if(state.view==='forecast')forecastMap.sync();
}
async function loadFocus(force=false) {
    if(state.view==='detail')updateHeight(force);
    const current=activeEntry();
    if(state.view==='detail'){vigilance?.show('detail',[current],force);webcams.placePreview?.(current,force);}
    if(!current?.place){
        nearby?.stop();
        state.data=null;$('forecast-place').textContent='Choisir un lieu';$('fm-place').hidden=true;
        $('daily-list').innerHTML='<div class="forecast-empty"><button class="place-action primary" data-follow>Ma position</button><button class="place-action" data-add>Ajouter une ville</button></div>';
        return;
    }
    selectEntry(current);
    const p=current.place,seq=++refreshSequence;
    if(state.view==='detail'){detailBulletin(current,force);nearby?.update(p,force);loadHistory(p,force);window.MeteoClimate?.show(p,fetchJSON,storage);}
    renderFocus(p,cached(p));
    const temperatures=state.view==='detail'?updateTemperatures(force):null;
    const data=await ensureWeather(p,force);
    if(seq!==refreshSequence||!equal(p,state.place))return;
    renderFocus(state.place,data);
    if(state.view==='detail'&&data?.data?.hourly){
        const series=historyCache.get(C.placeKey(p));
        if(series&&series.hour===Math.floor(Date.now()/3600000)*3600&&series.forecast!==data.data)drawHistory(series,series.hour);
    }
    await temperatures;
    if(seq!==refreshSequence||!equal(p,state.place))return;
    notice(errors.has(C.placeKey(p))?(data?'Dernières prévisions enregistrées.':'Prévisions indisponibles.'):'');
}
function todayIndex(d){const now=C.date(Date.now()/1000,d.timezone,{year:'numeric',month:'2-digit',day:'2-digit'});return d.daily.time.findIndex(t=>C.date(t,d.timezone,{year:'numeric',month:'2-digit',day:'2-digit'})===now);}
function renderWeather(){const d=state.data;if(!d)return;
 const c=cardConditions(state.place,{data:d})?.current??{},tz=d.timezone,di=todayIndex(d),a=d.daily;
 const hours=C.hours(d,Date.now()/1000+3600);
 $('hourly').innerHTML=hours.length?hours.map(h=>
  '<article class="hour-card"><span>'+C.date(h.time,tz,{hour:'2-digit'})+'</span>'+
  weather(h.code,h.isDay,h.cloud,h.precip,h.details)+'<strong>'+C.fmt(h.temperature)+'°</strong>'+
  '<span class="rain-prob">'+icon('drop')+C.fmt(h.probability)+' %</span></article>'
 ).join(''):'<p class="empty-text">Prévisions expirées. Actualisez la météo.</p>';

 const uv=di<0?null:a.uv_index_max[di],uvLabel=!C.finite(uv)?'Non disponible':uv<3?'Faible':uv<6?'Modéré':uv<8?'Élevé':uv<11?'Très élevé':'Extrême';
 const detail=(symbol,title,value,unit,sub)=>'<article class="detail-card"><div class="detail-label">'+icon(symbol)+title+'</div><div class="detail-value">'+value+'<small>'+unit+'</small></div><p>'+sub+'</p></article>';
 const next=hours.slice(0,6),wet=next.find(h=>C.wetHour(d.hourly,h.i));
 const start=Math.floor(Date.now()/3600000)*3600;
 const complete=next.length===6&&next.every((h,i)=>h.time===start+(i+1)*3600&&C.finite(h.precip)&&h.precip>=0);
 const temps=next.map(h=>h.temperature).filter(C.finite);
 const risk=Math.max(...next.map(h=>C.finite(h.probability)?h.probability:0));
 const uncertain=next.some(h=>!C.finite(h.probability)),isolated=next.some(h=>d.hourly.disputedRain?.[h.i]);
 const outlook=wet?'Créneau '+C.clock(wet.time-3600,tz)+' – '+C.clock(wet.time,tz):
  risk>=30?'Risque de précipitations · '+C.fmt(risk)+' %':isolated?'Pluie possible, peu confirmée':uncertain?'Cumul prévu · 0 mm':'Temps sec prévu';
 const trend=complete&&temps.length===6?C.fmt(Math.min(...temps))+'° à '+C.fmt(Math.max(...temps))+'°':'';
 const summary=complete?MeteoForecastModel.hourSummary(d.hourly,next.map(h=>h.i),'hours'):null;
 const mark=summary?.icon?'<img width="44" height="44" alt="" src="'+weatherImage(summary.icon+'.webp')+'">':icon(wet||risk>=30?'drop':'thermometer');
 $('outlook').innerHTML=complete?'<div>'+mark+'<span><small>Prochaines 6 h</small><strong>'+
  (summary?.label?escape(summary.label)+'<br>':'')+outlook+'</strong></span><b>'+trend+'</b></div>':'';
 const rise=a.sunrise?.[di],set=a.sunset?.[di],minutes=Math.round((set-rise)/60);
 const progress=Math.max(0,Math.min(1,(Date.now()/1000-rise)/(set-rise)));
 $('sun-track').innerHTML=C.finite(rise)&&C.finite(set)&&set>rise?
  '<article class="daylight"><div><span>Lever</span><strong>'+C.clock(rise,tz)+'</strong></div>'+
  '<div class="sun-route"><span>'+Math.floor(minutes/60)+' h '+String(minutes%60).padStart(2,'0')+' de jour</span>'+
  '<svg viewBox="0 0 160 35" aria-hidden="true"><path d="M5 30Q80 -18 155 30" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="4 4"/>'+
  (progress>0&&progress<1?'<circle cx="'+(5+150*progress)+'" cy="'+(30-96*progress*(1-progress))+'" r="6" fill="currentColor"/>':'')+
  '</svg></div><div><span>Coucher</span><strong>'+C.clock(set,tz)+'</strong></div></article>':'';
 const humidity=c.relative_humidity_2m,temperature=c.temperature_2m;
 const dew=C.finite(temperature)&&C.finite(humidity)&&humidity>0&&humidity<=100?Math.log(humidity/100)+17.62*temperature/(243.12+temperature):null;
 $('details').innerHTML=
  detail('wind','Vent',C.fmt(c.wind_speed_10m),'km/h',C.direction(c.wind_direction_10m)+' · rafales '+C.fmt(c.wind_gusts_10m)+' km/h')+
  detail('drop','Précipitations',C.fmt(di<0?null:a.precipitation_sum[di],1),'mm','Risque max. '+C.fmt(di<0?null:a.precipitation_probability_max[di])+' %')+
  detail('sun','Indice UV max.',C.fmt(uv,1),'',uvLabel)+
  detail('drop','Humidité',C.fmt(humidity),'%',dew===null?'Humidité relative':'Point de rosée '+C.fmt(243.12*dew/(17.62-dew),1)+'°')+
  detail('pressure','Pression',C.fmt(c.pressure_msl),'hPa','Au niveau de la mer')+
  (C.finite(a.wind_gusts_10m_max?.[di])?detail('wind','Rafale maximale',C.fmt(a.wind_gusts_10m_max[di]),'km/h','Prévue sur la journée'):'');
 if(state.view==='detail')renderPeriods(d);
 renderDaily(d,di);
}
const duration=$('chart-days'),chart=$('temperature-chart');
const savedDays=storage.get('chart-zoom',.5);
duration.value=String([.25,.5,1,2,3,4,5,6,7].includes(savedDays)?savedDays:.5);
const historyCache=new Map();
let historyRequest,historyPlace;
function stopHistory(){
 historyRequest?.controller.abort();historyRequest=null;
}
duration.onchange=()=>{
 storage.set('chart-zoom',Number(duration.value));
 if(historyPlace)loadHistory(historyPlace);
};
async function loadHistory(p,force=false){
 historyPlace=p;
 const key=C.placeKey(p),hour=Math.floor(Date.now()/3600000)*3600;
 const stored=historyCache.get(key),old=stored?.hour===hour?stored:null;
 if(old)drawHistory(old,hour);
 else chart.innerHTML='<p class="chart-empty">Chargement du graphique…</p>';
 if(historyRequest?.key===key&&historyRequest.hour===hour)return;
 stopHistory();
 if(!force&&old?.hour===hour)return;
 const controller=new AbortController();
 historyRequest={key,hour,controller};
 try{
  const params=new URLSearchParams({latitude:p.latitude,longitude:p.longitude,past_hours:C.chartRadius,forecast_hours:C.chartRadius+1,timeformat:'unixtime',timezone:'auto',hourly:'temperature_2m,precipitation'});
  const data=await fetchJSON('https://api.open-meteo.com/v1/forecast?'+params,controller.signal,18000);
  if(controller.signal.aborted)return;
  if(data.hourly_units?.temperature_2m!=='°C'||!Array.isArray(data.hourly?.time))throw Error();
  if(data.hourly_units.precipitation!=='mm')delete data.hourly.precipitation;
  if(!C.chartHours(data,hour).some(h=>C.finite(h.temperature)||C.finite(h.rain)))throw Error();
  const entry={hour,hourly:data.hourly,timezone:data.timezone,selection:old?.selection};
  if(historyCache.size>=12)historyCache.delete(historyCache.keys().next().value);
  historyCache.set(key,entry);drawHistory(entry,hour);
 }catch{
  if(!controller.signal.aborted&&!old)chart.innerHTML='<p class="chart-empty">Graphique indisponible.</p>';
 }finally{if(historyRequest?.controller===controller)historyRequest=null;}
}
function drawHistory(data,hour){
 const days=Number(duration.value),tz=data.timezone;
 const hours=C.chartHours(data,hour),count=days*24,last=count-1;
 const forecast=historyPlace&&cached(historyPlace)?.data;
 if(forecast?.hourly&&Math.floor(forecast.current.time/3600)*3600===hour){
  C.alignForecast(hours,forecast.hourly,hour);
  data.forecast=forecast;
 }
 const now=hours.findIndex(h=>h.time===hour),limit=hours.length-count;
 const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
 const track=data.selection||{time:hour};
 let selected=hours.findIndex(h=>h.time===track.time);
 if(selected<0)selected=now;
 let start=clamp(track.days===days?track.start:selected-Math.floor(count/2),0,limit);
 const temp=h=>C.finite(h?.temperature)?C.fmt(h.temperature,1)+'°':'—';
 const mm=v=>C.finite(v)?C.fmt(v,v>0&&v<.1?2:1)+' mm':'—';
 const full=new Intl.DateTimeFormat('fr-FR',{timeZone:tz,weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
 const tick=new Intl.DateTimeFormat('fr-FR',{timeZone:tz,hour:'2-digit',hourCycle:'h23'});
 const stamp=new Intl.DateTimeFormat('fr-FR',{timeZone:tz,day:'numeric',month:'short',hour:'2-digit'});
 const compact=new Intl.DateTimeFormat('fr-FR',{timeZone:tz,...(days>1?{day:'2-digit',month:'2-digit'}:{weekday:'short'}),hour:'2-digit'});
 const closeUp=count<=12;
 const hourLabels=hours.map(h=>tick.formatToParts(h.time*1000).find(part=>part.type==='hour').value);
 const scale=C.chartTemperatureScale(hours);
 const x=i=>39+i*290/last;
 const y=v=>207-(v-scale.low)*187/(scale.high-scale.low);
 const short=n=>n.toFixed(2);
 // Keep the entire left axis mounted while the time window moves.
 let axis='';
 for(let v=scale.low;v<=scale.high;v+=scale.step){
  axis+='<g class="'+(v===0?'freezing':'tick')+'"><text x="32" y="'+(y(v)+5)+'" text-anchor="end">'+v+'°</text>'+
   '<path d="M39 '+y(v)+'H329"/></g>';
 }
 chart.innerHTML='<div class="history-info"><span id="chart-date"></span><span id="chart-kind"></span></div>'+
  '<div class="history-read"><div>'+icon('thermometer')+'<output id="chart-value" aria-label="Température"></output></div>'+
  '<div>'+icon('drop')+'<output id="chart-rain" aria-label="Précipitations"></output></div></div>'+
  '<div class="history-plot"><svg viewBox="0 -42 340 392" aria-hidden="true"><defs>'+
  '<linearGradient id="warm-fill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="var(--heat)" stop-opacity=".26"/><stop offset="1" stop-color="var(--heat)" stop-opacity=".015"/></linearGradient>'+
  '<linearGradient id="wet-fill" x1="0" x2="0" y1="0" y2="1"><stop stop-color="var(--blue)"/><stop offset="1" stop-color="var(--blue)" stop-opacity=".6"/></linearGradient></defs>'+
  '<g id="chart-axis">'+axis+'</g><g id="chart-data"></g>'+
  '<path id="chart-guide" stroke="var(--ink)" stroke-width="1.3"/></svg>'+
  '</div><div id="rain-note"></div>'+
  '<div class="history-nav"><button id="chart-prev" aria-label="'+(closeUp?'Heure précédente':'Période précédente')+'" >'+icon('chevron')+'</button>'+
  '<button id="chart-now">Maintenant</button><button id="chart-next" aria-label="'+(closeUp?'Heure suivante':'Période suivante')+'" >'+icon('chevron')+'</button></div>'+
  '<div class="history-timeline"><input id="chart-hour" type="range" min="0" max="'+(hours.length-1)+'" step="1" aria-label="Heure sur le graphique">'+
  '<div aria-hidden="true"><span>J − 7</span><span>Aujourd’hui</span><span>J + 7</span></div></div>'+
  '<div id="chart-period"></div><div class="history-range"><button id="chart-min"></button><button id="chart-max"></button>'+
  '<div id="chart-mean"></div><div id="chart-sum"></div></div>'+
  '<small class="history-source">Estimations et prévisions · Open-Meteo</small>';
 const plot=chart.querySelector('.history-plot'),slider=$('chart-hour');
 // Construct one strip per zoom. Panning moves the strip, never the axes.
 const pitch=290/last,barWidth=Math.min(18,pitch*.77);
 const shapes=C.temperaturePaths(hours.map(h=>h.temperature),x,y);
 const stride=count===6?1:closeUp?2:days===1?4:12;
 let dots='',bars='',labels='',lines='',missing='';
 const labelAt=new Map();
 // Group by civil date in Paris. A day can span 23, 24 or 25 samples.
 const calendar=new Intl.DateTimeFormat('fr-FR',{timeZone:tz,weekday:'short',day:'2-digit',month:'short'});
 const spans=[];
 hours.forEach((h,i)=>{
  const date=calendar.format(h.time*1000),prev=spans[spans.length-1];
  if(prev?.date===date){prev.end=i+1;return;}
  const [name,num]=date.replace('.','').split(' ');
  spans.push({date,name:name[0].toUpperCase()+name.slice(1),num,start:i,end:i+1});
 });
 const bands=spans.map(({start:a,end:b},i)=>{
  const left=x(a-.5),width=(b-a)*pitch;
  return '<g fill="var(--blue)" opacity="'+(i%2?'.135':'.025')+'"><rect x="'+left+'" y="6" width="'+width+'" height="201"/><rect x="'+left+'" y="247" width="'+width+'" height="62"/></g>'+
   '<path d="M'+left+' 6V207M'+left+' 247V309" stroke="var(--blue)" stroke-opacity=".46" stroke-width="1.4"/>';
 }).join('');
 const headers=spans.map((d,i)=>'<g class="calendar-day" visibility="hidden"><rect y="-39" height="40" rx="5" fill="var(--blue)" opacity="'+(i%2?'.24':'.08')+'"/><text text-anchor="middle" y="-13"></text><text text-anchor="middle" y="-5"></text></g>').join('');
 hours.forEach((h,i)=>{
  const px=short(x(i));
  if(C.finite(h.temperature)&&!C.finite(hours[i-1]?.temperature)&&!C.finite(hours[i+1]?.temperature))
   dots+='<circle class="hour-dot" cx="'+px+'" cy="'+short(y(h.temperature))+'" r="3" fill="var(--surface)" stroke="var(--heat)" stroke-width="2"/>';
  if(h.rain>0)bars+='<rect x="'+short(x(i)-barWidth/2)+'" y="'+(-h.rain)+'" width="'+short(barWidth)+'" height="'+h.rain+'"/>';
  else if(h.rain===null)missing+='<path stroke="var(--muted)" d="M'+px+' 309v-4"/>';
  if(days>=4?hourLabels[i]==='12':Number(hourLabels[i])%stride===0){
   const label=hourLabels[i]+(days>=4?' h':'h');
   lines+='<path d="M'+px+' 20V207M'+px+' 247V309" class="guide" stroke-dasharray="3 5"/>';
   labels+='<text class="time-tick" data-slot="'+i+'" x="'+px+'" y="336" text-anchor="middle">'+label+'</text>';
  }
 });
 const rainAxis=[247,278,309].map((v,i)=>'<text id="rain-tick-'+i+'" x="32" y="'+(v+5)+'" text-anchor="end"></text><path d="M39 '+v+'H329" class="guide"/>').join('');
 $('chart-data').innerHTML='<defs><clipPath id="history-clip"><rect x="32" y="6" width="308" height="307"/></clipPath>'+
  '<clipPath id="time-clip"><rect x="22" y="316" width="340" height="34"/></clipPath></defs>'+
  '<g clip-path="url(#history-clip)"><g id="history-strip">'+
  bands+
  lines+'<path fill="url(#warm-fill)" d="'+shapes.fill+'"/>'+
  '<path id="history-line" d="'+shapes.line+'" stroke="var(--heat)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'+dots+
  '<g id="rain-bars" fill="var(--blue)" opacity=".85">'+bars+'</g>'+missing+
  '<path d="M'+x(now)+' 9V207M'+x(now)+' 247V309" stroke="var(--blue)" stroke-dasharray="4 4"/>'+
  '</g></g>'+
  headers+'<g id="clock-row" clip-path="url(#time-clip)"><g id="history-times">'+labels+'</g></g><g id="rain-scale">'+rainAxis+
  '<text class="rain-title" x="39" y="232">Précipitations · mm/h</text></g>'+
  '<text id="chart-empty" x="184" y="105" text-anchor="middle">Température indisponible</text>';
 plot.querySelectorAll('.time-tick').forEach(el=>labelAt.set(Number(el.dataset.slot),el));
 let chosen,position=start;
 const strip=$('history-strip'),times=$('history-times');
 const dayNodes=plot.querySelectorAll('.calendar-day'),edges=new Set();
 function translate(value){
  position=value;
  spans.forEach((d,i)=>{
   const node=dayNodes[i],left=Math.max(34,x(d.start-.5)-value*pitch);
   const right=Math.min(335,x(d.end-.5)-value*pitch),width=right-left;
   if(width<2){
    if(d.visible)node.setAttribute('visibility','hidden');
    d.visible=false;return;
   }
   if(!d.visible)node.setAttribute('visibility','visible');
   d.visible=true;
   const [bg,title,number]=node.children;
   node.setAttribute('transform','translate('+short((left+right)/2)+' 0)');
   bg.setAttribute('x',1-width/2);bg.setAttribute('width',width-2);
   const mode=width>=122?4:width>=68?3:width>=36?2:width>=24?1:0;
   if(mode===d.mode)return;
   d.mode=mode;
   title.setAttribute('y',mode===2?-23:-13);
   title.textContent=mode===4?d.date:mode===3?d.name+' '+d.num:mode===2?d.name:mode===1?d.num:'';
   number.textContent=mode===2?d.num:'';
  });
  const transform='translate('+short(-value*pitch)+' 0)';
  strip.setAttribute('transform',transform);times.setAttribute('transform',transform);
  {
   for(const i of edges){
    const node=labelAt.get(i);
    node.removeAttribute('dx');node.removeAttribute('visibility');
   }
   edges.clear();
   for(const boundary of [value,value+last]){
    for(let i=Math.floor(boundary-20/pitch);i<=boundary+20/pitch;i++){
     const node=labelAt.get(i);
     if(!node)continue;
     edges.add(i);
     const px=x(i)-value*pitch;
     node.setAttribute('visibility',px<38||px>330?'hidden':'visible');
     node.setAttribute('dx',Math.max(48-px,Math.min(0,322-px)));
    }
   }
  }
 }
 let min,max;
 function pick(index){
  selected=clamp(index,start,start+last);
  const h=hours[selected],px=x(selected-start),date=full.format(h.time*1000);
  data.selection={time:h.time,start,days};
  slider.value=String(selected);
  if(closeUp){
   $('chart-prev').disabled=selected===0;
   $('chart-next').disabled=selected===hours.length-1;
  }
  chosen?.classList.remove('chosen');chosen=labelAt.get(selected);chosen?.classList.add('chosen');
  $('chart-date').textContent=date;
  $('chart-kind').textContent=selected===now?'Maintenant':selected<now?'Passé':'Prévision';
  $('chart-value').textContent=temp(h);
  $('chart-rain').textContent=mm(h.rain);
  slider.setAttribute('aria-valuetext',date+' · '+temp(h)+' · '+mm(h.rain));
  $('chart-guide').setAttribute('d','M'+px+' 9V207'+($('rain-note').textContent?'':'M'+px+' 247V309'));

 }
 function paint(pos,focus){
  start=clamp(pos,0,limit);
  const rows=hours.slice(start,start+count),valid=rows.filter(h=>C.finite(h.temperature));
  min=valid.reduce((a,b)=>a&&a.temperature<b.temperature?a:b,null);
  max=valid.reduce((a,b)=>a&&a.temperature>b.temperature?a:b,null);
  const rain=rows.map(h=>h.rain).filter(C.finite),top=Math.max(1,Math.ceil(Math.max(0,...rain)));
  const dry=rain.length===count&&rain.every(v=>v===0);
  const svg=plot.querySelector('svg');
  if(!plot.classList.contains('moving')){
   svg.setAttribute('viewBox',dry?'0 -42 340 290':'0 -42 340 392');
   $('rain-scale').setAttribute('visibility',dry?'hidden':'visible');
   $('history-clip').firstElementChild.setAttribute('height',dry?204:307);
   $('clock-row').setAttribute('transform','translate(0 '+(dry?-104:0)+')');
   $('rain-note').textContent=dry?'Cumul sur la période · 0 mm':'';
  }
  translate(start);
  $('chart-empty').setAttribute('visibility',valid.length?'hidden':'visible');
  $('rain-bars').setAttribute('transform','translate(0 309) scale(1 '+(62/top)+')');
  [top,top/2,0].forEach((v,i)=>$('rain-tick-'+i).textContent=C.fmt(v,1));
  $('chart-period').textContent=stamp.format(rows[0].time*1000)+' – '+stamp.format(rows[last].time*1000);
  const stat=(label,value,extra)=>'<span>'+label+'</span><b>'+value+'</b><small>'+extra+'</small>';
  $('chart-min').innerHTML=stat('Min.',temp(min),min?compact.format(min.time*1000):'');
  $('chart-max').innerHTML=stat('Max.',temp(max),max?compact.format(max.time*1000):'');
  const mean=valid.length===count?valid.reduce((a,h)=>a+h.temperature,0)/count:null;
  $('chart-mean').innerHTML=stat('Moy.',temp({temperature:mean}),'');
  $('chart-sum').innerHTML=stat('Cumul',rain.length===count?mm(rain.reduce((a,b)=>a+b,0)):'—','');
  $('chart-prev').disabled=closeUp?selected===0:start===0;
  $('chart-next').disabled=closeUp?selected===hours.length-1:start===limit;
  $('chart-min').disabled=$('chart-max').disabled=!valid.length;
  pick(focus);
 }
 let drag,frame=0;
 const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 function stopMotion(){
  cancelAnimationFrame(frame);frame=0;drag=null;
  plot.classList.remove('moving');
 }
 function slide(value,slot){
  const rounded=Math.round(value);
  if(rounded!==start)paint(rounded,slot+rounded);
  translate(value);
 }
 function drawDrag(){
  frame=0;
  if(!drag||!plot.isConnected)return;
  slide(clamp(drag.start-(drag.x-drag.anchor)*drag.scale,0,limit),drag.slot);
 }
 function settle(target,slot){
  const begin=performance.now(),from=position;
  const ms=Math.min(430,130+Math.abs(target-from)*pitch*1.5);
  function animate(t){
   if(!plot.isConnected)return;
   const f=reduced?1:clamp((t-begin)/ms,0,1);
   if(f<1){slide(from+(target-from)*(1-(1-f)**3),slot);frame=requestAnimationFrame(animate);}
   else{stopMotion();paint(target,target+slot);}
  }
  frame=requestAnimationFrame(animate);
 }
 function jump(pos,focus){
  stopMotion();paint(pos,focus);
 }
 function move(step){
  const delta=closeUp?Math.sign(step):step;
  const next=clamp(start+delta,0,limit);
  jump(next,selected+(closeUp?delta:next-start));
 }
 $('chart-prev').onclick=()=>move(-count);
 $('chart-next').onclick=()=>move(count);
 $('chart-now').onclick=()=>jump(now-Math.floor(count/2),now);
 $('chart-min').onclick=()=>jump(start,hours.indexOf(min));
 $('chart-max').onclick=()=>jump(start,hours.indexOf(max));
 slider.oninput=()=>{
  const i=Number(slider.value);
  jump(i-Math.floor(count/2),i);
 };
 plot.onpointerdown=e=>{
  if(!e.isPrimary)return;
  stopMotion();
  const rect=plot.getBoundingClientRect(),scale=340*last/(290*rect.width);
  const slot=clamp(Math.round((e.clientX-rect.left-39*rect.width/340)*scale),0,last);
  drag={start:position,anchor:e.clientX,x:e.clientX,scale,slot,t:e.timeStamp,speed:0,moved:false};
  plot.setPointerCapture(e.pointerId);
 };
 plot.onpointermove=e=>{
  if(!drag||!plot.hasPointerCapture(e.pointerId))return;
  const dt=e.timeStamp-drag.t;
  if(dt>0)drag.speed=dt>90?0:.45*drag.speed+.55*(e.clientX-drag.x)/dt;
  drag.x=e.clientX;drag.t=e.timeStamp;
  if(!drag.moved&&Math.abs(drag.x-drag.anchor)<3)return;
  drag.moved=true;plot.classList.add('moving');
  if(!frame)frame=requestAnimationFrame(drawDrag);
 };
 plot.onpointerup=e=>{
  if(!drag||!e.isPrimary)return;
  cancelAnimationFrame(frame);
  const {slot,t,speed,moved,scale}=drag;
  if(!moved){jump(start,start+slot);return;}
  drag.x=e.clientX;drawDrag();drag=null;
  const coast=reduced||e.timeStamp-t>65||Math.abs(speed)<.25?0:clamp(-speed*scale*95,-count*.7,count*.7);
  settle(clamp(Math.round(position+coast),0,limit),slot);
 };
 plot.onpointercancel=()=>jump(start,selected);
 paint(start,selected);
}
// Keep the rolling six-hour outlook and civil time windows distinct.
const F=MeteoForecastModel;
function regional(p){
    return p&&p.latitude>=45.1&&p.latitude<=47&&p.longitude>=5&&p.longitude<=7.73;
}
function periodBody(slot,value,title){
    const symbol=value.icon?'<img alt="" width="42" height="42" src="'+weatherImage(value.icon+'.webp')+'">':'';
    const range=[value.low,value.high].every(C.finite)?'<b class="slot-temps"><span class="fm-low">'+C.fmt(value.low)+'°</span> <span class="fm-high">'+C.fmt(value.high)+'°</span></b>':'';
    return '<span class="slot-heading">'+escape(title)+'<small>'+escape(slot.span||slot.dateLabel)+'</small></span>'+
        symbol+'<span class="slot-sky">'+escape(value.label||'Ciel indisponible')+'</span>'+range;
}
function renderPeriods(d){
    const region=regional(activeEntry()?.place),now=new Date(),values=region&&F.card(d,now)?.values;
    const rows=values?F.periods(now).filter(p=>p.span&&values[p.key]):[];
    $('detail-periods').hidden=!rows.length;
    const list=$('period-list'),key=C.placeKey(activeEntry().place);
    const left=list.dataset.place===key?list.scrollLeft:0;
    list.dataset.place=key;
    list.innerHTML=rows.map(p=>'<button type="button" class="period-card" data-period="'+p.key+'">'+
        periodBody(p,values[p.key],p.label)+'</button>').join('');
    list.scrollLeft=left;
}
$('period-map').onclick=()=>$('period-list').firstElementChild?.click();
$('period-list').onclick=e=>{
    const button=e.target.closest('button[data-period]');
    if(!button)return;
    forecastMap.select(button.dataset.period);
    switchView('forecast');
};
function cardRecords(){
    const records=new Map(),now=new Date();
    for(const {place} of entries()){
        if(!regional(place))continue;
        const row=cached(place);
        if(!forecasts.fresh(row))continue;
        // The local catalogue and forecast markers use four decimals.
        // Never substitute a different point just because its name matches.
        const key=Number(place.latitude.toFixed(4))+','+Number(place.longitude.toFixed(4));
        records.set(key,{...F.card(row.data,now),time:row.fetchedAt});
    }
    return records;
}
function mapPeriod(slot){
    const area=$('fm-place'),entry=activeEntry(),p=entry?.place;
    const row=!slot.trend&&regional(p)&&cached(p);
    const value=row&&F.card(row.data)?.values?.[slot.key];
    area.hidden=!value;
    if(!value){area.replaceChildren();return;}
    const name=entry.key==='location'?'Ma position':p.name;
    const label=name+' · '+slot.label;
    area.innerHTML=periodBody(slot,value,label)+(!forecasts.fresh(row)?'<small class="saved-slot">Prévision enregistrée</small>':'');
}
function renderDaily(d,di){const a=d.daily,tz=d.timezone,sc=C.scale([...a.temperature_2m_min,...a.temperature_2m_max]);$('daily-list').innerHTML=a.time.map((t,i)=>{if(di<0||i<di)return '';const lo=a.temperature_2m_min[i],hi=a.temperature_2m_max[i];
 let co=regional(activeEntry()?.place)&&F.card(d)?.values?.[F.civil(t).slice(0,10)+'/day'];
 let symbol;
 if(co?.icon)symbol='<img class="weather-icon" width="384" height="384" alt="'+escape(co.label)+'" src="'+weatherImage(co.icon+'.webp')+'">';
 else{
  const {code,total,precip,details}=F.daySky(a,i,C.dailyClouds(d,i));
  co=C.condition(code,true,total,precip,details);
  symbol=weather(code,true,total,precip,details);
 }
 const left=sc&&C.finite(lo)?Math.max(0,100*sc.ratio(lo)):0,range=sc&&C.finite(lo)&&C.finite(hi)?Math.max(3,100*(hi-lo)/(sc.high-sc.low)):0;
 return '<details class="daily-row" data-time="'+t+'"><summary aria-label="'+escape(C.date(t,tz,{weekday:'long',day:'numeric',month:'long'})+', '+co.label+', '+C.fmt(lo)+' à '+C.fmt(hi)+' degrés')+'"><span class="daily-date"><b>'+(i===di?'Aujourd’hui':i===di+1&&di>=0?'Demain':C.date(t,tz,{weekday:'long'}))+'</b><small>'+C.date(t,tz,{day:'numeric',month:'short'})+'</small></span>'+symbol+'<span class="rain-prob">'+C.fmt(a.precipitation_probability_max[i])+' %</span><span class="daily-range"><span>'+C.fmt(lo)+'°</span><span class="range-track"><span class="range-fill" style="left:'+left+'%;width:'+range+'%"></span></span><span>'+C.fmt(hi)+'°</span></span></summary><div class="daily-extra"><strong>'+co.label+'</strong><div class="daily-extra-grid"><span>Pluie / neige : '+C.fmt(a.precipitation_sum[i],1)+' mm</span><span>UV maximum : '+C.fmt(a.uv_index_max[i],1)+'</span><span>Vent max. : '+C.fmt(a.wind_speed_10m_max[i])+' km/h</span><span>Rafales : '+C.fmt(a.wind_gusts_10m_max[i])+' km/h</span><span>Lever : '+C.clock(a.sunrise[i],tz)+'</span><span>Coucher : '+C.clock(a.sunset[i],tz)+'</span></div></div></details>';}).join('')||'<p class="empty-text">Actualisez les prévisions.</p>';}
// Tabs are siblings. Preserve the drill-down that launched a secondary view.
let returnPoint=null;
function goBack(){
    if(state.view==='snow'&&winter.back())return true;
    if(state.view==='now')return dashboard?.back()||false;
    const point=returnPoint;
    returnPoint=null;
    if(point&&point.view!==state.view){
        if(point.view==='detail'){
            const chosen=entries().find(item=>item.key===point.key);
            if(!chosen?.place){switchView('now');return true;}
            selectEntry(chosen);radar.placeChanged();
        }
        switchView(point.view,null,{restore:point});
        if(point.view==='detail'){
            $('hourly').scrollLeft=point.left;
            window.scrollTo(0,point.y);
        }
        return true;
    }
    switchView('now');return true;
}
function switchView(view,stationId,options={}){
    if(view!==state.view)stopHistory();
    if(view!=='detail'){window.MeteoClimate?.stop();}
    if(!['now','detail','map','radar','forecast','snow','webcams'].includes(view))return;
    const before=state.view;
    if(options.restore||view==='now'||view==='detail'||view===returnPoint?.view)returnPoint=null;
    else if(before==='detail'&&view!==before){
        returnPoint={view:before,key:activeEntry()?.key,y:window.scrollY,left:$('hourly').scrollLeft};
    }else if(before==='snow'&&view!==before){
        const snapshot=winter.snapshot();
        if(snapshot?.id)returnPoint={view:'snow',snapshot};
    }
    if(before==='snow'&&view!=='snow')winter.leave();
    if(before==='webcams'&&view!=='webcams')webcams.leave();
    if(before==='forecast'&&view!=='forecast')forecastMap.leave();
    if(before==='map'&&view!=='map')observations.leave();
    if(before==='detail'&&view!=='detail'){winter.stopHome();webcams.leave();}
    if(before==='now'&&view!=='now'){state.homeScroll=window.scrollY;dashboard?.suspend(true);winter.stopHome();}
    if(before!==view)vigilance?.stop();
    state.view=view;++refreshSequence;notice('');finishManualRefresh();
    if(view!=='now')arrangeWeather();
    if(view!=='now'&&view!=='detail')cancelHeight();
    document.body.classList.toggle('radar-active',view==='radar');
    document.querySelectorAll('.view').forEach(v=>v.hidden=v.id!=='view-'+view);
    const tab=view==='detail'?'now':view;
    document.querySelectorAll('.bottom-nav button').forEach(b=>{
        const active=b.dataset.view===tab;b.classList.toggle('active',active);
        if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
    });
    if(view==='radar')radar.enter(options.radarPlace);else radar.leave();
    if(view==='map')observations.enter();
    if(view==='forecast')forecastMap.enter(false,before!=='forecast');
    if(view==='now'){renderPlaces();loadHome();}else if(view==='detail'||view==='forecast')loadFocus();
    window.scrollTo(0,view==='now'&&before!=='now'?state.homeScroll:0);
    if(view==='snow'){
        updateTemperatures();
        if(options.restore?.snapshot)winter.restore(options.restore.snapshot);
        else winter.enter(stationId);
        if(stationId&&returnPoint?.view==='detail')$('snow-back-label').textContent='Fiche';
    }
    if(view==='webcams')webcams.enter(options.station);
}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{
    const fromDetail=state.view==='detail'&&b.closest('#view-detail')&&b.dataset.view==='forecast';
    switchView(b.dataset.view);
    if(fromDetail)$('forecast-local').scrollIntoView({block:'start'});
});
$('back-places').onclick=()=>switchView('now');
$('forecast-place').onclick=()=>openSearch();
function suggestedPlaces(){
    return [...state.favorites,...PRESETS].filter((p,i,a)=>a.findIndex(q=>equal(p,q))===i);
}
let choiceCallback=null;
function openSearch(callback){
    choiceCallback=typeof callback==='function'?callback:null;
    $('search-input').value='';state.searchSeq++;showResults(suggestedPlaces());openDialog('search-dialog');
}
document.addEventListener('click',e=>{
    if(e.target.closest('#add-dialog [data-stations],#add-dialog [data-add],#add-dialog [data-follow]'))closeDialog($('add-dialog'));
    if(e.target.closest('[data-stations]'))switchView('snow');
    if(e.target.closest('[data-add]'))openSearch();
    if(e.target.closest('[data-follow]'))startFollowing();
});
function atPlaceLimit(){
    return entries().filter(e=>e.key==='location'||!e.station).length>=12;
}
function localResorts(text){
    const query=C.normalizeSearch(text);
    return query.length<2?[]:SnowStations.stations.map(resorts.placeFor)
        .filter(p=>p&&C.normalizeSearch(p.name).startsWith(query));
}
function showResults(list){
    list=list.concat(localResorts($('search-input').value));
    const seen=new Set();
    list=list.map(p=>{
        const s=resorts.stationFor(p);
        if(!s)return p;
        return paired(s.id)||(resorts.isCommune(s)?resorts.placeFor(s):p);
    }).filter(p=>{
        const key=resorts.stationFor(p)?.id||C.placeKey(p);
        if(seen.has(key))return false;
        seen.add(key);return true;
    });
    $('search-results').innerHTML=list.length?list.map((p,i)=>{
        const sub=[p.admin2,p.admin1,p.country].filter(Boolean).join(' · ');
        return '<button class="search-result" data-result="'+i+'"><span><b>'+escape(p.name)+'</b><small>'+
            (resorts.stationFor(p)?'Station de ski · ':'')+escape(sub)+'</small></span>'+icon('chevron')+'</button>';
    }).join(''):'<p class="empty-text">Aucun lieu trouvé.</p>';
    $('search-results').querySelectorAll('button').forEach(b=>b.onclick=()=>{
        const p=list[+b.dataset.result];
        if(!state.favorites.some(f=>equal(f,p))){
            if(atPlaceLimit()&&!resorts.stationFor(p)){toast('Limite de 12 favoris atteinte.');return;}
            state.favorites.push(p);savePlaces();
        }
        const picked=choiceCallback;choiceCallback=null;
        if(picked){closeDialog($('search-dialog'));picked(placeEntry(p));return;}
        dashboard?.restorePlace(C.placeKey(p));
        selectEntry(placeEntry(p));
        closeDialog($('search-dialog'));radar.placeChanged();switchView(state.view==='forecast'?'forecast':'now');
        if(state.view==='now')(homeNodes.get(C.placeKey(p))||homeNodes.get('location'))?.scrollIntoView({block:'nearest'});
    });
}
$('search-input').addEventListener('input',()=>{clearTimeout(state.searchTimer);state.searchController?.abort();const seq=++state.searchSeq,q=$('search-input').value.trim();if(q.length<2){showResults(suggestedPlaces());return;}$('search-results').innerHTML='<p class="empty-text">Recherche…</p>';state.searchTimer=setTimeout(async()=>{state.searchController=new AbortController();try{const d=await fetchJSON('https://geocoding-api.open-meteo.com/v1/search?'+new URLSearchParams({name:q,count:'15',language:'fr',format:'json',countryCode:'FR'}),state.searchController.signal,12000);if(seq!==state.searchSeq)return;const list=(d.results||[]).filter(C.validPlace).sort((a,b)=>Number(b.admin2==='Haute-Savoie')-Number(a.admin2==='Haute-Savoie'));showResults(window.PlacePhoto?.search(q,list)||list);}catch(e){
    if(seq!==state.searchSeq)return;
    const local=window.PlacePhoto?.search(q);
    if(local?.length||localResorts(q).length){showResults(local||[]);return;}
    $('search-results').innerHTML='<p class="empty-text">Recherche indisponible. Vérifiez la connexion ou choisissez une commune déjà enregistrée.</p>'; }},350);});
const locationWatch=MeteoLocation.create({fetchJSON,onPosition(p){
    if(!state.following)return;
    const moved=!equal(p,state.position),renamed=p.name!==state.position?.name;
    const samePoint=groundKey(p)===groundKey(state.position);
    const reclassified=p.code!==state.position?.code||p.country_code!==state.position?.country_code||p.codeDepartement!==state.position?.codeDepartement;
    state.position=p;state.geoMessage='';state.geoDenied=false;storage.set('last-position',p);
    if(samePoint&&!renamed&&!reclassified){paintHomeEntry(placeEntry(p,'location'));return;}
    if(state.selectedLocation){selectEntry({key:'location',place:p});if(moved)radar.placeChanged();}
    renderPlaces();
    if(state.view==='now')loadHome();
    else if(state.selectedLocation&&['detail','forecast'].includes(state.view))loadFocus();
},onError(message,denied){
    state.geoMessage=message;state.geoDenied=denied;
    if(denied&&!state.position){state.following=false;state.selectedLocation=false;storage.set('follow-position',false);}
    renderPlaces();if(denied||!state.position)toast(message);
}});
function startFollowing(){
    if(!state.following&&atPlaceLimit()){toast('Limite de 12 favoris atteinte.');return;}
    if($('search-dialog').open)closeDialog($('search-dialog'));
    if(!state.following)storeOrder(['location',...homeEntries().map(x=>x.key)]);
    dashboard?.restorePlace('location');
    state.following=true;state.geoDenied=false;state.geoMessage='';storage.set('follow-position',true);
    selectEntry({key:'location',place:state.position});
    renderPlaces();switchView('now');window.scrollTo(0,0);locationWatch.start(true);
}
function currentSkies(){
    const skies=new Map();
    for(const {place} of entries()){
        if(!regional(place))continue;
        const row=cached(place);
        // The map checks freshness independently and re-fetches at the
        // quarter hour. Until then keep the same model comparison as the
        // card, including a previous quarter on a slow connection.
        const live=forecasts.latest?forecasts.latest(place,row):row?.data;
        if(!live?.current)continue;
        const z=C.forecastAltitude(place);
        if(C.finite(z)&&C.finite(live.elevation)&&Math.abs(live.elevation-z)>2)continue;
        skies.set(place.latitude+','+place.longitude,C.skyNow(live));
    }
    return skies;
}
const observations=MeteoObservations.create({liveStations,$,icon,escape,fetchJSON,storage,service:MeteoService,currentSkies,rememberMap:forecasts.rememberMap,skyAt});
const forecastMap=MeteoForecastMap.create({$,C,fetchJSON,storage,cardRecords,onPeriod:mapPeriod,onMode:()=>notice(focusMessage)});
const webcams=MeteoWebcams.create({$,icon,escape,openDialog,catalog:MeteoWebcamCatalog,normalize:C.normalizeSearch,backToStation:goBack});
const vigilance=window.MeteoVigilance?.create({$,escape,icon,fetchJSON,service:MeteoService,storage});
const winter=MeteoSnow.create({vigilance,liveStations,skyAt,$,C,storage,icon,weather,weatherImage,escape,fetchJSON,catalog:SnowStations,service:MeteoService,observations,isPinned,pinStation,goHome:()=>{
    if(returnPoint?.view==='detail'&&entries().some(e=>e.key===returnPoint.key)){
        const point=returnPoint;switchView('detail');$('hourly').scrollLeft=point.left;window.scrollTo(0,point.y);
    }else switchView('now');
},webcams,openWebcams:station=>switchView('webcams',null,{station})});
const radar=MeteoRadar.create({liveStations,$,C,storage,icon,escape,fetchJSON,place:()=>activeEntry()?.place||null});
const homeRadar=window.MeteoHomeRadar?.create({$,icon,storage,radar,open(place){
    switchView('radar',null,{radarPlace:place});
}});
function updateTileAlerts(primary,shown,force=false){
    nearby?.updateMany(MeteoHome.radarEntries(shown,primary,dashboard?.hasAlert()),force);
}
const nearby=window.NearRain?.create({classify(p,now,eta){
    const data=p.base?winter.baseWeather(p.base):forecasts.latest?forecasts.latest(p):cached(p)?.data;
    if(!data?.current)return null;
    const elevation=p.base?p.elevation:cardHeight(p)?.z??data.elevation;
    const local=liveStations.temperature({...p,elevation},data.current);
    return window.NearRain.phase(data,local.temperature,now,eta,window.RadarPhase?.wetBulb);
},showPlace(key,info,status,place){
    home.showAlert(homeNodes.get(key),info,place,target=>switchView('radar',null,{radarPlace:target}));
},show(info,status){
    if(state.view==='now'){
        if(dashboard?.hasAlert())dashboard.alert(info,status);
        return;
    }
    const el=$('near-alert');
    el.hidden=!info;
    if(!info){el.textContent='';return;}
    el.classList.toggle('ice',info.kind==='ice');
    const html=icon(['snow','ice','mix'].includes(info.kind)?'snowflake':'radar')+'<span><b>'+escape(info.title)+'</b><small>'+escape(info.detail)+'</small></span><strong>Radar</strong>'+icon('chevron');
    if(el.innerHTML!==html)el.innerHTML=html;
}});
if(nearby)$('near-alert').onclick=()=>{
    const place=activeEntry()?.place;
    if(place)switchView('radar',null,{radarPlace:place});
};
const stationsPanel=MeteoStationsPanel.create({$,C,escape,icon,liveStations,openDialog,locate(station,metric){
    if(state.view!=='map')switchView('map');
    if(!observations.focusStation(station,metric))toast('Ce relevé n’est plus disponible sur la carte.');
}});
$('map-stations').onclick=()=>stationsPanel.open(null,observations.inWind());
$('temp-near').onclick=()=>stationsPanel.open(activeEntry()?.place);
$('stations-dialog').addEventListener('close',()=>{
    if(paused)return;
    if(state.view==='detail')updateTemperatures();
    if(state.view==='map')observations.refresh(false);
});
let paused=true,timer,manual;
function updateHomeRadar(first,force){
    homeRadar?.editing?.(document.body.classList.contains('board-editing'));
    if(dashboard?.custom()&&!dashboard.hasRadar()){homeRadar?.stop();return;}
    const center=(first?.place||first?.station||!dashboard?.custom())?first:{place:{name:'Haute-Savoie',latitude:46.02,longitude:6.38}};
    if(first||dashboard?.custom())homeRadar?.update(center,force);
    else homeRadar?.stop();
}
const dashboard=window.MeteoDashboard?.create({
    sensorsChanged:()=>homeWarnings(),
    $,C,icon,escape,storage,toast,webcams,observations,liveStations,winter,fetchJSON,
    openDialog,closeDialog,switchView,openSearch,startFollowing,openEntry,allEntries,homeEntries,
    pinStation,isPinned,stationsById,resorts,weather,weatherImage,regional,todayIndex,cached,errors,F,
    current:()=>state.view==='now'&&!paused,primary:()=>homeEntries()[0]?.place,
    full:()=>state.fullCards,redraw(load=false){renderPlaces();if(load&&state.view==='now')loadHome();},
    openForecast(entry){selectEntry(entry);radar.placeChanged();switchView('forecast');$('forecast-local').scrollIntoView({block:'start'});}
});
function finishManualRefresh(){
    manual=null;$('refresh').classList.remove('busy');$('refresh').removeAttribute('aria-busy');
}
function refresh(force=false){
    if(paused||document.hidden)return;
    if(force)currentSky?.retry();
    notice('');
    switch(state.view){
        case 'radar':return force?radar.refresh():radar.resume();
        case 'map':return observations.refresh(force);
        case 'snow':return Promise.all([updateTemperatures(force),winter.refresh(force)]);
        case 'webcams':return webcams.refresh(force);
        case 'now':return loadHome(force);
        case 'forecast':return Promise.all([forecastMap.enter(force),loadFocus(force)]);
        case 'detail':return loadFocus(force);
    }
}
$('refresh').onclick=async()=>{
    if(manual||paused)return;
    const token=manual={};
    $('refresh').classList.add('busy');$('refresh').setAttribute('aria-busy','true');
    try{
        if(state.following&&!state.geoDenied)locationWatch.start();
        await refresh(true);
    }finally{if(manual===token)finishManualRefresh();}
};
// Only the visible screen needs work. Maps and radars have their own clocks.
function tick(){
    if(paused||document.hidden||manual)return;
    stationsPanel.refresh();
    if(state.view==='now')loadHome();
    else if(state.view==='snow')refresh();
    else if(state.view==='webcams')webcams.refresh(false);
    else if(['detail','forecast'].includes(state.view)){
        const place=activeEntry()?.place;
        if(state.view==='detail'){vigilance?.show('detail',[activeEntry()]);nearby?.update(place);webcams.refresh(false);}
        if(place&&(!forecasts.fresh(cached(place))||errors.has(C.placeKey(place))))loadFocus();
        else if(state.view==='detail'){updateTemperatures();detailBulletin(activeEntry(),false);}
    }
}
function pause(){
    window.MeteoAudience?.pause();
    const owner=$('owner-dialog');
    if(owner?.open)owner.close();
    if(paused)return;
    vigilance?.stop();
    paused=true;dashboard?.suspend();homeRadar?.stop();nearby?.stop();stopHistory();clearInterval(timer);++refreshSequence;finishManualRefresh();
    cancelHeight();
    currentSky?.suspend();liveStations.suspend();forecasts.suspend();locationWatch.pause();radar.suspend();observations.suspend();
    winter.suspend();webcams.suspend();forecastMap.leave();
}
function resume(){
    window.MeteoLearning?.refresh();
    if(document.hidden||!paused)return;
    paused=false;timer=setInterval(tick,60000);window.MeteoAudience?.resume();
    stationsPanel.refresh();locationWatch.resume();if(state.following&&!state.geoDenied)locationWatch.start();
    refresh();
}
window.meteoApp={back(){
    const d=document.querySelector('#owner-dialog[open]')||document.querySelector('dialog[open]');if(d){closeDialog(d);return true;}
    return goBack();
},pause,resume,setUpdateAvailable};
document.addEventListener('visibilitychange',()=>document.hidden?pause():resume());
window.addEventListener('offline',()=>{homeRadar?.offline();nearby?.stop();if(state.view!=='map'&&homeEntries().length)notice('Sans réseau · dernières prévisions enregistrées.');});
window.addEventListener('online',()=>refresh(true));
renderPlaces();resume();
})();
