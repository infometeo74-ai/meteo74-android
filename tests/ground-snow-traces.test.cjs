const test=require('node:test');
const assert=require('node:assert/strict');
const F=require('../app/src/main/assets/web/observations-field');
const hour=3600000,end=Date.UTC(2027,0,1,7),now=end+10*60000;
const x=6.633,y=45.935,z=550,at=[x,y,z];
const dem=new Uint16Array(F.grid.width*F.grid.height).fill(32768|z);
const site={id:'mf-test',lon:x,lat:y,alt:z,time:end,tempUse:'reference'};
const cold={...site,values:{temp:0}};
function frame({time=end,cm=1.2,slot=20,t=0,rain=0,line=425}={}){
 const row=()=>Array.from({length:24},(_,j)=>j===slot?[line,1,cm,cm,0,0]:
  j>slot?[1300,1,rain,null,t,t]:[800,1,0,null,0,0]);
 const context={time,rows:Array.from({length:9},row),depths:Array.from({length:9},()=>Array(25).fill(0))};
 return {time,nx:3,ny:3,west:x-.12,east:x+.12,south:y-.08,north:y+.08,
  snowElevation:Array(9).fill(z),values:{snow:Array(9).fill(0)},fresh:{hours:24,values:Array(9).fill(cm),context}};
}
const ground=(f,refs=[],radar=null)=>F.groundSnowFrame(f,radar,refs,now,dem);
const map=(f,posts=[],date=now)=>F.analyze('snow',dem,posts,f,null,date);
const cm=f=>map(f).at(...at);

test('Un sol modélisé à zéro conserve une chute récente par temps froid, sans modifier les cumuls',()=>{
 const f=frame(),before=structuredClone(f),cover=ground(f,[cold]),field=map(cover);
 assert.ok(field.at(...at)>1&&field.at(...at)<=1.2);
 assert.ok(F.snowAlpha(field.values[F.indexAt(x,y)])>0);
 const light=map(ground(frame({cm:.4,t:.5}))),trace=light.at(...at);
 assert.ok(trace>0&&trace<.4);
 assert.ok(F.snowAlpha(trace,false,undefined,light.trace(...at))>0);
 assert.equal(F.snowAlpha(trace),0);
 assert.equal(F.snowAlpha(0),0);
 assert.equal(cm(f),0);
 assert.equal(field.at(x,y,z-160),0);
 assert.equal(field.at(x,y,z+160),0);
 assert.equal(cm(ground(cover,[cold])),field.at(...at));
 const first=F.freshSnowFrame(frame({time:end-24*hour,cm:3}));
 const fresh=F.freshSnowFrame(cover);
 assert.deepEqual(fresh,F.freshSnowFrame(before));
 assert.ok(Math.abs(cm(fresh)-1.2)<1e-5);
 assert.ok(Math.abs(cm(F.twoDaySnowFrame(fresh,first))-4.2)<1e-5);
 assert.deepEqual(f,before);
});

test('Les températures proches et récentes limitent la fonte locale sans modifier la phase',()=>{
 const f=frame({t:2});
 const raw=cm(ground(f)),corrected=cm(ground(f,[cold]));
 assert.ok(corrected>raw&&corrected>.5);
 for(const patch of [{time:end-2*hour},{time:now+hour},{lon:x+.1},{alt:z+180},{tempUse:'indicative'}])
  assert.equal(cm(ground(f,[{...cold,...patch}])),raw);
 assert.equal(cm(ground(frame({line:900}),[cold])),0);
 assert.equal(cm(ground(frame({t:7,rain:3}),[cold])),0);
 assert.ok(cm(ground(frame({t:1,rain:2})))<cm(ground(frame({t:1}))));
 assert.equal(cm(ground(frame({t:7}),[cold])),0);
});

test('Chaque heure de fonte suit son thermomètre, sans réécrire la nuit avec la dernière valeur',()=>{
 const ref={...cold,id:'mf-74000001'};
 const f=frame({slot:11,t:2.4});
 const history={id:ref.id,lon:x,lat:y,alt:z,
  values:Array.from({length:11},(_,j)=>[end-(11-j)*hour,j%2?.8:.3])};
 const simulate=(rows,station=ref,local)=>cm(F.groundSnowFrame(f,null,[station],now,dem,rows,local));
 const unknown=simulate([]),observed=simulate([history]);
 assert.equal(unknown,0);
 assert.ok(observed>1.16&&observed<=1.2);
 const late=simulate([history],{...ref,time:now,values:{temp:2.5}});
 assert.ok(late<observed&&late>.7);
 for(const patch of [{id:'mf-74000002'},{lat:y+.02},{alt:z+10},{values:null},
  {values:history.values.map(([time])=>[time-24*hour,0])},
  {values:history.values.map(([time])=>[time+24*hour,0])},
  {values:history.values.map(([time])=>[time,null])}])
  assert.equal(simulate([{...history,...patch}]),unknown);
 assert.equal(simulate([history],{...ref,tempUse:'excluded'}),unknown);
 const warm={...history,values:history.values.map(([time])=>[time,5])};
 assert.equal(simulate([warm]),0);
 // A reading already present in both sources must not have double weight.
 const samples=history.values.map(([time,temp])=>({...ref,time,values:{temp}}));
 assert.equal(simulate([history],ref,samples),observed);
 assert.equal(simulate([],ref,samples.slice(-2)),unknown);
 assert.equal(simulate([{...history,values:history.values.slice(0,-2)}],ref,samples.slice(-2)),observed);
});

test('Une faible couche résiste près du gel, un redoux et la pluie accélèrent la fonte',()=>{
 const remains=(t,rain=0)=>cm(ground(frame({cm:1.2,slot:18,t,rain})));
 assert.ok(remains(.5)>1.18);
 assert.ok(remains(.8)>1.17);
 assert.ok(remains(1.5)<remains(.8));
 assert.ok(remains(1.5,2)<remains(1.5));
 assert.equal(remains(4,2),0);
 const f=frame({cm:1.2,slot:23});
 for(const row of f.fresh.context.rows)row[23][4]=row[23][5]=2;
 const during=cm(ground(f)),after=cm(ground(frame({cm:1.2,slot:22,t:2})));
 assert.ok(during<1.2&&during>after&&after>0);
});

test('Les mesures de hauteur au poste ont priorité, y compris un zéro et une trace isolée',()=>{
 const cover=ground(frame({cm:2.5}));
 for(const snow of [0,1,5]){
  const station={...site,values:{snow}};
  assert.equal(map(cover,[station]).at(...at),snow);
  assert.equal(station.values.snow,snow);
 }
});

test('Une fine couche suit le coude de la vallée et reste du bon côté de la crête',()=>{
 const f=frame({cm:.55}),point=[x+4/77.25,y,z];
 // Un seul point du modèle à la bonne altitude. Les mailles voisines
 // sont placées sur les versants, trop haut pour renseigner le fond.
 f.snowElevation.fill(z+400);
 f.snowElevation[4]=z;
 const cover=ground(f),gross=cm(F.freshSnowFrame(f));
 const valley=(width,rise=0)=>(lat,lon)=>({z:z+rise+
  (Math.abs((lon-x)*77.25-2)<.55&&Math.abs((lat-y)*111.2)<width?550:0)});
 const value=(field,sample)=>F.analyze('snow',dem,[],field,null,now,null,sample).at(...point);
 const turn=valley(.85),along=value(cover,turn),fall=value(F.freshSnowFrame(f),turn);
 assert.ok(gross>0&&along>.35&&along<=fall+1e-6);
 assert.ok(value(cover,valley(.85,100))>.35);
 assert.equal(value(cover,valley(20)),0);
 assert.equal(value(ground(frame({cm:.55,t:6,rain:3})),turn),0);
 assert.equal(map(cover).at(x+7.5/77.25,y,z),0);
});

test('Le thermomètre de la vallée reste utile à 5 km mais ne traverse pas une montagne',()=>{
 const f=frame({t:2.5}),thermometer={...cold,lon:x+5/77.25};
 const without=cm(ground(f)),withAir=cm(ground(f,[thermometer]));
 assert.ok(withAir>without+.1);
 const ridge=dem.slice();
 for(let i=0;i<ridge.length;i++)if(Math.abs((F.cols[i%F.grid.width]-x)*77.25-2.5)<.65)
  ridge[i]=32768|(z+500);
 assert.equal(cm(F.groundSnowFrame(f,null,[thermometer],now,ridge)),without);
 assert.equal(cm(F.groundSnowFrame(f,null,[thermometer],now,null)),without);
});

test('Les traces datées restent lisibles sur la palette de hauteur sans changer les cumuls',()=>{
 assert.deepEqual(F.metrics.snow.ticks,[0,1,5,10,25,50,100,200,300]);
 assert.deepEqual(F.metrics.fresh.ticks,[0,1,2,5,10,20,40,60]);
 assert.notDeepEqual(F.rgb('fresh',1),F.rgb('snow',1));
 assert.deepEqual(F.rgb('fresh',60),F.rgb('snow',300));
 let last=0;
 for(const v of [.05,.1,.15,.3,.5,.75,.8]){
  const alpha=F.snowAlpha(v,false,undefined,v);
  assert.ok(alpha>last&&alpha<=225);
  last=alpha;
 }
 assert.ok(F.snowAlpha(.12,false,undefined,.12)>60);
 assert.equal(F.snowAlpha(.12),0);
 assert.equal(F.snowAlpha(.04,false,undefined,1),0);
});

test('Aucun ajout à une hauteur déjà modélisée ou à un dépôt disparu',()=>{
 const old=frame();
 old.values.snow.fill(1);
 for(const series of old.fresh.context.depths)series.fill(1);
 assert.equal(cm(ground(old)),1);
 for(const slot of [18,20,21]){
  const f=frame({slot});
  // La disparition du manteau entre les pas 21 et 22 exclut cet intervalle.
  for(const series of f.fresh.context.depths)series[21]=1;
  assert.equal(cm(ground(f)),0);
 }
 const later=frame({slot:22});
 for(const series of later.fresh.context.depths)series[21]=1;
 assert.ok(cm(ground(later))>.5);
});

test('Des heures absentes, décalées ou incohérentes ne créent pas de couche',()=>{
 for(const patch of [
  f=>f.time-=hour,
  f=>f.fresh.context.time+=hour,
  f=>f.fresh.hours=48,
  f=>f.fresh.context.rows.pop(),
  f=>f.fresh.context.depths.pop(),
  f=>f.fresh.context.depths.forEach(series=>series[21]=null),
  f=>f.fresh.context.depths.forEach(series=>series[24]=1),
  f=>f.fresh.context.rows.forEach(row=>row[23]=null),
  f=>f.fresh.context.rows.forEach(row=>row[23].length=4),
  f=>f.fresh.context.rows.forEach(row=>row[20][3]=null),
  f=>f.fresh.context.rows.forEach(row=>row[20][2]=null),
  f=>f.reserve=true
 ]){
  const f=frame();patch(f);
  assert.equal(ground(f).recentCover,undefined,String(patch));
 }
 assert.equal(map(ground(frame()),[],now+hour).at(...at),0);
});

test('Un écho radar peut compléter les chutes datées sans créer de neige à partir de la pluie seule',()=>{
 const radar={time:end,hours:Array.from({length:24},(_,j)=>Array(9).fill(j===21?1:0))};
 const f=frame({cm:1});
 for(const row of f.fresh.context.rows)row[21][0]=400;
 const valid=ground(f,[],radar);
 assert.ok(cm(valid)>cm(ground(f,[],{...radar,hours:radar.hours.map(()=>Array(9).fill(0))})));
 assert.deepEqual(ground(f,[],{...radar,time:end-hour}),ground(f));
 assert.equal(cm(ground(frame({cm:0}),[],radar)),0);
});

test('Le point de vallée garde sa propre altitude dans la grille centrale et le rendu régional préparé',()=>{
 const f=frame();
 f.snowElevation.fill(1000);
 f.fresh.values.fill(0);
 f.snowValleys=[[y,x,z,0]];
 f.fresh.valleys=[[y,x,z,1.2]];
 const ctx=f.fresh.context;
 ctx.rows.push(structuredClone(ctx.rows[4]));
 ctx.depths.push(Array(25).fill(0));
 const R=F.regional(),T=require('../app/src/main/assets/web/forecast-temperature');
 const bytes=new ArrayBuffer(4*R.grid.width*R.grid.height);
 new Uint16Array(bytes,0,R.grid.width*R.grid.height).fill(z);
 const model=ground(f),central=map(model);
 assert.ok(central.at(...at)>.5);
 assert.equal(central.at(x+.105,y,z),0);
 model.region={...R.grid,nx:4,ny:4,time:end,values:{snow:Array(16).fill(0)},snowElevation:Array(16).fill(z)};
 const args=[bytes,model,[],now,null,T.fade];
 const prepared=structuredClone(R.regionalSnow(...args,{prepare:true}));
 const view=R.regionalSnow(...args,{prepared,queryOnly:true});
 const direct=R.regionalSnow(...args,{queryOnly:true});
 assert.equal(view.at(...at),direct.at(...at));
 // Different mesh spacings can move the gross-snow interpolation slightly.
 assert.ok(Math.abs(view.at(...at)-central.at(...at))<.001);
 const gross=R.localSnow(bytes,F.freshSnowFrame(f),[],now,null,T.fade,{queryOnly:true});
 for(let j=-5;j<=5;j++){
  const point=[x+j*.004,y,z];
  assert.ok(view.at(...point)<=gross.at(...point)+1e-6);
 }
 assert.equal(view.at(x,y,z-160),0);
 f.fresh.valleys[0][2]+=1;
 assert.equal(ground(f).recentCover,undefined);
});
