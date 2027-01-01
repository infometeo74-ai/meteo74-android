const test=require('node:test');
const assert=require('node:assert/strict');
const F=require('../app/src/main/assets/web/observations-field');
const hour=3600000,end=Date.UTC(2027,0,1,13),prior=end-24*hour;
const x=6.633,y=45.935,z=600,at=[x,y,z];
const grid={nx:3,ny:3,west:x-.05,east:x+.05,south:y-.05,north:y+.05};
const dem=new Uint16Array(F.grid.width*F.grid.height).fill(32768|z);
const site={id:'mf-74000001',time:end,lon:x,lat:y,alt:z,tempUse:'reference'};
function day(time,events={},temp=0,rain=0,ratio=1){
 const hourly=(a,k)=>typeof a==='function'?a(k):a;
 const series=Array.from({length:24},(_,j)=>{
  const amount=events[j]||0,t=hourly(temp,j);
  return [100,ratio,amount/ratio+hourly(rain,j),amount||null,t,t];
 });
 const n=9,cm=Object.values(events).reduce((a,b)=>a+b,0);
 return {...grid,time,snowElevation:Array(n).fill(z),values:{snow:Array(n).fill(40)},
  fresh:{hours:24,values:Array(n).fill(cm),context:{time,rows:Array.from({length:n},()=>structuredClone(series))}}};
}
function pair(f){return F.twoDaySnowFrame(F.freshSnowFrame(f),F.freshSnowFrame(f.previousFresh));}
function retained(f,{days=1,posts=[],history=[],local=[],now=end,demData=dem}={}){
 const gross=days===2?pair(f):F.freshSnowFrame(f);
 return F.retainedFreshFrame(gross,f,null,posts,now,demData,history,local);
}
const read=(model,posts=[],alt=z)=>F.analyze('snow',dem,posts,model,null,end).at(x,y,alt);
const amount=(f,opts)=>read(retained(f,opts));
const close=(a,b)=>assert.ok(Math.abs(a-b)<.00001,a+' / '+b);

test('À froid le cumul reste intact, y compris une trace. Le redoux et la pluie agissent après le dépôt',()=>{
 for(const t of [-5,0,.5])close(amount(day(end,{1:.4},t)),.4);
 const left=(t,water=0)=>amount(day(end,{9:2},j=>j<20?0:t,j=>j<20?0:water));
 assert.ok(left(.9)>left(1.6)&&left(1.6)>left(2.5));
 assert.ok(left(2.5)>left(2.5,2));
 close(left(5,3),0);
 close(amount(day(end,{22:1},j=>j<22?9:0)),1);
 close(amount(day(end,{0:1},j=>j>10?-5:6)),0);
 close(amount(day(end,{0:1,22:.7},j=>j>10?-5:6)),.7);
});

test('À eau identique, la perte suit la densité de la neige et la durée du redoux',()=>{
 const left=(n,ratio=1)=>amount(day(end,{0:3*ratio},j=>j>=24-n?3:0,0,ratio));
 assert.ok(left(2)>left(4)&&left(4)>left(6));
 assert.ok(3-left(2)>1.5-left(2,.5));
});

test('Les 48 h traversent le redoux du second jour sans faire fondre deux fois la même neige',()=>{
 const f=day(end,{0:4},j=>j>=22?3:0);
 f.previousFresh=day(prior,{23:6},-2);
 const before=structuredClone(f),last=amount(f);
 assert.ok(last>3&&last<4);
 close(amount(f,{days:2}),last+6);
 assert.deepEqual(f,before);
 const newer=day(end,{20:2},j=>j<18?6:-1);
 newer.previousFresh=day(prior,{22:3},0);
 close(amount(newer,{days:2}),2);
 close(amount(newer),2);
 const noNew=day(end,{},j=>j<8?4:0);
 noNew.previousFresh=day(prior,{23:2});
 close(amount(noNew,{days:2}),0);
 const oldWarm=day(end,{23:1});
 oldWarm.previousFresh=day(prior,{1:2},j=>j>=10?6:0);
 close(amount(oldWarm,{days:2}),1);
});

test('Les thermomètres corrigent les bonnes heures et les bonnes altitudes, avec une lacune de deux heures au plus',()=>{
 const f=day(end,{15:2},j=>j>=16?5:0);
 const station={...site,values:{temp:0}};
 const history=Array.from({length:8},(_,j)=>[end-(7-j)*hour,0]);
 const observed=(values,patch={})=>amount(f,{posts:[{...station,...patch}],history:[{...site,values}]});
 const net=retained(f,{posts:[station],history:[{...site,values:history}]});
 // The local source is frozen. The rendered pixel blends surrounding
 // profiles, so check the displayed tenth as well as the exact source.
 assert.equal(net.melt[4].removed[z/50],0);
 assert.equal(observed(history).toFixed(1),'2.0');
 close(observed(history.slice(0,-3)),observed(history));
 assert.ok(observed(history.slice(0,-4))<2);
 assert.ok(observed(history.map(([t])=>[t,5]))<.1);
 for(const patch of [{tempUse:'indicative'},{alt:z+200},{lon:x+.3},{time:end+hour}]){
  close(observed(history,patch),amount(f));
 }
 const earlier=day(end);earlier.previousFresh=day(prior,{15:2},j=>j>=16?5:0);
 const lastDay={posts:[station],history:[{...site,values:history}],days:2};
 close(amount(earlier,lastDay),0);
 const both=history.concat(history.map(([t,v])=>[t-24*hour,v]));
 const earlierNet=retained(earlier,{...lastDay,history:[{...site,values:both}]});
 assert.equal(earlierNet.previousDay.melt[4].removed[z/50],0);
 assert.equal(read(earlierNet).toFixed(1),'2.0');
});

test('Le dernier intervalle utilise sa durée réelle, sans inventer la suite de l’heure',()=>{
 const f=day(end,{20:2}),atMin=(min,temp=4)=>({...site,time:end+min*60000,values:{temp}});
 const get=(minutes,local)=>amount(f,{posts:[atMin(minutes)],local,now:end+55*60000});
 close(get(40,[]),2);
 assert.ok(get(40,[atMin(10)])<get(25,[atMin(10)]));
 close(get(40,[atMin(10)]),get(40,[atMin(10),atMin(10),atMin(40)]));
});

test('Le relief limite la fonte, une balise horodatée garde la priorité et les données brutes restent disponibles',()=>{
 const f=day(end,{0:5},j=>j>19?4:0);
 const gross=F.freshSnowFrame(f),snapshot=structuredClone(gross);
 const net=F.retainedFreshFrame(gross,f,null,[],end,dem);
 assert.ok(read(net)<read(gross));
 close(read(net,[],z+800),read(gross,[],z+800));
 assert.equal(F.retainedFreshFrame(net,f,null,[],end,dem),net);
 for(const fresh of [0,.3,7])close(read(net,[{...site,values:{fresh}}]),fresh);
 assert.deepEqual(gross,snapshot);
 assert.equal(read(f),40);
 const raw=day(end,{1:3},6);
 for(const row of raw.fresh.context.rows)row[16][4]=null;
 const missing=retained(raw);
 assert.equal(missing.retention,'unknown');
 close(read(missing),3);
 assert.equal(F.retainedFreshFrame(gross,f,null,[],end+hour,dem),gross);
});
