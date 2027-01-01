const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const web=path.resolve(__dirname,'../app/src/main/assets/web');
const server=path.resolve(__dirname,'../supabase/functions/meteo74-observations');
const F=require(path.join(web,'observations-field.js'));
const {intensityBands}=require(path.join(web,'radar-colors.js'));
const R=require(path.join(web,'swiss-radar.js'));
const area=require(path.join(server,'territory.json'));
const now=Date.UTC(2026,10,25,22,0), place={lon:6.129,lat:45.899};
const bytes=fs.readFileSync(path.join(web,'assets/observations-terrain.bin'));
const terrain=F.terrain(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));

test('Stations and colored grid use the same department, including its relief',async()=>{
 const {contains}=await import(path.join(server,'normalize.mjs'));
 assert.deepEqual(area.rings,JSON.parse(fs.readFileSync(path.join(web,'assets/haute-savoie.geojson'))).geometry.coordinates);
 for(const [lon,lat,expect] of [[6.129,45.899,true],[6.267,46.134,true],[6.142,46.204,false],[5.921,45.66,false]]){
  assert.equal(contains(lon,lat,area),expect);
  assert.equal(Boolean(terrain[F.indexAt(lon,lat)]&32768),expect);
 }
 assert.ok((terrain[F.indexAt(6.129,45.899)]&32767)<540);
 assert.ok((terrain[F.indexAt(6.8652,45.8326)]&32767)>4200);
});
test('Recent wind and METAR reports retain valid zero, convert only knots and exclude stale sites while retaining nearby foreign sites',async()=>{
 const {ffvl,aviation}=await import(path.join(server,'normalize.mjs'));
 const registry=[{departement:'74',idBalise:4,nom:'Balise',longitude:place.lon,latitude:place.lat,altitude:455,en_maintenance:0,contact_email_adr:'private'}];
 const obs={idbalise:4,date:new Date(now).toISOString(),temperature:0,vitesseVentMoy:13,vitesseVentMax:null,directVentMoy:0};
 const list=ffvl(registry,[obs,{...obs,date:new Date(now-91*60000).toISOString(),temperature:7}],area,now);
 assert.equal(list.length,1);assert.deepEqual(list[0].values,{temp:0,wind:13,dir:0});assert.equal(list[0].time,now);assert.ok(!JSON.stringify(list).includes('private'));
 assert.equal(ffvl([{...registry[0],longitude:6.6739,latitude:45.785}],[obs],area,now).length,1);
 assert.equal(ffvl([{...registry[0],en_maintenance:1}],[obs],area,now).length,0);
 const metar={...place,icaoId:'LFLP',obsTime:now/1000,temp:4,wspd:5,wgst:10,wdir:'VRB',altim:1008};
 const result=aviation([metar,{...metar,icaoId:'LSGG',lon:6.11,lat:46.24}],area,now);
 assert.equal(result.length,2);assert.ok(result[1].outside);assert.deepEqual(result[0].values,{temp:4,wind:9.3,gust:18.5,qnh:1008});
});
test('Outdoor sensors keep UTC, sea-level and station pressure distinct, and discard missing readings',async()=>{
 const {sensors}=await import(path.join(server,'normalize.mjs'));
 const sample={location:{latitude:place.lat,longitude:place.lon,id:22,indoor:0},timestamp:'2026-11-25 22:00:00',sensordatavalues:[{value_type:'pressure',value:'96000'},{value_type:'pressure_at_sealevel',value:'101200'},{value_type:'temperature',value:null},{value_type:'humidity',value:'75'}]};
 const items=sensors([sample,{...sample,location:{...sample.location,indoor:1,id:23}},{...sample,timestamp:'2026-11-25 19:59:59'}],area,now);
 assert.equal(items.length,1);assert.equal(items[0].time,now);assert.equal(items[0].alt,null);assert.deepEqual(items[0].values,{stationPressure:960,pressure:1012,humidity:75});
});
test('Hourly amounts use the radar rain bands, including the exact lower edge of each band',()=>{
 assert.deepEqual(F.metrics.rain.stops,intensityBands.map(b=>b.from));
 assert.deepEqual(F.metrics.rain.colors,intensityBands.map(b=>b.rain));
 for(const [i,band] of intensityBands.entries()){
  const expected=band.rain.slice(1).match(/../g).map(s=>parseInt(s,16));
  assert.deepEqual(F.rgb('rain',band.from||.001),expected);
  assert.deepEqual(F.rgb('rain',(intensityBands[i+1]?.from??150)-.001),expected);
 }
 for(const value of [0,-1,null,NaN,Infinity])assert.equal(F.rgb('rain',value),null);
 assert.deepEqual(F.metrics.rainDay.stops,[0,1,5,10,20,40,70,120]);
 assert.deepEqual(F.rgb('rainDay',120),[195,53,120]);
});
test('Hourly rain and snow preserve a measured zero and a missing value stays absent',async()=>{
 const {meteoFrance,mfTime}=await import(path.join(server,'normalize.mjs'));
 const s={NUM_POSTE:74014002,NOM_USUEL:'LES CARROZ',LON:place.lon,LAT:place.lat,AAAAMMJJHH:'2026112505',FF:5,FXI:20,T:0,RR1:0,NEIGETOT:0,PMER:null,PSTAT:910,U:65,QU:2};
 const item=meteoFrance([s],area)[0];assert.equal(item.time,Date.UTC(2026,10,25,5));assert.equal(item.name,'Les Carroz');
 assert.deepEqual(item.values,{temp:0,rain:0,wind:18,gust:72,stationPressure:910,snow:0});
 assert.ok(Number.isNaN(mfTime('2026112')));
});
test('Interpolation respects the mask, vertical separation and measured calm',()=>{
 const s={...place,alt:450,values:{temp:0,wind:0}};
 const field=F.interpolate('temp',[s],terrain),here=F.indexAt(place.lon,place.lat);
 assert.equal(field.values[here],0);assert.ok(field.confidence[here]>170);
 assert.ok(Number.isNaN(field.values[F.indexAt(6.142,46.204)]));
 assert.ok(Number.isNaN(field.values[F.indexAt(6.125,45.797)]));
 assert.ok(Number.isNaN(F.interpolate('rain',[s],terrain).values[here]));
 assert.equal(F.interpolate('wind',[s],terrain).values[here],0);
 assert.notDeepEqual(F.rgb('temp',-5),F.rgb('temp',10));
});
test('The Swiss one-hour accumulation uses its own STAC product and ODIM no-detection value',()=>{
 const n='cpc2632922409_00060.001.h5';
 assert.equal(R.timestamp(n,'CPC'),Date.UTC(2026,10,25,22,40)/1000);
 assert.equal(R.timestamp(n),null);assert.equal(R.timestamp(n.replace('00060','00240'),'CPC'),null);
 const other='rzc263292240vl.001.h5',base='https://data.geo.admin.ch/ch.meteoschweiz.ogd-radar-precip/day/';
 const frames=R.framesFromItems([{assets:{[n]:{href:base+n},[other]:{href:base+other}}}],Date.UTC(2026,10,25,22,42)/1000,'CPC');
 assert.equal(frames.length,1);assert.equal(frames[0].url,base+n);
 const odim={'where':{attrs:{xsize:2,ysize:2,xscale:1,yscale:1,projdef:'identity',UL_lon:0,UL_lat:2,LR_lon:2,LR_lat:0}},'dataset1/what':{attrs:{prodname:'CHCPC_00060'}},'dataset1/data1/what':{attrs:{quantity:'ACRR',gain:1,offset:0,nodata:NaN,undetect:Infinity}},'dataset1/data1/data':{shape:[2,2],value:[NaN,Infinity,0,.25]}};
 class File{get(k){return odim[k];}}
 const projection=()=>({forward:x=>x});
 const frame=R.decode(null,{File},projection,'CPC');assert.deepEqual([...frame.values],[NaN,0,0,.25]);
 assert.throws(()=>R.decode(null,{File},projection));
});

test('Phénoclim uses the outdoor two-metre stream, real time and department polygon',async()=>{
 const {creaSites,creaReadings}=await import(path.join(server,'normalize.mjs'));
 const stream={'@iot.id':178,name:'234:temperature_200cm',unitOfMeasurement:{symbol:'degC'},Thing:{'@iot.id':30,Locations:[{name:'Montroc',location:{coordinates:['6.92','46.01','1360']}}]}};
 const wrong={...stream,name:'234:temperature_30cm'};
 const abroad={...stream,Thing:{...stream.Thing,Locations:[{location:{coordinates:[6.14,46.21,400]}}]}};
 const sites=creaSites([stream,wrong,abroad],area);assert.equal(sites.length,1);
 const obs=time=>({phenomenonTime:new Date(time).toISOString(),result:0});
 const [out]=creaReadings(sites,[{'@iot.id':178,Observations:[obs(now),obs(now-900000),obs(now+900000)]}],area,now,now);
 assert.deepEqual([out.id,out.name,out.time,out.values],['crea-30','Montroc',now,{temp:0}]);
});
test('Dated totals and mountain reports preserve units, quality flags, dates and identifiers',async()=>{
 const {validDay,dailyStations,mountainReports,combineDay}=await import(path.join(server,'normalize.mjs'));
 assert.ok(validDay('2024-02-29'));for(const day of ['2026-02-29','2026-13-01','20261125',''])assert.equal(validDay(day),false);
 const day='2026-11-25',row={NUM_POSTE:74056417,AAAAMMJJ:day,NOM_USUEL:'LA FLEGERE',LAT:45.9625,LON:6.889167,ALTI:1850,TN:-3,TX:4,RR:0,FFM:2,FXI:90,QFXI:2};
 const daily=dailyStations([row,{...row,AAAAMMJJ:'2026-11-24'}],area,day);
 assert.deepEqual(daily[0].values,{minTemp:-3,maxTemp:4,rainDay:0,windDay:7.2});
 const r={geo_id_wigos:'0-250-0-74056417',validity_time:new Date(now).toISOString(),name:'LA FLEGERE',lat:row.LAT,lon:row.LON,Altitude:row.ALTI,ht_neige:1.23,t:271.15,ff:0,dd:null,u:72};
 const reports=mountainReports([r,{...r,t:274,validity_time:new Date(now-3600000).toISOString()},{...r,geo_id_wigos:'0-250-0-73000001'}],area,now-86400000,now);
 assert.deepEqual(reports[0].values,{snow:123,reportTemp:-2,wind:0,humidity:72});
 const all=combineDay(daily,reports);assert.equal(all.length,1);assert.equal(all[0].reportTime,now);
 assert.equal(all[0].values.rainDay,0);assert.equal(all[0].values.snow,123);
});

test('Live Météo-France values use validity time and six-minute rain is never treated as an hour',async()=>{
 const {frenchLive,uniqueAirfield}=await import(path.join(server,'normalize.mjs'));
 const site={Id_station:74182001,Nom_usuel:'MEYTHET',Longitude:6.09,Latitude:45.93,Altitude:455};
 const report={location:{inseeId:'74182001'},timestamps:{validityTime:new Date(now).toISOString()},snow:{snowDepth:0,unit:'m'},temperature:{air:0,unit:'°C'},rain:{amount6Min:4,unit:'mm'},wind:{averageSpeed:2,directionDegrees:0,gustInstant10Min:7,unit:'km/h'}};
 const mf=frenchLive(site,report,area,now);assert.deepEqual(mf.values,{temp:0,wind:2,gust:7,dir:0});
 assert.equal(frenchLive(site,report,area,now+100*60000),null);
 const records=uniqueAirfield([mf,{...mf,id:'metar-LFLP',values:{temp:1,qnh:1002}}]);
 assert.equal(records.length,1);assert.equal(records[0].values.temp,0);assert.equal(records[0].values.qnh,1002);
});
test('A continuous model is locally corrected by real measurements, with zero rain and masked borders',()=>{
 const frame={nx:2,ny:2,west:5.7,east:7.2,south:45.6,north:46.5,time:now,elevation:[500,500,500,500],values:{temp:[0,0,0,0],wind:[10,10,10,10],rain:[0,0,0,0]}};
 const at=F.indexAt(place.lon,place.lat),far=F.indexAt(6.86,45.92);
 const record={...place,time:now,alt:terrain[at]&32767,values:{wind:30,rain:8}};
 const raw=F.analyze('wind',terrain,[],frame,null),blend=F.analyze('wind',terrain,[record],frame,null);
 assert.equal(blend.used,1);assert.equal(blend.values.filter(Number.isFinite).length,Array.from(terrain).filter(n=>n&32768).length);
 assert.ok(blend.values[at]>29);assert.equal(blend.values[far],10);assert.equal(raw.values[at],10);assert.ok(Number.isNaN(blend.values[0]));
 const radar={time:now,values:new Float32Array(terrain.length).fill(0)};radar.values[far]=NaN;
 const rain=F.analyze('rain',terrain,[record],frame,radar);
 assert.ok(rain.values[at]>7);assert.equal(rain.values[far],0);
 const old=F.analyze('rain',terrain,[{...record,time:now-31*60000}],frame,radar);
 assert.equal(old.used,0);assert.equal(old.values[at],0);
 const onlyRadar=F.analyze('rain',terrain,[{...record,lon:6.86,lat:45.92}],null,radar);
 assert.equal(onlyRadar.used,0);
});

test('Gauge corrections require ten actual consecutive six-minute totals anchored to the live report',async()=>{
 const {hourlyGauge}=await import(path.join(server,'normalize.mjs'));
 const report={rain:{amount6Min:.2,unit:'mm'},timestamps:{referenceTime:new Date(now).toISOString()}};
 const data=Array.from({length:10},(_,k)=>({reference_time:new Date(now-k*360000+(k%3)*1000).toISOString(),rr_per:.2}));
 const series={station:741,availableKeys:['rr_per'],data};
 assert.equal(hourlyGauge(741,report,series),2);assert.equal(hourlyGauge(742,report,series),null);
 assert.equal(hourlyGauge(741,report,{...series,data:data.slice(1)}),null);
 assert.equal(hourlyGauge(741,report,{...series,data:[...data,{...data[4],rr_per:9}]}),null);
 assert.equal(hourlyGauge(741,{...report,rain:{...report.rain,amount6Min:2}},series),null);
});

test('Ski bulletins use the named observation level, retain a dated zero, and ignore heights without a matching site',async()=>{
 const {resortDepths}=await import(path.join(server,'normalize.mjs')),points=require(path.join(server,'ski-points.json'));
 const snow=[{name:'FORUM',altitude:1600,cm:0},{name:'GRANDES PLATIERES',altitude:2500,cm:250},{name:'FORUM',altitude:2500,cm:80},{name:'Bas des pistes',cm:100}];
 const data=resortDepths([{station_id:'flaine',day:'2026-11-25',snow},{station_id:'flaine',day:'2026-11-26',snow}],points,area);
 assert.deepEqual(data.map(p=>[p.alt,p.values.snow,p.bulletinDay,p.time]),[[1600,0,'2026-11-26',null],[2500,250,'2026-11-26',null]]);
 assert.notEqual(data[0].lat,data[1].lat);
});
test('The shared Balme and Prarion snow reports count once each across ski cards',async()=>{
 const {resortDepths}=await import(path.join(server,'normalize.mjs')),points=require(path.join(server,'ski-points.json'));
 const balme={name:'Balme Tour · Vallorcine',altitude:2270,cm:125},prarion={name:'Les Houches',altitude:1900,cm:20};
 const rows=[['vallorcine',[balme]],['chamonix-mont-blanc',[balme,prarion]],['les-houches',[prarion]]].map(([station_id,snow])=>({station_id,snow,day:'2026-11-26'}));
 const first=resortDepths(rows,points,area),reverse=resortDepths(rows.reverse(),points,area);
 assert.deepEqual(first.map(s=>s.id).sort(),reverse.map(s=>s.id).sort());
 assert.deepEqual(first.map(s=>s.alt).sort(),[1900,2270]);
});
test('Snow depth observations correct the same terrain band without depositing summit snow in the valley',()=>{
 const k=F.indexAt(6.695,46.005),lat=F.rows[Math.floor(k/F.grid.width)],lon=F.cols[k%F.grid.width],dem=terrain.slice();
 dem[k]=32768+1600;dem[k+1]=32768+2500;
 const frame={nx:2,ny:2,west:5.7,east:7.2,south:45.6,north:46.5,time:now,snowElevation:[500,500,500,500],values:{snow:[0,0,0,0]}};
 const summit={lat,lon,alt:2500,time:null,bulletinDay:'2026-11-25',values:{snow:200}};
 const a=F.analyze('snow',dem,[summit],frame,null);
 assert.equal(a.used,1);assert.equal(a.resorts,1);assert.equal(a.values[k],0);assert.ok(a.values[k+1]>195);
 assert.equal(F.analyze('snow',dem,[{...summit,bulletinDay:'2026-11-22'}],frame,null).used,0);
});
test('A dry valley stays bare beside a snowy mountainside, and can accumulate fresh snow',()=>{
 const fs=require('node:fs');
 const bytes=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/web/assets/observations-terrain.bin'));
 const dem=F.terrain(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
 const lon=6.62,lat=46.023,i=F.indexAt(lon,lat),h=dem[i]&32767,t=Date.now();
 const model={nx:2,ny:2,west:5.77,east:7.08,south:45.65,north:46.44,time:t,snowElevation:[1600,2000,1500,2500],values:{snow:[55,80,70,175]},snowValleys:[[lat,lon,h,0]]};
 assert.equal(F.analyze('snow',dem,[],model,null).values[i],0);
 const station=(z,cm)=>({lon,lat,alt:z,time:t,values:{snow:cm}});
 assert.equal(F.analyze('snow',dem,[station(h+650,120)],model,null).values[i],0);
 assert.ok(F.analyze('snow',dem,[station(h,7)],model,null).values[i]>6);
 model.snowValleys[0][3]=16;
 assert.ok(F.analyze('snow',dem,[],model,null).values[i]>=15);
 assert.equal(F.analyze('snow',dem,[station(h,0)],model,null).values[i],0);
 assert.deepEqual(F.metrics.snow.ticks.slice(-2),[200,300]);
});

const minute=60000,hour=60*minute;
function observationGrid(time,cm=0){
 return {mode:'field',time,cycle:Math.floor(time/(3*hour))*3*hour,
  nx:2,ny:2,west:5.7,east:7.2,south:45.6,north:46.5,
  elevation:Array(4).fill(500),snowElevation:Array(4).fill(500),
  values:{temp:Array(4).fill(6),snow:Array(4).fill(cm)}};
}
test('An older depth report has less influence on today’s snow, including a zero after a fresh fall',()=>{
 const i=F.indexAt(place.lon,place.lat),alt=terrain[i]&32767;
 const model=observationGrid(now,30);
 const at=(cm,when)=>F.analyze('snow',terrain,[{...place,alt,values:{snow:cm},...when}],model,null).values[i];
 assert.equal(at(0,{time:now}),0);
 assert.ok(at(0,{time:now-24*hour})>15);
 assert.ok(at(0,{bulletinDay:'2026-11-24'})>15);
 assert.equal(at(0,{bulletinDay:'2026-11-25'}),0);
 assert.equal(at(0,{bulletinDay:'2026-11-26'}),30);
 assert.equal(at(0,{bulletinDay:'2026-11-23'}),30);
 assert.equal(F.bulletinAge('2026-03-29',Date.parse('2026-03-30T00:30:00+02:00')),1);
 assert.equal(F.bulletinAge('2026-10-24',Date.parse('2026-10-25T23:30:00+01:00')),1);
});

// Exercise the actual controller, terrain and field computation without using a live server.
function mapSession(metric,respond,liveStations,rainValues,overrides={}){
 const cache={'obs-metric':metric},calls=[],elements={},events={},clock={time:now};
 const $=id=>elements[id]??={style:{},appendChild(){}};
 const map={getSize:()=>({x:345,y:377}),attributionControl:{setPrefix(){}},on(name,fn){events[name]=fn;},createPane:()=>({style:{}}),
  fitBounds(){},invalidateSize(){},closePopup(){},removeLayer(){},getCenter(){},getZoom(){},setView(pos){this.center=pos;}};
 const pane=()=>({addTo(){return this;},clearLayers(){}});
 const popup={once(){},setLatLng(ll){this.point=ll;return this;},setContent(label){this.label=label;return this;},
  getLatLng(){return this.point;},openOn(){return this;},isOpen(){return true;}};
 const marker={...pane(),bindPopup(label){this.label=label;return this;},openPopup(){return this;},
  getPopup(){return {getContent:()=>this.label};},setPopupContent(label){this.label=label;}};
 const canvas={getContext:()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(img){map.pixels=img.data;}}),toDataURL:()=>''};
 const context={Date:class extends Date{static now(){return clock.time;}},ObservationField:F,MeteoMapPlaces:{attach(_map,_pane,_depth,temperature){map.temperature=temperature;}},
  btoa,atob,setTimeout,clearTimeout,SwissRadar:{loadFrames:async()=>rainValues?[{time:clock.time/1000,url:'cpc.h5'}]:[]},
  Worker:class{postMessage(){this.onmessage({data:{values:rainValues.buffer}});}terminate(){}},
  AbortController,setInterval(fn){clock.tick=fn;},clearInterval(){delete clock.tick;},navigator:{onLine:true},
  document:{hidden:false,createElement:()=>canvas},L:{map:()=>map,layerGroup:pane,imageOverlay:()=>({...pane(),getElement:()=>map.image={style:{}}}),geoJSON:pane,popup:()=>popup,circleMarker:()=>marker},
  fetch:async()=>({ok:true,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length)})};
 Object.assign(context,overrides);
 require('node:vm').runInNewContext(fs.readFileSync(path.join(web,'observations.js'),'utf8'),context);
 const controller=context.MeteoObservations.create({$,icon:()=>'',escape:x=>x,liveStations,service:{base:'https://test.invalid/'},
  storage:{get:(k,d)=>cache[k]??d,set:(k,v)=>cache[k]=v},fetchJSON:async(url,signal)=>{
   if(url.startsWith('assets/'))return {};
   const params=new URL(url).searchParams;
   const call={mode:params.get('mode'),time:Number(params.get('time')),signal,now:clock.time};
   calls.push(call);
   return respond(call);
  }});
 return {controller,clock,cache,calls,$,popup,marker,map,inspect:(lng=place.lon,lat=place.lat)=>events.click({latlng:{lat,lng}})};
}
test('Current weather opens first on upgrade and respects subsequent choices and dashboard shortcuts',async()=>{
 const sky={stop(){},refresh(){},draw(){}};
 const respond=({mode,time,now})=>mode==='field'?observationGrid(time):{mode,retrievedAt:now,stations:[]};
 const {controller,$,cache,calls}=mapSession('temp',respond,null,null,{MeteoCurrentMap:{create:()=>sky}});
 controller.enter();await controller.refresh();
 const menu=()=>Array.from($('obs-filters').innerHTML.matchAll(/data-metric="(\w+)"/g),m=>m[1]);
 const chosen=()=>cache['obs-metric'];
 assert.deepEqual(menu(),['weather','temp','rain','wind','gust','humidity','pressure','snow']);
 assert.equal(chosen(),'weather');
 assert.match($('obs-filters').innerHTML,/data-metric="weather" aria-pressed="true"/);
 assert.equal(calls.length,0);
 controller.leave();controller.selectMap('temp');controller.enter();await controller.refresh();
 assert.equal(chosen(),'temp');
 assert.equal($('obs-key-unit').textContent,'°C');
 controller.leave();controller.enter();await controller.refresh();
 assert.equal(chosen(),'temp');
 controller.leave();
});
test('One-hour map, legend and popups distinguish dry, wet and unavailable cells through a cache reload',async()=>{
 const values=new Float32Array(terrain.length).fill(NaN),k=F.indexAt(place.lon,place.lat);
 values.set([0,NaN,.001,.099,.10,.299,.30],k);
 const respond=({mode,time,now})=>mode==='field'?observationGrid(time):{mode,retrievedAt:now,stations:[]};
 const fresh=mapSession('rain',respond,null,values),cached=mapSession('rain',respond);
 for(const session of [fresh,cached]){
  const {controller,$,map,popup,inspect}=session;
  if(session===cached)cached.cache['obs-rain-v1']=fresh.cache['obs-rain-v1'];
  controller.enter();await controller.refresh();
  assert.match($('obs-key-name').textContent,/Cumul .*sur 1 h/);
  assert.equal($('obs-key-unit').textContent,'mm');
  assert.equal($('obs-method').textContent,'');
  assert.deepEqual($('obs-scale').style.background.match(/#[0-9a-f]{6}/g),intensityBands.map(b=>b.rain));
  const ticks=Array.from($('obs-ticks').innerHTML.matchAll(/<span[^>]*>(.*?)<\/span>/g),m=>m[1]);
  assert.deepEqual(ticks,['&lt;0,1','0,1','0,3','1','2','5','10','20','50+']);
  assert.equal(map.image.style.imageRendering,'pixelated');
  for(let i=0;i<7;i++){
   const j=k+i;
   inspect(F.cols[j%F.grid.width],F.rows[Math.floor(j/F.grid.width)]);
   const color=F.rgb('rain',values[j]);
   assert.deepEqual(Array.from(map.pixels.slice(4*j,4*j+4)),color?[...color,220]:[0,0,0,0]);
   const mm=['0','indisponible','≤ 0,01','0,09','0,1','0,29','0,3'][i];
   assert.ok(popup.label.includes(i===1?mm:'<b>'+mm+' mm</b>'),popup.label);
  }
  controller.leave();
 }
});
test('Missing snow does not inherit the temperature timestamp or block another grid within the hour',async()=>{
 let depth=null;
 const report={id:'ski',...place,alt:terrain[F.indexAt(place.lon,place.lat)]&32767,values:{snow:0},time:null};
 const session=mapSession('snow',({mode,time,now})=>mode==='field'?observationGrid(time,depth):
  {mode,retrievedAt:now,stations:['2026-11-24','2026-11-26','2026-11-23'].map(bulletinDay=>({...report,bulletinDay}))});
 const {controller,clock,calls,$,popup}=session;
 controller.enter();await controller.refresh();
 assert.match($('obs-caption').textContent,/24 novembre 2026/);
 assert.match($('obs-method').textContent,/Hachures = hauteur inconnue/);
 assert.match($('obs-alert').textContent,/Grille Open-Meteo indisponible/);
 session.inspect();assert.match(popup.label,/<b>0 cm/);
 depth=30;clock.time+=minute;await clock.tick();
 assert.deepEqual(calls.map(c=>c.mode),['field','snow']);
 clock.time+=2*minute;await clock.tick();
 assert.deepEqual(calls.map(c=>c.mode),['field','snow','field']);
 assert.equal($('obs-alert').hidden,true);
 assert.match(popup.label,/<b>20 cm/);
 depth=0;await controller.refresh(true);
 assert.match(popup.label,/<b>0 cm/);
 assert.deepEqual(calls.map(c=>c.mode),['field','snow','field','field','snow']);
 controller.leave();
});
test('Leaving an unfinished map and returning immediately restarts loading and ignores late replies',async()=>{
 let release;
 const first=new Promise(resolve=>{release=resolve;});
 const {controller,cache,calls}=mapSession('snow',({mode,time,now,signal})=>{
  if(!calls.some(c=>c.signal.aborted))return first.then(()=>mode==='field'?observationGrid(time,90):{mode,retrievedAt:now,stations:[{}]});
  assert.equal(signal.aborted,false);
  return mode==='field'?observationGrid(time,10):{mode,retrievedAt:now,stations:[]};
 });
 controller.enter();controller.leave();controller.resorts([],()=>{},'');
 await Promise.all([controller.refresh(),controller.refresh(true)]);
 assert.equal(calls.length,4);assert.ok(calls.slice(0,2).every(c=>c.signal.aborted));
 release();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(cache['obs-v3-model'].values.snow[0],10);
 assert.equal(cache['obs-snow-surface'].stations.length,0);
 controller.leave();
});
test('Live observations renew after three minutes and retry a previous model cycle without accepting stale data',async()=>{
 let lag=true,stale=false;
 const {controller,clock,calls,cache,$}=mapSession('temp',({mode,time,now})=>{
  if(mode==='field'){const grid=observationGrid(time);if(lag)grid.cycle-=3*hour;return grid;}
  return {mode,retrievedAt:stale?now-hour:now,stations:[]};
 });
 controller.enter();await controller.refresh();
 assert.match($('obs-alert').textContent,/cycle précédent/);
 lag=false;clock.time+=3*minute;await clock.tick();
 assert.equal($('obs-alert').hidden,true);
 assert.deepEqual(calls.map(c=>c.mode),['field','live','field','live']);
 stale=true;clock.time+=3*minute;await clock.tick();
 assert.equal(cache['obs-v1-live'].retrievedAt,now+3*minute);
 assert.match($('obs-alert').textContent,/indisponibles/);
 controller.suspend();assert.equal(clock.tick,undefined);
 clock.time+=hour;stale=false;await controller.refresh();
 assert.equal(cache['obs-v3-model'].time,now+hour);
 assert.equal(cache['obs-v1-live'].retrievedAt,clock.time);
 assert.equal($('obs-alert').hidden,true);
 controller.leave();
});
test('A slow grid crossing midnight in Paris is replaced and yesterday’s cached ski list is rechecked',async()=>{
 let release;
 const first=new Promise(resolve=>{release=resolve;});
 const {controller,clock,cache,calls,$}=mapSession('snow',async({mode,time,now:at})=>{
  if(mode==='snow')return {mode,retrievedAt:at,stations:[]};
  if(time===now)await first;
  const grid=observationGrid(time,25);
  if(at<now+hour+3*minute)grid.values.snow[0]=null;
  return grid;
 });
 clock.time=now+hour-1000;controller.enter();
 const waiting=controller.refresh();
 clock.time+=1000;release();await waiting;
 assert.equal(cache['obs-v3-model'].time,now+hour);
 assert.match($('obs-alert').textContent,/partielle/);
 await clock.tick();
 assert.deepEqual(calls.map(c=>c.mode),['field','snow','field','snow']);
 clock.time+=3*minute;await clock.tick();
 assert.equal($('obs-alert').hidden,true);
 assert.equal(cache['obs-v3-model'].values.snow[0],25);
 controller.leave();
});
test('La Tête des Saix est commune aux Carroz et à Samoëns, les relevés nordiques restent localisés',async()=>{
 const {resortDepths}=await import(path.join(server,'normalize.mjs')),points=require(path.join(server,'ski-points.json'));
 const snow=[{name:'Tête des Saix',altitude:2120,cm:105}];
 const rows=['samoens','les-carroz-daraches'].map(station_id=>({station_id,snow,day:'2026-12-20'}));
 rows.push({station_id:'fond-plateau-des-glieres',day:'2026-12-20',snow:[{name:'Station',altitude:1450,cm:30},{name:'Station',altitude:1700,cm:120}]});
 const result=resortDepths(rows,points,area);
 assert.equal(result.length,2);
 assert.deepEqual(result.map(p=>p.values.snow).sort((a,b)=>a-b),[30,105]);
});

test('Une référence fraîche à la bonne altitude est conservée au point de mesure, y compris 0 °C',()=>{
 const k=F.indexAt(place.lon,place.lat),alt=terrain[k]&32767;
 const model=observationGrid(now),at=now+59*minute;
 const ref={id:'mf-74',...place,alt,time:at,values:{temp:0}};
 const run=sites=>F.analyze('temp',terrain,sites,model,null,at);
 const raw=run([]).values[k];
 assert.equal(run([ref]).values[k],0);
 assert.equal(run([{...ref,tempUse:'indicative'}]).used,0);
 assert.equal(run([{...ref,tempUse:'excluded'}]).used,0);
 assert.equal(run([{...ref,id:'sc-99',values:{temp:22}}]).values[k],raw);
 assert.equal(run([{...ref,tempUse:'local',values:{temp:22}}]).values[k],raw);
 assert.equal(run([{...ref,alt:null}]).used,0);
 assert.equal(run([{...ref,time:at+2*minute}]).used,0);
 assert.equal(run([{...ref,time:at-60*minute}]).used,0);
 assert.equal(run([{...ref,tempUse:'local',time:at-30*minute}]).used,0);
 assert.ok(run([{...ref,time:now}]).values[k]>raw-1);
 assert.ok(run([{...ref,time:at-30*minute}]).values[k]<raw-1);
 assert.equal(run([{...ref,alt:alt+300}]).values[k],raw);
});

test('Les températures ne passent pas directement une crête ou une vallée encaissée',()=>{
 const k=F.indexAt(place.lon,place.lat),y=Math.floor(k/F.grid.width),x=k%F.grid.width;
 const dem=new Uint16Array(terrain.length).fill(32768+500);
 const model=observationGrid(now);
 const ref={id:'mf-74',lon:F.cols[x+6],lat:F.rows[y],alt:500,time:now,values:{temp:1}};
 const run=()=>F.analyze('temp',dem,[ref],model,null,now);
 assert.ok(run().values[k]<2);
 for(const h of [780,220]){
  dem[k+3]=32768+h;
  assert.equal(run().values[k],6);
  assert.equal(F.nearbyTemperature(F.cols[x],F.rows[y],dem,[ref],now),null);
  const sparse=F.analyze('temp',dem,[ref],null,null,now);
  assert.ok(Number.isNaN(sparse.values[k]));
  assert.equal(sparse.values[k+6],1);
 }
});

test('Le biais régional exige plusieurs références concordantes et reste borné',()=>{
 const k=F.indexAt(place.lon,place.lat),y=Math.floor(k/F.grid.width),x=k%F.grid.width;
 const dem=new Uint16Array(terrain.length).fill(32768+500);
 const model=observationGrid(now);
 const sites=[30,33,36,39].map(i=>({id:'mf-'+i,lon:F.cols[x+i],lat:F.rows[y],alt:500,time:now,values:{temp:-6}}));
 const at=rows=>F.analyze('temp',dem,rows,model,null,now).values[k];
 assert.equal(at(sites.slice(0,2)),6);
 assert.equal(at(sites.map(s=>({...s,tempUse:'indicative'}))),6);
 assert.equal(at(sites.map(s=>({...s,alt:1200}))),6);
 assert.ok(at(sites)>=3&&at(sites)<6);
});

test('Le repère de la carte utilise le flux partagé et affiche la température mesurée avec sa source',async()=>{
 const site={id:'mf-740',name:'Annecy',...place,alt:452,time:now,source:'Météo-France',values:{temp:-1.2}};
 let snapshot={mode:'live',retrievedAt:now,stations:[site]};
 const requests=[];
 const shared={peek:()=>snapshot,get:async force=>{
  requests.push(force);
  snapshot={...snapshot,stations:[{...site,values:{temp:0}}]};
  return snapshot;
 }};
 const session=mapSession('temp',({mode,time})=>{assert.equal(mode,'field');return observationGrid(time);},shared);
 const {controller,marker,popup,clock,map,cache}=session;
 controller.enter();await controller.refresh();
 assert.equal(controller.focusStation({...site,tempUse:'excluded'}),false);
 assert.equal(controller.focusStation(site),true);
 assert.equal(map.center[0],place.lat);assert.equal(map.center[1],place.lon);
 assert.match(marker.label,/Annecy.*452 m.*-1,2 °C.*Météo-France/);
 session.inspect();assert.match(popup.label,/-1,2 °C/);
 await controller.refresh(true);assert.deepEqual(requests,[true]);
 assert.match(marker.label,/0 °C/);assert.match(popup.label,/0 °C/);
 assert.equal(cache['obs-v1-live'],undefined);
 clock.time+=91*minute;await clock.tick();
 assert.match(marker.label,/indisponible/);
 controller.leave();
});

test('Une altitude ponctuelle distingue crête et vallée sans modifier le champ ni le relevé',()=>{
 const {lat,lon}=place,model=observationGrid(now,0),k=F.indexAt(lon,lat);
 const site={id:'thermometre',tempUse:'reference',...place,alt:500,time:now,values:{temp:9}};
 const temp=F.analyze('temp',terrain,[site],model,null,now);
 const old=temp.values[k];
 assert.equal(temp.at(lon,lat,500),9);
 assert.ok(Math.abs(temp.at(lon,lat,1500)-1)<1e-5);
 assert.equal(temp.values[k],old);
 assert.equal(site.values.temp,9);
 assert.equal(F.nearbyTemperature(lon,lat,terrain,[site],now,1500),null);
 assert.ok(F.nearbyTemperature(lon,lat,terrain,[site],now,500));
 model.snowValleys=[[lat,lon,500,0],[lat,lon,1500,85]];
 const snow=F.analyze('snow',terrain,[],model,null,now);
 assert.equal(snow.at(lon,lat,500),0);
 assert.ok(Math.abs(snow.at(lon,lat,1500)-85)<.1);
 const withReport=F.analyze('snow',terrain,[{...site,values:{snow:12}}],model,null,now);
 assert.equal(withReport.at(lon,lat,500),12);
 assert.equal(withReport.at(lon,lat,1500),snow.at(lon,lat,1500));
 assert.ok(Number.isNaN(withReport.at(6.142,46.204,500)));
});
test('La carte neige démarre sans chiffres, indique 300+ en noir et conserve les hauteurs au toucher',async()=>{
 const session=mapSession('snow',({mode,time,now})=>mode==='field'?observationGrid(time,357):{mode,retrievedAt:now,stations:[]});
 const {controller,$,map,cache,inspect,popup}=session;
 const toggle=$('obs-depth-values'),attrs={};
 toggle.setAttribute=(key,val)=>attrs[key]=val;
 controller.enter();await controller.refresh();
 assert.equal(toggle.hidden,false);assert.equal(attrs['aria-pressed'],'false');
 assert.match($('obs-scale').style.background,/#000000 94%\)$/);
 assert.match($('obs-ticks').innerHTML,/300\+<\/span>$/);
 const k=F.indexAt(place.lon,place.lat);
 assert.deepEqual([...map.pixels.slice(4*k,4*k+4)],[0,0,0,255]);
 inspect();assert.match(popup.label,/<b>357 cm/);
 toggle.onclick();assert.equal(cache['obs-depth-values'],true);assert.equal(attrs['aria-pressed'],'true');
 controller.leave();controller.enter();await controller.refresh();
 assert.equal(attrs['aria-pressed'],'true');
 toggle.onclick();assert.equal(cache['obs-depth-values'],false);
 controller.leave();
});
test('La fiche de neige privilégie le relevé récent de même altitude',async()=>{
 const alt=terrain[F.indexAt(place.lon,place.lat)]&32767;
 const reports=[
  {id:'pente',name:'Versant',...place,alt:alt+205,time:now,values:{snow:25}},
  {id:'ancien',name:'Hier',...place,alt,time:now-30*hour,values:{snow:4}},
  {id:'fond',name:'Fond de vallée',...place,lon:place.lon+.006,alt,time:now,values:{snow:10}}
 ];
 const session=mapSession('snow',({mode,time,now})=>mode==='field'?observationGrid(time,0):
  {mode,retrievedAt:now,stations:reports});
 session.controller.enter();await session.controller.refresh();
 session.inspect();
 assert.match(session.popup.label,/Fond de vallée/);
 assert.doesNotMatch(session.popup.label,/Versant|Hier/);
 session.controller.leave();
});

test('Le profil mesuré entre vallée et versant peut inverser la pente du modèle',()=>{
 const x=100,y=90,k=y*F.grid.width+x,lon=F.cols[x],lat=F.rows[y];
 const dem=new Uint16Array(terrain.length).fill(32768+800);
 for(let i=-4;i<=4;i++)dem[k+i]=32768+800+75*i;
 const low={id:'mf-bas',lon:F.cols[x-4],lat,alt:500,time:now,values:{temp:-4}};
 const high={id:'smn-haut',lon:F.cols[x+4],lat,alt:1100,time:now,values:{temp:6}};
 const run=(a=low,b=high,extra=[])=>F.analyze('temp',dem,[a,b,...extra],observationGrid(now),null,now);
 const f=run();
 assert.ok(Math.abs(f.values[k]-1)<.25);
 assert.ok(Math.abs(f.at(lon,lat,800)-f.values[k])<.001);
 assert.ok(f.values[k-1]<f.values[k]&&f.values[k]<f.values[k+1]);
 assert.equal(f.at(low.lon,lat,500),-4);
 assert.equal(f.at(high.lon,lat,1100),6);
 const sparse=F.analyze('temp',dem,[low,high],null,null,now);
 assert.equal(sparse.values[k],1);
 assert.equal(sparse.at(lon,lat,800),1);
 assert.ok(sparse.confidence[k]>0);
 const normal=run({...low,values:{temp:4}},{...high,values:{temp:-2}});
 assert.ok(normal.values[k-1]>normal.values[k]&&normal.values[k]>normal.values[k+1]);
 const middle={...low,id:'crea-milieu',lon,alt:800,values:{temp:-1}};
 assert.equal(run(low,high,[middle]).values[k],-1);
 assert.equal(run(low,high,[middle]).at(lon,lat,800),-1);
 const baseline=F.analyze('temp',dem,[],observationGrid(now),null,now).values[k];
 for(const patch of [{time:now-25*minute},{time:now-61*minute},{tempUse:'local'},{tempUse:'indicative'},{values:{temp:21}}]){
  assert.equal(run(low,{...high,...patch}).values[k],baseline);
 }
 dem[k+2]=32768+1550;
 assert.equal(run().values[k],baseline);
 assert.ok(Math.abs(run().at(lon,lat,800)-baseline)<1e-5);
});

test('Thermomètre horaire en vallée, transition au changement d’heure et expiration',()=>{
 const t=Math.floor(now/hour)*hour;
 const s={id:'mf-74266001',tempUse:'reference',...place,alt:815,time:t,values:{temp:-.9}};
 assert.equal(F.temperatureSite(s,t+51*minute).reliability,1);
 assert.ok(F.temperatureSite(s,t+65*minute).reliability<1);
 assert.equal(F.temperatureSite(s,t+75*minute),null);
 assert.equal(F.temperatureSite({...s,time:t+6*minute},t+66*minute),null);
 assert.equal(F.temperatureSite({...s,tempUse:'local'},t+31*minute),null);
});
test('La température ICON reste locale et la mesure de référence est prioritaire',()=>{
 const x=100,y=90,k=y*F.grid.width+x,lon=F.cols[x],lat=F.rows[y];
 const dem=new Uint16Array(terrain.length).fill(32768+500);
 const model=observationGrid(now);
 const run=(points,sites=[])=>F.analyze('temp',dem,sites,{...model,airPoints:points},null,now);
 assert.equal(run([[lat,lon,500,null],[lat,lon,1200,-6]]).values[k],6);
 const points=[[lat,F.cols[x+4],500,-5]];
 const f=run(points);
 assert.ok(f.values[k]<3&&f.values[k]>-5);
 assert.ok(Math.abs(f.at(lon,lat,500)-f.values[k])<.001);
 const ref={id:'mf-test',lon,lat,alt:500,time:now,values:{temp:0}};
 assert.equal(run(points,[ref]).values[k],0);
 dem[k+2]=32768+1200;
 assert.equal(run(points).values[k],6);
});
test('Trois écarts concordants renforcent le froid en fond encaissé sans refroidir autant un versant ouvert',()=>{
 const x=90,y=90,k=y*F.grid.width+x;
 const dem=new Uint16Array(terrain.length).fill(32768+500);
 for(const offset of [-5,5])for(let i=0;i<F.grid.width;i++)dem[(y+offset)*F.grid.width+i]=32768+1100;
 const model=observationGrid(now);
 const sites=[28,32,36].map(i=>({id:'mf-'+i,lon:F.cols[x+i],lat:F.rows[y],alt:500,time:now,values:{temp:0}}));
 const run=(terrain,refs)=>F.analyze('temp',terrain,refs,model,null,now).values[k];
 assert.equal(run(dem,sites.slice(0,2)),6);
 const open=dem.slice();
 open.fill(32768+500,(y-5)*F.grid.width,(y-4)*F.grid.width);
 assert.ok(run(dem,sites)<run(open,sites)-1);
});

test('Les températures restent sans symbole et les relevés directs gardent leur provenance',async()=>{
 const {lon,lat}=place,alt=terrain[F.indexAt(lon,lat)]&32767;
 for(const direct of [false,true]){
  const stations=direct?[{lon,lat,alt,time:now,id:'mf-direct',name:'Station',tempUse:'reference',values:{temp:3}}]:[];
  const {controller,map,$,inspect,popup}=mapSession('temp',({mode,time,now})=>
   mode==='field'?observationGrid(time):{mode,retrievedAt:now,stations});
  controller.enter();await controller.refresh();
  assert.equal($('obs-key-name').textContent,'Température');
  const badge=map.temperature([lat,lon]);
  if(direct)assert.equal(badge,'3°');
  else assert.match(badge,/^-?[0-9]+(?:,[0-9]+)?°$/);
  inspect();
  assert.match(popup.label,direct?/Relevé de proximité/:/^Température<br>/);
  controller.leave();
 }
});

test('Le dernier cumul valide est consultable pendant une requête radar lente',async()=>{
 const values=new Float32Array(terrain.length).fill(2.5);
 const ready=({mode,time,now})=>mode==='field'?observationGrid(time):{mode,retrievedAt:now,stations:[]};
 const fresh=mapSession('rain',ready,null,values);
 fresh.controller.enter();await fresh.controller.refresh();fresh.controller.leave();
 let release;
 const reading=new Promise(resolve=>release=resolve);
 const cached=mapSession('rain',ready,null,null,{SwissRadar:{loadFrames:()=>reading}});
 cached.cache['obs-rain-v1']=fresh.cache['obs-rain-v1'];
 cached.controller.enter();
 await new Promise(resolve=>setImmediate(resolve));
 cached.inspect();assert.match(cached.popup.label,/2,5 mm/);
 release([]);await cached.controller.refresh();
 assert.match(cached.$('obs-alert').textContent,/Dernier cumul radar enregistré/);
 cached.controller.leave();
});

test('Neige régionale, annulation, retour immédiat et secours si le worker échoue',async()=>{
 const regional=new Uint8Array(fs.readFileSync(path.join(web,'assets/forecast/altitudes.bin'))).buffer;
 const jobs=[],layers=[];
 let cm=20;
 const session=mapSession('snow',({mode,time,now})=>{
  if(mode==='field'){
   const model=observationGrid(time,cm);
   return {...model,region:{...model,...F.regional().grid}};
  }
  return {mode,retrievedAt:now,stations:[]};
 },null,null,{
   ForecastTemperature:require(path.join(web,'forecast-temperature.js')),
   fetch:async url=>({ok:true,arrayBuffer:async()=>url.endsWith('altitudes.bin')?regional:terrain.buffer.slice(0)}),
   MeteoTerrain:{attach:()=>({resume(){},suspend(){},refresh(){}}),load:async()=>true,sample:()=>({z:900})},
   MeteoSnowLayer:{attach(map,{field}){layers.push(field);return {};}},
   Worker:class{postMessage(data){this.payload=data;jobs.push(this);}terminate(){this.closed=true;}}
 });
 const view=session.controller;
 view.enter();await view.refresh();
 const old=jobs.at(-1);
 assert.ok(old.payload.prepareSnow&&old.payload.fine);
 view.suspend();assert.ok(old.closed);
 await view.refresh();
 const running=jobs.at(-1);
 assert.notEqual(old,running);
 old.onmessage({data:{error:true}});
 assert.equal(layers.length,0);
 running.onmessageerror();
 assert.equal(layers.length,1);
 const depth=()=>layers.at(-1).at(place.lon,place.lat,900);
 assert.equal(depth(),20);
 const count=jobs.length;
 view.leave();view.resorts([],()=>{},'');await view.refresh();
 assert.equal(jobs.length,count);
 cm=38;await view.refresh(true);
 assert.ok(jobs.length>count);
 jobs.at(-1).onerror();
 assert.equal(depth(),38);
 view.leave();
});

test('Le sélecteur conserve le cadrage et sépare les 24 h de chutes des hauteurs au sol',async()=>{
 const model=observationGrid(now,75);
 model.snowValleys=[[place.lat,place.lon,500,75]];
 model.fresh={hours:24,values:Array(4).fill(4.2),valleys:[[place.lat,place.lon,500,4.2]]};
 const station={...place,id:'local',alt:terrain[F.indexAt(place.lon,place.lat)]&32767,time:now,values:{snow:82}};
 const {controller,$,map,cache,inspect,popup,calls}=mapSession('snow',({mode})=>
  mode==='field'?model:{mode,retrievedAt:now,stations:[station]});
 const depth=$('obs-snow-depth'),fresh=$('obs-snow-fresh');
 for(const b of [depth,fresh])b.setAttribute=(key,val)=>b[key]=val;
 let fits=0;map.fitBounds=()=>fits++;
 controller.enter();await controller.refresh();
 assert.equal($('obs-snow-kind').hidden,false);
 inspect();assert.match(popup.label,/82 cm/);
 const initialFits=fits;
 await fresh.onclick();
 assert.equal(fresh['aria-pressed'],'true');assert.equal(depth['aria-pressed'],'false');
 assert.equal(cache['obs-snow-fresh'],true);
 assert.match($('obs-key-name').textContent,/Neige fraîche 24 h/);
 assert.match($('obs-caption').textContent,/Du 24 nov.*23:00 au 25 nov.*23:00/);
 assert.match($('obs-ticks').innerHTML,/60\+/);
 assert.deepEqual($('obs-scale').style.background.match(/#[0-9a-f]{6}/g),F.metrics.fresh.colors);
 assert.equal(cache['obs-v3-model'].values.snow[0],75);
 inspect();assert.match(popup.label,/4,2 cm.*neige fraîche.*24 h/);
 assert.doesNotMatch(popup.label,/75 cm|82 cm|au sol/);
 const k=F.indexAt(place.lon,place.lat)*4;
 assert.deepEqual([...map.pixels.slice(k,k+4)],[...F.rgb('fresh',4.2),225]);
 await depth.onclick();
 assert.match($('obs-scale').style.background,/#000000 94%\)$/);
 assert.equal(fits,initialFits);
 inspect();assert.match(popup.label,/82 cm/);
 assert.equal(calls.filter(c=>c.mode==='field').length,1);
 controller.leave();
});
test('En mode frais un zéro est connu, une heure manquante efface le cumul et les relevés ne reviennent pas',async()=>{
 const {controller,$,clock,inspect,popup,calls,map}=mapSession('snow',({mode,time,now:t})=>{
  if(mode!=='field')return {mode,retrievedAt:t,stations:[]};
  return {...observationGrid(time,98),fresh:{hours:24,values:Array(4).fill(time===now?0:null)}};
 });
 controller.enter();await controller.refresh();await $('obs-snow-fresh').onclick();
 inspect();assert.match(popup.label,/0 cm.*neige fraîche/);
 const i=F.indexAt(place.lon,place.lat);
 assert.equal(map.pixels[4*i+3],0);
 controller.leave();controller.enter();await controller.refresh();
 assert.match($('obs-key-name').textContent,/fraîche/);
 clock.time+=hour;
 await controller.refresh();
 assert.match($('obs-caption').textContent,/indisponible/);
 assert.equal(calls.filter(c=>c.mode==='snow').length,1);
 await $('obs-snow-depth').onclick();inspect();assert.match(popup.label,/98 cm/);
 controller.leave();
});
test('Une ancienne grille ou une mauvaise période de cumul ne remplace jamais la neige fraîche',()=>{
 const frame=observationGrid(now,70);
 frame.snowValleys=[[place.lat,place.lon,500,70]];
 assert.equal(F.freshSnowFrame(frame),null);
 for(const fresh of [{hours:12,values:[1,1,1,1]},{hours:24,values:[1,1]},{hours:24,values:[null,-1,NaN,'0']}]){
  assert.equal(F.freshSnowFrame({...frame,fresh}),null);
 }
 const mesh={...frame,fresh:{hours:24,values:[.3,.3,.3,.3]}};
 assert.equal(F.freshSnowFrame({...frame,region:{...mesh,time:now-hour}}),null);
 const converted=F.freshSnowFrame({...frame,region:mesh});
 assert.equal(F.hasModel('snow',converted),false);
 assert.equal(F.hasModel('snow',converted.region),true);
 assert.deepEqual(converted.region.snowValleys,[]);
 const field=F.analyze('snow',terrain,[{...place,time:now,alt:500,values:{snow:90}}],converted.region,null,now);
 assert.equal(field.stations.length,0);
 assert.ok(Math.abs(field.at(place.lon,place.lat,500)-.3)<1e-5);
});
test('Les autres cartes météo masquent la sélection du type de neige',async()=>{
 const {controller,$}=mapSession('temp',({mode,time})=>mode==='field'?observationGrid(time):{mode,retrievedAt:now,stations:[]});
 controller.enter();await controller.refresh();
 assert.equal($('obs-snow-kind').hidden,true);
 controller.leave();
});

test('Seules les mesures horodatées de 24 h et géolocalisées arrivent dans le flux de neige fraîche',async()=>{
 const {freshStations,resortDepths}=await import(path.join(server,'normalize.mjs'));
 const points=require(path.join(server,'ski-points.json'));
 const row={station_id:'les-contamines-montjoie',day:'2026-11-25',snow:[
  {name:'ETAPE',altitude:1450,cm:39,freshCm:3.9,freshEnd:now-minute},
  {name:'SIGNAL',altitude:1870,cm:76,freshCm:4.8,freshEnd:now-minute},
  {name:'VILLAGE',altitude:1160,cm:12,freshCm:8,freshEnd:now-minute},
  {name:'INCONNU',altitude:1500,cm:50,freshCm:4,freshEnd:now-minute}
 ]};
 const reports=(input=row,t=now)=>freshStations(resortDepths([input],points,area),t);
 assert.deepEqual(reports().map(s=>[s.alt,s.time,s.values]),[[1450,now-minute,{fresh:3.9}],[1870,now-minute,{fresh:4.8}]]);
 assert.deepEqual(reports(row,now+2*hour),[]);
 const at=(freshCm,freshEnd)=>reports({...row,snow:[{...row.snow[0],freshCm,freshEnd}]});
 assert.equal(at(0,now).length,1);
 for(const bad of [null,NaN,'5',-1,251])assert.equal(at(bad,now).length,0);
 for(const bad of [undefined,null,now+minute,now-24*hour])assert.equal(at(1,bad).length,0);
 assert.equal(reports({...row,day:'2026-11-24'}).length,0);
});
test('Les cumuls corrigent le modèle près des balises sans atteindre une autre altitude ou une vallée éloignée',()=>{
 const t=now-hour/2,model=F.freshSnowFrame({...observationGrid(t,82),fresh:{hours:24,values:Array(4).fill(1.4)}});
 const gauge={...place,id:'g',time:t-minute,alt:500,values:{snow:39,fresh:3.9}};
 const field=(rows,input=model)=>F.analyze('snow',terrain,rows,input,null,now);
 const map=field([gauge,{...gauge,id:'other',lon:place.lon+.019,values:{fresh:3.9}}]);
 const read=(f,h=500,x=0)=>f.at(place.lon+x,place.lat,h);
 assert.ok(Math.abs(read(map)-3.9)<1e-5);
 assert.ok(read(map,500,.008)>1.4&&read(map,500,.008)<=3.900001);
 assert.ok(Math.abs(read(map,1500)-1.4)<1e-5);
 assert.ok(Math.abs(read(map,500,.07)-1.4)<1e-5);
 assert.equal(map.stations.length,2);
 assert.equal(read(field([{...gauge,values:{fresh:0}}])),0);
 for(const m of [1,9,29,49,59]){
  const latest={...gauge,time:t+m*minute};
  const neighbor={...gauge,id:'nearby',lon:place.lon+.0009,values:{fresh:9}};
  const observed=F.analyze('snow',terrain,[neighbor,latest],model,null,t+59*minute);
  assert.equal(read(observed),3.9);
 }
 const dry={...model,values:{snow:[0,0,0,0]}};
 assert.equal(read(field([gauge],dry)),3.9);
 assert.equal(read(field([gauge],dry),500,.019),0);
 const unmapped=field([{...gauge,time:t-hour},{...gauge,time:now+1},{...gauge,values:{snow:55}},{...gauge,approxLevel:true}]);
 assert.equal(unmapped.stations.length,0);
 assert.ok(Math.abs(read(unmapped)-1.4)<1e-5);
});
test('Le fond régional conserve la correction des balises après transfert du calcul entre deux threads',()=>{
 const R=F.regional(),buffer=fs.readFileSync(path.join(web,'assets/forecast/altitudes.bin'));
 const bytes=buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.length);
 const grid={...observationGrid(now,78),fresh:{hours:24,values:Array(4).fill(1.4)}};
 const model=F.freshSnowFrame({...grid,region:grid});
 const station={id:'etape',time:now-minute,lat:45.80284,lon:6.71399,alt:1450,values:{fresh:3.9}};
 const args=[bytes,model,[station],now,null,()=>1];
 const data=R.regionalSnow(...args,{prepare:true});
 const final=R.regionalSnow(...args,{queryOnly:true,prepared:structuredClone(data)});
 assert.equal(final.stations.length,1);
 assert.ok(Math.abs(final.at(station.lon,station.lat,station.alt)-3.9)<1e-5);
 assert.ok(Math.abs(final.at(station.lon,station.lat,900)-1.4)<1e-5);
});
test('La fiche distingue le cumul estimé du relevé horodaté et perd sa correction au changement de période',async()=>{
 const report={...place,id:'poste',name:'Point test',alt:500,time:now-minute,values:{fresh:3.9}};
 const session=mapSession('snow',({mode,time,now:t})=>mode==='field'?
  {...observationGrid(time,39),fresh:{schema:2,hours:24,values:Array(4).fill(1.4)}}:
  {mode,retrievedAt:t,stations:mode==='fresh'?[report]:[]});
 const {controller,$,clock,inspect,popup}=session;
 controller.enter();await controller.refresh();
 await $('obs-snow-fresh').onclick();inspect();
 assert.match(popup.label,/Point test.*22:59.*3,9 cm/);
 assert.doesNotMatch(popup.label,/39 cm/);
 clock.time+=hour;await controller.refresh();inspect();
 assert.match(popup.label,/1,4 cm/);assert.doesNotMatch(popup.label,/Point test/);
 await $('obs-snow-depth').onclick();inspect();
 assert.match(popup.label,/39 cm/);assert.doesNotMatch(popup.label,/Point test|fraîche/);
 controller.leave();
});

test('À minuit à Paris, la carte retient la balise de 23 h 59 si elle est la plus proche',async()=>{
 const {freshStations,resortGauges}=await import(path.join(server,'normalize.mjs'));
 const points=require(path.join(server,'ski-points.json'));
 const midnight=Date.parse('2026-12-27T00:00:00+01:00');
 const report=(day,m,cm)=>({station_id:'les-contamines-montjoie',day,snow:[{
  name:'ETAPE',altitude:1450,cm:39,freshCm:cm,freshEnd:midnight+m*minute}]});
 const prior=report('2026-12-26',-1,3.9);
 for(const next of [report('2026-12-27',3,null),report('2026-12-27',19,6.7)]){
  const stations=resortGauges([next,prior],points,area);
  assert.equal(freshStations(stations,midnight+20*minute)[0].values.fresh,3.9);
 }
});

function uniformFall(z,cm,pairs){
 const raw={...observationGrid(now,82),snowElevation:Array(4).fill(z),
  fresh:{hours:24,values:Array(4).fill(cm),levels:Array(4).fill(pairs)}};
 const field=F.analyze('snow',terrain,[],F.freshSnowFrame(raw),null,now);
 return h=>field.at(place.lon,place.lat,h);
}
test('Neige fraîche : une chute lointaine à la limite pluie-neige ne crée pas de bande sur le versant',()=>{
 const lat=45.8611,lon=6.3692;
 function profile(km,levels,stations=[]){
  const valleys=[[45.89,6.37,1175,4.7],[45.81,6.37,1313,6.9],
   [lat,lon-km/77.25,886,1.3],[lat,lon+km/77.25,910,1.2]];
  const valleyLevels=[[[1100,4.7]],[[1250,6.9]],levels(1.3),levels(1.2)];
  const input={...observationGrid(now,82),fresh:{hours:24,values:Array(4).fill(0),valleys,valleyLevels}};
  const field=F.analyze('snow',terrain,stations,F.freshSnowFrame(input),null,now);
  return z=>field.at(lon,lat,z);
 }
 const limit=cm=>[[855,cm]],far=profile(10,limit),near=profile(2,limit);
 assert.equal(far(800),0);
 assert.ok(far(900)>0&&far(900)<.3);
 for(let h=850;h<=1000;h+=50)assert.ok(far(h)<=far(h+50)+.01);
 assert.ok(far(1100)>2);
 assert.ok(near(900)>1);
 const cold=profile(10,cm=>[[500,cm]]);
 const mixed=profile(10,cm=>[[500,cm/2],[855,cm/2]]);
 assert.ok(cold(900)>.9);
 assert.ok(mixed(900)>=cold(900)/2-1e-6&&mixed(900)<cold(900));
 const measured=profile(10,limit,[{id:'local',lat,lon,alt:900,time:now,values:{fresh:2.1}}]);
 assert.equal(measured(900),2.1);
});
test('Une brève chute plus basse ne déplace pas les 24 h de neige vers le fond de vallée',()=>{
 const at=uniformFall(1400,10,[[650,1],[1200,9]]);
 assert.equal(at(500),0);
 assert.equal(at(650),.5);
 assert.equal(at(800),1);
 assert.equal(at(1150),1);
 assert.equal(at(1200),5.5);
 assert.equal(at(1300),10);
 assert.equal(at(1400),10);
 assert.equal(at(2400),10);
 const heavy=uniformFall(1400,35,[[900,11],[1400,24]]);
 assert.equal(heavy(1250),11);
 assert.equal(heavy(1400),35);
 assert.equal(heavy(1550),35);
 const cold=uniformFall(1700,2,[[-120,2]]);
 assert.equal(cold(450),2);
 const native=uniformFall(1131,1.51,[[1050,.403],[1060,1.1105]]);
 assert.equal(native(900),0);
 assert.ok(Math.abs(native(1131)-1.51)<1e-5);
});
test('Une grille sans limite horaire borne la descente depuis les mailles réellement enneigées',()=>{
 for(const bad of [null,[],[[null,1]],[[600,15]],[[1200,-3]],[[8000,NaN]],[[-9999,3]]]){
  const at=uniformFall(1200,3,bad);
  assert.equal(at(750),0);
  assert.equal(at(950),0);
  assert.ok(at(1050)>0&&at(1050)<3);
  assert.equal(at(1200),3);
  assert.equal(at(1500),3);
 }
 const partial=uniformFall(1200,5,[[600,1]]);
 assert.equal(partial(700),1);
 assert.equal(partial(1200),5);
 const low=uniformFall(650,3,null);
 assert.equal(low(650),3);
});
test('Les limites des points de relief et de la région suivent leur propre cumul dans le worker',()=>{
 const R=F.regional(),buffer=fs.readFileSync(path.join(web,'assets/forecast/altitudes.bin'));
 const bytes=buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.length);
 const grid={...observationGrid(now,78),snowElevation:Array(4).fill(1500),
  fresh:{hours:24,values:Array(4).fill(3),levels:Array(4).fill([[1350,3]])}};
 const local={...grid,fresh:{...grid.fresh,valleys:[[],[place.lat,place.lon,1200,5]],
  valleyLevels:[[[1200,5]],[[550,2],[1150,3]]]}};
 const model=F.freshSnowFrame({...local,region:grid});
 assert.deepEqual(model.valleyLevels,[[[550,2],[1150,3]]]);
 const args=[bytes,model,[],now,null,()=>1];
 const data=R.regionalSnow(...args,{prepare:true});
 const final=R.regionalSnow(...args,{queryOnly:true,prepared:structuredClone(data)});
 assert.equal(final.at(place.lon,place.lat,400),0);
 assert.ok(final.at(place.lon,place.lat,700)>1.95);
 assert.ok(final.at(place.lon,place.lat,700)<=2);
 assert.ok(final.at(place.lon,place.lat,1200)>4.95);
});

test('Une seule trace sur un versant ne fait pas descendre le cumul de tout le massif',()=>{
 const values=Array(132).fill(5),snowElevation=Array(132).fill(1200);
 const index=3*12+6;
 values[index]=.07;snowElevation[index]=1000;
 const model=F.freshSnowFrame({time:now,nx:12,ny:11,west:5.77,east:7.09,south:45.65,north:46.45,
  snowElevation,fresh:{hours:24,values}});
 const field=F.analyze('snow',terrain,[],model,null,now);
 assert.ok(field.at(6.37,45.89,900)<=.07);
});

function phaseGrid(time){
 const hours=Array.from({length:24},()=>[900,1,0,null]);
 hours[0]=[900,1,1,1];hours[2]=[1800,1,8,null];
 const context={time,rows:Array(4).fill(hours)};
 return {...observationGrid(time,88),snowElevation:Array(4).fill(1200),
  fresh:{hours:24,values:[1,1,1,1],context}};
}
test('Cluses : la pluie à même altitude écarte une heure limite isolée sans interdire la neige en vallée',()=>{
 const place={lon:6.584,lat:46.0583,alt:519};
 const hourRow=(line,water,cm)=>Array.from({length:24},(_,j)=>j===23?[line,.599,water,cm]:[1138,.55,1.1,null]);
 const blank=Array(4).fill(null);
 const f={...observationGrid(now,12),fresh:{hours:24,values:[0,0,0,0],
  valleys:[[46.0583,6.584,519,.48],[46.057,6.5408,532,0],[46.0657,6.497,510,0]],
  context:{time:now,rows:[...blank,hourRow(541,.8,.4795),hourRow(698,1,null),hourRow(677,5.6,null)]}}};
 const radar={time:now,hours:Array.from({length:24},(_,j)=>j===23?[...blank,.83,.62,.41]:[])};
 const read=(input,cpc=radar)=>F.freshSnowFrame(input,cpc).snowValleys[0][3];
 assert.equal(read(f),0);
 assert.equal(read(f,null),0);
 assert.equal(f.fresh.valleys[0][3],.48);
 assert.deepEqual(F.snowPoints(f)[4],[place.lat,place.lon]);
 const gauge={...place,id:'local',time:now,values:{fresh:.2}};
 const field=F.analyze('snow',terrain,[gauge],F.freshSnowFrame(f,radar),null,now);
 assert.equal(field.at(place.lon,place.lat,place.alt),.2);
 for(const change of [
  (r,p)=>{p[2][2]=1000;},(r,p)=>{p[2][1]=6.54;},(r,p)=>{p[2][3]=null;},
  r=>{r[6]=null;},r=>{r[6][23][2]=0;},r=>{r[6][23][0]=450;},
  r=>{r[6][23][3]=.1;},r=>{r[4][23][0]=350;},
  r=>{r[4][22]=[550,.6,.4,.24];r[4][23][3]=.24;},
  (r,p)=>{p[0][3]=2;r[4][23][3]=2;}
 ]){
  const copy=structuredClone(f);
  change(copy.fresh.context.rows,copy.fresh.valleys);
  assert.ok(read(copy)>0,change.toString());
 }
});
test('Le CPC corrige les heures froides sans convertir la pluie ni combler les données manquantes',()=>{
 const grid=phaseGrid(now),hours=Array.from({length:24},()=>Array(4).fill(0));
 hours[0]=[2,0,null,1];hours[2]=[18,12,8,7];
 const input={time:now,hours};
 const f=F.freshSnowFrame(grid,input);
 assert.deepEqual(f.values.snow,[1.6,.4,1,1]);
 assert.equal(f.radarHours,24);
 assert.deepEqual(grid.fresh.values,[1,1,1,1]);
 assert.deepEqual(grid.values.snow,[88,88,88,88]);
 assert.deepEqual(F.freshSnowFrame(grid,{time:now-hour,hours}).values.snow,[1,1,1,1]);
 assert.deepEqual(F.freshSnowFrame(grid,{time:now,hours:hours.slice(1)}).values.snow,[1,1,1,1]);
 const absent=phaseGrid(now);
 absent.fresh.values=[null,0,1,1];absent.fresh.context.rows[0][0]=null;
 assert.deepEqual(F.freshSnowFrame(absent,input).values.snow,[null,0,1,1]);
});
test('Les températures des heures de précipitations corrigent aussi les anciennes grilles, sans multiplier une averse',()=>{
 const grid=phaseGrid(now),hours=Array.from({length:24},()=>[0,0,0,0]);
 grid.fresh.context.rows[0][0]=[1550,.8,1,null];
 hours[0]=[14,10,6,2];
 assert.deepEqual(F.freshSnowFrame(grid,{time:now,hours}).values.snow,[0,0,0,0]);
 grid.fresh.context.rows[0][0]=[700,1,1,null];
 const corrected=F.freshSnowFrame(grid,{time:now,hours}).values.snow;
 assert.ok(corrected[0]<=3);
 assert.ok(corrected[3]>1&&corrected[3]<2);
 grid.fresh.context.time=now-hour;
 assert.deepEqual(F.freshSnowFrame(grid,{time:now,hours}).values.snow,[1,1,1,1]);
});
test('La carte charge ses 24 heures radar uniquement pour le cumul et ignore un résultat après fermeture',async()=>{
 let fetches=0,release,aborted=false;
 const session=mapSession('snow',({mode,time,now:t})=>mode==='field'?phaseGrid(time):{mode,retrievedAt:t,stations:[]},
  null,null,{SwissRadar:{dailyCPC:async(_,signal,end,points)=>{
   fetches++;assert.equal(end,now);assert.equal(points.length,4);
   signal.addEventListener('abort',()=>{aborted=true;});
   return new Promise(resolve=>{release=()=>resolve({time:end,hours:Array(24).fill([0,0,0,0]),count:24});});
  }}});
 const {controller,$}=session;
 controller.enter();await controller.refresh();
 assert.equal(fetches,0);
 const active=$('obs-snow-fresh').onclick();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(fetches,1);
 await $('obs-snow-depth').onclick();assert.ok(aborted);
 release();await active;
 assert.doesNotMatch($('obs-method').textContent,/Radar/);
 controller.leave();
});

test('La température réessaie seule après un refus, même si une grille complète est en mémoire',async()=>{
 let offline=false,missing=['SLF manuel','MétéoSuisse neige','Sensor.Community'];
 const {controller,clock,calls,$}=mapSession('temp',({mode,time,now:at})=>{
  if(offline)throw Error('Indisponible');
  if(mode==='field')return observationGrid(time);
  return {mode,retrievedAt:at,stations:[{...place,id:'mf-a',alt:terrain[F.indexAt(place.lon,place.lat)]&32767,
   tempUse:'reference',time:at-minute,values:{temp:3.1}}],missing};
 });
 controller.enter();await controller.refresh();
 assert.equal($('obs-alert').hidden,true);
 assert.match($('obs-method').textContent,/1 station utilisée/);
 missing=['Météo-France · LiveStation'];clock.time+=minute;await clock.tick();
 assert.match($('obs-alert').textContent,/Météo-France/);
 missing=[];clock.time+=minute;await clock.tick();
 assert.equal($('obs-alert').hidden,true);
 offline=true;await controller.refresh(true);
 assert.match($('obs-alert').textContent,/Dernière grille enregistrée/);
 assert.match($('obs-alert').textContent,/Derniers relevés enregistrés/);
 offline=false;clock.time+=minute;await clock.tick();
 assert.deepEqual(calls.slice(-2).map(c=>c.mode),['field','live']);
 assert.equal($('obs-alert').hidden,true);
 controller.leave();
});
test('Une indisponibilité à froid de la grille se rétablit dès la minute suivante',async()=>{
 let offline=true;
 const {controller,clock,$}=mapSession('temp',({mode,time,now})=>{
  if(offline)throw Error('503');
  return mode==='field'?observationGrid(time):{mode,retrievedAt:now,stations:[]};
 });
 controller.enter();await controller.refresh();
 assert.match($('obs-alert').textContent,/Grille Open-Meteo indisponible/);
 offline=false;clock.time+=minute;await clock.tick();
 assert.equal($('obs-alert').hidden,true);
 controller.leave();
});

test('Le cumul sur une heure exige dix validités distinctes de la même station, même avec dix publications simultanées',async()=>{
 const {collectGauge}=await import(path.join(server,'normalize.mjs'));
 const time=Date.UTC(2026,11,28,21,0),site='74035001';
 const report=(i,mm=.2)=>({location:{inseeId:site},rain:{amount6Min:mm,unit:'mm'},
  timestamps:{referenceTime:new Date(time+180000).toISOString(),validityTime:new Date(time-i*360000).toISOString()}});
 let state;
 for(let i=9;i>=1;i--){
  state=collectGauge(site,report(i),state?.readings,time);
  assert.equal(state.total,null);
 }
 assert.equal(collectGauge(site,report(1),state.readings,time).total,null);
 assert.equal(collectGauge(site,report(0),state.readings.slice(1),time).total,null);
 state=collectGauge(site,report(0),state.readings,time);
 assert.equal(state.total,2);
 assert.equal(collectGauge(site,report(0,0),state.readings,time).total,1.8);
 assert.equal(collectGauge(site,report(-1,.6),state.readings,time+360000).total,2.4);
 assert.equal(collectGauge(site,report(-2),state.readings,time+720000).total,null);
 assert.equal(collectGauge(site,report(.5),state.readings,time),null);
 assert.equal(collectGauge(site,report(0,-1),state.readings,time),null);
 assert.equal(collectGauge('74035002',report(0),state.readings,time),null);
 assert.equal(collectGauge(site,report(0),state.readings,time+91*60000),null);
});

test('Les fiches partagent une grille incomplète entre deux ouvertures et la renouvellent à chaque heure',async()=>{
 const {controller,calls,clock}=mapSession('snow',({mode,time,now})=>{
  if(mode!=='field')return {mode,retrievedAt:now,stations:[]};
  const frame=observationGrid(time,15);
  frame.fresh={hours:24,values:[0,0,null,0],context:{time,rows:Array.from({length:4},()=>Array.from({length:24},()=>[900,1,0,null])),
    depths:Array.from({length:4},()=>Array(25).fill(15))}};
  return frame;
 });
 async function open(){
  controller.leave();
  await controller.loadCardFall(new AbortController().signal,()=>{});
 }
 const downloads=()=>calls.filter(c=>c.mode==='field').length;
 await open();await open();assert.equal(downloads(),1);
 clock.time+=4*60000;await open();assert.equal(downloads(),2);
 clock.time+=55*60000;await open();assert.equal(downloads(),3);
 clock.time+=60000;await open();assert.equal(downloads(),4);
});

test('Carte et Montagne distinguent les deux périodes, effacent une fenêtre périmée et gardent le cadrage',async()=>{
 const model=(t,cm)=>({...observationGrid(t,82),fresh:{hours:24,values:Array(4).fill(cm),context:{time:t,
  rows:Array.from({length:4},()=>Array.from({length:24},(_,i)=>[0,1,i===23?cm:0,i===23?cm:null,-3,-3]))}}});
 const {controller,$,map,clock,inspect,popup,cache}=mapSession('snow',({mode,time,now:t})=>{
  if(mode!=='field')return {mode,retrievedAt:t,stations:[]};
  const frame=model(time,3);
  if(time===now)frame.previousFresh=model(time-24*hour,12);
  return frame;
 });
 let fits=0;map.fitBounds=()=>fits++;
 const btn=$('obs-snow-fresh48');
 btn.setAttribute=(k,v)=>btn[k]=v;
 controller.enter();await controller.refresh();
 const initial=fits;
 await $('obs-snow-fresh').onclick();inspect();
 assert.match(popup.label,/3 cm.*Cumul estimé sur 24 h/);
 await btn.onclick();inspect();
 assert.match(popup.label,/15 cm.*Cumul estimé sur 48 h/);
 assert.doesNotMatch(popup.label,/82 cm|<b>3 cm|24 h/);
 assert.match($('obs-caption').textContent,/Du 23 nov.*23:00 au 25 nov.*23:00/);
 assert.match($('obs-key-name').textContent,/48 h/);
 assert.equal(btn['aria-pressed'],'true');
 assert.equal(cache['obs-fresh-hours'],48);
 clock.time+=hour;await controller.refresh();
 assert.match($('obs-caption').textContent,/48 h indisponible/);
 await $('obs-snow-fresh').onclick();inspect();
 assert.equal(btn['aria-pressed'],'false');
 assert.match(popup.label,/3 cm.*24 h/);
 assert.equal(fits,initial);
 controller.leave();
});
