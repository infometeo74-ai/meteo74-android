const F=require('../app/src/main/assets/web/observations-field.js');
const R=F.regional(),bytes=new ArrayBuffer(300*300*4);
const y=46.12,x=6.17,z=1170,time=Date.UTC(2026,11,28,14);
new Uint16Array(bytes,0,90000).fill(z);
const model={...R.grid,nx:10,ny:10,snowElevation:Array(100).fill(1050),values:{snow:Array(100).fill(0)},time,
 snowValleys:[[-1,1050,0],[0,1170,12],[1,1300,16],[1.5,1450,24]].map(([i,h,c])=>[y,x+i/77.25,h,c])};
const site=(east,cm,alt=z,modelDepth=true)=>({lat:y,lon:x+east/77.25,alt,time,modelDepth,values:{snow:cm}});
const field=(sites,terrain,frame=model)=>R.localSnow(bytes,frame,sites,time,(lat,lon)=>({z:terrain((lon-x)*77.25)}),()=>1,{queryOnly:true});
const profile=(f,terrain,a,b,n)=>Array.from({length:n+1},(_,i)=>{const d=a+i*(b-a)/n;return [+d.toFixed(5),+terrain(d).toFixed(2),+f.at(x+d/77.25,y,terrain(d)).toFixed(3)]});
const test=require('node:test');
const assert=require('node:assert/strict');
test('Sur une pente régulière au voisinage d’une référence de 0 à 2 cm, la neige n’apparaît pas deux fois',()=>{
 const slope=d=>1170+300*d;
 for(const cm of [1,2,0]){
  const a=profile(field([site(0,cm)],slope),slope,-.42,0,42);
  const crossings=a.slice(1).filter((p,i)=>(a[i][2]>=.5)!==(p[2]>=.5));
  assert.equal(crossings.length,cm>=.5?1:0,'Hauteur '+cm+' cm, passages '+JSON.stringify(crossings));
  assert.equal(a.at(-1)[2],cm);
 }
});
test('Une mesure prend la priorité sans saut sur le bord de sa zone d’influence',()=>{
 for(const z1 of [1170,1230]){
  const flat=d=>z1, sites=[site(0,0,1170),site(1.7,30,z1,false)];
  const f=field(sites,flat);
  const a=profile(f,flat,.9,1.7,160);
  const jumps=a.slice(1).map((p,i)=>Math.abs(a[i][2]-p[2]));
  assert.ok(Math.max(...jumps)<1,'Saut sur 5 m de '+Math.max(...jumps)+' cm');
  assert.equal(a.at(-1)[2],30);
 }
});
test('Le manteau s’amincit sans disparaître puis réapparaître en aval de deux niveaux égaux',()=>{
 const terrain=d=>1170+250*d;
 for(const cm of [0,1,2]){
  const f=field([site(0,cm),site(.48,cm,1290)],terrain);
  const a=profile(f,terrain,-.48,.48,96);
  for(let i=1;i<a.length;i++){
   assert.ok(a[i][2]>=a[i-1][2]-.02,JSON.stringify([a[i-1],a[i]]));
  }
  assert.equal(atHeight(f,1170),cm);
  assert.equal(a.at(-1)[2],cm);
 }
});
function atHeight(f,h){return f.at(x,y,h);}
test('Un écart de niveau important ou un relief séparé garde la valeur du champ régional',()=>{
 const terrain=d=>Math.abs(d-.4)<.18?1650:1170;
 const reference=field([],terrain),f=field([site(0,26)],terrain);
 assert.equal(atHeight(f,z),26);
 for(const h of [500,1800,2300])assert.equal(atHeight(f,h),atHeight(reference,h));
 const far=x+.8/77.25;
 assert.equal(f.at(far,y,z),reference.at(far,y,z));
});
test('Une couche réelle à plus basse altitude reste possible quand le bulletin le confirme',()=>{
 const terrain=d=>1170+250*d;
 const f=field([site(0,0),site(-.6,18,1020,false)],terrain);
 assert.equal(f.at(x-.6/77.25,y,1020),18);
 assert.equal(atHeight(f,1170),0);
});
test('La position approximative du bas des pistes ne domine pas un capteur voisin à zéro',()=>{
 const gauge=site(.292,0,1200,false);
 const resort={...site(0,40,1224,false),approxLevel:true};
 const f=field([gauge,resort],d=>1224-d*24/.292);
 assert.equal(f.at(gauge.lon,gauge.lat,gauge.alt),0);
 assert.ok(atHeight(f,1204)<20);
 for(let h=1200;h<1224;h++){
  const rise=atHeight(f,h+1)-atHeight(f,h);
  assert.ok(rise>=0&&rise<1,'Variation de '+rise+' cm à '+h+' m');
 }
});
test('Deux postes arrondis au même centimètre conservent les variations de relief dans la zone de raccord',()=>{
 const terrain=d=>1170+250*d;
 for(const cm of [1,2,3,4,5]){
  const f=field([site(0,cm),site(.48,cm,1290)],terrain);
  for(const d of [0,.15,.3,.48]){
   const at=h=>f.at(x+d/77.25,y,h);
   assert.ok(at(1290)>at(1170)+.02,'Le relief est effacé à '+d+' km pour '+cm+' cm');
   for(let h=1170;h<=1290;h+=10)assert.equal(Math.round(at(h)),cm);
   const v=Array.from({length:271},(_,i)=>at(1050+i));
   const cross=v.slice(1).filter((q,i)=>(q>=.5)!==(v[i]>=.5));
   assert.equal(cross.length,1);
   assert.ok(v.slice(1).every((q,i)=>Math.abs(q-v[i])<.4));
  }
 }
});
test('Le raccord respecte les deux extrémités et la progression sur la pente entre elles',()=>{
 const terrain=d=>1170+200*d;
 for(const cm of [1,3,7,30]){
  const f=field([site(0,cm),site(.6,cm,1290)],terrain);
  const read=(d,h)=>f.at(x+d/77.25,y,h);
  for(const d of [0,.6]){
   const h=terrain(d);
   for(const dz of [-1,0,1])assert.ok(Math.abs(read(d,h+dz)-cm)<.1);
  }
  for(const d of [.1,.2,.3,.4,.5])assert.equal(Math.round(read(d,terrain(d))),cm);
 }
});
