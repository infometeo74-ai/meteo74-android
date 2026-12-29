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
function setup({favorites=[first,second],position,overview=false,hourly,trend=null,apparent=5}={}){
    const prefs={favorites,'last-position':position,'follow-position':!!position};
    const now=Date.now(),requests=[],dem=new Uint16Array(Field.grid.width*Field.grid.height).fill(32768+484);
    const station=Object.freeze({id:'mf-1',lat:first.latitude,lon:first.longitude,alt:483,name:'Station',
        source:'Météo-France',values:{temp:2.4},time:now-60000});
    const data=Object.freeze({hourly,elevation:920,current:Object.freeze({temperature_2m:6,apparent_temperature:apparent,
        weather_code:1,time:now/1000}),daily:{time:[],temperature_2m_min:[],temperature_2m_max:[]}});
    const store={errors:new Map(),cached:()=>({data}),ensureWeather:async()=>({data}),suspend(){}};
    function node(){
        const fields=new Map();
        return {children:[],dataset:{},classList:{toggle(){},remove(){},contains(){return false;}},
            get firstElementChild(){return this.children[0];},
            remove(){this.removed=true;},
            addEventListener(){},getAttribute(k){return this[k];},setAttribute(k,v){this[k]=v;},removeAttribute(){},querySelectorAll:()=>[],
            append(...items){items.forEach(item=>{item.parentNode=item.parentElement=this;this.children.push(item);});},
            prepend(...items){this.children.unshift(...items);},replaceChildren(...items){this.children=[];this.append(...items);},insertBefore(item){this.append(item);},
            querySelector(key){
                if(key==='.card-hit')return this.children.find(e=>e.className==='card-hit');
                if(key==='.nordic-link')return null;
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
        ResortPlaces:require('../app/src/main/assets/web/resort-places.js'),MeteoPhotos74:require('../app/src/main/assets/web/places-data.js'),
        MeteoService:{},MeteoForecastModel:require('../app/src/main/assets/web/forecast-model.js'),MeteoCore:C,MeteoHome:Home,SnowStations:{stations:[]},ForecastClouds:{},
        MeteoWeatherStore:{create:()=>store},MeteoObservations:module,MeteoRadar:module,MeteoSnow:module,
        MeteoWebcams:module,MeteoWebcamCatalog:{},MeteoStationsPanel:module,MeteoForecastMap:module,
        MeteoLocation:{create({onPosition}){move=onPosition;return {resume(){},pause(){},start(){}};}},
        MeteoLiveStations:{region:Live.region,create:()=>({get:async()=>null,peek:()=>null,suspend(){},hourTrend:()=>trend,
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

test('Une seule pastille de mise à jour reste visible après ouverture des paramètres',()=>{
    const {app,$}=setup();
    const settings=$('about'),dialog=$('about-dialog'),update=$('app-update');
    const check=update.onclick;
    dialog.showModal=()=>{dialog.open=true;};
    app.setUpdateAvailable(true);
    app.setUpdateAvailable(true);
    settings.onclick();
    assert.ok(dialog.open);
    assert.equal($('update-badge').hidden,false);
    assert.equal($('update-ready').hidden,false);
    assert.equal($('update-idle').hidden,true);
    assert.match(settings.getAttribute('aria-label'),/une mise à jour disponible/);
    assert.equal(update.onclick,check);
    app.setUpdateAvailable(false);
    assert.equal($('update-badge').hidden,true);
    assert.equal($('update-ready').hidden,true);
    assert.equal($('update-idle').hidden,false);
    assert.equal(settings.getAttribute('aria-label'),'Paramètres et mises à jour');
    assert.equal(update.onclick,check);
});

test('Sur chaque tuile de localité, l’icône suit les températures et précède l’alerte',async()=>{
    const s=setup();
    await flush();
    for(const id of ['home-primary','home-others']){
        assert.equal(s.$(id).firstElementChild.querySelector('.apparent-reading').removed,true);
        assert.equal(s.field(id,'feels').textContent,'Ressenti 5°');
        assert.equal(s.field(id,'condition').hidden,false);
        const panel=s.$(id).firstElementChild.querySelector('.weather-scene').firstElementChild;
        const rows=panel.children,icon=rows.indexOf(s.field(id,'symbol'));
        for(const name of ['temperature','condition','feels','bounds']){
            const index=rows.indexOf(s.field(id,name));
            assert.ok(index>=0 && index<icon, id+' · '+name);
        }
        assert.equal(rows[icon+1].className,'place-alert');
    }
});

test('La fiche conserve le texte alternatif du ciel et précise la variation et sa source',async()=>{
    const s=setup({trend:{kind:'reading',delta:1.2,level:2,sites:[{name:'Station'}]},apparent:0});
    await flush();
    s.open(C.placeKey(first));await flush();
    const field=key=>s.field('detail-card',key);
    assert.equal(field('condition').hidden,true);
    assert.match(field('symbol').innerHTML,/alt="[^"]+"/);
    assert.equal(field('apparent').textContent,'0°');
    assert.equal(field('trend').hidden,false);
    assert.equal(field('trend').dataset.level,2);
    assert.match(field('trend-line').getAttribute('d'),/^M/);
    assert.equal(field('change').textContent,'+1,2 °C');
    assert.match(field('trend').getAttribute('aria-label'),/Hausse.*en une heure, variation mesurée/);
    assert.match(s.$('temp-support').innerHTML,/Hausse sur la dernière heure · relevés de Station/);
});

test('Sans historique ni ressenti, la fiche masque la tendance et laisse un tiret',async()=>{
    const s=setup({apparent:null});
    await flush();
    s.open(C.placeKey(first));await flush();
    assert.equal(s.field('detail-card','trend').hidden,true);
    assert.equal(s.field('detail-card','apparent').textContent,'—');
});

test('Une seule altitude au premier plan ajuste le choix des stations et laisse le modèle intact',async()=>{
    const s=setup();
    await flush();
    assert.equal(s.requests.length,1);
    assert.equal(s.requests[0].initialized,1);
    assert.equal(s.requests[0].lat,first.latitude);
    assert.match(s.field('home-primary','range').textContent,/920/);
    s.open(C.placeKey(first));await flush();
    assert.equal(s.requests.length,1);
    s.requests[0].resolve(height);await flush();
    assert.equal(s.field('detail-card','apparent').textContent,'5°');
    assert.equal(s.field('detail-card','feels').textContent,'');
    assert.match(s.field('detail-card','range').textContent,/484/);
    assert.match(s.field('detail-card','temperature').innerHTML,/2,4/);
    assert.match(s.$('temp-support').innerHTML,/6 °C à 920\sm/);
    assert.match(s.$('temp-support').innerHTML,/IGN LiDAR HD · maille de 0,5\sm/);
    assert.match(s.$('temp-support').innerHTML,/18° · exposition NE/);
    assert.equal(s.station.alt,483);assert.equal(s.data.elevation,920);
    assert.equal(s.data.current.temperature_2m,6);
    s.$('back-places').onclick();await flush();
    assert.match(s.field('home-primary','range').textContent,/484/);
    assert.equal(s.requests.length,1);
});

test('Les retours tardifs après changement de lieu ou mise en veille sont ignorés',async()=>{
    const s=setup();s.open(C.placeKey(second));await flush();
    assert.equal(s.requests[0].signal.aborted,true);
    assert.equal(s.requests[1].lat,second.latitude);
    s.requests[0].resolve(height);await flush();
    assert.match(s.field('detail-card','range').textContent,/920/);
    s.app.pause();assert.equal(s.requests[1].signal.aborted,true);
    s.requests[1].resolve(height);await flush();
    s.app.resume();await flush();
    assert.equal(s.requests.length,3);
    s.requests[2].resolve(null);await flush();
    assert.match(s.field('detail-card','range').textContent,/920/);
    assert.equal(setup({favorites:[{name:'Paris',latitude:48.86,longitude:2.35}]}).requests.length,0);
});

test('Le suivi GPS ne demande le relief que sur action explicite et pour une position précise',async()=>{
    const s=setup({position:first});
    s.open('location');await flush();
    assert.equal(s.requests.length,0);
    s.$('temp-support').children.at(-1).onclick();
    assert.equal(s.requests.length,1);
    s.requests[0].resolve(height);await flush();
    assert.match(s.field('detail-card','range').textContent,/484/);
    const nearby={...first,latitude:first.latitude+.0001};
    assert.equal(C.placeKey(first),C.placeKey(nearby));
    s.move(nearby);await flush();
    assert.match(s.field('detail-card','range').textContent,/920/);
    assert.equal(s.requests.length,1);
    const old=setup({favorites:[{...first,name:'Ma position'}]});
    old.open(C.placeKey(first));await flush();
    assert.equal(old.requests.length,0);
});

test('Le relief embarqué estime aussi les altitudes des autres cartes sans appel supplémentaire',async()=>{
    const s=setup({position:first,favorites:[second],overview:true});await flush();
    assert.match(s.field('home-primary','range').textContent,/485/);
    assert.match(s.field('home-others','range').textContent,/448/);
    assert.equal(s.requests.length,0);
    s.open('location');await flush();
    assert.match(s.$('temp-support').innerHTML,/Mapterhorn/);
    s.$('temp-support').children.at(-1).onclick();
    s.requests[0].resolve(height);await flush();
    assert.match(s.field('detail-card','range').textContent,/484/);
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

test('La chronologie conserve 7 jours passés et 7 jours de prévisions au changement d’heure',()=>{
 const end=Date.UTC(2026,9,25,4)/1000;
 const hourly={time:[end-168*3600,end-3600,end,end+3600,end+168*3600],temperature_2m:[-4,0,2,6,9],precipitation:[0,1.5,0,3,7]};
 const h=C.chartHours({hourly},end+3599);
 assert.equal(h.length,337);
 assert.equal(h[0].temperature,-4);
 assert.equal(h[0].rain,0);
 assert.equal(h[168].time,end);
 assert.equal(h[167].temperature,0);
 assert.equal(h[167].rain,1.5);
 assert.equal(h[169].temperature,6);
 assert.equal(h.at(-1).rain,7);
 assert.ok(h.every((p,i)=>p.time===end+(i-168)*3600));
});
test('Les précipitations absentes ou négatives ne sont pas assimilées à zéro',()=>{
 const time=Date.UTC(2026,11,26,19)/1000;
 const hourly={time:[time,time+3600,time+7200],temperature_2m:[null,3,4],precipitation:[.02,null,-1]};
 const h=C.chartHours({hourly},time);
 assert.equal(h[168].temperature,null);
 assert.equal(h[168].rain,.02);
 assert.equal(h[169].rain,null);
 assert.equal(h[170].rain,null);
 assert.equal(h[171].rain,null);
 assert.equal(h[171].temperature,null);
});

test('Axe thermique fixe sur les 337 heures, indépendamment de la fenêtre affichée',()=>{
 const rows=Array.from({length:337},(_,i)=>({temperature:i===0?-6.3:i===336?12.3:4}));
 const axis=C.chartTemperatureScale(rows);
 assert.deepEqual(axis,{low:-10,high:15,step:5});
 for(const days of [.25,.5,1,2,3,4,5,6,7]){
  const h=rows.slice(100,100+24*days);
  assert.ok(h.every(p=>p.temperature>=axis.low&&p.temperature<=axis.high));
 }
});
test('Les températures extrêmes et constantes restent dans les graduations, même avec des trous',()=>{
 for(const data of [[null,undefined,NaN],[0],[8.2,8.2],[-29,-28],[-40,45],[-0.1,0.1],[12,null,17.1]]){
  const axis=C.chartTemperatureScale(data.map(temperature=>({temperature})));
  assert.ok(axis.high>axis.low);
  assert.ok((axis.high-axis.low)/axis.step<=6);
  assert.ok(data.filter(Number.isFinite).every(v=>v>axis.low&&v<axis.high));
  assert.equal(Math.abs(axis.low%axis.step),0);
 }
});

test('Le résumé à six heures distingue temps sec, pluie et données incomplètes',async()=>{
    for(const mm of [0,1,null]){
        const start=Math.floor(Date.now()/3600000)*3600;
        const hourly={time:Array.from({length:7},(_,i)=>start+i*3600),
            temperature_2m:[2,3,4,5,4,4,3],precipitation:[0,0,mm,0,0,0,0],precipitation_probability:Array(7).fill(0),visibility:[12500]};
        const s=setup({hourly});
        await flush();s.open(C.placeKey(first));await flush();
        const text=s.$('outlook').innerHTML;
        if(mm===null)assert.equal(text,'');
        else assert.match(text,mm?/Créneau \d\d:\d\d – \d\d:\d\d/:/Temps sec prévu/);
        assert.doesNotMatch(s.$('details').innerHTML,/Visibilité|Nébulosité/);
    }
});

test('Un cumul nul avec 63 % de risque ne donne pas une promesse de temps sec',async()=>{
 const start=Math.floor(Date.now()/3600000)*3600;
 const hourly={time:Array.from({length:7},(_,i)=>start+i*3600),temperature_2m:Array(7).fill(5),
  precipitation:Array(7).fill(0),precipitation_probability:[0,0,0,63,0,0,0]};
 const s=setup({hourly});await flush();s.open(C.placeKey(first));await flush();
 assert.match(s.$('outlook').innerHTML,/63 %/);
 assert.doesNotMatch(s.$('outlook').innerHTML,/Temps sec/);
});

test('les prévisions horaires restent des cartes simples même avec les données de plusieurs modèles',async()=>{
    const start=Math.floor(Date.now()/3600000)*3600;
    const time=Array.from({length:7},(_,i)=>start+i*3600);
    const hourly={time,temperature_2m:time.map(()=>5),weather_code:time.map(()=>3),
        precipitation:time.map(()=>0),precipitation_probability:time.map(()=>20),
        skyModels:time.map(()=>[10,90,100,75,80,95]),disputedRain:[false,true]};
    const s=setup({hourly});await flush();s.open(C.placeKey(first));await flush();
    const strip=s.$('hourly');
    assert.equal(strip.innerHTML.match(/<article class="hour-card">/g)?.length,6);
    assert.doesNotMatch(strip.innerHTML,/<button|aria-haspopup|data-sky-time/);
    assert.equal(typeof strip.onclick,'undefined');
    assert.match(strip.innerHTML,/5°.*20 %/);
    assert.match(s.$('outlook').innerHTML,/Pluie possible, peu confirmée/);
    const html=fs.readFileSync(require.resolve('../app/src/main/assets/web/index.html'),'utf8');
    assert.doesNotMatch(html,/sky-dialog|sky-hint|Touchez une heure/);
});
