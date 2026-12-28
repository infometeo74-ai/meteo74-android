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
test('Chamonix : les deux relevés de 10 cm ne laissent pas de trou sec en remontant la vallée',()=>{
 // Le modèle seul est sec en fond de vallée. Sur le relief embarqué, ce
 // tronçon de l’Arve se situe à environ 3,2 à 4 km au NE du premier poste.
 const centre={...site,lon:6.86733,lat:45.92333,values:{snow:10}};
 const poste={...centre,lon:6.8775,lat:45.9295,bulletinDay:null,time:time-12*hour};
 const field=snow([centre,poste]);
 assert.equal(field.at(centre.lon,centre.lat,centre.alt),10);
 for(const [lon,lat] of [[6.89433,45.94590],[6.89754,45.94686],[6.89799,45.94972],[6.89937,45.95194]]){
  const z=dem[F.indexAt(lon,lat)]&32767,cm=field.at(lon,lat,z);
  assert.ok(z>=1000&&z<=1150);
  assert.ok(Math.round(cm)>0&&cm<=10,`Fond de vallée à ${z} m : ${cm} cm`);
 }
});
test('Une correction suit le coude de la vallée et ne franchit pas la crête voisine',()=>{
 const {width:w}=F.grid,k=F.indexAt(6.37,46.05),i=k%w,j=Math.floor(k/w);
 const terrain=dem.slice(),z=1000;
 // La vallée vient de l’ouest, décrit un quart de cercle et file au nord.
 // Un second fond de même altitude passe plus près du poste, au sud.
 for(let q=0;q<terrain.length;q++){
  const x=q%w-i,y=j-Math.floor(q/w);
  const bend=x<0?Math.abs(y):y>4?Math.abs(x-4):Math.abs(Math.hypot(x,4-y)-4);
  const d=Math.min(bend,Math.abs(y+4));
  terrain[q]=32768+z+Math.round(Math.min(700,Math.max(0,d-.5)*360));
 }
 for(const [background,measured] of [[0,40],[40,0]]){
  const m=model();m.values.snow.fill(background);
  const report={lon:F.cols[i],lat:F.rows[j],alt:z,time,values:{snow:measured}};
  const field=snow([report],m,terrain);
  const at=(x,y)=>field.at(F.cols[i+x],F.rows[j-y],z);
  assert.equal(at(0,0),measured);
  const change=(at(4,5)-background)/(measured-background);
  assert.ok(change>0&&change<1,`Correction après le virage : ${change}`);
  assert.equal(at(0,-4),background);
 }
});
test('Le relief embarqué détecte un verrou étroit sans dépendre des tuiles du zoom',()=>{
 const flat=dem.slice().fill(32768+site.alt);
 let calls=0;
 function sample(lat,lon,level){
  calls++;assert.equal(level,9);
  const x=(lon-site.lon)*77.25,y=(lat-site.lat)*111.2;
  const slopes=Math.max(0,Math.abs(y)-.45)*480;
  const ridge=Math.max(0,1-Math.abs(x-1)/.23)*400;
  return {z:site.alt+slopes+ridge};
 }
 const build=(sampler,frame=model())=>F.analyze('snow',flat,[site],frame,null,time,outline,sampler);
 const value=(field,km)=>field.at(site.lon+km/77.25,site.lat,site.alt);
 const field=build(sample),computed=calls;
 assert.ok(computed>0);
 assert.ok(value(field,-3)>0);
 assert.equal(value(field,1.5),0);
 assert.equal(calls,computed);
 assert.equal(value(build(()=>null),-3),0);
 assert.ok(Number.isNaN(value(build(sample,null),-3)));
});
test('Le raccord avec la neige du modèle ne creuse pas de bande sèche sur les deux versants',()=>{
 const m=model(),post={...site,values:{snow:10}};
 // Deux niveaux du modèle, sol nu en plaine et 60 cm à 1 600 m.
 for(let i=1;i<m.values.snow.length;i+=2){m.snowElevation[i]=1600;m.values.snow[i]=60;}
 function sample(lat,lon){
  const y=(lat-post.lat)*111.2;
  return {z:post.alt+Math.max(0,Math.abs(y)-.25)*(y>0?600:200)};
 }
 const field=F.analyze('snow',dem,[post],m,null,time,outline,sample);
 const lon=post.lon-2/77.25,base=snow([],m);
 const floor=field.at(lon,post.lat,post.alt);
 assert.ok(floor>5&&floor<=10);
 for(const slope of [600,-200]){
  const at=(f,dh)=>{
   const lat=post.lat+(Math.sign(slope)*.25+dh/slope)/111.2;
   return f.at(lon,lat,sample(lat,lon).z);
  };
  assert.equal(at(base,0),0);
  assert.ok(at(base,300)>floor);
  for(let dh=0;dh<=300;dh+=10){
   const cm=at(field,dh);
   assert.ok(cm>=.75*floor,`Pente ${slope} m/km à +${dh} m, ${cm} cm au lieu des ${floor} cm du fond`);
  }
  assert.ok(Math.abs(at(field,600)-at(base,600))<1);
 }
});
test('À altitude égale, une pente plus raide ne doit pas faire fondre la correction de vallée',()=>{
 const m=model();
 for(let i=1;i<132;i+=2){m.snowElevation[i]=1600;m.values.snow[i]=60;}
 function sample(lat,lon){
  const y=(lat-site.lat)*111.2;
  return {z:site.alt+Math.max(0,Math.abs(y)-.25)*(y>0?600:200)};
 }
 for(const [bg,observed] of [[0,10],[15,0]]){
  for(let i=0;i<132;i+=2)m.values.snow[i]=bg;
  const station={...site,values:{snow:observed}};
  const field=F.analyze('snow',dem,[station],m,null,time,outline,sample);
  assert.equal(field.at(site.lon,site.lat,site.alt),observed);
  for(const rise of [50,100,150,200]){
   const at=slope=>field.at(site.lon,site.lat+(Math.sign(slope)*.25+rise/slope)/111.2,site.alt+rise);
   assert.ok(Math.abs(at(600)-at(-200))<2,'Écart entre les deux flancs à +'+rise+' m');
  }
 }
});

test('Deux niveaux du même bulletin raccordent la vallée au versant sans creux à mi-pente',()=>{
 const m=model();m.snowElevation.fill(1160);
 for(let i=1;i<132;i+=2){m.snowElevation[i]=1600;m.values.snow[i]=60;}
 const a={...site,id:'bas',resortId:'domaine',lon:6.7267,lat:45.8225,alt:1160,values:{snow:20}};
 const b={...a,id:'haut',lon:a.lon-.9/77.25,lat:a.lat-2.3/111.2,alt:1450,values:{snow:39}};
 const sample=(lat,lon)=>({z:1160+Math.max(0,Math.abs((lon-a.lon)*77.25)-.32)*500});
 const field=reports=>F.analyze('snow',dem,reports,m,null,time,outline,sample);
 const direct=field([a,b]),reverse=field([b,a]),other=field([a,{...b,resortId:'ailleurs'}]);
 const at=(f,z)=>f.at(a.lon,a.lat-2.4/111.2,z);
 for(let z=1160;z<=1450;z+=10){
  const cm=at(direct,z);
  assert.ok(Math.abs(cm-(20+(z-1160)*19/290))<1,'Raccord à '+z+' m, '+cm+' cm');
  assert.equal(cm,at(reverse,z));
 }
 assert.ok(at(direct,1300)>at(other,1300)+5);
 assert.ok(Math.abs(at(direct,1600)-at(other,1600))<1);
});
test('Les Contamines · le bulletin alimente la carte du village à l’arrivée du télésiège',async()=>{
 const {resortDepths}=await import(server+'normalize.mjs'),points=require(server+'ski-points.json'),area=require(server+'territory.json');
 const {stations}=require(path.join(web,'snow-stations.js'));
 const station_id='les-contamines-montjoie',summit=stations.find(s=>s.id===station_id).areas[0].points[1];
 const data=[
  {name:'AIGUILLE',altitude:2450,cm:115},{name:'SIGNAL',altitude:1870,cm:89},
  {name:'RUELLE',altitude:1600,cm:84},{name:'ETAPE',altitude:1450,cm:39,freshCm:16},
  {name:'VILLAGE',altitude:1160,cm:20},{name:'SIGNAL',altitude:1780,cm:90}
 ];
 const read=s=>resortDepths([{station_id,day:'2026-12-20',snow:s}],points,area);
 const readings=read(data),field=snow(readings);
 assert.equal(readings.length,5);assert.equal(field.used,4);
 assert.deepEqual(readings.map(s=>[s.alt,s.values.snow]),[[2450,115],[1870,89],[1600,84],[1450,39],[1160,20]]);
 assert.deepEqual([readings[0].lat,readings[0].lon,readings[0].alt],summit);
 assert.ok(Math.hypot((summit[0]-45.79972)*111.2,(summit[1]-6.66024)*77.25)<.05);
 assert.equal(readings[4].source,'Estimation du domaine skiable');
 const ruelle=readings[2];
 assert.equal(ruelle.name,'Hauteluce · La Ruelle');
 assert.equal(field.inside(ruelle.lon,ruelle.lat),false);
 assert.ok(Number.isNaN(field.at(ruelle.lon,ruelle.lat,ruelle.alt)));
 for(const s of readings.filter(p=>p!==ruelle))assert.equal(field.at(s.lon,s.lat,s.alt),s.values.snow);
 const bytes=new ArrayBuffer(300*300*4);
 const regional=F.regional().localSnow(bytes,model(),readings,time,()=>({z:1600}),()=>1,{queryOnly:true});
 assert.equal(regional.used,5);
 assert.equal(regional.at(ruelle.lon,ruelle.lat,ruelle.alt),84);
 assert.equal(Math.round(field.at(6.7267,45.8225,1161)),20);
 assert.equal(Math.round(field.at(6.727,45.821,1158)),20);
 for(const cm of [0,12,35]){
  const updated=read([{name:'Village',altitude:1160,cm}]);
  assert.equal(snow(updated).at(6.7267,45.8225,1160),cm);
 }
 assert.equal(read([{name:'Village',altitude:1880,cm:20},{name:'Signal',cm:28},{name:'Étape',altitude:1450,freshCm:16}]).length,0);
});
test('Les variantes de noms ne se propagent ni aux autres stations ni à une autre altitude',async()=>{
 const {resortDepths}=await import(server+'normalize.mjs'),points=require(server+'ski-points.json'),area=require(server+'territory.json');
 const row=(station_id,name,altitude,cm)=>({station_id,day:'2026-12-20',snow:[{name,altitude,cm}]});
 const reports=resortDepths([row('les-gets','Bas station',1200,10),row('les-gets','Village',1200,10),
  row('les-gets','Bas station',1800,130),row('morzine','Bas station',1000,0),row('morzine','Haut station',2000,135),
  row('les-contamines-montjoie','Bas station',1160,14),row('la-clusaz','Col Balme',2500,180),
  row('combloux','Sommet du Torraz',1930,125)],points,area);
 assert.deepEqual(reports.map(s=>s.values.snow),[10,0,180]);
 assert.ok(reports.every(s=>snow().inside(s.lon,s.lat)));
});
test('Praz · un alias de station reste local et le bulletin nommé prime sur le résumé',async()=>{
 const {resortDepths}=await import(server+'normalize.mjs'),points=require(server+'ski-points.json'),area=require(server+'territory.json');
 const day='2026-12-26',base={name:'Station',altitude:1036,cm:5},named={name:'Praz sur Arly',altitude:1035,cm:20};
 const rows=snow=>resortDepths([{station_id:'praz-sur-arly',day,snow},
  {station_id:'flumet-st-nicolas-la-chapelle',day,snow:[base,{name:'Flumet',altitude:1030,cm:10}]}],points,area);
 for(const levels of [[base,named],[named,base],[base]]){
  const found=rows(levels);
  assert.deepEqual(found.map(p=>[p.name,p.values.snow]),[['Praz-sur-Arly',levels.length===2?20:5],['Flumet',10]]);
 }
 assert.equal(rows([{...base,altitude:1500}]).length,1);
});

test('Le nom de la commune distingue Praz de Flumet et écarte les niveaux approximatifs',()=>{
 const praz={...site,name:'Praz-sur-Arly',lon:6.57087,lat:45.8333,alt:1035,values:{snow:20}};
 const flumet={...praz,name:'Flumet',lon:6.543436,lat:45.823664,alt:1030,values:{snow:10}};
 const at=name=>F.nearbySnow([flumet,praz],6.556,45.828,1030,name,time).s;
 assert.equal(at('Praz sur Arly'),praz);
 assert.equal(at('Flumet'),flumet);
 assert.equal(F.nearbySnow([{...praz,approxLevel:true}],praz.lon,praz.lat,1035,'Praz',time),undefined);
});

test('Vallée ascendante · transition progressive, zéro mesuré et barrière rocheuse',()=>{
 const a={...site,values:{snow:20}},b={...site,lon:site.lon+4/77.25,alt:site.alt+120,values:{snow:3}};
 const build=(reports,ridge=0)=>F.analyze('snow',dem,reports,model(),null,time,outline,(lat,lon)=>{
  const x=(lon-a.lon)*77.25,y=(lat-a.lat)*111.2;
  return {z:a.alt+x*30+Math.max(0,Math.abs(y)-.45)*480+ridge*Math.max(0,1-Math.abs(x-2)/.4)};
 });
 const at=(f,x)=>f.at(a.lon+x/77.25,a.lat,a.alt+x*30);
 const field=build([a,b]);
 assert.equal(at(field,0),20);assert.equal(at(field,4),3);
 for(let i=1;i<=16;i++)assert.ok(Math.abs(at(field,i/4)-at(field,(i-1)/4))<2);
 assert.ok(at(build([a]),2.5)>=17);
 const dry={...b,values:{snow:0}};
 assert.equal(at(build([a,dry]),4),0);
 assert.equal(at(build([a,dry],600),2.6),0);
});

test('Deux postes de vallée entourent un coude sous les pistes, sans enneiger le vallon voisin',()=>{
 const a={...site,lat:46.05,lon:6.37,alt:1030,values:{snow:10}};
 const b={...a,lon:a.lon+8/77.25,alt:1200,values:{snow:30},approxLevel:true};
 const axis=x=>Math.min(x,8-x)*.55;
 const bottom=x=>x<2?1030-x*60:910+(x-2)*290/6;
 function sample(lat,lon){
  const x=(lon-a.lon)*77.25,y=(lat-a.lat)*111.2;
  return {z:bottom(x)+Math.max(0,Math.min(Math.abs(y-axis(x)),Math.abs(y+2))-.25)*600};
 }
 const build=posts=>F.analyze('snow',dem,posts,model(),null,time,outline,sample);
 const field=build([a,b]);
 const at=(f,x,y=axis(x))=>f.at(a.lon+x/77.25,a.lat+y/111.2,bottom(x));
 assert.equal(at(field,0),10);assert.equal(at(field,8),30);
 for(let i=10;i<=30;i++)assert.ok(at(field,i/5)>2,'Coupure à '+i/5+' km');
 assert.equal(at(field,4,-2),0);
 const zero={...a,lon:a.lon+4/77.25,lat:a.lat+axis(4)/111.2,alt:bottom(4),values:{snow:0}};
 assert.equal(at(build([a,b,zero]),4),0);
 assert.equal(at(build([a,{...b,bulletinDay:'2026-12-17'}]),4),at(build([a]),4));
});
