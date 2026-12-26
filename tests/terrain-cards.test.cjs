'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const C=require('../app/src/main/assets/web/core.js');
const Home=require('../app/src/main/assets/web/home.js');
const Live=require('../app/src/main/assets/web/live-stations.js');
const Field=require('../app/src/main/assets/web/observations-field.js');
const app=fs.readFileSync(require.resolve('../app/src/main/assets/web/app.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const first={name:'Reignier',latitude:46.1333,longitude:6.2667};
const second={name:'Annecy',latitude:45.8992,longitude:6.1294};
const height={z:484.2,source:'IGN LiDAR HD',step:.5,slope:18,aspect:45};

// Run the card handlers, the actual temperature estimator and a deliberately
// uncooperative elevation provider which can finish after cancellation.
function setup({favorites=[first,second],position,overview=false}={}){
    const prefs={favorites,'last-position':position,'follow-position':!!position};
    const now=Date.now(),requests=[],dem=new Uint16Array(Field.grid.width*Field.grid.height).fill(32768+484);
    const station=Object.freeze({id:'mf-1',lat:first.latitude,lon:first.longitude,alt:483,name:'Station',
        source:'Météo-France',values:{temp:2.4},time:now-60000});
    const data=Object.freeze({elevation:920,current:Object.freeze({temperature_2m:6,apparent_temperature:5,
        weather_code:1,time:now/1000}),daily:{time:[],temperature_2m_min:[],temperature_2m_max:[]}});
    const store={errors:new Map(),cached:()=>({data}),ensureWeather:async()=>({data}),suspend(){}};
    function node(){
        const fields=new Map();
        return {children:[],dataset:{},classList:{toggle(){},remove(){},contains(){return false;}},
            get firstElementChild(){return this.children[0];},
            addEventListener(){},getAttribute(k){return this[k];},setAttribute(k,v){this[k]=v;},removeAttribute(){},querySelectorAll:()=>[],
            append(...items){items.forEach(item=>{item.parentNode=item.parentElement=this;this.children.push(item);});},
            replaceChildren(){this.children=[];},insertBefore(item){this.append(item);},
            querySelector(key){
                if(key==='.card-hit')return this.children.find(e=>e.className==='card-hit');
                if(!fields.has(key))fields.set(key,node());
                return fields.get(key);
            }
        };
    }
    const nodes=new Map();
    const $=key=>{if(!nodes.has(key))nodes.set(key,node());return nodes.get(key);};
    $('weather-card').content={firstElementChild:{cloneNode:node}};
    const module={create:()=>({leave(){},suspend(){},refresh(){},placeChanged(){},loadHome(){},stopHome(){}})};
    let initialized=0,move,loaded=false;
    const context={
        document:{getElementById:$,body:node(),createElement:node,querySelectorAll:()=>[],addEventListener(){}},
        localStorage:{getItem:k=>JSON.stringify(prefs[k.slice('meteo74.'.length)]),setItem(){}},
        addEventListener(){},scrollTo(){},setInterval(){},clearInterval(){},AbortController,
        MeteoService:{},MeteoCore:C,MeteoHome:Home,SnowStations:{stations:[]},ForecastClouds:{},
        MeteoWeatherStore:{create:()=>store},MeteoObservations:module,MeteoRadar:module,MeteoSnow:module,
        MeteoWebcams:module,MeteoWebcamCatalog:{},MeteoStationsPanel:module,MeteoForecastMap:module,
        MeteoLocation:{create({onPosition}){move=onPosition;return {resume(){},pause(){},start(){}};}},
        MeteoLiveStations:{region:Live.region,create:()=>({get:async()=>null,peek:()=>null,suspend(){},
            temperature:(p,current)=>Live.resolve(p,current,[station],dem,now)})},
        MeteoTerrain:{
            init(fn){assert.equal(typeof fn,'function');initialized++;},
            inArea:(lat,lon)=>lat>45&&lat<47&&lon>5&&lon<7,
            load:async()=>loaded=overview,
            sample:lat=>loaded?{z:lat===first.latitude?485:448,level:9}:null,
            read:(lat,lon,signal)=>new Promise(resolve=>requests.push({lat,lon,signal,resolve,initialized}))
        }
    };
    context.window=context;vm.runInNewContext(app,context);
    return {$,requests,move,app:context.meteoApp,station,data,
        open(key){$('home-cards').onclick({target:{closest:()=>({dataset:{key}})}});},
        field:(id,key='feels')=>$(id).firstElementChild.querySelector('[data-field="'+key+'"]')
    };
}

test('Une seule altitude au premier plan ajuste le choix des stations et laisse le modèle intact',async()=>{
    const s=setup();
    await flush();
    assert.equal(s.requests.length,1);
    assert.equal(s.requests[0].initialized,1);
    assert.equal(s.requests[0].lat,first.latitude);
    assert.match(s.field('home-primary').textContent,/920/);
    s.open(C.placeKey(first));await flush();
    assert.equal(s.requests.length,1);
    s.requests[0].resolve(height);await flush();
    assert.match(s.field('detail-card').textContent,/Ressenti 5° · 484/);
    assert.match(s.field('detail-card','temperature').innerHTML,/2,4/);
    assert.match(s.$('temp-support').innerHTML,/6 °C à 920\sm/);
    assert.match(s.$('temp-support').innerHTML,/IGN LiDAR HD · maille de 0,5\sm/);
    assert.match(s.$('temp-support').innerHTML,/18° · exposition NE/);
    assert.equal(s.station.alt,483);assert.equal(s.data.elevation,920);
    assert.equal(s.data.current.temperature_2m,6);
    s.$('back-places').onclick();await flush();
    assert.match(s.field('home-primary').textContent,/484/);
    assert.equal(s.requests.length,1);
});

test('Les retours tardifs après changement de lieu ou mise en veille sont ignorés',async()=>{
    const s=setup();s.open(C.placeKey(second));await flush();
    assert.equal(s.requests[0].signal.aborted,true);
    assert.equal(s.requests[1].lat,second.latitude);
    s.requests[0].resolve(height);await flush();
    assert.match(s.field('detail-card').textContent,/920/);
    s.app.pause();assert.equal(s.requests[1].signal.aborted,true);
    s.requests[1].resolve(height);await flush();
    s.app.resume();await flush();
    assert.equal(s.requests.length,3);
    s.requests[2].resolve(null);await flush();
    assert.match(s.field('detail-card').textContent,/920/);
    assert.equal(setup({favorites:[{name:'Paris',latitude:48.86,longitude:2.35}]}).requests.length,0);
});

test('Le suivi GPS ne demande le relief que sur action explicite et pour une position précise',async()=>{
    const s=setup({position:first});
    s.open('location');await flush();
    assert.equal(s.requests.length,0);
    s.$('temp-support').children.at(-1).onclick();
    assert.equal(s.requests.length,1);
    s.requests[0].resolve(height);await flush();
    assert.match(s.field('detail-card').textContent,/484/);
    const nearby={...first,latitude:first.latitude+.0001};
    assert.equal(C.placeKey(first),C.placeKey(nearby));
    s.move(nearby);await flush();
    assert.match(s.field('detail-card').textContent,/920/);
    assert.equal(s.requests.length,1);
    const old=setup({favorites:[{...first,name:'Ma position'}]});
    old.open(C.placeKey(first));await flush();
    assert.equal(old.requests.length,0);
});

test('Le relief embarqué estime aussi les altitudes des autres cartes sans appel supplémentaire',async()=>{
    const s=setup({position:first,favorites:[second],overview:true});await flush();
    assert.match(s.field('home-primary').textContent,/Altitude 485/);
    assert.match(s.field('home-others').textContent,/448/);
    assert.equal(s.requests.length,0);
    s.open('location');await flush();
    assert.match(s.$('temp-support').innerHTML,/Mapterhorn/);
    s.$('temp-support').children.at(-1).onclick();
    s.requests[0].resolve(height);await flush();
    assert.match(s.field('detail-card').textContent,/· Altitude 484/);
    assert.equal(s.requests.length,1);
});

test('Le graphique conserve les heures manquantes et limite le choix à sept jours',()=>{
 const now=Date.UTC(2026,9,24,18)/1000;
 const hourly={time:Array.from({length:240},(_,i)=>now+3600*i),temperature_2m:Array(240).fill(4)};
 hourly.temperature_2m[27]=null;
 for(let days=1;days<=7;days++){
  const h=C.hours({hourly},now,days);
  assert.equal(h.length,24*days);
  assert.equal(h.at(-1).time,now+(days*24-1)*3600);
  if(days>1)assert.equal(h[27].temperature,null);
 }
 for(const days of [undefined,0,8,2.1])assert.equal(C.hours({hourly},now,days).length,24);
});

test('Historique à rebours, heure en cours incluse, lacune vide et aucune valeur future',()=>{
 const end=Date.UTC(2026,9,25,4)/1000;
 const hourly={time:[end-167*3600,end-3600,end,end+3600],temperature_2m:[-4,0,2,99]};
 for(let days=1;days<=7;days++){
  const h=C.historyHours({hourly},end+3599,days);
  assert.equal(h.length,24*days);
  assert.equal(h.at(-1).time,end);
  assert.equal(h.at(-1).temperature,2);
  assert.equal(h.at(-2).temperature,0);
  assert.equal(h.at(-3).temperature,null);
  assert.ok(h.every((p,i)=>p.time===end-(h.length-1-i)*3600&&p.temperature!==99));
  if(days===7)assert.equal(h[0].temperature,-4);
 }
});
