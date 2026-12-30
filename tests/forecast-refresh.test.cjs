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
    const noop=()=>{},element=()=>({dataset:{},style:{},classList:{toggle:noop},setAttribute(k,v){this[k]=v;},
        append(...nodes){(this.children??=[]).push(...nodes);},replaceChildren(...nodes){this.children=nodes;},querySelector:()=>null,getContext:()=>({measureText:()=>({width:15})})});
    const nodes={},$=id=>nodes[id]??=element(),marker=element(),stored=new Map(),calls=[];
    const panes={},listeners={},positions=[];
    const map={on:(name,fn)=>listeners[name]=fn,attributionControl:{setPrefix:noop},createPane:id=>panes[id]=element(),invalidateSize:noop,fitBounds:noop,
        getBoundsZoom:()=>8,getZoom:()=>8,getBounds:()=>({contains:()=>true}),getSize:()=>({x:400,y:400}),
        latLngToContainerPoint:()=>({x:200,y:200}),getContainer:()=>({getBoundingClientRect:()=>({}),querySelectorAll:()=>[]}),
        closePopup(){if(popup)listeners.popupclose({popup});popup=null;}};
    const layer=()=>({addTo(){return this;},setOpacity:noop,setStyle:noop,clearLayers:noop,getElement:()=>marker,bindPopup:noop,on:noop});
    function pin(point){
        const handle=layer();
        positions.push({point});
        handle.bindPopup=fn=>positions.at(-1).tip=fn;
        return handle;
    }
    const context={Date:Clock,navigator:{onLine:true},AbortController,document:{createElement:element,createDocumentFragment:element},
        setTimeout:f=>layout=f,clearTimeout:noop,setInterval:f=>tick=f,clearInterval:noop,requestAnimationFrame:noop,cancelAnimationFrame:noop,
        L:{map:()=>map,latLngBounds:()=>({pad:noop}),control:{zoom:layer},imageOverlay:layer,geoJSON:layer,layerGroup:layer,marker:pin,divIcon:noop,
            popup:()=>({setLatLng(){return this;},setContent(node){this.node=node;return this;},openOn(map){map.closePopup();popup=this;return this;},update:noop})},
        MeteoTerrain:terrain,MeteoForecastModel:{...F,localNow:()=>F.localNow(new Clock())},ForecastTemperature:{prepare:()=>({}),withTerrain:plan=>plan},
        ForecastClouds:{compare:()=>new Map(),check:noop,...options.clouds},ObservationField:{metrics:{temp:{colors:[]}}},
        fetch:async()=>({ok:true,arrayBuffer:noop})};
    let animation;
    if(options.snow){
        const S=require(base+'forecast-snow.js');
        context.ObservationField=require(base+'observations-field.js');
        context.ForecastTemperature.prepare=()=>({dem:[]});
        context.ForecastSnow={...S,series:()=>options.snow,field:()=>null};
        if(options.render){
            context.requestAnimationFrame=fn=>fn();
            context.ForecastSnow.field=(_,rows)=>rows[0]?{at:()=>rows[0][0]}:null;
            context.MeteoSnowLayer={attach:(_,{field,onDraw,metric})=>{
                options.onScale?.(metric);
                const setField=f=>options.render.push(()=>onDraw(f));
                setField(field);
                return {setField,remove:noop};
            }};
        }
        context.document.addEventListener=(k,f)=>listeners[k]=f;
        $('fm-snow-slider').style.setProperty=noop;
        context.setTimeout=(fn,ms)=>ms===800?animation=fn:layout=fn;
        context.clearTimeout=fn=>{if(fn===animation)animation=null;};
    }
    vm.runInNewContext(fs.readFileSync(base+'map-places.js','utf8'),context);
    context.MeteoMapPlaces.basemap=noop;
    vm.runInNewContext(fs.readFileSync(base+'forecast-map.js','utf8'),context);
    function fetchJSON(url,signal) {
        if(url.endsWith('thermal-points.json'))return extra;
        if(url.startsWith('assets/'))return url.endsWith('towns.json')?[options.town??{name:'Reignier',lat:46,lon:6}]:[];
        return new Promise((resolve,reject)=>calls.push({url:new URL(url),signal,resolve,reject}));
    }
    const view=context.MeteoForecastMap.create({$,C,fetchJSON,cardRecords:options.cardRecords,storage:{get:(k,d)=>stored.get(k)??d,set:(k,v)=>stored.set(k,v)}});
    const enter=async(force=false)=>{await view.enter(force);await layout?.();layout=null;};
    // These refresh tests exercise the thermal field and temperature labels.
    if(!options.weather)$('fm-temperature').onclick();
    await enter();
    return {view,enter,marker,calls,stored,$,panes,listeners,positions,playStep:()=>animation?.(),popup:()=>popup,network:context.navigator,advance:minutes=>{now+=minutes*60000;tick();}};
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

test('la carte vérifie le modèle provisoire sans contaminer le calcul final, seul le résultat final est conservé',async()=>{
    let finish;
    const temps=[];
    const clouds={compare:()=>new Promise(resolve=>finish=resolve),check:(row,peer)=>{
        temps.push(row.hourly.temperature_2m[0]);
        row.hourly.temperature_2m[0]=peer?4:6;
    }};
    const {calls,marker,stored,$}=await fixture(undefined,[],undefined,{clouds});
    calls[0].resolve(report(8));await run();
    assert.match(marker.title,/Minimale 6°/);assert.equal($('fm-status').textContent,'');
    assert.equal(stored.has('forecast-map-v1'),false);
    finish(new Map([['46,6',{}]]));await run();
    assert.deepEqual(temps,[8,8]);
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

test('Le 7 janvier, le lot incomplet est repris pour le point absent sans inverser Pully et Puidoux',async()=>{
    const a={name:'Pully',lat:46.5103,lon:6.6618};
    const b={name:'Puidoux',lat:46.5009,lon:6.7825};
    let comparisons=0;
    const visited=[];
    const clouds={
        compare:points=>{
            comparisons++;
            return new Map(points.map(t=>[t.lat+','+t.lon,t.name]));
        },
        check:(row,peer,obs,t)=>visited.push([peer,t.name,row.elevation])
    };
    const {view,calls,$,stored,positions}=await fixture('2026-12-29T08:00:00Z',[b],null,{town:a,clouds});
    view.select('2027-01-07/day');
    function forecast(z,code){
        const row=report(1,'2026-12-29');
        row.elevation=z;
        row.daily.time.push('2027-01-07');
        row.daily.weather_code=[3,code];
        row.daily.temperature_2m_min.push(-7);
        row.daily.temperature_2m_max.push(-2);
        return row;
    }
    assert.deepEqual([...positions[0].point],[a.lat,a.lon]);
    assert.equal(calls[0].url.searchParams.get('elevation'),'431,662');
    calls[0].resolve([{...forecast(662,0),location_id:1}]);await run();
    assert.equal(calls.length,2);
    assert.equal(calls[1].url.searchParams.get('latitude'),String(a.lat));
    assert.equal(calls[1].url.searchParams.get('longitude'),String(a.lon));
    assert.equal(calls[1].url.searchParams.get('elevation'),'431');
    calls[1].resolve(forecast(431,3));await run();
    $('fm-weather').onclick();
    assert.equal(calls.length,2);assert.equal(comparisons,1);
    assert.deepEqual(visited,[['Puidoux','Puidoux',662],['Pully','Pully',431]]);
    assert.equal(positions[0].tip().children[0].textContent,'Pully · 431 m');
    assert.equal($('fm-status').hidden,true);
    const cache=new Map(stored.get('forecast-map-v1'));
    const record=t=>cache.get(t.lat+','+t.lon);
    assert.equal(record(a).elevation,431);assert.equal(record(b).elevation,662);
    assert.notEqual(record(a).values['2027-01-07/day'].icon,record(b).values['2027-01-07/day'].icon);
});

test('Altitude contradictoire sur un lieu partagé ou dans une réponse, la carte conserve le point demandé',async()=>{
    const town={name:'Reignier-Ésery',lat:46.1368,lon:6.2702};
    const cardRecords=()=>new Map([['46.1368,6.2702',{time:Date.parse('2026-12-20T08:00:00Z'),date:'2026-12-20',
        elevation:1225,values:{'2026-12-20/morning':{low:-6,high:-2}}}]]);
    const {calls,marker,stored}=await fixture(undefined,[],undefined,{cardRecords,town});
    assert.equal(calls[0].url.searchParams.get('elevation'),'476');
    calls[0].resolve({...report(-3),elevation:1225});await run();
    assert.doesNotMatch(marker.title,/-3°|-6°/);
    calls[1].resolve({...report(6),elevation:476});await run();
    assert.match(marker.title,/Minimale 6°/);
    assert.equal(stored.get('forecast-map-v1')[0][1].elevation,476);
});

test('Reprise unique sur coupure, sans insister en cas de quota, ni écraser un rafraîchissement',async()=>{
    const {calls,enter,marker,advance}=await fixture();
    calls[0].reject(Object.assign(Error('quota'),{status:429}));await run();
    advance(1);assert.equal(calls.length,1);
    advance(1);assert.equal(calls.length,2);
    calls[1].reject(Object.assign(Error('coupure'),{status:503}));await run();
    assert.equal(calls.length,3);
    calls[2].reject(Error('échec'));await run();
    assert.equal(calls.length,3);
    await enter(true);calls[3].reject(Error('coupure'));await run();
    await enter(true);assert.equal(calls[4].signal.aborted,true);
    calls[4].resolve(report(3));calls[5].resolve(report(9));await run();
    assert.match(marker.title,/Minimale 9°/);
});

test('Tous les lieux visibles après zoom disposent du relief à leurs coordonnées',async()=>{
    const terrain=require(base+'forecast-temperature.js');
    const context={fetch:async file=>({ok:true,json:async()=>require(base+file)})};
    vm.runInNewContext(fs.readFileSync(base+'map-places.js','utf8'),context);
    const [[south,west],[north,east]]=terrain.bounds;
    const rows=await context.MeteoMapPlaces.placesIn({
        getSouth:()=>south,getWest:()=>west,getNorth:()=>north,getEast:()=>east
    },true);
    const bytes=fs.readFileSync(base+'assets/forecast/altitudes.bin');
    const {mask}=terrain.prepare(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),[]);
    const merc=y=>Math.asinh(Math.tan(y*Math.PI/180));
    let total=0;
    for(const [name,y,x,level] of rows){
        const lat=y/10000,lon=x/10000;
        if(level>12||lat<south||lat>north||lon<west||lon>east)continue;
        const col=Math.floor((lon-west)*terrain.width/(east-west));
        const row=Math.floor(terrain.height*(merc(north)-merc(lat))/(merc(north)-merc(south)));
        if(!(mask[row*terrain.width+col]>.2))continue;
        assert.ok(C.forecastAltitude({lat,lon})>0,name+' · '+lat+','+lon);
        total++;
    }
    assert.ok(total>=1500);
});

test('Prévisions ouvre Temps, même après une visite de la carte des températures',async()=>{
    const {view,$,calls,marker}=await fixture(undefined,[],undefined,{weather:true});
    const selected=id=>$(id)['aria-pressed']==='true';
    assert.ok(selected('fm-weather')&&!selected('fm-temperature')&&!selected('fm-snow'));
    assert.equal($('fm-thermal-key').hidden,true);
    calls[0].resolve(report(6));await run();
    assert.doesNotMatch(marker.title,/Minimale/);
    $('fm-temperature').onclick();
    assert.match(marker.title,/Minimale 6°/);
    assert.ok(selected('fm-temperature'));
    await view.enter(true);
    assert.ok(selected('fm-temperature'));
    view.leave();await view.enter(false,true);
    assert.ok(selected('fm-weather')&&!selected('fm-temperature'));
});

test('Une seule carte de neige, lecture bornée, arrêt manuel et changement de date à Paris',async()=>{
    const now='2026-12-20T08:00:00Z';
    const snow={start:Date.parse(now)/1000,hours:240,retained:{1:String.fromCharCode(265,320)},support:[]};
    const {view,calls,$,playStep}=await fixture(now,[],null,{weather:true,snow});
    calls[0].resolve(report(3));await run();
    $('fm-snow').onclick();
    const slider=$('fm-snow-slider'),play=$('fm-snow-play'),date=$('fm-snow-end');
    assert.equal(slider.value,'24');
    assert.match(date.textContent,/21 déc.*09:00/);
    assert.equal(play.disabled,false);
    slider.value='14';slider.oninput();
    assert.match(date.textContent,/20 déc.*23:00/);
    play.onclick();playStep();
    assert.equal(slider.value,'15');
    assert.match(date.textContent,/21 déc.*00:00/);
    slider.onpointerdown();playStep();
    assert.equal(slider.value,'15');
    assert.equal(play['aria-pressed'],'false');
    slider.value='239';slider.oninput();
    play.onclick();playStep();
    assert.equal(slider.value,'240');
    assert.equal($('fm-snow-next').disabled,true);
    assert.equal(play['aria-pressed'],'false');
    play.onclick();
    assert.equal(slider.value,'1');
    assert.equal($('fm-snow-prev').disabled,true);
    $('fm-snow-next').onclick();playStep();
    assert.equal(slider.value,'2');
    assert.equal(calls.length,1);
    play.onclick();view.leave();playStep();
    assert.equal(slider.value,'2');
    assert.equal(play['aria-pressed'],'false');
});

test('La prévision utilise la même échelle à 150+ pour la carte et la légende sans plafonner les nombres',async()=>{
    const now='2026-12-20T08:00:00Z',render=[];
    const snow={start:Date.parse(now)/1000,hours:240,retained:{1:String.fromCharCode(265,320+18500)},support:[]};
    let metric;
    const {calls,$,marker}=await fixture(now,[],null,{weather:true,snow,render,onScale:key=>metric=key});
    calls[0].resolve(report(3));await run();
    $('fm-snow').onclick();
    render.shift()();
    assert.match(marker.title,/185 cm/);
    assert.equal(metric,'forecastSnow');
    const {colors,stops,ticks}=require(base+'observations-field.js').metrics[metric];
    assert.equal($('fm-snow-ticks').children.map(n=>n.textContent).join(' '),'0 1 2 5 10 20 40 60 100 150+');
    assert.match($('fm-snow-scale')['aria-label'],/0 à 150 centimètres et plus/);
    ticks.forEach((v,i)=>assert.ok($('fm-snow-ramp').style.background.includes(colors[stops.indexOf(v)]+' '+(i+.5)*100/ticks.length+'%')));
});

test('Une image retardée ne décale ni les quantités ni la date après un glissement rapide',async()=>{
    const now='2026-12-20T08:00:00Z',render=[];
    const snow={start:Date.parse(now)/1000,hours:240,retained:{1:String.fromCharCode(265,320),25:String.fromCharCode(265,420),26:String.fromCharCode(265,520)},support:[]};
    const {calls,$,marker}=await fixture(now,[],null,{weather:true,snow,render});
    calls[0].resolve(report(3));await run();
    $('fm-snow').onclick();
    const clock=$('fm-snow-end'),slider=$('fm-snow-slider');
    render.shift()();
    assert.match(clock.textContent,/09:00/);
    assert.match(marker.title,/0 cm/);
    slider.value='25';slider.oninput();
    slider.value='26';slider.oninput();
    assert.equal($('forecast-map')['aria-busy'],'true');
    render.shift()();
    assert.match(clock.textContent,/09:00/);
    assert.match(marker.title,/0 cm/);
    render.shift()();
    assert.equal($('forecast-map')['aria-busy'],'false');
    assert.match(clock.textContent,/11:00/);
    assert.match(marker.title,/2 cm/);
});

test('Une colonne de sol refusée permet une seule reprise de la prévision essentielle',async()=>{
    const {calls,marker}=await fixture();
    const fields=i=>calls[i].url.searchParams.get('hourly').split(',');
    for(const k of ['soil_temperature_0cm','soil_temperature_6cm','snow_depth','wind_speed_10m'])assert.ok(fields(0).includes(k));
    calls[0].reject(Object.assign(Error('champ non disponible'),{status:422}));await run();
    assert.equal(calls.length,2);
    assert.ok(!fields(1).includes('soil_temperature_0cm'));
    assert.ok(fields(1).includes('temperature_2m'));
    assert.ok(fields(1).includes('wind_speed_10m'));
    calls[1].resolve(report(3));await run();
    assert.match(marker.title,/Minimale 3°/);
    assert.equal(calls.length,2);
});
