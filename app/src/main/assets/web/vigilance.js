/* Météo-France. Distinct from precipitation detected by radar. */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const places=node?require('./vigilance-places.js'):root.MeteoVigilancePlaces;
const exposed=node?require('./vigilance-avalanches.js'):root.MeteoAvalanches;
const phenomena=['','Vent','Pluie-inondation','Orages','Crues','Neige-verglas','Canicule','Grand froid','Avalanches','Vagues-submersion'];
const colors=['','','Jaune','Orange','Rouge'],minute=60000;
const fmt=opt=>new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',...opt});
const day=fmt({day:'numeric',month:'short'}),hour=fmt({hour:'2-digit',minute:'2-digit'});
const when=(ms,now)=>day.format(ms)===day.format(now)?hour.format(ms):
 (ms<now?'Hier ':'Demain ')+hour.format(ms);
function period(t,now){
 if(!t.timed)return day.format(t.start)===day.format(now)?'Aujourd’hui':'Demain';
 const midnight=hour.format(t.end)==='00:00';
 const to=midnight?'minuit':day.format(t.end)===day.format(t.start)?hour.format(t.end):when(t.end,now).toLowerCase();
 if(t.start<=now&&day.format(t.start)!==day.format(now))return 'Jusqu’à '+to;
 return when(t.start,now)+' – '+to;
}
function usable(b,now){
 return [b?.checked,b?.issued,b?.from,b?.until].every(Number.isSafeInteger)&&
  b.from<=now&&b.until>now&&b.until-b.from<=49*60*minute&&b.issued<=b.checked&&
  b.checked<=now+minute&&now-b.checked<30*minute&&now-b.issued<16*60*minute&&
  b.departments&&typeof b.departments==='object';
}
// Never use a daily maximum as the current level. Join contiguous slots
// across midnight only for the same risk and the same colour.
function select(b,dep,id,now){
 if(!usable(b,now)||!places.name(dep))return null;
 const rows=b.departments[dep];
 if(!Array.isArray(rows))return null;
 const slots=[];
 for(const item of rows){
  if(!Array.isArray(item))return null;
  const [risk,level,start,end,timed]=item;
  if(![risk,level,start,end].every(Number.isSafeInteger)||!phenomena[risk]||!colors[level]||
     start<b.from||end>b.until||start>=end||typeof timed!=='boolean')return null;
  if(end<=now||risk===8&&(!id||!id.startsWith(dep)||!exposed.has(id)))continue;
  const prev=slots.find(x=>x.risk===risk&&x.level===level&&x.end===start&&x.timed&&timed);
  if(prev)prev.end=end;
  else slots.push({risk,level,start,end,timed});
 }
 return slots.sort((a,b)=>Math.max(a.start,now)-Math.max(b.start,now)||b.level-a.level||a.risk-b.risk);
}
function groups(entries,b,now){
 const byScope=new Map();
 for(const e of entries){
  const dep=places.department(e);
  if(!dep)continue;
  const list=select(b,dep,places.commune(e),now);
  if(!list?.length)continue;
  // Split a mixed home group. A mountain favourite must never attach
  // an avalanche warning to a second, unexposed town in the same department.
  const key=dep+(list.some(x=>x.risk===8)?'-a':'');
  if(!byScope.has(key))byScope.set(key,{dep,key,list,names:new Set()});
  const label=e.place?.name||e.station?.name||e.name;
  if(label)byScope.get(key).names.add(label);
 }
 const rank=g=>10*Math.max(0,...g.list.map(t=>t.start<=now?t.level:0))+Math.max(...g.list.map(t=>t.level));
 return [...byScope.values()].sort((a,b)=>rank(b)-rank(a));
}
function create({$,escape:esc,icon,fetchJSON,service,storage}){
 const key='vig-fr-1',link=dep=>'<a href="'+places.url(dep)+'">Bulletin Météo-France ↗</a>';
 let data=storage.get(key,null),pending,failed=false,retry=0,view,signature,locationJob,content,local;
 function load(force){
  const now=Date.now();
  if(pending)return pending;
  if(!force&&(now<retry||!failed&&usable(data,now)&&now-data.checked<3*minute))return;
  pending=fetchJSON(service.base+'meteo74-vigilance',null,16000,service.headers).then(b=>{
   const t=Date.now();
   if(!usable(b,t)||usable(data,t)&&b.issued<data.issued)throw Error();
   data=b;failed=false;retry=0;storage.set(key,b);
  }).catch(()=>{failed=true;retry=Date.now()+minute;}).finally(()=>{pending=null;});
  return pending;
 }
 const mark=level=>'<b class="vig-level vig-'+level+'">'+colors[level]+'</b>';
 function card({key,dep,list,names},now,home){
  const current=list.filter(x=>x.start<=now),future=list.filter(x=>x.start>now);
  const peak=Math.max(...list.map(x=>x.level));
  const lead=list[0];
  const title='Vigilance '+(current.length?colors[lead.level].toLowerCase():'à venir');
  const which=home&&names.size?[...names].map(esc).join(' · '):'';
  const ranges=current.length?current:future.filter(x=>x.start===lead.start);
  const later=peak>lead.level&&future.find(x=>x.level===peak);
  const summary=ranges.map(t=>phenomena[t.risk]+(t.level===lead.level?'':' ('+colors[t.level].toLowerCase()+')')).join(' · ');
  const detail=list.map(t=>{
   const date=period(t,now);
   const scope=t.risk===8?' · secteurs exposés':t.risk===4?' · cours d’eau surveillés':'';
   return '<div class="vig-event">'+mark(t.level)+'<span>'+phenomena[t.risk]+scope+'<small>'+date+'</small></span></div>';
  }).join('');
  return '<details class="vig-card vig-'+lead.level+'" data-zone="'+key+'">'+
   '<summary><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 4q2-3.5 4 0l8 14q1.5 3-2 3H4q-3.5 0-2-3Z"/><path d="M12 9v5m0 3v.2"/></svg>'+
   '<span class="vig-text"><strong>'+title+' · '+esc(places.name(dep)).replaceAll('-','‑')+'</strong>'+
   (which?'<small>'+which+'</small>':'')+
   '<span>'+(!current.length?colors[lead.level]+' · '+(lead.timed?when(lead.start,now):'Demain')+' · ':'')+summary+'</span>'+
   (later?'<span class="vig-next vig-'+later.level+'">'+colors[later.level]+' · '+when(later.start,now)+
    (ranges.length===1&&ranges[0].risk===later.risk?'':' · '+phenomena[later.risk])+'</span>':'')+
   (failed?'<small>Actualisation indisponible</small>':'')+
   '</span>'+icon('chevron')+'</summary><div class="vig-body">'+detail+
   '<small>Carte du '+day.format(data.issued)+' à '+hour.format(data.issued)+' · heure de Paris</small>'+link(dep)+'</div></details>';
 }
 function paint(entries){
  const box=$(view+'-vigilance'),now=Date.now(),home=view==='home';
  local=places.department(entries[0]);
  const records=groups(entries,data,now);
  const cards=records.map(g=>card(g,now,home));
  let html=cards.join('');
  if(home&&cards.length>1){
   const others=records.slice(1).flatMap(g=>g.list);
   const active=Math.max(0,...others.filter(t=>t.start<=now).map(t=>t.level));
   const peak=Math.max(...others.map(t=>t.level));
   const tag=active>1?mark(active):'';
   const next=peak>active?'<span class="vig-next vig-'+peak+'">'+colors[peak]+' à venir</span>':'';
   const n=cards.length-1;
   html=cards[0]+'<details class="vig-more" data-zone="more"><summary>'+
    (n===1?'1 autre secteur':n+' autres secteurs')+tag+next+icon('chevron')+'</summary>'+cards.slice(1).join('')+'</details>';
  }
  const missing=new Set();
  for(const entry of entries){
   const dep=places.department(entry);
   if(dep&&(failed||usable(data,now))&&(!select(data,dep,places.commune(entry),now)||
     failed&&!records.some(g=>g.dep===dep)))missing.add(dep);
  }
  for(const d of missing)html+='<div class="vig-missing">Vigilance indisponible · '+esc(places.name(d))+' '+link(d)+'</div>';
  if(content===html)return;
  const opened=new Set([...box.querySelectorAll('details[open]')].map(e=>e.dataset.zone));
  box.innerHTML=content=html;box.hidden=!html;
  for(const el of box.querySelectorAll('details'))if(opened.has(el.dataset.zone))el.open=true;
 }
 function stop(){
  locationJob?.abort();locationJob=null;
  if(view){const el=$(view+'-vigilance');el.hidden=true;el.replaceChildren();}
  view=signature=content=local=null;
 }
 function show(target,input,force=false){
  const entries=input.filter(Boolean);
  const sig=JSON.stringify(entries.map(e=>{
   const p=e.place||e.station||e;
   return [e.key,p.id,p.name,p.latitude??p.lat,p.longitude??p.lon,p.country_code,p.code,p.codeDepartement,p.admin2,e.area,e.level];
  }));
  if(view!==target||sig!==signature){stop();view=target;signature=sig;}
  const token=locationJob??=new AbortController(),signal=token.signal;
  const draw=()=>{if(!signal.aborted)paint(entries);};
  draw();
  const request=()=>{
   if(!signal.aborted&&entries.some(e=>places.department(e)))load(force)?.then(draw);
  };
  request();
  const unknown=entries.filter(e=>!places.commune(e));
  if(!unknown.length)return;
  const hadDepartment=entries.some(e=>places.department(e));
  // Limit concurrent lookups. A slow reverse geocoder cannot block
  // other places, the radar or any weather request.
  let index=0;
  async function resolve(){
   while(!signal.aborted&&index<unknown.length){
    const e=unknown[index++];
    await places.municipality(e,fetchJSON,signal);
    if(signal.aborted)return;
    if(places.department(e)){draw();if(!hadDepartment)request();}
   }
  }
  for(let i=0;i<Math.min(3,unknown.length);i++)resolve().catch(()=>{});
 }
 return {show,stop,official:()=>local?places.url(local):'https://vigilance.meteofrance.fr/fr'};
}
const api={create,usable,select,groups,period};
if(node)module.exports=api;else root.MeteoVigilance=api;
})(globalThis);
