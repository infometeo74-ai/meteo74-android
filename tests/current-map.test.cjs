'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const C=require('../app/src/main/assets/web/core.js');
const F=require('../app/src/main/assets/web/forecast-model.js');
const script=fs.readFileSync(require.resolve('../app/src/main/assets/web/current-map.js'),'utf8');
const start=Date.UTC(2026,11,29,10,15),minute=60000;
const point=['Annecy',458993,61294,6,10000],other=['Chamonix-Mont-Blanc',459237,68693,7,5000];
const row=(code,seconds=start/1000)=>({time:seconds,is_day:1,weather_code:code,cloud_cover:code===0?0:100});
const touches=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];
function setup({response,cards,skyAt,cache={}}={}){
 const fields={},calls=[],markers=[],clock={now:start},timers=new Set();
 const $=key=>fields[key]??={};
 const measure={measureText:s=>({width:s.length*6})};
 const map={getSize:()=>({x:390,y:400}),latLngToContainerPoint:([lat,lon])=>({x:(lon-5.8)*300,y:(46.4-lat)*350})};
 const element=()=>({dataset:{},style:{},children:[],getContext:()=>measure,append(...args){this.children.push(...args);},
  replaceChildren(...args){this.children=args;},setAttribute(key,v){this[key]=v;}});
 const context={MeteoCore:C,MeteoForecastModel:F,URLSearchParams,AbortController,navigator:{onLine:true},
  Date:{now:()=>clock.now},document:{createElement:element},
  setTimeout(fn){timers.add(fn);return fn;},clearTimeout(fn){timers.delete(fn);},
  L:{divIcon:o=>o,marker(pos,o){
   const el=element();markers.push({pos,el,image:o.icon.html.children[0]});
   return {getElement:()=>el,addTo(){return this;},on(){}};
  }}};
 vm.runInNewContext(script,context);
 const api=context.MeteoCurrentMap;
 const sky=api.create({$,map,local:()=>true,currentSkies:cards,skyAt,stamp:t=>String(t),escape:v=>v,changed(){},
  storage:{get:(k,d)=>cache[k]??d,set:(k,v)=>cache[k]=v},
  fetchJSON:async(u,signal)=>{const q=new URL(u).searchParams;calls.push({q,signal});return response(q,signal);}});
 const draw=(rows=[point,other])=>{sky.refresh();sky.draw([],rows,[],touches);};
 const tick=async()=>{for(const t of [...timers]){timers.delete(t);await t();}};
 return {api,sky,map,measure,draw,tick,calls,clock,$,markers,cache,navigator:context.navigator};
}
test('Only current conditions with a usable day/night code and timestamp are shown',()=>{
 const {api}=setup();
 assert.ok(api.usable(row(0),start));
 assert.ok(api.usable({...row(0),is_day:0},start));
 for(const c of [null,row(500),row(null),{...row(0),is_day:null},row(3,start/1000-1800),row(3,start/1000+120)])
  assert.equal(api.usable(c,start),false);
});
test('Current map uses the same weather fields and altitude as the cards, without ten-day forecasts',async()=>{
 const s=setup({response:()=>[{location_id:1,current:row(73)},{location_id:0,current:{...row(3),cloud_cover_low:95}}]});
 s.draw();await s.tick();
 assert.equal(s.calls.length,1);
 const q=s.calls[0].q;
 assert.equal(q.get('current'),new URL(C.forecastURL({name:'Annecy',latitude:45.8993,longitude:6.1294})).searchParams.get('current'));
 assert.equal(q.get('timeformat'),'unixtime');
 assert.equal(q.get('minutely_15'),'sunshine_duration');
 assert.equal(q.get('past_minutely_15'),'4');
 assert.equal(q.get('forecast_minutely_15'),'1');
 assert.equal(q.has('hourly')||q.has('daily'),false);
 assert.equal(q.get('elevation'),[point,other].map(([,y,x])=>C.forecastAltitude({lat:y/10000,lon:x/10000})).join(','));
 assert.match(s.markers[0].el['aria-label'],/Annecy · Nuages bas/);
 assert.match(s.markers[1].el['aria-label'],/Chamonix-Mont-Blanc · Neige/);
 assert.match(s.sky.label(45.9237,6.8693),/Neige.*Open-Meteo/);
 assert.match(s.markers[0].image.children[0].src,/m74-012.webp$/);
 s.draw();await s.tick();
 assert.equal(s.calls.length,1);
});
test('A late Meteosat image updates the marker and popup together without overwriting raw conditions',async()=>{
 let available=false;
 const s=setup({response:()=>({current:row(45)}),skyAt:(c,lat,lon)=>{
  if(!available||!c)return c;
  assert.equal(lat,45.8993);assert.equal(lon,6.1294);
  return {...c,weather_code:0,cloud_cover:0,clearMaskTime:c.time-900};
 }});
 s.draw([point]);await s.tick();
 assert.match(s.markers[0].el.title,/Brouillard/);
 available=true;s.sky.paint();
 assert.match(s.markers[0].el.title,/Ciel dégagé/);
 assert.match(s.sky.label(45.8993,6.1294),/Ciel dégagé.*Meteosat · 11:00/);
 assert.equal(s.cache['obs-current-v2'][0][1].weather_code,45);
 available=false;s.sky.paint();
 assert.match(s.markers[0].el.title,/Brouillard/);
 assert.doesNotMatch(s.sky.label(45.8993,6.1294),/Meteosat/);
 assert.equal(s.calls.length,1);
});
test('Reuses a matching favourite and never substitutes another town after a partial response',async()=>{
 const s=setup({cards:()=>new Map([['45.8993,6.1294',{...row(0),is_day:0}]]),response:()=>[]});
 s.draw();await s.tick();
 assert.equal(s.calls[0].q.get('latitude'),'45.9237');
 assert.match(s.markers[0].el['aria-label'],/Nuit dégagée/);
 assert.match(s.markers[1].el['aria-label'],/indisponible/);
 assert.match(s.$('obs-alert').textContent,/Certaines communes/);
});
test('Offline cache dates the previous quarter and expires at 30 minutes',async()=>{
 const first=setup({response:()=>({current:row(0)})});
 first.draw([point]);await first.tick();
 const s=setup({cache:first.cache});
 s.navigator.onLine=false;s.clock.now+=15*minute;
 s.draw([point]);await s.tick();
 assert.match(s.$('obs-alert').textContent,/Dernières données/);
 assert.match(s.sky.label(45.8993,6.1294),/Ciel dégagé/);
 s.clock.now+=15*minute;s.sky.refresh();await s.tick();
 assert.match(s.$('obs-caption').textContent,/indisponible/);
 assert.equal(s.$('obs-key-unit').textContent,'');
 assert.equal(s.calls.length,0);
});
test('Switching layers aborts a pending request and ignores its late result',async()=>{
 let finish;
 const s=setup({response:()=>new Promise(resolve=>{finish=resolve;})});
 s.draw([point]);const pending=s.tick();
 s.sky.stop();s.$('obs-key-name').textContent='Température';
 assert.equal(s.calls[0].signal.aborted,true);
 finish({current:row(0)});await pending;
 assert.equal(s.$('obs-key-name').textContent,'Température');
 assert.equal(s.cache['obs-current-v2'],undefined);
});
test('A nearby town outside the department cannot cover a local marker or a control',()=>{
 const {api,map,measure}=setup();
 const neighbour=['Other',458992,61293,6,50000],mountain=['Sommet',460000,61500,8,5000,'sommet'];
 const rows=api.layout(map,[neighbour,point,other,mountain],[[290,130,340,185]],touches,measure,(lat,lon)=>lon!==6.1293);
 assert.deepEqual(Array.from(rows,t=>t.name),['Annecy']);
});
test('A repeated older quarter retains the favourite’s comparison only for an identical sky',async()=>{
 const quarter=start/1000-900;
 const c={...row(1,quarter),is_day:0,cloud_cover:46,cloud_cover_low:46};
 for(const [delta,label] of [[{},/Peu nuageux/],[{time:start/1000},/Nuages bas épars/],[{cloud_cover_low:45},/Nuages bas épars/]]){
  const s=setup({cards:()=>new Map([['45.8993,6.1294',{...c,lowAllowed:false}]]),response:()=>({current:{...c,...delta}})});
  s.draw([point]);await s.tick();
  assert.equal(s.calls.length,1);assert.match(s.markers[0].el.title,label);
 }
});
