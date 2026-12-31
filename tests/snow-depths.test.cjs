const test=require('node:test');
const assert=require('node:assert/strict');
const Field=require('../app/src/main/assets/web/observations-field.js');
const {create}=require('../app/src/main/assets/web/snow-depths.js');
require('../app/src/main/assets/web/snow-posts.js');
const posts=globalThis.MeteoSnowPosts;
const day='2026-12-31',now=Date.parse(day+'T11:00:00Z'),at=now-3*3600000;
const iso=t=>new Date(t).toISOString();
const owner='les-contamines-montjoie',point={name:'Signal',altitude:1870,cm:43};
const snow={snowDate:day,snow:[point],date:day,checked_at:iso(now)};
function read(reports,records=[],time=now,retrievedAt=time){
 const stations=Object.keys(reports).map(id=>({id,areas:[]}));
 const d=create({catalog:{stations},posts,storage:{get:()=>null},Field});
 d.connect({bestReport:s=>reports[s.id]});
 return d.records(records,time,retrievedAt);
}
const site=(report,records,time)=>read({[owner]:report},records,time)[0];
function noClock(p){
 assert.equal(p.observedAt,undefined);
 assert.equal(p.issuedAt,undefined);
}
test('La hauteur totale du capteur garde sa propre heure, indépendamment du cumul 24 h et du contrôle',()=>{
 const pair={...point,freshEnd:at,freshCm:0,freshAtHour:{freshCm:5,freshEnd:at-3600000}};
 const report={...snow,snowPublishedAt:iso(now),snow:[pair,{name:'Étape',altitude:1450,cm:0}]};
 const [a,b]=read({[owner]:report});
 assert.equal(a.observedAt,at);assert.equal(a.issuedAt,undefined);assert.deepEqual(a.values,{snow:43});
 assert.equal(b.issuedAt,now);assert.equal(b.observedAt,undefined);assert.deepEqual(b.values,{snow:0});
 const cached=Object.freeze({...a,observedAt:undefined,freshEnd:at,freshCm:0});
 const [fromServer]=read({},[cached]);
 assert.equal(fromServer.observedAt,at);assert.equal(cached.observedAt,undefined);
 const old={...pair,cm:41,freshEnd:at-60000};
 const again=read({[owner]:{...snow,snow:[old]}},[cached],now,now-60000);
 assert.equal(again[0].values.snow,43);
 const next=site({...snow,snow:[{...pair,cm:0,freshEnd:at+60000}]},[cached]);
 assert.equal(next.values.snow,0);assert.equal(next.observedAt,at+60000);
 for(const change of [{freshEnd:now+1},{freshEnd:at-86400000},{freshEnd:at/1000},{freshEnd:iso(at)},{freshCm:null},{freshCm:251}])
  noClock(site({...report,snow:[{...pair,...change}]}));
});
test('La publication neige est distincte des ouvertures, dates seules, heures de lecture et contrôles',()=>{
 const extra={...snow,publishedAt:iso(at),snowCheckedAt:iso(at),dateKind:'consulted'};
 for(const attrs of [{},{snowPublishedAt:day},{snowPublishedAt:day+'T07:00'},{snowPublishedAt:iso(now+1)},
  {snowPublishedAt:iso(at-86400000)},{snowPublishedAt:iso(at),snowDateKind:'consulted'},
  {snow:[{...point,freshAtHour:{freshCm:9,freshEnd:at}}]}])noClock(site({...extra,...attrs}));
 const bulletin=site({...extra,snowPublishedAt:'2026-12-30T23:15:00Z'});
 assert.equal(bulletin.issuedAt,Date.parse('2026-12-31T00:15:00+01:00'));
 assert.equal(bulletin.observedAt,undefined);
 const summer=site({...snow,snowDate:'2026-06-08',snowPublishedAt:'2026-06-07T22:15:00Z'},[],Date.parse('2026-06-08T08:00Z'));
 assert.equal(summer.issuedAt,Date.parse('2026-06-08T00:15:00+02:00'));
});
test('L’heure du répertoire complète uniquement la même mesure du serveur et respecte les zéros',()=>{
 const p={...point,cm:0},server=Object.freeze(site({...snow,snow:[p]}));
 const report={...snow,snow:[p],snowPublishedAt:iso(at)};
 assert.equal(site(report,[server]).issuedAt,at);
 noClock(server);
 for(const change of [{values:{snow:1}},{alt:1850},{lon:6.7},{resortId:'autre'}])
  noClock(site(report,[{...server,...change}]));
 const actual={id:'manual',time:at,values:{snow:30}};
 assert.equal(read({},[actual])[0],actual);
});
test('Un bulletin voisin ne date jamais un poste partagé, même si les hauteurs sont égales',()=>{
 const copy={...snow,snowPublishedAt:iso(now),snow:[{name:'Tête des Saix',altitude:2120,cm:45}]};
 const original={...copy,snowPublishedAt:iso(at)};
 noClock(read({samoens:copy})[0]);
 for(const reports of [{samoens:copy,'les-carroz-daraches':original},{'les-carroz-daraches':original,samoens:copy}]){
  const list=read(reports);
  assert.equal(list.length,1);assert.equal(list[0].issuedAt,at);
 }
 noClock(read({'les-brasses':{...copy,snow:[{name:"Chaîne d'Or",altitude:1200,cm:10}]}})[0]);
});
test('La fiche retrouve le poste et son heure propre ou affiche seulement le cumul disponible sur 24 h',()=>{
 const station={id:owner,areas:[]},catalog={stations:[station]};
 const d=create({catalog,posts,storage:{get:()=>null},Field});
 const gauge={...point,freshEnd:at,freshCm:0},low={name:'Etape',altitude:1450,cm:15};
 const report={...snow,station_id:owner,snow:[gauge,low],snowPublishedAt:iso(now)};
 const resolve=(p,r=report)=>d.readingSite(station,r,p,now);
 const location={lat:45.7872969,lon:6.69449092,alt:1870};
 assert.deepEqual(resolve(gauge),{...location,observedAt:at});
 assert.deepEqual(resolve(low),{lat:45.80284,lon:6.71399,alt:1450,issuedAt:now});
 assert.deepEqual(resolve(point,snow),location);
 assert.deepEqual(resolve({...point,freshEnd:now},snow),location);
 assert.equal(resolve(point,{...snow,station_id:'autre'}),null);
 assert.equal(resolve(point,{...snow,snow:[point,{...point,cm:45}]}),null);
 assert.equal(resolve({...point,cm:90}),null);
 for(const p of [{...point,altitude:1780},{...point,altitude:null},{...point,name:'Sommet'},
  {...point,name:'Ruelle',altitude:1600}])assert.equal(resolve(p,{...snow,snow:[p]}),null);
});
test('La fiche d’un poste partagé recherche une édition identique chez le propriétaire',()=>{
 const station={id:'samoens',areas:[]},main={id:'les-carroz-daraches',areas:[]},catalog={stations:[station,main]};
 const d=create({catalog,posts,storage:{get:()=>null},Field});
 const p={name:'Tête des Saix',altitude:2120,cm:45};
 const report={...snow,snowPublishedAt:iso(now),snow:[p]};
 const resolve=()=>d.readingSite(station,report,p,now);
 const place={lat:46.03107,lon:6.69744,alt:2120};
 assert.deepEqual(resolve(),place);
 let original={...report,snowPublishedAt:iso(at)};
 d.connect({bestReport:s=>s===main?original:null});
 assert.deepEqual(resolve(),{...place,issuedAt:at});
 original={...original,snow:[{...p,cm:47}]};
 assert.deepEqual(resolve(),place);
 original={...report,snowDate:'2026-12-30',snowPublishedAt:iso(at-86400000)};
 assert.deepEqual(resolve(),place);
});
