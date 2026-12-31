const test=require('node:test');
const assert=require('node:assert/strict');
const F=require('../app/src/main/assets/web/observations-field.js');
const hour=3600000,end=Date.parse('2026-12-31T11:00Z'),now=end+180000;
const gauge={id:'a',lat:46,lon:6.5,alt:1500,time:end-4*hour,values:{snow:30}};
function grid(){
 const hours=()=>Array.from({length:24},(_,i)=>[1000,1,1,({4:10,20:4,22:3})[i]??null]);
 const context={time:end,rows:Array.from({length:4},hours),
  depths:Array.from({length:4},()=>[...Array(21).fill(60),64,64,67,65])};
 return {nx:2,ny:2,west:6.5,east:6.52,south:46,north:46.02,time:end,values:{snow:Array(4).fill(65)},
  snowElevation:Array(4).fill(1500),fresh:{hours:24,values:Array(4).fill(17),context}};
}
const evolve=(s,f,t=now)=>F.evolveDepths([s],f,null,t)[0];
const close=(v,n)=>assert.ok(Math.abs(v-n)<1e-6,v+' attendu '+n);

test('17 cm en 24 h, 7 cm depuis le relevé, 5 cm de gain net après tassement',()=>{
 const f=grid(),before=structuredClone(f),read=F.depthWindow(f,null,now);
 const {start,gain,fall}=read(gauge,gauge.time);
 assert.equal(start,gauge.time);close(fall,7);close(gain,5);
 const next=evolve(gauge,f);
 close(next.depthEstimate.cm,35);
 assert.deepEqual(evolve(next,f),next);
 assert.equal(next.values.snow,30);
 assert.equal(gauge.depthEstimate,undefined);
 assert.equal(F.freshSnowFrame(f).values.snow[0],17);
 assert.deepEqual(f,before);
 const newer={...next,time:end,values:{snow:0}};
 const reset=evolve(newer,f);
 assert.equal(reset.depthEstimate,undefined);assert.equal(reset.values.snow,0);
 assert.equal(evolve(next,f,now+hour).depthEstimate,undefined);
});

test('Le créneau à cheval sur le relevé est exclu même après minuit ou lors du changement de jour',()=>{
 const f=grid(),read=F.depthWindow(f,null,now);
 const {start,gain,fall}=read(gauge,gauge.time+60000);
 assert.equal(start,gauge.time+hour);close(fall,3);close(gain,1);
 close(read(gauge,end-24*hour).fall,17);
 for(const t of [undefined,null,NaN,end+hour,end,end-hour+1,end-24*hour-1])assert.equal(read(gauge,t),null);
 const bulletin={...gauge,bulletinDay:'2026-12-31'};
 assert.equal(evolve(bulletin,f).depthEstimate,undefined);
 close(evolve({...bulletin,issuedAt:gauge.time+60000},f).depthEstimate.cm,31);
 close(evolve({...bulletin,issuedAt:gauge.time+60000,observedAt:gauge.time},f).depthEstimate.cm,35);
});

test('La chute reste visible sur la fiche même si la couche ne progresse pas',()=>{
 const f=grid();
 for(const series of f.fresh.context.depths)series[20]=68;
 const result=F.depthWindow(f,null,now)(gauge,gauge.time);
 close(result.fall,7);close(result.gain,0);
 assert.equal(evolve(gauge,f).depthEstimate,undefined);
 for(const row of f.fresh.context.rows)for(const h of row)h[0]=1900;
 close(F.depthWindow(f,null,now)(gauge,gauge.time).fall,0);
});

test('Une altitude éloignée, une période incomplète ou un cumul seul ne datent aucune chute',()=>{
 const missing=(f,s=gauge)=>assert.equal(F.depthWindow(f,null,now)?.(s,s.time)??null,null);
 for(const alt of [550,2100])missing(grid(),{...gauge,alt});
 for(const patch of [{indicative:true},{approxLevel:true},{windowEnd:end},{modelDepth:true},{priorDay:'2026-12-30'}])
  assert.equal(evolve({...gauge,...patch},grid()).depthEstimate,undefined);
 for(const change of [
  c=>{c.time-=hour;},c=>c.depths.pop(),c=>c.rows.pop(),
  c=>c.depths.forEach(row=>row[22]=null),
  c=>c.rows.forEach(row=>row[20][3]=null),
  c=>c.rows.forEach(row=>row[20]=null)
 ]){
  const f=grid();change(f.fresh.context);missing(f);
  assert.equal(evolve(gauge,f).depthEstimate,undefined);
 }
});

test('Le gain reste local et un zéro récent au même poste prime quel que soit l’ordre des réseaux',()=>{
 const f=grid(),dem=new Uint16Array(F.grid.width*F.grid.height).fill(32768+1500);
 const map=rows=>F.analyze('snow',dem,rows,f,null,now).at;
 const project=evolve(gauge,f),original=map([gauge]),next=map([project]);
 const zero={...gauge,id:'b',time:end,values:{snow:0}};
 for(const rows of [[project,zero],[zero,project]])close(map(rows)(6.5,46,1500),0);
 close(next(6.5,46,1500),35);
 for(const y of [46,46.006,46.01,46.019]){
  const delta=next(6.5,y,1500)-original(6.5,y,1500);
  assert.ok(delta>=0&&delta<=5.00001,[y,delta,original(6.5,y,1500),next(6.5,y,1500)].join());
 }
 for(const [lat,alt] of [[46.019,1500],[46,1200]])close(next(6.5,lat,alt),original(6.5,lat,alt));
});
