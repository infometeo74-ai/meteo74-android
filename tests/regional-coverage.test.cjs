const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('fs'),path=require('path'),vm=require('vm');
const web=path.resolve(__dirname,'../app/src/main/assets/web');
const F=require(path.join(web,'observations-field.js')),T=require(path.join(web,'forecast-temperature.js')),R=F.regional();
const bytes=new Uint8Array(fs.readFileSync(path.join(web,'assets/forecast/altitudes.bin'))).buffer;
const heights=F.terrain(new Uint8Array(fs.readFileSync(path.join(web,'assets/observations-terrain.bin'))).buffer);
test('Les deux fonds partagent le même relief et le fondu suit le contour du 74',()=>{
 const sites=['towns','thermal-points','region'].flatMap(n=>require(path.join(web,'assets/forecast',n+'.json')));
 const plan=T.prepare(bytes,sites),result=T.surface(plan,sites.map(()=>2),false);
 assert.equal(plan.dem.length,R.grid.width*R.grid.height);
 assert.equal(bytes.byteLength,plan.dem.length*4);
 const distance=new Int16Array(bytes,plan.dem.length*2);
 let full=0,fade=0;
 for(let i=0;i<distance.length;i++){
  if(distance[i]>=600)assert.equal(result.alpha[i],0);
  if(distance[i]>0&&distance[i]<450&&result.alpha[i]>150)full++;
  if(distance[i]>500&&distance[i]<600&&result.alpha[i]>0&&result.alpha[i]<220)fade++;
  if(i<T.width||i>=distance.length-T.width||i%T.width===0||i%T.width===T.width-1)assert.equal(result.alpha[i],0);
 }
 assert.ok(full>38000&&fade>4000);
 assert.equal(T.fade(50,150),1);assert.equal(T.fade(55,150),.5);assert.equal(T.fade(60,150),0);
});
test('Sept couches régionales, sans repeindre le centre ni prolonger le champ au-delà du fondu',()=>{
 let result;
 const ctx=vm.createContext({Math,Number,Array,Float32Array,Float64Array,Uint16Array,Uint8ClampedArray,Int16Array,
  onmessage:null,postMessage:r=>result=r,importScripts:(...scripts)=>scripts.forEach(load)});
 function load(name){vm.runInContext(fs.readFileSync(path.join(web,name),'utf8'),ctx);}
 load('observations-region-worker.js');
 const model={...R.grid,nx:2,ny:2,elevation:Array(4).fill(550),snowElevation:Array(4).fill(550),values:{}};
 const central=new Float32Array(heights.length).fill(2);
 for(const metric of ['temp','snow','pressure','rain','wind','gust','humidity']){
  model.values[metric]=[2,2,2,2];
  ctx.onmessage({data:{metric,bytes,model,records:[],now:Date.now(),central,heights}});
  for(const [lon,lat] of [[6.14,46.2],[6.63,46.52],[5.92,45.57],[7.3,45.74]]){
   const k=R.indexAt(lon,lat);
   assert.ok(Number.isFinite(result.values[k])&&result.pixels[k*4+3]>0,metric+' '+lon);
  }
  assert.ok(Number.isNaN(result.values[R.indexAt(6.12,45.9)]));
  assert.equal(result.pixels[3],0);
 }
});
test('Les niveaux de pression aident sur un sommet exposé, sans extrapolation hors profil',()=>{
 const dem=new Uint16Array(heights.length).fill(32768+500),k=90*F.grid.width+100;
 dem[k]=32768+3000;
 const model={...F.grid,nx:2,ny:2,elevation:Array(4).fill(3000),values:{temp:[-6,-6,-6,-6]}};
 const run=levels=>F.analyze('temp',dem,[],{...model,levels},null,Date.now()).values[k];
 assert.equal(run([]),-6);
 assert.equal(run([[46,6.4,[3100,3],[4100,-3]]]),-6);
 assert.ok(run([[F.rows[90],F.cols[100],[2500,3],[3500,1]]])>-2);
});
test('Neige continue entre la Gittaz et le Bonhomme, à altitude identique',()=>{
 const time=Date.UTC(2026,11,26,7);
 const grid={time,nx:12,ny:12,snowElevation:Array(144).fill(2300),values:{snow:Array(144).fill(82)}};
 const model={...grid,...F.grid,region:{...grid,...R.grid}};
 const field=R.regionalSnow(bytes,model,[],time,null,T.fade);
 const distance=new Int16Array(bytes,bytes.byteLength/2);
 assert.ok(distance[R.indexAt(6.706,45.71)]>0&&distance[R.indexAt(6.706,45.74)]<0);
 for(let i=0;i<=300;i++){
  const lat=45.71+i/10000;
  assert.equal(field.fade(6.706,lat),1);
  assert.equal(Math.round(field.at(6.706,lat,2300)),82);
 }
 assert.equal(field.fade(5,45.12),0);
 model.region.time-=3600000;
 assert.equal(R.regionalSnow(bytes,model,[],time,null,T.fade),null);
});

test('Tarentaise · pas de bande sèche au-dessus d’un relevé, les autres niveaux restent indépendants',()=>{
 const time=Date.UTC(2026,11,26,8),grid={time,nx:12,ny:12,snowElevation:Array(144).fill(1500),values:{snow:Array(144).fill(0)}};
 const model={...grid,...F.grid,region:{...grid,...R.grid}};
 const site=(id,lon,alt,snow)=>({id,lon,lat:45.57,alt,values:{snow},bulletinDay:'2026-12-26'});
 const sites=[site('village',6.73,1250,15),site('station',6.76,2000,86),site('haut',6.79,2300,73)];
 const field=R.regionalSnow(bytes,model,sites,time,null,T.fade);
 for(const s of sites)assert.equal(Math.round(field.at(s.lon,s.lat,s.alt)),s.values.snow);
 for(let x=6.71;x<6.82;x+=.005){
  let prev=0;
  for(let z=800;z<=3000;z+=10){
   const value=field.at(x,45.57,z);
   assert.ok(value>=prev-.001,[x,z,prev,value].join(' '));
   prev=value;
  }
 }
 assert.ok(field.at(6.73,45.57,1400)>=15);
 assert.ok(field.at(6.744,45.57,1500)>0);
});
test('Une crête isole la neige du versant voisin et un niveau générique ne force pas la carte',()=>{
 const time=Date.UTC(2026,11,26,8),grid={time,nx:12,ny:12,snowElevation:Array(144).fill(1500),values:{snow:Array(144).fill(0)}};
 const model={...grid,...F.grid,region:{...grid,...R.grid}};
 const s={id:'a',lon:6.73,lat:45.57,alt:1500,time,values:{snow:100}};
 const run=(s,ridge)=>R.regionalSnow(bytes,model,[s],time,(_,x)=>({z:ridge&&Math.abs(x-6.75)<.005?2400:1500}),T.fade);
 const valley=run(s,false),ridge=run(s,true);
 assert.ok(valley.at(6.77,45.57,1500)>50);
 assert.ok(ridge.at(6.77,45.57,1500)<5);
 assert.ok(run({...s,approxLevel:true},false).at(s.lon,s.lat,s.alt)<40);
 assert.equal(run({...s,time:time-40*3600000},false).used,0);
});
test('Les jauges horaires de Savoie et de l’Ain conservent le zéro, la qualité et le bon département',async()=>{
 const {nearbySnow}=await import('../supabase/functions/meteo74-observations/normalize.mjs');
 const area=require('../supabase/functions/meteo74-observations/territory.json');
 const o={LAT:45.62,LON:6.77,ALTI:865,NUM_POSTE:73054001,NOM_USUEL:'BOURG ST MAURICE',NEIGETOT:0,AAAAMMJJHH:2026122605};
 const rows=nearbySnow([o,{...o,QNEIGETOT:3,NEIGETOT:80,AAAAMMJJHH:2026122606},{...o,NUM_POSTE:73054002,NEIGETOT:null}],area,'73');
 assert.equal(rows.length,1);assert.equal(rows[0].values.snow,0);
 assert.equal(nearbySnow([o],area,'01').length,0);
 assert.equal(nearbySnow([{...o,NUM_POSTE:1071001,LAT:46.31,LON:6.08}],area,'01')[0].id,'mf-01071001');
});

test('Une piste enneigée ne recouvre pas le fond sec et une mesure positive sous 1000 m reste visible',()=>{
 const time=Date.UTC(2026,11,26,8);
 const grid={time,nx:12,ny:12,snowElevation:Array(144).fill(950),values:{snow:Array(144).fill(1)}};
 const model={...grid,...F.grid,region:{...grid,...R.grid}};
 const piste={id:'ski',lon:6.424,lat:45.905,alt:1040,bulletinDay:'2026-12-26',values:{snow:50}};
 const dry={id:'mf-1',lon:6.4,lat:45.905,alt:1020,time,values:{snow:0}};
 const field=R.regionalSnow(bytes,model,[piste,dry],time,null,T.fade);
 assert.equal(Math.round(field.at(6.41,45.905,944)),0);
 assert.equal(Math.round(field.at(dry.lon,dry.lat,dry.alt)),0);
 assert.equal(field.stations.find(s=>s.id==='ski').values.snow,50);
 const wet={...dry,id:'mf-2',lon:6.41,alt:825,values:{snow:12}};
 const next=R.regionalSnow(bytes,model,[piste,wet],time,null,T.fade);
 assert.equal(Math.round(next.at(wet.lon,wet.lat,825)),12);
 assert.ok(next.at(wet.lon,wet.lat,950)>=12);
});

test('Lélex · le bulletin de vallée reste local et cède devant un zéro proche',()=>{
 const time=Date.UTC(2026,11,26,8);
 const grid={time,nx:12,ny:12,snowElevation:Array(144).fill(900),values:{snow:Array(144).fill(0)}};
 const model={...grid,...F.grid,region:{...grid,...R.grid}};
 const lon=5.943789,lat=46.304307;
 const village={id:'ski-lelex',lon,lat,alt:900,bulletinDay:'2026-12-26',values:{snow:15}};
 const gauge={id:'mf-1',lon,lat:lat+.09,alt:930,time,values:{snow:0}};
 const run=(g,ridge=false)=>R.regionalSnow(bytes,model,[village,g],time,
  y=>({z:ridge&&y>lat+.003&&y<lat+.007?1600:900}),T.fade);
 const f=run(gauge);
 assert.equal(f.at(lon,lat,900),15);
 assert.ok(f.at(lon,lat+.01,900)>5);
 assert.equal(f.at(lon,lat+.02,900),0);
 assert.equal(f.at(lon,lat,790),0);
 assert.ok(run(gauge,true).at(lon,lat+.01,900)<.5);
 assert.equal(run({...gauge,lat:lat+.002}).at(lon,lat,900),0);
});

test('Aravis · un écart de relief ne crée pas de trou sous un sommet enneigé',()=>{
 const time=Date.UTC(2026,11,26,8);
 const grid={time,nx:12,ny:12,snowElevation:Array(144).fill(2000),values:{snow:Array(144).fill(90)}};
 const model={...grid,...F.grid,region:{...grid,...R.grid}};
 const site={id:'ski-sommet',lon:6.47635,lat:45.95967,alt:2100,bulletinDay:'2026-12-26',values:{snow:120}};
 const f=R.regionalSnow(bytes,model,[site],time,null,T.fade);
 assert.equal(f.at(site.lon,site.lat,2100),120);
 for(let z=1900;z<2100;z+=5)assert.ok(f.at(site.lon,site.lat,z)>=85);
 assert.ok(f.at(site.lon,site.lat,2006)>95);
});
