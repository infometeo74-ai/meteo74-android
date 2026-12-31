// Météo-France – CDP_CARTE_EXTERNE, Licence Ouverte 2.0.
// All intervals are half-open UTC timestamps. Only the mobile display uses Paris time.
const root='https://meteofrance.s3.sbg.io.cloud.ovh.net/';
const hour=3600000;
const stamp=t=>typeof t==='string'&&/(?:Z|[+-]\d\d:\d\d)$/.test(t)?Date.parse(t):NaN;
const color=n=>Number.isInteger(n)&&n>=1&&n<=4;
const code=/^(?:0[1-9]|1\d|2[AB1-9]|[3-8]\d|9[0-5])$/;

function intervals(domain,from,until){
 const seen=new Set(),events=[];
 if(!Array.isArray(domain.phenomenon_items)||!domain.phenomenon_items.length)return null;
 let max=1;
 for(const p of domain.phenomenon_items){
  const id=Number(p?.phenomenon_id),level=p?.phenomenon_max_color_id;
  if(!Number.isInteger(id)||id<1||id>9||seen.has(id)||!color(level))return null;
  seen.add(id);max=Math.max(level,max);
  const items=p.timelaps_items;
  // Vigicrues may supply only a level for the whole edition, without a clock.
  if(id===4&&Array.isArray(items)&&!items.length){
   if(level>1)events.push([id,level,from,until,false]);
   continue;
  }
  if(!Array.isArray(items))return null;
  let next=from,peak=1;
  for(const slot of items){
   const start=stamp(slot?.begin_time),end=stamp(slot?.end_time),c=slot?.color_id;
   if(start!==next||!(end>start&&end<=until)||!color(c))return null;
   next=end;peak=Math.max(c,peak);
   if(c>1)events.push([id,c,start,end,true]);
  }
  if(peak!==level||next!==until)return null;
 }
 return max===domain.max_color_id?events:null;
}

export function bulletin(input){
 const p=input?.product,issued=stamp(p?.update_time);
 if(p?.domain_id!=='FRA'||p.type_cdp!=='cdp_carte_externe'||!Number.isFinite(issued)||
    !Array.isArray(p.periods)||![1,2].includes(p.periods.length))return null;
 let from,until,departments;
 for(const [i,period] of p.periods.entries()){
  const start=stamp(period?.begin_validity_time),end=stamp(period?.end_validity_time);
  if(period?.echeance!==(i?'J1':'J')||!(end>start&&end-start<=25*hour)||
    (i?until!==start:Math.abs(start-issued)>hour)||!Array.isArray(period.timelaps?.domain_ids))return null;
  if(!i)from=start;
  until=end;
  const rows={},seen=new Set();
  for(const d of period.timelaps.domain_ids){
   const key=d?.domain_id;
   // FRA and xx10 describe the whole country and coastlines respectively.
   if(typeof key!=='string'||!code.test(key))continue;
   if(seen.has(key))return null;
   seen.add(key);
   const list=intervals(d,start,end);
   if(list&&(!i||departments[key]))rows[key]=i?departments[key].concat(list):list;
  }
  if(!Object.keys(rows).length)return null;
  departments=rows;
 }
 return {issued,from,until,departments};
}

const prefix=now=>'data/vigilance/metropole/'+new Date(now).toISOString().slice(0,10).replaceAll('-','/')+'/';
export function keys(xml,day){
 if(!xml.includes('<IsTruncated>false</IsTruncated>'))throw Error('Inventaire incomplet');
 const folder=prefix(day);
 return [...xml.matchAll(/<Key>(data\/vigilance\/metropole\/\d{4}\/\d{2}\/\d{2}\/\d{6}\/CDP_CARTE_EXTERNE\.json)<\/Key>/g)]
  .map(m=>m[1]).filter(k=>k.startsWith(folder)).sort().reverse();
}

export function valid(b,now){
 return !!b&&b.issued<=now&&now-b.issued<16*hour&&b.from<=now&&now<b.until;
}

// Reuse the same edition for every user. No position or account is needed.
export function service(read,clock=Date.now){
 let saved,pending;
 async function latest(now){
  for(const day of [now,now-24*hour]){
   const xml=await read(root+'?list-type=2&prefix='+prefix(day));
   for(const key of keys(xml,day).slice(0,3)){
    const b=saved?.key===key?saved.data:bulletin(JSON.parse(await read(root+key)));
    if(!b)throw Error('Carte illisible');
    // A special edition can be issued several minutes before it takes effect.
    if(b.from>now||b.issued>now)continue;
    if(!valid(b,now)||saved&&b.issued<saved.data.issued)throw Error('Carte périmée');
    saved={key,data:b,checked:now};
    return {...b,checked:now};
   }
  }
  throw Error('Aucune carte en vigueur');
 }
 return ()=>{
  const now=clock();
  if(saved&&valid(saved.data,now)&&now>=saved.checked&&now-saved.checked<120000)
   return Promise.resolve({...saved.data,checked:saved.checked});
  return pending??=latest(now).finally(()=>{pending=null;});
 };
}
