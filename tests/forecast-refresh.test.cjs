const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const base=__dirname+'/../app/src/main/assets/web/';
const C=require(base+'core.js'),F=require(base+'forecast-model.js');
const run=()=>new Promise(resolve=>setImmediate(resolve));

// One town, a controllable Paris clock and a network that can resolve even after abort.
async function fixture(start='2026-12-20T08:00:00Z',extra=[]) {
    let now=Date.parse(start),layout,tick;
    class Clock extends Date { constructor(){super(now);} static now(){return now;} }
    const noop=()=>{},element=()=>({dataset:{},style:{},classList:{toggle:noop},setAttribute:noop,
        append:noop,replaceChildren:noop,querySelector:()=>null,getContext:()=>({measureText:()=>({width:15})})});
    const nodes={},$=id=>nodes[id]??=element(),marker=element(),stored=new Map(),calls=[];
    const map={on:noop,attributionControl:{setPrefix:noop},createPane:element,invalidateSize:noop,fitBounds:noop,
        getBoundsZoom:()=>8,getZoom:()=>8,getBounds:()=>({contains:()=>true}),getSize:()=>({x:400,y:400}),
        latLngToContainerPoint:()=>({x:200,y:200}),getContainer:()=>({getBoundingClientRect:()=>({}),querySelectorAll:()=>[]}),closePopup:noop};
    const layer=()=>({addTo(){return this;},setOpacity:noop,setStyle:noop,clearLayers:noop,getElement:()=>marker,bindPopup:noop,on:noop});
    const context={Date:Clock,navigator:{onLine:true},AbortController,document:{createElement:element,createDocumentFragment:element},
        setTimeout:f=>layout=f,clearTimeout:noop,setInterval:f=>tick=f,clearInterval:noop,requestAnimationFrame:noop,cancelAnimationFrame:noop,
        L:{map:()=>map,latLngBounds:()=>({pad:noop}),control:{zoom:layer},imageOverlay:layer,geoJSON:layer,layerGroup:layer,marker:layer,divIcon:noop},
        MeteoForecastModel:{...F,localNow:()=>F.localNow(new Clock())},MeteoMapPlaces:{basemap:noop},ForecastTemperature:{prepare:()=>({})},
        ForecastClouds:{compare:()=>new Map(),check:noop},ObservationField:{metrics:{temp:{colors:[]}}},
        fetch:async()=>({ok:true,arrayBuffer:noop})};
    vm.runInNewContext(fs.readFileSync(base+'forecast-map.js','utf8'),context);
    function fetchJSON(url,signal) {
        if(url.endsWith('thermal-points.json'))return extra;
        if(url.startsWith('assets/'))return url.endsWith('towns.json')?[{name:'Reignier',lat:46,lon:6}]:[];
        return new Promise(resolve=>calls.push({url:new URL(url),signal,resolve}));
    }
    const view=context.MeteoForecastMap.create({$,C,fetchJSON,storage:{get:(k,d)=>stored.get(k)??d,set:(k,v)=>stored.set(k,v)}});
    const enter=async(force=false)=>{await view.enter(force);await layout?.();layout=null;};
    await enter();
    return {view,enter,marker,calls,stored,$,network:context.navigator,advance:minutes=>{now+=minutes*60000;tick();}};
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
    await enter();advance(119);assert.equal(calls.length,3);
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
    calls[0].resolve(Array.from({length:12},()=>report(4)));await run();
    assert.match(marker.title,/Minimale 4°/);
    assert.match($('fm-status').textContent,/Chargement/);
    calls[1].resolve(Array.from({length:6},()=>report(8)));await run();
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
