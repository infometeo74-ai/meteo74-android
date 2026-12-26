const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const web=path.resolve(__dirname,'../app/src/main/assets/web');
const n=1080;

test('Le réseau embarqué suit le relief de part et d’autre du 74 et contient les exutoires avant les affluents',()=>{
 const html=fs.readFileSync(path.join(web,'index.html'),'utf8');
 assert.match(html,/valley-grid\.js.*observations-field\.js/s);
 require(path.join(web,'valley-grid.js'));
 const F=require(path.join(web,'observations-field.js')),positions=new Map(),edges=[];
 for(const {k,down:j} of F.valleyCells()){
  assert.ok(k>=0&&k<n*n&&!positions.has(k));
  assert.ok(Math.abs(k%n-j%n)<=1);
  positions.set(k,positions.size);edges.push([k,j]);
 }
 for(const [k,j] of edges)if(positions.has(j))assert.ok(positions.get(j)<positions.get(k));
 assert.ok(edges.length>30000);
 const near=(lon,lat)=>edges.some(([k])=>Math.hypot((lon-5)*77.25-k%n*.2,(lat-45.1)*111.2-Math.floor(k/n)*.2)<1);
 for(const point of [[6.867,45.923],[6.5073,45.84],[6.72,45.38],[7.05,45.372]])assert.ok(near(...point),point.join('/'));
});

test('Un poste isolé soutient son affluent amont, jamais la vallée derrière une crête',()=>{
 // Two parallel channels, 800 m apart, both draining west.
 const bytes=Buffer.alloc(2*54);
 for(let row=0;row<2;row++){
  bytes.writeUIntLE(((530+4*row)*n+510)*8,row*54,3);
  bytes.fill(1,row*54+3,row*54+53);
 }
 globalThis.MeteoValleyBranches=bytes.toString('base64');
 const F=require(path.join(web,'observations-field.js')).regional();
 const time=Date.UTC(2026,11,26,10),size=300*300;
 const terrain=new ArrayBuffer(size*4);new Uint16Array(terrain,0,size).fill(1250);
 const model={time,...F.grid,nx:10,ny:10,snowElevation:Array(100).fill(1200),values:{snow:Array(100).fill(0)}};
 const lon=x=>5+(510+x)*.2/77.25,lat=y=>45.1+(530+y)*.2/111.2;
 const sample=(y,x)=>({z:1200+(x-lon(0))*77.25*23+Math.min(Math.abs(y-lat(0)),Math.abs(y-lat(4)))*111.2*800});
 const post=(x,cm)=>({lon:lon(x),lat:lat(0),time,alt:sample(lat(0),lon(x)).z,values:{snow:cm}});
 const field=sites=>F.regionalSnow(terrain,{...model,region:model},sites,time,sample,()=>1);
 const at=(f,x,y=0)=>f.at(lon(x),lat(y),sample(lat(y),lon(x)).z);
 const snowy=field([post(0,20)]);
 assert.equal(at(snowy,0),20);
 assert.ok(at(snowy,32)>15);
 const levels=[post(0,20),{...post(20,40),alt:1600,lat:lat(2)}].map(p=>({...p,bulletinDay:'2026-12-26',resortId:'domaine'}));
 const graded=field(levels);
 assert.ok(at(graded,30)>20);
 assert.ok(at(graded,35)>=at(graded,30)-.01);
 assert.equal(at(snowy,32,4),0);
 const dry=field([post(0,20),post(27,0)]);
 assert.equal(at(dry,27),0);assert.ok(at(dry,35)<.01);
 assert.equal(at(field([]),32),0);
});

test('Le relief intermédiaire atténue les écarts de modèle sans effacer un zéro local',()=>{
 const F=require(path.join(web,'observations-field.js')).regional();
 const time=Date.UTC(2026,11,26,10),size=300*300;
 const terrain=new ArrayBuffer(size*4);new Uint16Array(terrain,0,size).fill(2000);
 const model={time,...F.grid,nx:10,ny:10,snowElevation:Array(100).fill(2000),values:{snow:Array(100).fill(40)}};
 const lon=6.4,lat=45.8;
 const reports=[-3,0,3].map(d=>({lon:lon-8/77.25,lat:lat+d/111.2,alt:2000,time,values:{snow:80}}));
 const ridge=(y,x)=>({z:Math.abs((x-lon)*77.25+4)<1.2?3400:2000});
 const flat=()=>({z:2000});
 const read=(sample,sites,z=2000)=>F.regionalSnow(terrain,{...model,region:model},sites,time,sample,()=>1).at(lon,lat,z);
 const open=read(flat,reports),blocked=read(ridge,reports);
 assert.ok(open>60&&blocked<open-10);
 assert.equal(read(flat,reports),open);
 assert.ok(read(flat,reports.map(s=>({...s,values:{snow:20}})))<40);
 assert.equal(read(flat,[...reports,{lon,lat,alt:2000,time,values:{snow:0}}]),0);
 assert.equal(read(flat,reports,900),40);
});

test('Une montée enneigée garde le signal du poste sans franchir une vallée sèche',()=>{
 const F=require(path.join(web,'observations-field.js')).regional();
 const time=Date.UTC(2026,11,26,10),size=300*300;
 const terrain=new ArrayBuffer(size*4);new Uint16Array(terrain,0,size).fill(1300);
 const model={time,...F.grid,nx:10,ny:10,snowElevation:Array(100).fill(1300),values:{snow:Array(100).fill(12)}};
 const lon=x=>5+(400+x)*.2/77.25,lat=45.1+700*.2/111.2;
 const sample=(y,x)=>{
  const d=(x-lon(0))*77.25;
  return {z:Math.abs(d-3)<.6?800:1300+Math.max(0,Math.min(200,d*100))};
 };
 const post=(x,cm)=>({lon:lon(x),lat,time,alt:sample(lat,lon(x)).z,values:{snow:cm}});
 const sites=[post(0,65),...[-100,-110,-120,-130,-140].map(x=>post(x,12))];
 const read=reports=>{
  const f=F.regionalSnow(terrain,{...model,region:model},reports,time,sample,()=>1);
  return x=>f.at(lon(x),lat,sample(lat,lon(x)).z);
 };
 const at=read(sites);
 assert.equal(at(0),65);
 for(const x of [3,6,9])assert.ok(at(x)>at(x-3));
 assert.ok(at(10)>at(9));
 assert.ok(at(20)<40);
 assert.equal(read([...sites,post(10,0)])(10),0);
});
