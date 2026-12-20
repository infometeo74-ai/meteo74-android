const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const web=path.resolve(__dirname,'../app/src/main/assets/web');
const server='../supabase/functions/meteo74-observations/';
const F=require(path.join(web,'observations-field.js'));
const outline=JSON.parse(fs.readFileSync(path.join(web,'assets/haute-savoie.geojson')));
const bytes=fs.readFileSync(path.join(web,'assets/observations-terrain.bin'));
const dem=F.terrain(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
const time=Date.UTC(2026,11,20,16),hour=3600000;
const model=()=>({time,nx:12,ny:11,west:5.77,east:7.09,south:45.65,north:46.45,
  snowElevation:Array(132).fill(1000),values:{snow:Array(132).fill(0)}});
const snow=(reports=[],frame=model(),heights=dem)=>F.analyze('snow',heights,reports,frame,null,time,outline);
const site={lat:45.923,lon:6.867,alt:1042,values:{snow:42},bulletinDay:'2026-12-20'};

test('Le contour réel conserve les cols frontaliers, sans extrapoler hors département',()=>{
 const field=snow();
 for(const [lon,lat] of [[6.464888,45.8723257],[6.4201545,45.8023463],[6.8651166,45.8326773]]){
  assert.ok(field.inside(lon,lat));assert.equal(field.at(lon,lat,1600),0);
 }
 for(const [lon,lat] of [[6.142,46.204],[5.921,45.66],[0,0],[6.68,NaN]]){
  assert.ok(!field.inside(lon,lat));assert.ok(Number.isNaN(field.at(lon,lat,1600)));
 }
});
test('Les hauteurs restent continues aux bords des mailles et dans les couloirs secs',()=>{
 const m=model();
 for(let i=0;i<132;i++)if(i%3===0){m.snowElevation[i]=1900;m.values.snow[i]=160;}
 m.snowValleys=[[45.923,6.867,1042,0],[46.023,6.62,550,0]];
 const field=snow([],m);
 assert.equal(field.at(6.867,45.923,1042),0);
 assert.ok(field.at(6.867,45.923,1900)>150);
 assert.ok(field.at(6.867,45.923,3500)>150);
 let checked=0;
 for(let i=1;i<11;i++)for(let lat=45.7;lat<46.4;lat+=.01){
  const lon=m.west+.12*i,a=field.at(lon-.000002,lat,1500),b=field.at(lon+.000002,lat,1500);
  if(!Number.isFinite(a+b))continue;
  assert.ok(Math.abs(a-b)<.1);checked++;
 }
 assert.ok(checked>250);
});
test('Un bulletin ne repeint ni toute la vallée ni le versant derrière une crête',()=>{
 const flat=dem.slice().fill(32768+site.alt),f=snow([site],model(),flat);
 const at=(field,km,z=site.alt)=>field.at(site.lon+km/77.25,site.lat,z);
 assert.equal(at(f,0),42);assert.equal(at(f,0,500),0);
 assert.ok(at(f,1.3)>0&&at(f,1.3)<40);assert.equal(at(f,2.1),0);
 const ridge=flat.slice(),k=F.indexAt(site.lon+.65/77.25,site.lat);
 for(let y=-1;y<=1;y++)ridge.fill(32768+2200,k+y*210-1,k+y*210+2);
 assert.equal(at(snow([site],model(),ridge),1.3),0);
});
test('Modèle absent ou partiel, conserver un zéro local sans fabriquer de valeurs ailleurs',()=>{
 const m=model();m.values.snow.fill(null);m.values.snow[0]=80;
 for(const frame of [m,null]){
  const field=snow([{...site,values:{snow:0}},{...site,alt:1140,values:{snow:-3}},
    {...site,bulletinDay:'2026-12-12',values:{snow:99}},{...site,bulletinDay:null,time:time-37*hour}],frame);
  assert.equal(field.used,1);assert.equal(field.at(site.lon,site.lat,site.alt),0);
  assert.ok(Number.isNaN(field.at(6.42,45.9,site.alt)));
  for(let k=0;k<dem.length;k+=11){
   const v=field.at(F.cols[k%210],F.rows[Math.floor(k/210)],dem[k]&32767);
   assert.equal(field.values[k],Math.fround(v));
  }
 }
});
test('Un doublon de bulletin conserve la source du point et le jour le plus récent',async()=>{
 const {resortDepths}=await import(server+'normalize.mjs'),points=require(server+'ski-points.json'),area=require(server+'territory.json');
 const report=(station_id,cm,day='2026-12-20')=>({station_id,snow:[{name:'Tête des Saix',altitude:2120,cm}],day});
 const src=report('les-carroz-daraches',122),copy=report('samoens',105);
 for(const rows of [[src,copy],[copy,src]]){
  const data=resortDepths(rows,points,area);
  assert.equal(data.length,1);assert.equal(data[0].values.snow,122);
 }
 assert.equal(resortDepths([copy,{...src,day:'2026-12-19'}],points,area)[0].values.snow,105);
});
test('Chaque poste conserve sa dernière hauteur horaire qualifiée, même si les horaires divergent',async()=>{
 const {meteoFrance}=await import(server+'normalize.mjs'),area=require(server+'territory.json');
 const row=(id,h,cm,q=9)=>({NUM_POSTE:id,NOM_USUEL:'POSTE',LAT:45.92,LON:6.86,ALTI:1050,AAAAMMJJHH:'202612200'+h,NEIGETOT:cm,QNEIGETOT:q});
 const data=meteoFrance([row('74000001',5,0),row('74000002',4,58),row('74000001',4,4),
  row('74000002',5,0,3),row('74000003',3,71)],area);
 assert.deepEqual(data.map(s=>s.values.snow),[0,58,71]);
});
test('Une maille isolée en altitude ne renseigne ni le fond de vallée ni une station lointaine',()=>{
 const m=model(),i=5*m.nx+5;
 m.values.snow.fill(null);m.values.snow[i]=150;m.snowElevation[i]=2300;
 const field=snow([],m),lon=6.37,lat=46.05;
 assert.equal(field.at(lon,lat,2300),150);
 assert.ok(Number.isNaN(field.at(lon,lat,550)));
 assert.ok(Number.isNaN(field.at(lon+.2,lat,2300)));
 assert.ok(Number.isNaN(field.at(lon,lat,3700)));
 const zero=snow([{...site,lat,lon,alt:550,values:{snow:0}}],m);
 assert.equal(zero.at(lon,lat,550),0);
 assert.equal(zero.at(lon,lat,2300),150);
});
test('Deux relevés frais très proches restent exacts et raccordés en continu',()=>{
 const a={...site,values:{snow:0}},b={...site,lon:site.lon+.1/77.25,values:{snow:100}};
 for(const rows of [[a,b],[b,a]]){
  const field=snow(rows),at=f=>field.at(a.lon+(b.lon-a.lon)*f,site.lat,site.alt);
  assert.equal(at(0),0);assert.equal(at(1),100);
  assert.ok(at(.001)<.01&&at(.999)>99.99);
  assert.ok(Math.abs(at(.5)-50)<.001);
 }
});
