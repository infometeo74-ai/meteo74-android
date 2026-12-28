const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=name=>fs.readFileSync(require.resolve('../app/src/main/assets/web/'+name+'.js'),'utf8');
const now=10000;
const town={key:'location',place:{latitude:46.14,longitude:6.27,phase:'rain'}};
const ski={key:'ski',place:{latitude:45.92,longitude:6.42,phase:'snow'}};
const signal={time:now-120,lead:840,covered:true};

function setup(){
 const workers=[],tiles=new Map(),classified=[],timers=new Map();
 const state={now,workers,tiles,classified};
 const ctx={navigator:{onLine:true},Date:class extends Date {static now(){return state.now*1000;}},
  setTimeout(f,ms){timers.set(f,ms);return f;},clearTimeout(f){timers.delete(f);},
  Worker:class {
   constructor(){workers.push(this);this.posts=[];}
   postMessage(data){this.posts.push(data);}
   reply(data){this.onmessage({data});}
   terminate(){this.stopped=true;}
  }};
 vm.runInNewContext(source('near-rain'),ctx);
 state.alert=ctx.NearRain.create({
  show(info,status){state.main={info,status};},
  showPlace(key,info,status,place){tiles.set(key,{info,status,place});},
  classify(p,time,eta){classified.push({p,time,eta});return p.phase;}
 });
 state.tick=seconds=>{
  const [fn]=timers.keys();
  assert.ok(fn);
  timers.delete(fn);state.now+=seconds;fn();
 };
 state.timers=timers;
 return state;
}

test('Un seul lot par coordonnées, phase par lieu, aucune alerte copiée de la tuile principale',()=>{
 const s=setup();
 const other={key:'altitude',place:{...town.place,phase:'snow'}};
 const dry={key:'dry',place:{latitude:46,longitude:6.15}};
 const items=[town,ski,other,dry,{key:'missing'}];
 s.alert.updateMany(items);
 assert.equal(s.workers.length,1);
 const w=s.workers[0];
 assert.equal(w.posts.length,1);
 assert.equal(w.posts[0].length,3);
 assert.deepEqual(Object.keys(w.posts[0][0]).sort(),['latitude','longitude']);
 w.reply([signal,{...signal,lead:0},{...signal,lead:null}]);
 assert.equal(s.main.info.short,'Pluie dans 12 min');
 assert.equal(s.main.info,s.tiles.get('location').info);
 assert.equal(s.tiles.get('ski').info.short,'Neige à proximité');
 assert.equal(s.tiles.get('altitude').info.short,'Neige dans 12 min');
 assert.equal(s.tiles.get('dry').info,null);
 assert.equal(s.tiles.get('dry').status.available,true);
 assert.equal(s.tiles.get('missing').info,null);
 assert.equal(s.tiles.get('missing').status,null);
 assert.equal(s.classified.length,3);
 assert.equal(s.classified[0].eta,signal.time+signal.lead);
 s.alert.updateMany([ski,town]);
 assert.equal(s.main.info.short,'Neige à proximité');
 assert.equal(s.tiles.get('altitude').info,null);
 assert.equal(w.posts.length,1);
 s.classified.length=0;
 s.alert.repaint('location');
 assert.deepEqual(s.classified.map(c=>c.p),[town.place]);
 s.tick(60);
 assert.equal(s.tiles.get('location').info.short,'Pluie dans 11 min');
 s.tick(541);
 assert.equal(s.tiles.get('location').info,null);
 assert.equal(s.main.status,null);
 assert.equal(s.timers.size,0);
});

test('Changement GPS en cours de chargement, suppression, arrêt et retour à une fiche',()=>{
 const s=setup();
 s.alert.updateMany([town,ski]);
 const w=s.workers[0];
 const firstReply=w.onmessage;
 const moved={key:'location',place:{latitude:46.27,longitude:6.42,phase:'mix'}};
 s.alert.updateMany([moved]);
 w.reply([signal,signal]);
 assert.equal(s.tiles.get('location').info,null);
 assert.equal(s.tiles.get('ski').info,null);
 assert.equal(w.posts.length,2);
 assert.equal(w.posts[1][0].latitude,moved.place.latitude);
 firstReply({data:[signal,signal]});
 assert.equal(s.tiles.get('location').info,null);
 assert.equal(w.posts.length,2);
 w.reply([signal]);
 assert.equal(s.main.info.short,'Pluie et neige dans 12 min');
 s.alert.update(ski.place);
 assert.equal(s.tiles.get('location').info,null);
 assert.equal(s.main.info,null);
 assert.equal(w.posts[2].latitude,ski.place.latitude);
 w.reply(signal);
 assert.equal(s.main.info.short,'Neige dans 12 min');
 s.alert.updateMany([town,ski],true);
 assert.equal(s.main.info,null);
 s.alert.stop();
 assert.equal(w.stopped,true);
 assert.equal(s.timers.size,0);
 s.alert.updateMany([town]);
 w.reply([signal,signal]);
 assert.equal(s.main.info,null);
 const next=s.workers[1];
 next.reply([signal]);
 assert.equal(s.tiles.get('location').info.minutes,12);
 s.alert.updateMany([town],true);
 next.reply(null);
 assert.equal(s.tiles.get('location').info,null);
 assert.equal(s.main.status,null);
});

test('Une position hors couverture ne reçoit jamais les échos du premier favori valide',()=>{
 const s=setup();
 const outside={key:'main',place:{latitude:41,longitude:8}};
 s.alert.updateMany([outside,town]);
 const w=s.workers[0];
 assert.equal(w.posts[0].length,1);
 w.reply([signal]);
 assert.equal(s.main.info,null);
 assert.equal(s.main.status,null);
 assert.equal(s.tiles.get('location').info.short,'Pluie dans 12 min');
 s.alert.updateMany([]);
 assert.equal(s.tiles.get('location').info,null);
 assert.equal(w.stopped,true);
});

test('Échéance radar sans phase certaine, moins de 1 min, risque de pluie verglaçante et radar périmé',()=>{
 const {outlook}=require('../app/src/main/assets/web/near-rain');
 assert.equal(outlook(signal,now,()=>null).short,'Précipitations dans 12 min');
 assert.equal(outlook({...signal,lead:0},now,()=>null).short,'Précipitations à proximité');
 assert.equal(outlook({...signal,lead:130},now,()=>'rain').short,'Pluie dans moins de 1 min');
 assert.equal(outlook(signal,now,()=>'ice').short,'Risque de pluie verglaçante dans 12 min');
 assert.equal(outlook({...signal,time:now-721},now,()=>'rain'),null);
});

test('Le worker décode deux balayages et calcule une seule trajectoire par maille et par paire',async()=>{
 let time=now,catalogues=0,downloads=0,tracks=0,reply,withPrevious=true;
 const ctx={importScripts(){},hdf5:{},proj4:{},Date:{now:()=>time*1000},self:{},
  postMessage(data){reply=data;},
  async fetch(){downloads++;return {ok:true,arrayBuffer:async()=>new ArrayBuffer(16)};},
  NearRain:{track(old,b,width,i){tracks++;return old?i:null;}},
  SwissRadar:{
   async loadFrames(){catalogues++;return withPrevious?[{time:time-300},{time}]:[{time}];},
   decode(){return {key:'grid',width:200,height:200,dx:1000,dy:1000,values:new Float32Array(40000)};},
   cell(b,x){return x<5?-1:20000+Math.floor(x*10);}
  }};
 vm.runInNewContext(source('near-worker'),ctx);
 const points=[town.place,{...town.place,longitude:6.28},ski.place,{latitude:46,longitude:4.8}];
 const submit=data=>ctx.self.onmessage({data});
 await submit(points);
 assert.equal(catalogues,1);
 assert.equal(downloads,2);
 assert.equal(tracks,2);
 assert.equal(reply[0].lead,reply[1].lead);
 assert.notEqual(reply[0].lead,reply[2].lead);
 assert.equal(reply[3],null);
 await submit(town.place);
 assert.equal(reply.lead,20062);
 assert.equal(downloads,2);
 assert.equal(tracks,2);
 time+=300;withPrevious=false;
 await submit(points);
 assert.equal(downloads,3);
 assert.equal(reply[0].covered,false);
 assert.equal(reply[0].lead,null);
 withPrevious=true;
 await submit(points);
 assert.equal(downloads,3);
 assert.equal(reply[0].covered,true);
 assert.equal(reply[0].lead,20062);
});
