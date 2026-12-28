const test=require('node:test');
const assert=require('node:assert/strict');
const F=require('../app/src/main/assets/web/observations-field.js');
const z=1400,lon=6.37,lat=46.05,time=Date.UTC(2026,11,28,14);
const dem=new Uint16Array(F.grid.width*F.grid.height).fill(32768+z);
function profile(middle,fresh24=false,readings=[]){
 const frame={time,nx:2,ny:2,west:5.8,east:7.08,south:45.7,north:46.4,
  snowElevation:[z,z,z,z],values:{snow:[0,0,0,0]},fresh24,
  snowValleys:[[-8,10],[8,100]].map(([x,cm])=>[lat,lon+x/77.25,z,cm])};
 let calls=0;
 const sample=(_lat,x)=>{calls++;return {z:Math.abs((x-lon)*77.25)<1.9?middle:z};};
 const f=F.analyze('snow',dem,readings,frame,null,time,null,sample);
 const prepared=calls;
 const points=[-8,-4,-3,3,4,8].map(x=>f.at(lon+x/77.25,lat,z));
 assert.equal(calls,prepared);
 return points;
}
test('Deux versants de même altitude restent distincts de part et d’autre d’une crête ou d’un creux',()=>{
 const open=profile(z);
 for(const barrier of [z+950,z-950]){
  const separated=profile(barrier);
  for(let i=0;i<3;i++){
   assert.ok(separated[i]<open[i]-2&&separated[i]>0);
   assert.ok(separated[5-i]>open[5-i]+2&&separated[5-i]<=100);
  }
 }
});
test('Un dénivelé faible ne coupe pas la continuité et la neige fraîche conserve son propre profil',()=>{
 assert.deepEqual(profile(z+60),profile(z));
 const fresh=profile(z,true);
 for(const barrier of [z+950,z-950])assert.deepEqual(profile(barrier,true),fresh);
});
test('Un relevé au sol reste prioritaire de chaque côté du relief, y compris un zéro',()=>{
 const records=[[-4,0],[4,78]].map(([x,cm])=>({lon:lon+x/77.25,lat,alt:z,time,values:{snow:cm}}));
 const values=profile(z+950,false,records);
 assert.equal(values[1],0);
 assert.equal(values[4],78);
});
