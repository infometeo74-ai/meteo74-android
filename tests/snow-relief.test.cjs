const test=require('node:test');
const assert=require('node:assert/strict');
const F=require('../app/src/main/assets/web/observations-field.js');
const R=F.regional(),bytes=new ArrayBuffer(300*300*4);
new Uint16Array(bytes,0,90000).fill(1170);
const time=Date.UTC(2026,11,28,14);
const model={...R.grid,nx:10,ny:10,snowElevation:Array(100).fill(1100),values:{snow:Array(100).fill(0)},time};
test('La limite enneigée recule dans une combe sous la maille des corrections',()=>{
 const n=1080,level=new Float32Array(n*n),height=new Float32Array(n*n),ref=416*n+505;
 // A 200 m support square with the snow line passing across it. A rocky
 // shoulder and a hollow occupy the same column at two points along it.
 level[ref]=level[ref+n]=7.5;
 height[ref]=height[ref+n]=1250;
 height[ref+1]=height[ref+n+1]=1120;
 const x=5+(505+.68)*.2/77.25,y=45.1+(416+.5)*.2/111.2;
 const sample=()=>({z:1160}),args=[bytes,model,[],time,sample,()=>1];
 const state=R.localSnow(...args,{prepare:true});
 state.slope={level,height};
 const f=R.localSnow(...args,{prepared:state,queryOnly:true});
 const cm=h=>f.at(x,y,h);
 const v=[1105,1130,1150,1170,1190,1210,1230].map(cm);
 assert.ok(v[0]<.5&&v.at(-1)>1);
 for(let i=1;i<v.length;i++)assert.ok(v[i]>=v[i-1]);
 // Neither a seam where two squares meet, nor a new transfer on the
 // other side of a dry cell even if a neighbouring node is very wet.
 const edge=5+506*.2/77.25;
 assert.ok(Math.abs(f.at(edge-1e-8,y,1160)-f.at(edge+1e-8,y,1160))<.001);
 assert.equal(f.at(edge+.0006,y,1160),0);
 // A deep, uniform layer well away from the contour is unchanged.
 level[ref]=level[ref+n]=level[ref+1]=level[ref+n+1]=30;
 assert.equal(cm(1160),30);
});
test('Le relief de secours interpole les altitudes de part et d’autre d’une limite de maille',()=>{
 const dem=new Uint16Array(bytes,0,90000).slice();
 for(let i=0;i<dem.length;i++)dem[i]=32768+(i%300<150?1050:1150);
 const edge=(R.grid.west+R.grid.east)/2,lat=R.rows[140];
 for(const read of [R,R.localSnow(bytes,model,[],time,null,()=>1,{queryOnly:true}).spatial,
  R.regionalSnow(bytes,{...model,region: model},[],time,null,()=>1,{queryOnly:true}).spatial]){
  assert.ok(Math.abs(read.snowTerrain(dem,edge,lat)-1100)<1e-6);
  assert.ok(Math.abs(read.snowTerrain(dem,edge+1e-6,lat)-read.snowTerrain(dem,edge-1e-6,lat))<.1);
 }
});
test('La limite en mètres suit un éperon fin qui déborde de la grille de correction',()=>{
 const n=1080,k=416*n+505;
 const slope=Object.fromEntries(['height','level','edge','mass'].map(name=>[name,new Float32Array(n*n)]));
 // The last wet support is in the left square. Fine terrain on the
 // right contains an outcrop above the snowline and a cleft beneath it.
 for(const row of [k,k+n]){
  slope.level[row]=6;
  for(let i=0;i<3;i++){
   slope.height[row+i]=1180;
   slope.mass[row+i]=i+1;
   slope.edge[row+i]=1180*slope.mass[row+i];
  }
 }
 const sample=()=>({z:1180}),args=[bytes,model,[],time,sample,()=>1];
 const state=R.localSnow(...args,{prepare:true});
 const f=R.localSnow(...args,{prepared:{...state,slope},queryOnly:true});
 const at=(d,h)=>f.at(5+(505+d)*.2/77.25,45.1+416.5*.2/111.2,h);
 for(const d of [.7,.99,1,1.01,1.5,1.9]){
  assert.ok(at(d,1140)<.5);
  assert.ok(at(d,1205)>.5);
  assert.ok(Math.abs(at(d,1180)-.5)<.0001);
  assert.ok(at(d,1205)>at(d,1190));
  if(d>=1)assert.ok(at(d,1260)<=1.50001);
 }
 assert.ok(Math.abs(at(.99999,1195)-at(1.00001,1195))<.001);
});
