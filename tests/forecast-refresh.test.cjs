const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const base=__dirname+'/../app/src/main/assets/web/';
const C=require(base+'core.js'),F=require(base+'forecast-model.js');
const run=()=>new Promise(resolve=>setImmediate(resolve));

// One town, a controllable Paris clock and a network that can resolve even after abort.
async function fixture(start='2026-12-20T08:00:00Z',extra=[],terrain,options={}) {
    let now=Date.parse(start),layout,tick,popup;
    class Clock extends Date { constructor(){super(now);} static now(){return now;} }
    const noop=()=>{},element=()=>({dataset:{},style:{},classList:{toggle:noop},setAttribute:noop,
        append:noop,replaceChildren(...nodes){this.children=nodes;},querySelector:()=>null,getContext:()=>({measureText:()=>({width:15})})});
    const nodes={},$=id=>nodes[id]??=element(),marker=element(),stored=new Map(),calls=[];
    const panes={},listeners={};
    const map={on:(name,fn)=>listeners[name]=fn,attributionControl:{setPrefix:noop},createPane:id=>panes[id]=element(),invalidateSize:noop,fitBounds:noop,
        getBoundsZoom:()=>8,getZoom:()=>8,getBounds:()=>({contains:()=>true}),getSize:()=>({x:400,y:400}),
        latLngToContainerPoint:()=>({x:200,y:200}),getContainer:()=>({getBoundingClientRect:()=>({}),querySelectorAll:()=>[]}),
        closePopup(){if(popup)listeners.popupclose({popup});popup=null;}};
    const layer=()=>({addTo(){return this;},setOpacity:noop,setStyle:noop,clearLayers:noop,getElement:()=>marker,bindPopup:noop,on:noop});
    const context={Date:Clock,navigator:{onLine:true},AbortController,document:{createElement:element,createDocumentFragment:element},
        setTimeout:f=>layout=f,clearTimeout:noop,setInterval:f=>tick=f,clearInterval:noop,requestAnimationFrame:noop,cancelAnimationFrame:noop,
        L:{map:()=>map,latLngBounds:()=>({pad:noop}),control:{zoom:layer},imageOverlay:layer,geoJSON:layer,layerGroup:layer,marker:layer,divIcon:noop,
            popup:()=>({setLatLng(){return this;},setContent(node){this.node=node;return this;},openOn(map){map.closePopup();popup=this;return this;},update:noop})},
        MeteoTerrain:terrain,MeteoForecastModel:{...F,localNow:()=>F.localNow(new Clock())},ForecastTemperature:{prepare:()=>({}),withTerrain:plan=>plan},
        ForecastClouds:{compare:()=>new Map(),check:noop,...options.clouds},ObservationField:{metrics:{temp:{colors:[]}}},
        fetch:async()=>({ok:true,arrayBuffer:noop})};
    vm.runInNewContext(fs.readFileSync(base+'map-places.js','utf8'),context);
    context.MeteoMapPlaces.basemap=noop;
    vm.runInNewContext(fs.readFileSync(base+'forecast-map.js','utf8'),context);
    function fetchJSON(url,signal) {
        if(url.endsWith('thermal-points.json'))return extra;
        if(url.startsWith('assets/'))return url.endsWith('towns.json')?[{name:'Reignier',lat:46,lon:6}]:[];
        return new Promise(resolve=>calls.push({url:new URL(url),signal,resolve}));
    }
    const view=context.MeteoForecastMap.create({$,C,fetchJSON,cardRecords:options.cardRecords,storage:{get:(k,d)=>stored.get(k)??d,set:(k,v)=>stored.set(k,v)}});
    const enter=async(force=false)=>{await view.enter(force);await layout?.();layout=null;};
    await enter();
    return {view,enter,marker,calls,stored,$,panes,listeners,popup:()=>popup,network:context.navigator,advance:minutes=>{now+=minutes*60000;tick();}};
}
function report(temp,date='2026-12-20',hour='09') {
    return {hourly:{time:[date+'T'+hour+':00'],temperature_2m:[temp],weather_code:[3]},
        daily:{time:[date],temperature_2m_min:[temp],temperature_2m_max:[temp]}};
}

test('la reprise et le bouton Actualiser écartent les requêtes annulées, même sans attendre leur réponse',async()=>{
    const {view,enter,calls,marker,advance}=await fixture();
    view.leave();await enter();
    assert.equal(calls[0].signal.aborted,true);
    await enter(true);
    assert.equal(calls[1].signal.aborted,true);
    calls[2].resolve(report(6));await run();
    calls[1].resolve(report(12));calls[0].resolve(report(14));await run();
    assert.match(marker.title,/Minimale 6°/);
    await enter();advance(59);assert.equal(calls.length,3);
    advance(1);assert.equal(calls.length,4);
});

test('à minuit à Paris, seules les données de la nouvelle journée peuvent être enregistrées',async()=>{
    const {advance,calls,stored,marker}=await fixture('2026-12-20T22:59:00Z');
    advance(1);
    assert.equal(calls[0].signal.aborted,true);
    calls[0].resolve(report(8,'2026-12-20','23'));
    calls[1].resolve(report(7,'2026-12-20','23'));await run();
    assert.equal(stored.has('forecast-map-v1'),false);
    advance(1);assert.equal(calls.length,2);
    advance(1);calls[2].resolve(report(2,'2026-12-21','00'));await run();
    assert.match(marker.title,/Minimale 2°/);
    assert.equal(stored.get('forecast-map-v1')[0][1].date,'2026-12-21');
});

test('un échec manuel conserve les prévisions signalées en cache, sans prolonger leur validité',async()=>{
    const {calls,enter,advance,marker,network,$}=await fixture();
    calls[0].resolve(report(5));await run();
    await enter(true);
    calls[1].resolve(report(8,'2026-12-20','17'));await run();
    assert.match(marker.title,/Minimale 5°/);
    assert.match($('fm-status').textContent,/enregistrées/);
    advance(2);assert.equal(calls.length,3);
    calls[2].resolve(report(9));await run();
    assert.match(marker.title,/Minimale 9°/);
    network.onLine=false;advance(24*60);
    assert.equal(calls.length,3);
    assert.match(marker.title,/indisponible/);
});

test('le chargement continue après les villes si le fond thermique est encore en cours de calcul',async()=>{
    const {calls,marker,$}=await fixture(undefined,require(base+'assets/forecast/thermal-points.json'));
    // The test town lacks a surveyed height. The thermal points all have
    // one and are grouped separately so none loses its elevation.
    assert.equal(calls[0].url.searchParams.get('latitude'),'46');
    assert.equal(calls[0].url.searchParams.has('elevation'),false);
    calls[0].resolve(report(4));await run();
    assert.match(marker.title,/Minimale 4°/);
    assert.match($('fm-status').textContent,/Chargement/);
    assert.equal(calls.length,3);
    for(const [i,n] of [[1,12],[2,5]]){
        assert.equal(calls[i].url.searchParams.get('elevation').split(',').length,n);
        calls[i].resolve(Array.from({length:n},()=>report(8)));await run();
    }
    assert.equal($('fm-status').hidden,true);
});

test('le passage aux tendances EC46 isole les réponses et le cache de la prévision locale',async()=>{
    const {calls,$,stored,marker}=await fixture();
    $('fm-trend').onclick();
    $('fm-periods').onclick({target:{closest:()=>({dataset:{key:'2027-01-08/day'}})}});
    assert.equal(calls[0].signal.aborted,true);
    const start=calls[1].url.searchParams.get('start_date'),end=calls[1].url.searchParams.get('end_date');
    assert.equal(start,'2027-01-03');assert.equal(end,'2027-01-08');
    const daily={time:[start,end]};
    for(let i=1;i<=26;i++){
        const suffix='_member'+String(i).padStart(2,'0');
        daily['temperature_2m_min'+suffix]=[0,-2];daily['temperature_2m_max'+suffix]=[1,3];
    }
    calls[1].resolve({daily});calls[0].resolve(report(10));await run();
    assert.match(marker.title,/Minimale -2°/);
    assert.equal(stored.has('forecast-ec46-v1'),true);
    assert.equal(stored.has('forecast-map-v1'),false);
});

test('les hauteurs des prévisions restent liées aux localités même si les réponses sont inversées',async()=>{
    const {calls,stored,marker}=await fixture(undefined,[{lat:46.1,lon:6.1}]);
    calls[0].resolve([{...report(4),location_id:1,elevation:1200},{...report(8),location_id:0,elevation:453}]);
    await run();
    const cache=new Map(stored.get('forecast-map-v1'));
    assert.equal(cache.get('46,6').elevation,453);
    assert.equal(cache.get('46.1,6.1').elevation,1200);
    assert.match(marker.title,/Minimale 8°/);
});

test('le relief des prévisions suit la carte et une lecture périmée ne remplace jamais le dernier toucher',async()=>{
    const events=[],reads=[];
    const terrain={
        attach(map,{pane}){
            events.push(pane);
            return {refresh:()=>events.push('refresh'),suspend:()=>events.push('suspend'),resume:()=>events.push('resume')};
        },
        load:async()=>true,inArea:lat=>lat>45,
        read:(lat,lon,signal)=>new Promise(resolve=>reads.push({lat,lon,signal,resolve}))
    };
    const {view,enter,listeners,panes,popup}=await fixture(undefined,[],terrain);
    assert.ok(panes.forecastHD.style.zIndex>panes.forecastThermal.style.zIndex);
    assert.ok(panes.forecastHD.style.zIndex<panes.forecastOutline.style.zIndex);
    assert.equal(panes.forecastHD.style.pointerEvents,'none');
    const tap=lat=>listeners.click({latlng:{lat,lng:6.4}});
    await tap(44);
    assert.equal(reads.length,0);
    const old=tap(46),latest=tap(46.1);
    assert.ok(reads[0].signal.aborted);
    reads[1].resolve({z:902.7,source:'IGN LiDAR HD',step:.5});
    await latest;
    reads[0].resolve({z:135,source:'autre'});
    await old;
    const [heading,source]=popup().node.children;
    assert.match(heading.textContent,/903 m/);
    assert.match(source.textContent,/IGN LiDAR HD · maille 0,5 m/);
    await enter(true);
    const last=tap(46.2);
    view.leave();
    assert.ok(reads[2].signal.aborted);
    reads[2].resolve(null);await last;
    await enter();
    assert.equal(popup(),null);
    assert.deepEqual(events,['forecastHD','refresh','suspend','resume']);
});

test('la carte réutilise la fiche récente du même point et se resynchronise sans second appel',async()=>{
    let value=3;
    const cardRecords=()=>new Map([['46,6',{time:Date.parse('2026-12-20T08:00:00Z'),date:'2026-12-20',
        values:{'2026-12-20/morning':{low:value,high:7,label:'Couvert'}}}]]);
    const {view,calls,marker,advance}=await fixture(undefined,[],undefined,{cardRecords});
    assert.equal(calls.length,0);
    assert.match(marker.title,/Minimale 3°/);
    value=5;view.sync();
    assert.match(marker.title,/Minimale 5°/);
    advance(15);
    assert.equal(calls.length,1);
    calls[0].resolve(report(6));await run();
    assert.match(marker.title,/Minimale 6°/);
});

test('la carte montre le premier modèle sans attendre le second, seul le résultat final est conservé',async()=>{
    let finish;
    const clouds={compare:()=>new Promise(resolve=>finish=resolve),check:row=>{row.hourly.temperature_2m[0]=4;}};
    const {calls,marker,stored,$}=await fixture(undefined,[],undefined,{clouds});
    calls[0].resolve(report(8));await run();
    assert.match(marker.title,/Minimale 8°/);assert.equal($('fm-status').textContent,'');
    assert.equal(stored.has('forecast-map-v1'),false);
    finish(new Map());await run();
    assert.match(marker.title,/Minimale 4°/);
    assert.equal(stored.get('forecast-map-v1')[0][1].values['2026-12-20/morning'].low,4);
});

test('deux lots simultanés au plus, villes prioritaires, aucune coordonnée en double',async()=>{
    const extra=Array.from({length:37},(_,i)=>({lat:46+(i+1)/100,lon:6.25}));
    const {calls,stored,marker,view}=await fixture(undefined,extra);
    assert.equal(calls.length,2);
    assert.equal(calls[0].url.searchParams.get('latitude').split(',')[0],'46');
    calls[1].resolve(Array.from({length:12},()=>report(5)));await run();
    assert.equal(calls.length,3);
    calls[0].resolve(Array.from({length:12},()=>report(2)));await run();
    assert.match(marker.title,/Minimale 2°/);
    assert.equal(calls.length,4);
    const keys=calls.flatMap(x=>x.url.searchParams.get('latitude').split(','));
    assert.equal(keys.length,38);assert.equal(new Set(keys).size,38);
    view.leave();
    assert.ok(calls[2].signal.aborted&&calls[3].signal.aborted);
    calls[3].resolve([report(14),report(15)]);await run();
    assert.equal(stored.get('forecast-map-v1').length,24);
});
