'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const F=require('../app/src/main/assets/web/observations-field.js');
const R=F.regional(),bytes=new ArrayBuffer(300*300*4);
new Uint16Array(bytes,0,90000).fill(1200);
const time=Date.UTC(2026,11,30,8),now=time+36*60000,day='2026-12-30';
const dry={...R.grid,nx:12,ny:10,snowElevation:Array(120).fill(900),time,values:{snow:Array(120).fill(0)}};
const lat=46.27,lon=6.47;
const offset=(x,y=0)=>[lon+x/77.25,lat+y/111.2];
const site=(id,x,h,cm,extra={})=>({id,lon:offset(x)[0],lat,alt:h,time,values:{snow:cm},...extra});
const post=(id,x,h,cm,resortId='ski')=>site(id,x,h,cm,{resortId,bulletinDay:day});
function field(rows,terrain,model=dry){
 const sample=(y,x)=>({z:terrain((x-lon)*77.25,(y-lat)*111.2)});
 const args=[bytes,model,rows,now,sample,()=>1];
 const state=R.localSnow(...args,{prepare:true});
 const f=R.localSnow(...args,{prepared:structuredClone(state),queryOnly:true});
 return {...f,atOffset:(x,z,y=0)=>f.at(...offset(x,y),z)};
}
test('Évian à 725 m · une trace isolée ne donne aucune couche sur le plateau à 800 m',()=>{
 const gauge={id:'mf-74119003',lon:6.5825,lat:46.382333,alt:725,time:time-3*3600000,values:{snow:1}};
 const f=field([gauge],()=>725);
 assert.equal(f.at(gauge.lon,gauge.lat,725),1);
 assert.equal(f.at(gauge.lon,gauge.lat,800),0);
 assert.equal(f.at(6.59296,46.37849,800),0);
 assert.equal(f.at(6.61,46.375,823),0);
 assert.equal(f.at(gauge.lon+.2/77.25,gauge.lat,725),0);
 assert.equal(F.nearbySnow(f.stations,6.59296,46.37849,800,'',now),undefined);
 assert.ok(F.nearbySnow(f.stations,gauge.lon,gauge.lat,725,'',now));
});
test('Les faibles hauteurs confirmées à basse altitude sont conservées, y compris sous 800 m',()=>{
 const a=site('a',0,725,1),b=site('b',1.2,745,1);
 for(const rows of [[a,b],[b,a]])assert.ok(field(rows,()=>735).atOffset(.6,735)>=.5);
 const snowy={...dry,values:{snow:Array(120).fill(1)}};
 assert.equal(field([a],()=>725,snowy).atOffset(.5,725),1);
 for(const second of [{...b,alt:1250},{...b,time:time-26*3600000},{...b,indicative:true},{...b,lon:lon+.05/77.25}]){
  const f=field([a,second],()=>725);
  assert.equal(f.stations.find(s=>s.id==='a').pointOnly,true);
 }
 const otherSide=field([a,b],x=>x>.3&&x<.8?1170:735);
 assert.ok(otherSide.stations.every(s=>s.pointOnly));
});
test('Deux postes d’un même versant · la hauteur suit le dénivelé sur la pente et les côtés proches',()=>{
 const a=post('base',0,1200,25),b=post('haut',1.56,1503,40);
 const terrain=x=>1200+303*x/1.56;
 for(const model of [dry,null])for(const rows of [[a,b],[b,a]]){
  const f=field(rows,terrain,model);
  for(const y of [0,.15,-.15]){
   for(let i=1;i<20;i++){
    const x=1.56*i/20,h=terrain(x),v=f.atOffset(x,h,y);
    assert.ok(Math.abs(v-(25+15*i/20))<1.6,[x,y,h,v].join(','));
   }
  }
  assert.equal(f.atOffset(0,1200),25);
  assert.equal(f.atOffset(1.56,1503),40);
  assert.equal(Math.round(f.atOffset(.78,1336)),32);
 }
});
test('Un troisième relevé sec, une crête et deux bulletins distincts interdisent un raccord direct',()=>{
 const a=post('bas',0,1200,25),b=post('haut',3.3,1503,40);
 const z=x=>1200+303*x/3.3;
 const dryPost=post('col',1.65,z(1.65),0,'autre');
 assert.equal(field([a,b,dryPost],z).atOffset(1.65,z(1.65)),0);
 for(const middle of [700,1910]){
  const other=field([a,b],x=>Math.abs(x-1.65)<.35?middle:z(x));
  assert.ok(other.atOffset(1.65,middle)<1);
 }
 for(const change of [{resortId:'autre'},{bulletinDay:'2026-12-29'},{approxLevel:true}]){
  const f=field([a,{...b,...change}],z);
  assert.ok(f.atOffset(1.65,z(1.65))<20);
 }
});
test('Les reliefs proches demandent deux confirmations indépendantes et ne débordent pas en vallée',()=>{
 const a=post('a',-4,1200,25,'sud'),b=post('b',4,1250,10,'nord');
 const value=(rows,h,terrain=()=>1250)=>field(rows,terrain).atOffset(0,h);
 const v=value([a,b],1400);
 assert.ok(v>1&&v<=4);
 assert.equal(value([a,b],800),0);
 assert.equal(value([a,{...b,resortId:'sud'}],1400),0);
 assert.equal(value([a,b,site('zéro',.3,1400,0)],1400),0);
 for(const barrier of [550,2250])
  assert.equal(value([a,b],1400,x=>Math.abs(x-2)<1.15?barrier:1250),0);
});
test('Voirons · un vallon intermédiaire de 500 m reste sec sans effacer le relief voisin',()=>{
 const a=post('chaîne',8.5,1200,25,'brasses'),b=post('plateau',9.5,1250,10,'plaine-joux');
 const terrain=x=>x>2&&x<6?740:x>=6?1220:1440;
 const f=field([a,b],terrain),rise=[1100,1200,1300,1450,1550].map(h=>f.atOffset(0,h));
 assert.equal(f.atOffset(4,740),0);
 assert.equal(rise[0],0);
 assert.ok(rise[2]>=.5&&rise[3]>=1&&rise[4]<5,rise);
 assert.ok(rise.every((v,i)=>!i||v>=rise[i-1]),rise);
 assert.equal(field([a,{...b,bulletinDay:'2026-12-29'}],terrain).atOffset(0,1450),0);
 assert.equal(field([a,b],x=>x>2&&x<6?550:terrain(x)).atOffset(0,1450),0);
 assert.equal(field([a,b,site('sol-nu',0,1450,0)],terrain).atOffset(0,1450),0);
});
test('Hermone · deux bulletins à 14 et 16 km peuvent étayer une faible couche à 1 330 m',()=>{
 const a=post('chaîne',16,1200,25,'brasses'),b=post('plateau',14,1250,10,'plaine-joux');
 const terrain=x=>x>3&&x<9?950:x>10?1230:1330;
 const f=field([a,b],terrain);
 assert.equal(f.atOffset(5,950),0);
 assert.ok(f.atOffset(0,1330)>.5&&f.atOffset(0,1330)<4);
 assert.equal(f.atOffset(-10,1330),0);
 assert.equal(field([a,{...b,resortId:a.resortId}],terrain).atOffset(0,1330),0);
});
// A synthetic transect with the three reported heights of the Brasses
// and Plaine-Joux on the far side of the valley. No measurement at x=0.
function shoulderFixture(){
 const a=post('chaîne',8,1200,25,'brasses'),b=post('pointe',10,1503,40,'brasses');
 const p=post('plateau',6,1250,10,'plaine-joux');
 const terrain=x=>x<2?1476:x<5?745:x<7?1250:x<8?1200:Math.min(1503,1200+(x-8)*151.5);
 return {a,b,p,terrain};
}
test('Un dénivelé observé et un autre plateau enneigé étayent le sommet voisin sans combler la vallée',()=>{
 const {a,b,p,terrain}=shoulderFixture();
 const weak=field([a,p],terrain),f=field([a,b,p],terrain);
 const high=f.atOffset(0,1476);
 assert.ok(high>weak.atOffset(0,1476)+2&&high<p.values.snow,high);
 assert.equal(high,field([p,b,a],terrain).atOffset(0,1476));
 assert.equal(f.atOffset(3,745),0);
 assert.equal(f.atOffset(0,1100),0);
 assert.equal(f.atOffset(8,1200),25);
 assert.equal(f.atOffset(10,1503),40);
 assert.equal(f.atOffset(6,1250),10);
 assert.equal(field([a,b,p,site('zéro',0,1476,0)],terrain).atOffset(0,1476),0);
});
test('Le renfort exige un profil récent, géolocalisé et indépendant du poste de confirmation',()=>{
 const {a,b,p,terrain}=shoulderFixture();
 const without=field([a,p],terrain).atOffset(0,1476);
 for(const change of [{approxLevel:true},{bulletinDay:'2026-12-29'},{alt:1800}]){
  const f=field([a,{...b,...change},p],terrain);
  assert.ok(f.atOffset(0,1476)<=without+.01);
 }
 assert.equal(field([a,b],terrain).atOffset(0,1476),0);
 const clone=site('copie',8.2,1200,25);
 assert.equal(field([a,b,clone],terrain).atOffset(0,1476),field([a,clone],terrain).atOffset(0,1476));
});
test('Le relief à 200 m protège le creux à la latitude interrogée après transfert du calcul',()=>{
 const {a,b,p,terrain}=shoulderFixture(),sample=(y,x)=>({z:terrain((x-lon)*77.25)});
 const args=[bytes,dry,[a,b,p],now,sample,()=>1];
 const prepared=structuredClone(R.localSnow(...args,{prepare:true}));
 const n=1080,height=new Float32Array(n*n).fill(1000),level=new Float32Array(n*n);
 const row=Math.round((lat-45.1)*111.2/.2);
 prepared.slope={height,level};
 const read=state=>R.localSnow(...args,{prepared:state,queryOnly:true}).at(lon,lat,1476);
 const low=read({...prepared,relief:null}),high=read(prepared);
 assert.ok(high>low+2);
 for(const shift of [-8,8])height.fill(1780,(row+shift-3)*n,(row+shift+4)*n);
 assert.equal(read(prepared),low);
});
test('Un bulletin daté de trois jours reste un indice local sans devenir une observation du jour',()=>{
 const old=site('ancien',0,1539,15,{time:undefined,priorTime:time-68*3600000,priorDay:'2026-12-27'});
 const f=field([old],()=>1539);
 assert.equal(f.used,0);assert.equal(f.stations.length,0);
 assert.ok(f.atOffset(0,1539)>0&&f.atOffset(0,1539)<5);
 assert.equal(f.atOffset(0,1100),0);assert.equal(f.atOffset(2,1539),0);
 assert.equal(field([old,site('neuf',0,1539,0)],()=>1539).atOffset(0,1539),0);
 assert.equal(field([{...old,priorTime:time-72*3600000}],()=>1539).atOffset(0,1539),0);
 assert.ok(Number.isNaN(field([old],()=>1539,null).atOffset(0,1539)));
});
test('Plaine-Joux · un profil confirmé pèse dès les premiers 95 m de montée sur le relief voisin',()=>{
 const {a,b,p,terrain}=shoulderFixture();
 const flank=(x,y)=>x<2?Math.max(900,1345-120*Math.hypot(x,y)):terrain(x);
 const f=field([a,b,p],flank),v=f.atOffset(0,1345);
 const without=field([a,p],flank).atOffset(0,1345);
 assert.ok(v>without+3&&v<20,v);
 assert.equal(v,field([p,b,a],flank).atOffset(0,1345));
 const rise=[1250,1300,1345,1400,1476].map(h=>f.atOffset(0,h));
 assert.ok(rise.every((cm,i)=>!i||cm>=rise[i-1]),rise);
 assert.equal(f.atOffset(6,1250),10);
 assert.equal(f.atOffset(3,745),0);
 assert.equal(field([a,b,p,site('zéro',0,1345,0)],flank).atOffset(0,1345),0);
 for(const change of [{indicative:true},{approxLevel:true},{bulletinDay:'2026-12-29'}]){
  assert.ok(field([a,b,{...p,...change}],flank).atOffset(0,1345)<v/2);
 }
});
test('Deux postes indépendants concordants étayent un versant sans relevé supérieur',()=>{
 const a=post('a',-4,1200,12,'est'),b=post('b',4,1250,10,'ouest');
 const z=(x,y)=>Math.abs(x)>2?1250:Math.max(980,1345-120*Math.hypot(x,y));
 const f=field([a,b],z),v=f.atOffset(0,1345);
 assert.ok(v>5&&v<=10,v);
 assert.equal(v,field([b,a],z).atOffset(0,1345));
 assert.equal(f.atOffset(0,800),0);
 assert.equal(f.atOffset(-4,1200),12);
 assert.equal(f.atOffset(4,1250),10);
 assert.equal(field([a,{...b,resortId:'est'}],z).atOffset(0,1345),0);
 assert.ok(field([a,{...b,values:{snow:40}}],z).atOffset(0,1345)<v);
 const estimates=[a,b].map(s=>({...s,source:'Estimation du domaine skiable'}));
 assert.ok(field(estimates,z).atOffset(0,1345)<v);
 assert.equal(field([a,b,site('sec',0,1345,0)],z).atOffset(0,1345),0);
});
