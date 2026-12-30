const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const web=path.resolve(__dirname,'../app/src/main/assets/web');
const Field=require(path.join(web,'observations-field')),MeteoMapReserve=require(path.join(web,'map-reserve'));
const ForecastTemperature=require(path.join(web,'forecast-temperature'));
const hour=3600000,midnight=Date.UTC(2026,11,30,23);
const point={latitude:46.1368,longitude:6.2702,elevation:500};
function grid(time=midnight,temp=4,nx=2,ny=2){
 const array=n=>Array(nx*ny).fill(n);
 return {mode:'field',time,nx,ny,west:5,east:7.73,south:45.1,north:47,elevation:array(500),
  values:{temp:array(temp),wind:array(0),gust:array(null),humidity:array(83),pressure:array(1010)}};
}
function session(cache={},request=()=>grid()){
 const calls=[],clock={now:midnight+11*60000};
 const context={ObservationField:Field,ForecastTemperature,MeteoMapReserve,AbortController,setTimeout,clearTimeout,clearInterval,
  document:{hidden:false},navigator:{onLine:true},Date:class extends Date{static now(){return clock.now;}},
  fetch:async src=>({ok:true,arrayBuffer:async()=>{
   const b=fs.readFileSync(path.join(web,src));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
  }})};
 vm.runInNewContext(fs.readFileSync(path.join(web,'observations.js'),'utf8'),context);
 const view=context.MeteoObservations.create({$:()=>({}),service:{base:'https://test.invalid/'},
  storage:{get:(k,d)=>cache[k]??d,set:(k,v)=>cache[k]=v},fetchJSON:async(url,signal)=>{
   if(url.startsWith('assets/'))return {};
   calls.push({url,signal});return request();
  }});
 return {view,calls,clock,context};
}
test('La fiche reprend la grille régionale de Carte à son altitude et sans correction de station',async()=>{
 const model=grid();model.region=grid(midnight,6);
 const {view,calls}=session({'obs-v3-model':model});
 assert.deepEqual({...view.cardModel(point)},{time:midnight/1000,temperature_2m:6,
  wind_speed_10m:0,relative_humidity_2m:83,pressure_msl:1010});
 assert.equal(view.cardModel({...point,elevation:1500}).temperature_2m,1);
 assert.equal(view.cardModel({...point,longitude:10}),null);
 assert.equal(view.cardModel({...point,elevation:undefined}),null);
 await view.ensureCardModel();
 assert.ok(Number.isFinite(view.cardModel({...point,elevation:undefined}).temperature_2m));
 assert.equal(calls.length,0);
 model.region.time-=hour;
 assert.equal(view.cardModel(point).temperature_2m,4);
});
test('En mode hors ligne seul le créneau exact de réserve est admis, même à minuit',async()=>{
 const {view,calls,context,clock}=session({'obs-v3-model':grid(midnight-hour,1),
  'obs-upcoming-v1':{start:midnight,frames:[grid(midnight,7,7,6)]}});
 context.navigator.onLine=false;
 await view.ensureCardModel();assert.equal(view.cardModel(point).temperature_2m,7);
 clock.now+=hour;await view.ensureCardModel();
 assert.equal(view.cardModel(point),null);assert.equal(calls.length,0);
});
test('Plusieurs fiches partagent une seule grille sans transmettre de position, puis annulent à la mise en veille',async()=>{
 let finish;
 const {view,calls,context}=session({},()=>new Promise(resolve=>{finish=resolve;}));
 const pending=Promise.all([view.ensureCardModel(),view.ensureCardModel()]);
 assert.equal(calls.length,1);assert.equal(calls[0].url,'https://test.invalid/meteo74-observations?mode=field&next=1&time='+midnight);
 context.document.hidden=true;view.suspend();assert.ok(calls[0].signal.aborted);
 finish(grid());await pending;await view.ensureCardModel();
 assert.equal(view.cardModel(point),null);assert.equal(calls.length,1);
 context.document.hidden=false;
 const resumed=view.ensureCardModel();assert.equal(calls.length,2);
 finish(grid());await resumed;assert.equal(view.cardModel(point).temperature_2m,4);
});
