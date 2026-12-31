const test=require('node:test');
const assert=require('node:assert/strict');
const V=require('../app/src/main/assets/web/vigilance.js');
const exposed=require('../app/src/main/assets/web/vigilance-avalanches.js');
const src=import('../supabase/functions/meteo74-vigilance/forecast.mjs');
const minute=60000,hour=60*minute,start=Date.parse('2026-12-31T15:00Z'),now=start+hour;
const midnight=start+8*hour,noon=midnight+12*hour,until=midnight+24*hour;
const iso=t=>new Date(t).toISOString();
const town=(name,code)=>({place:{name,code,country_code:'FR'}});
const reignier=town('Reignier-Ésery','74220'),chamonix=town('Chamonix','74056');
const slot=(a,b,c)=>({begin_time:iso(a),end_time:iso(b),color_id:c});
function hazard(id,from,to,change){
 const items=id===4?[]:change?[slot(from,change,2),slot(change,to,3)]:[slot(from,to,2)];
 return {phenomenon_id:String(id),phenomenon_max_color_id:change?3:2,timelaps_items:items};
}
function day(a,b,next=false){
 const hazards=[hazard(5,a,b,next&&noon),hazard(8,a,b,next&&noon+8*hour)];
 const rows=[{domain_id:'74',max_color_id:next?3:2,phenomenon_items:hazards},
  {domain_id:'01',max_color_id:2,phenomenon_items:[hazard(4,a,b)]},
  ...['FRA','7410'].map(domain_id=>({domain_id,max_color_id:2,phenomenon_items:[hazard(9,a,b)]}))];
 return {echeance:next?'J1':'J',begin_validity_time:iso(a),end_validity_time:iso(b),timelaps:{domain_ids:rows}};
}
const fixture=()=>({product:{domain_id:'FRA',type_cdp:'cdp_carte_externe',update_time:iso(start+5*minute),
 periods:[day(start,midnight),day(midnight,until,true)]}});
async function snapshot(){return {...(await src).bulletin(fixture()),checked:now};}

test('À Reignier, Annecy ou Annemasse, une avalanche ne déclenche ni carte ni hausse du niveau',async()=>{
 const b=await snapshot();
 for(const id of ['74220','74010','74012']){
  assert.equal(exposed.has(id),false);
  assert.deepEqual(V.select(b,'74',id,now).map(t=>[t.risk,t.level]),[[5,2],[5,3]]);
 }
 b.departments['74']=[[8,4,start,midnight,true],[5,2,start,midnight,true]];
 assert.deepEqual(V.select(b,'74','74220',now).map(t=>t.level),[2]);
 assert.deepEqual(V.select(b,'74','74056',now).map(t=>t.level),[4,2]);
 b.departments['74'].pop();
 assert.deepEqual(V.groups([reignier],b,now),[]);
 assert.deepEqual(V.select(b,'74',null,now),[]);
 assert.deepEqual(V.select(b,'74','73227',now),[]);
 assert.equal(V.groups([chamonix],b,now).length,1);
});

test('Les favoris du même département ne se transmettent pas les avalanches',async()=>{
 const b=await snapshot();
 const g=V.groups([reignier,chamonix,reignier,town('Annecy','74010'),{place:{country_code:'CH',code:'74056'}}],b,now);
 assert.equal(g.length,2);
 assert.deepEqual([...g.find(x=>!x.list.some(t=>t.risk===8)).names],['Reignier-Ésery','Annecy']);
 assert.deepEqual([...g.find(x=>x.list.some(t=>t.risk===8)).names],['Chamonix']);
 assert.equal(V.groups([{place:{country_code:'IT',code:'74056'}}],b,now).length,0);
 assert.equal([...exposed].filter(k=>k.startsWith('74')).length,85);
 assert.equal([...exposed].filter(k=>k.startsWith('73')).length,52);
});

test('Heure de Paris et changement d’année, jaune en cours et orange à venir, jamais additionnés',async()=>{
 const b=await snapshot();
 const [snow,next]=V.select(b,'74','74220',now);
 assert.deepEqual([snow.start,snow.end,snow.level],[start,noon,2]);
 assert.equal(next.start,noon);
 assert.equal(V.period(snow,now),'16:00 – demain 12:00');
 assert.equal(V.period(next,now),'Demain 12:00 – minuit');
 assert.equal(V.period(snow,midnight),'Jusqu’à 12:00');
 const fresh={...b,checked:noon,issued:noon-1000};
 assert.deepEqual(V.select(fresh,'74','74220',noon).map(t=>t.level),[3]);
 assert.equal(V.select({...fresh,checked:until,issued:until},'74','74220',until),null);
 assert.equal(V.usable({...b,checked:now-31*minute},now),false);
});

test('Crues sans horaires, secteurs maritimes et chronologie corrompue',async()=>{
 const b=await snapshot();
 assert.deepEqual(Object.keys(b.departments).sort(),['01','74']);
 assert.equal(V.period(V.select(b,'01','01001',now)[0],now),'Aujourd’hui');
 const raw=fixture();
 raw.product.periods[0].timelaps.domain_ids[0].phenomenon_items[0].timelaps_items[0].color_id=4;
 const incomplete=(await src).bulletin(raw);
 assert.equal(incomplete.departments['74'],undefined);
 assert.ok(incomplete.departments['01']);
 assert.equal((await src).bulletin({product:{}}),null);
 assert.equal(V.select({...b,departments:{'74':[[8,7,start,midnight,true]]}},'74','74056',now),null);
});

test('Un chargement national partagé, bascule à minuit UTC et réemploi du JSON si la carte reste identique',async()=>{
 const {service}=await src;
 let time=midnight+hour,calls=0,json=0;
 const index=key=>'<IsTruncated>false</IsTruncated><Key>data/vigilance/metropole/2026/12/31/'+key+'/CDP_CARTE_EXTERNE.json</Key>';
 const load=service(async url=>{
  calls++;
  if(url.includes('?'))return url.includes('2027/01/01')?'<IsTruncated>false</IsTruncated>':index('050026')+index('150515');
  assert.match(url,/150515/);json++;return JSON.stringify(fixture());
 },()=>time);
 const [a,b]=await Promise.all([load(),load()]);
 assert.deepEqual(a,b);assert.equal(calls,3);
 await load();assert.equal(calls,3);
 time+=3*minute;await load();assert.equal(calls,5);assert.equal(json,1);
 time+=16*hour;await assert.rejects(load());
});

test('Une édition future ne remplace la précédente qu’à sa prise d’effet',async()=>{
 const {service}=await src;
 let time=now;
 const next=fixture();next.product.update_time=iso(now);
 next.product.periods[0]=day(now+10*minute,midnight);
 const load=service(async url=>url.includes('?')?'<IsTruncated>false</IsTruncated>'+['150515','160010'].map(k=>
  '<Key>data/vigilance/metropole/2026/12/31/'+k+'/CDP_CARTE_EXTERNE.json</Key>').join(''):
  JSON.stringify(url.includes('160010')?next:fixture()),()=>time);
 assert.equal((await load()).issued,start+5*minute);
 time+=11*minute;
 assert.equal((await load()).issued,now);
});

test('Une réponse tardive de la fiche précédente ne revient jamais sur une commune suisse',async()=>{
 const bulletin=await snapshot();
 const shift=Date.now()-now;
 for(const k of ['issued','checked','from','until'])bulletin[k]+=shift;
 for(const rows of Object.values(bulletin.departments))for(const r of rows){r[2]+=shift;r[3]+=shift;}
 const el={hidden:true,innerHTML:'',querySelectorAll:()=>[],replaceChildren(){this.innerHTML='';}};
 let send,calls=0;
 const v=V.create({$:()=>el,escape:String,icon:()=>'',service:{base:'service/'},storage:{get:()=>null,set(){}},
  fetchJSON:async url=>{calls++;assert.equal(url,'service/meteo74-vigilance');return new Promise(r=>send=r);}});
 v.show('detail',[chamonix]);v.show('detail',[{place:{country_code:'CH',name:'Genève'}}]);
 send(bulletin);await new Promise(r=>setImmediate(r));
 assert.equal(el.hidden,true);assert.equal(el.innerHTML,'');
 v.show('detail',[reignier]);assert.equal(el.hidden,false);assert.doesNotMatch(el.innerHTML,/Avalanches/);
 v.show('detail',[chamonix]);assert.match(el.innerHTML,/Avalanches/);
 assert.equal(calls,1);
});
