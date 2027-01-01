const test=require('node:test');
const assert=require('node:assert/strict');
const F=require('../app/src/main/assets/web/observations-field.js');
const R=F.regional(),T=require('../app/src/main/assets/web/forecast-temperature.js');
const time=Date.UTC(2026,9,25,11),hour=3600000;
const day=(end,weather=()=>({}),nx=2,ny=2)=> {
 const hours=Array.from({length:24},(_,j)=>{
  const {t=-4,cm=0,rain=0,line=0,wet=t,ratio=1}=weather(j)||{};
  return [line,ratio,rain+cm/ratio,cm||null,t,wet];
 });
 const n=nx*ny,total=hours.reduce((sum,h)=>sum+(h[3]||0),0);
 return {nx,ny,time:end,west:6,east:6.15,south:45.9,north:46,
  snowElevation:Array(n).fill(1200),values:{snow:Array(n).fill(180)},
  fresh:{hours:24,values:Array(n).fill(total),context:{time:end,rows:Array.from({length:n},()=>structuredClone(hours))}}};
};
function two(earlier,later){
 return {...day(time,later),previousFresh:day(time-24*hour,earlier)};
}
const net=(f,d=48,cpc,g)=>F.retainedSnowFrame(f,d,cpc,g)?.values.snow[0];
test('Deux journées disjointes, sans manteau antérieur ni double compte à minuit ou au changement d’heure',()=>{
 const f=two(j=>j===23?{cm:8}:null,j=>j===0?{cm:2}:null),before=structuredClone(f);
 assert.ok(net(f)>net(f,24)&&net(f)<10);
 assert.ok(net(f,24)>0&&net(f,24)<2);
 assert.equal(net(two(),48),0);
 assert.equal(net(two(),24),0);
 assert.equal(net(two(undefined,j=>j===23?{cm:2}:null)),2);
 assert.deepEqual(f,before);
});
test('Une couche ancienne fond par temps doux, même au sec. La pluie chaude accélère la perte',()=>{
 const remaining=(t,rain=0)=>net(two(j=>j===23?{cm:18}:null,()=>({t,rain})));
 const cold=remaining(-4),near=remaining(.5),dry=remaining(2),rain=remaining(2,2);
 assert.ok(cold>near&&near>dry&&dry>rain&&rain>0);
 assert.equal(remaining(9,4),0);
 const fresh=two(j=>j===23?{cm:3}:null,j=>j<23?{t:8,rain:3}:{t:-2,cm:5});
 assert.equal(net(fresh,24),5);
 assert.equal(net(fresh,48),5);
});
test('Pas de double fonte par baisse de HS, pas de pluie ajoutée à une chute entièrement solide',()=>{
 const f=two(undefined,j=>j===20?{cm:3,t:1}:null);
 const a=net(f,24);
 f.fresh.context.depths=Array.from({length:4},()=>Array.from({length:25},(_,j)=>200-j*8));
 f.values.snow.fill(0);
 assert.equal(net(f,24),a);
 for(const row of f.fresh.context.rows)row[20][2]=0;
 assert.equal(net(f,24),a);
 assert.ok(a<3&&a>2);
});
test('Une mesure de chutes sur 24 h ne ressuscite pas une couche fondue et ne remplace jamais le premier jour',()=>{
 const early=j=>j===23?{cm:5}:null;
 const g=[{id:'p',lon:6,lat:45.9,alt:1200,time,values:{fresh:8}}];
 const warm=two(early,j=>j===0?{cm:2}:{t:10,rain:3});
 for(const n of [24,48])assert.equal(net(warm,n,null,g),0);
 const before=two(early);
 assert.equal(net(before,24,null,g),0);
 assert.equal(net(before,48,null,g),net(before));
 const last=two(undefined,early);
 assert.equal(net(last,24,null,g),8);
 assert.equal(net(last,48,null,g),8);
});
test('Un décalage d’heure, de maille ou une heure thermique manquante ne devient jamais un zéro',()=>{
 for(const edit of [p=>p.time+=hour,p=>p.fresh.context.time-=hour,p=>p.west-=.1,p=>p.snowElevation[0]++,
   p=>p.fresh.context.rows[0][7][4]=null,p=>p.fresh.context.rows[0][7][2]=null,p=>p.fresh.values[0]=null,
   p=>p.fresh.context.rows[0].pop()]){
  const f=two();edit(f.previousFresh);
  assert.ok(net(f)==null);
  assert.equal(net(f,24),0);
 }
 assert.equal(F.retainedSnowFrame(day(time),48),null);
 assert.equal(F.retainedSnowFrame(two(),12),null);
});
test('Le radar n’est pris en compte qu’une fois et sur la dernière journée uniquement',()=>{
 const f=two(undefined,j=>j===23?{cm:1}:null);
 const hours=Array.from({length:24},(_,j)=>[j===23?2:0,0,0,0]);
 assert.equal(net(f,48,{time:time-hour,hours}),1);
 assert.equal(net(f,24,{time,hours}),1.6);
 assert.equal(net(f,48,{time,hours}),1.6);
});
test('Les deux maillages conservent les mêmes chutes récentes. Le premier jour ne rajoute que son reliquat',()=>{
 const n=R.grid.width*R.grid.height,bytes=new ArrayBuffer(4*n);
 new Uint16Array(bytes,0,n).fill(1200);
 const wide=(a,b,nx,ny)=>({...two(a,b),...day(time,b,nx,ny),...R.grid,
  previousFresh:{...day(time-24*hour,a,nx,ny),...R.grid}});
 const snow=cm=>j=>j===23?{cm}:null;
 const recent=F.retainedSnowFrame(two(undefined,snow(3)),24);
 recent.region=F.retainedSnowFrame(wide(undefined,snow(9),18,17),24);
 const read=m=>R.regionalSnow(bytes,m,[],time,null,T.fade,{queryOnly:true});
 const base=read(recent);
 for(const first of [0,15]){
  const full=F.retainedSnowFrame(two(snow(first),snow(3)),48);
  full.region=F.retainedSnowFrame(wide(snow(first),snow(1),7,6),48);
  full.region.reserve=true;full.recent=recent;
  const joined=read(full);
  for(const [x,y] of [[6.05,45.95],[5.3,46.6],[7.2,45.8]]){
   const diff=joined.at(x,y,1200)-base.at(x,y,1200);
   if(first)assert.ok(diff>0&&diff<first);
   else assert.equal(diff,0);
  }
 }
});

const winter=h=>Date.UTC(2027,0,1,h);
function trace(end,cm,weather,duration=24){
 const f=day(end,j=>j===18?{cm,t:0}:j>18?weather:null);
 f.previousFresh=day(end-24*hour);
 return net(f,duration);
}
test('Petite chute de fin de nuit en vallée, température humide proche de zéro, 24 et 48 h',()=>{
 // Seven completed hours ending at 08:00 CET, no older snow in either period.
 const air=[1.1,1.4,1.5,1.4,2.1,1.3,1.5],wet=[.43,.45,.78,.4,.39,.25,.51];
 const cm=[.22,.15,.13,.02,.03,0,0];
 const weather=j=>j<17?null:{t:air[j-17],wet:wet[j-17],cm:cm[j-17],rain:j===19 ? .01:0};
 const f=day(winter(7),weather);
 f.previousFresh=day(winter(7)-24*hour);
 const remaining=net(f,24);
 assert.ok(remaining>.1&&remaining<.55);
 assert.equal(remaining,net(f,48));
 assert.equal(net(day(winter(14),weather),24),0);
 assert.equal(net(day(winter(7)),24),0);
});
test('La correction nocturne conserve une fonte progressive sans figer les traces',()=>{
 const at=(t,wet,rain=0)=>trace(winter(5),.8,{t,wet,rain});
 assert.ok(at(0,0)>at(.5,.4));
 assert.ok(at(.5,.4)>at(1.5,.4));
 assert.ok(at(1.5,.4)>at(1.5,1.5));
 assert.ok(at(1.5,.4)>at(1.5,.4,.4));
 assert.ok(at(1,-1)<at(0,0));
 assert.equal(at(3,1),0);
 assert.equal(at(2,1,1),0);
});
test('Pluie soutenue, redoux ou manteau épais conservent leurs pertes initiales de jour comme de nuit',()=>{
 for(const [cm,w] of [[1.5,{t:.5,wet:.2,rain:1}],[1.5,{t:3,wet:.5}],[1.5,{t:2,wet:2}],[6,{t:1,wet:.4}]]){
  assert.equal(trace(winter(5),cm,w),trace(winter(14),cm,w));
 }
 const warm=day(winter(7),j=>j<23?{t:5,wet:4,rain:2}:{t:0,cm:.4});
 warm.previousFresh=day(winter(7)-24*hour,j=>j===23?{cm:3}:null);
 assert.ok(Math.abs(net(warm,48)-.4)<1e-10);
});
