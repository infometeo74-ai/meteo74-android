const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const web=path.resolve(__dirname,'../app/src/main/assets/web');
const F=require(path.join(web,'observations-field')),R=F.regional(),T=require(path.join(web,'forecast-temperature'));
const end=Date.UTC(2026,9,25,11),hour=3600000,prior=end-24*hour;
const dem=new Uint16Array(F.grid.width*F.grid.height).fill(32768|1200);
const at=[6.633,45.935,1200];
function day(time,cm,slot=0,grid=F.grid,nx=6,ny=6){
 const n=nx*ny;
 const hours=Array.from({length:24},(_,j)=>j===slot?[700,1,cm,cm,-1,-1]:[1600,1,0,null,5,4]);
 return {...grid,nx,ny,time,snowElevation:Array(n).fill(1200),values:{snow:Array(n).fill(180)},
  fresh:{hours:24,values:Array(n).fill(cm),context:{time,rows:Array.from({length:n},()=>structuredClone(hours))}}};
}
const read=(model,posts=[])=>F.analyze('snow',dem,posts,model,null,end);
const fresh=F.freshSnowFrame,pair=F.twoDaySnowFrame;
test('Chutes de deux jours UTC sans chevauchement même au changement d’heure',()=>{
 const first=fresh(day(prior,8,23)),last=fresh(day(end,2,0));
 const model=pair(last,first);
 assert.equal(read(last).at(...at),2);
 assert.equal(read(model).at(...at),10);
 assert.equal(read(model).values[F.indexAt(...at)],10);
 assert.equal(read(pair(last,fresh(day(prior,0)))).at(...at),2);
 assert.equal(last.previousDay,undefined);
 for(const invalid of [null,day(prior,1),last,pair(first,fresh(day(prior-24*hour,4))),
  ...[-hour,1,hour].map(delta=>({...first,time:prior+delta}))])assert.equal(pair(last,invalid),null);
 assert.equal(pair(model,first),null);
 assert.equal(pair({...last,time:end+1},{...first,time:prior+1}),null);
});
test('Le redoux et la pluie après la chute ne changent ni son cumul ni la phase à son heure',()=>{
 const f=day(end,.4);
 for(const row of f.fresh.context.rows)for(const h of row.slice(1))h[2]=3;
 f.fresh.context.depths=Array.from({length:36},()=>Array.from({length:25},(_,j)=>120-j*5));
 const before=structuredClone(f);
 assert.ok(Math.abs(read(fresh(f)).at(...at)-.4)<1e-6);
 assert.ok(Math.abs(read(pair(fresh(f),fresh(day(prior,2)))).at(...at)-2.4)<1e-6);
 assert.deepEqual(f,before);
 for(const row of f.fresh.context.rows)row[0][0]=1600;
 assert.equal(read(fresh(f)).at(...at),0);
});
test('Chaque journée utilise son propre radar, une seule fois et seulement à la bonne date',()=>{
 const radar=(time,water)=>({time,hours:Array.from({length:24},(_,i)=>Array(36).fill(i?0:water))});
 const a=day(prior,1),b=day(end,1);
 const first=fresh(a,radar(prior,2)),last=fresh(b,radar(end,3));
 assert.equal(fresh(a,radar(end,2)).radarHours,0);
 assert.equal(fresh(b,radar(prior,3)).values.snow[0],1);
 assert.equal(pair(last,first).radarHours,48);
 assert.equal(pair(last,fresh(a)).radarHours,24);
 assert.ok(Math.abs(read(pair(last,first)).at(...at)-(1.6+2.2))<1e-6);
});
test('Un relevé de 24 h ajuste uniquement la tranche récente, y compris pour un zéro mesuré',()=>{
 const last=fresh(day(end,3)),first=fresh(day(prior,6));
 for(const cm of [0,8]){
  const posts=[{id:'p',lon:at[0],lat:at[1],alt:at[2],time:end,values:{fresh:cm,snow:75}}];
  assert.equal(read(last,posts).at(...at),cm);
  const sum=read(pair(last,first),posts);
  assert.equal(sum.at(...at),cm+6);
  assert.equal(sum.stations.length,0);
 }
});
test('Le worker additionne les profils régionaux à la même altitude et conserve les alentours',async()=>{
 const bytes=new ArrayBuffer(4*R.grid.width*R.grid.height);
 new Uint16Array(bytes,0,R.grid.width*R.grid.height).fill(1200);
 const last=fresh(day(end,3)),first=fresh(day(prior,6));
 last.region=fresh(day(end,5,0,R.grid,18,17));
 first.region=fresh(day(prior,9,0,R.grid,7,6));first.region.reserve=true;
 const model=pair(last,first),args=m=>[bytes,m,[],end,null,T.fade];
 const a=R.regionalSnow(...args(last),{queryOnly:true}),b=R.regionalSnow(...args(first),{queryOnly:true});
 const result=new Promise(resolve=>{
  const ctx=vm.createContext({onmessage:null,postMessage:(data,transfer)=>resolve(structuredClone(data,{transfer})),
   importScripts:(...scripts)=>scripts.forEach(file=>vm.runInContext(fs.readFileSync(path.join(web,file),'utf8'),ctx))});
  ctx.importScripts('observations-region-worker.js');
  ctx.onmessage({data:{prepareSnow:true,overview:true,bytes,model,records:[],now:end}});
 });
 const {snow,background}=await result;
 assert.ok(snow.table&&snow.previousDay.table);
 assert.ok(background.pixels.some((v,i)=>i%4===3&&v>0));
 const joined=R.regionalSnow(...args(model),{queryOnly:true,prepared:snow});
 for(const [x,y] of [at,[5.3,46.6],[7.2,45.8]])for(const z of [400,700,1200,1700]){
  assert.equal(joined.at(x,y,z),a.at(x,y,z)+b.at(x,y,z));
  if(z===400)assert.equal(joined.at(x,y,z),0);
  if(z===1200)assert.ok(joined.at(x,y,z)>6);
 }
 delete first.region;
 const partial=R.regionalSnow(...args(pair(last,first)),{queryOnly:true});
 assert.ok(Number.isNaN(partial.at(5.3,46.6,1200)));
});
