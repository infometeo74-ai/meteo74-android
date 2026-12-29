(function(root){
'use strict';
const C=typeof module==='object'&&module.exports?require('./core.js'):root.MeteoCore;
const data=typeof module==='object'&&module.exports?require('./places-data.js'):root.MeteoPhotos74;
const normalize=text=>C.normalizeSearch(text).replace(/^ste /,'sainte ').replace(/^st /,'saint ').replace(/\bd /g,'d');
const towns=data.items.concat(data.extra.filter(item=>!item.stationId));
const byName=new Map(towns.map(item=>[normalize(item.name),item]));
const stations=new Map(data.extra.filter(item=>item.stationId).map(item=>[item.stationId,item]));
// The local album covers the municipality of Mieussy, not the opposite slope.
// Use its photo only, never its position or its identity for Sommand.
stations.set('sommand',byName.get('mieussy'));
// Nordic departures sharing their village or alpine sector. A sector is never
// selected just because it happens to be the closest photo to the phone.
for(const [id,source] of Object.entries({
 'bellevaux-les-mouilles':'Bellevaux','plaine-joux-les-brasses':'les-brasses',
 'megeve-la-livraz':'Megève','morzineavoriaz':'Morzine','praz-de-lyssommand':'praz-de-lyssommand','sommand':'sommand',
 'le-semnoz':'le-semnoz','les-saisies':'les-saisies','la-feclaz':'savoie-grand-revard',
 'les-rousses':'les-rousses','champex-lac':'champex-lac'
}))stations.set('fond-'+id,stations.get(source)||byName.get(normalize(source)));
for(const [alias,name] of Object.entries({
 'Les Contamines':'Les Contamines-Montjoie','Contamines':'Les Contamines-Montjoie',
 'Chamonix Mt Blanc':'Chamonix-Mont-Blanc','Le Grand Bo':'Le Grand-Bornand',
 'Thollon':'Thollon-les-Mémises','Sixt':'Sixt-Fer-à-Cheval','Geneva':'Genève','Aosta':'Aoste',
 'Reignier':'Reignier-Ésery','Ésery':'Reignier-Ésery','Saint-Gervais':'Saint-Gervais-les-Bains',
 'Évian':'Évian-les-Bains','Chamonix':'Chamonix-Mont-Blanc','Thonon':'Thonon-les-Bains',
 'Annecy-le-Vieux':'Annecy','Seynod':'Annecy','Cran-Gevrier':'Annecy','Meythet':'Annecy',
 'Pringy':'Annecy','Faverges':'Faverges-Seythenex','Thorens-Glières':'Fillière',
 'Talloires':'Talloires-Montmin','Épagny':'Epagny Metz-Tessy','Le Petit-Bornand-les-Glières':'Glières-Val-de-Borne',
 'Marlens':'Val de Chaise','Cons-Sainte-Colombe':'Val de Chaise'
}))byName.set(normalize(alias),byName.get(normalize(name)));
function search(text,remote=[]){
 const q=normalize(text);
 if(q.length<2)return remote;
 const exact=byName.get(q);
 const hits=towns.filter(i=>i===exact||normalize(i.name).startsWith(q));
 const used=new Set();
 const local=hits.sort((a,b)=>Number(b===exact)-Number(a===exact)||a.name.localeCompare(b.name,'fr')).slice(0,8)
  .map(item=>{
    const same=remote.find(p=>match(p)===item&&normalize(p.name)===normalize(item.name));
    if(same){
     used.add(same);
     if(same.latitude===item.point[1]&&same.longitude===item.point[0])return same;
    }
    // A town has the same reference point online, offline and on the map.
    // Neighbourhoods and former municipalities retain their own coordinates.
    if(item.country_code){
     const code=item.country_code;
     return {name:item.name,longitude:item.point[0],latitude:item.point[1],
      country_code:code,country:{FR:'France',CH:'Suisse',IT:'Italie'}[code]};
    }
    return {name:item.name,longitude:item.point[0],latitude:item.point[1],
     admin2:'Haute-Savoie',admin1:'Auvergne-Rhône-Alpes',country:'France',country_code:'FR'};
  });
 return [...local,...remote.filter(p=>!used.has(p))].slice(0,15);
}
function photoURL(item,width){
 if(!width)return (item.gallery?data.gallery:item.file?data.album:data.base)+item.code+'.webp';
 const path=item.file||item.backup;
 return 'https://upload.wikimedia.org/wikipedia/commons/thumb/'+path+'/'+width+'px-'+path.split('/').pop();
}
function licenseURL(license){
 if(license==='CC0')return 'https://creativecommons.org/publicdomain/zero/1.0/';
 if(!license.startsWith('CC BY'))return '';
 return 'https://creativecommons.org/licenses/'+license.slice(3).toLowerCase().replaceAll(' ','/')+'/';
}
function match(p){
 if(!C.validPlace(p))return null;
 const item=byName.get(normalize(p.name));
 if(!item||p.country_code&&String(p.country_code).toUpperCase()!==(item.country_code||'FR'))return null;
 if(!item.bounds){
  const [lon,lat]=item.point;
  const km=Math.hypot((p.latitude-lat)*111.2,(p.longitude-lon)*111.2*Math.cos(lat*Math.PI/180));
  return km<=5?item:null;
 }
 const [w,s,e,n]=item.bounds;
 return p.longitude>=w&&p.longitude<=e&&p.latitude>=s&&p.latitude<=n?item:null;
}
function forEntry({place,station}){
 const town=match(place);
 if(town||!station)return town;
 if(stations.has(station.id))return stations.get(station.id);
 const point=station.areas?.[0]?.points?.[0];
 if(!point)return null;
 const [latitude,longitude]=point;
 return match({name:station.name,latitude,longitude});
}

// Pinned URLs are immutable. Share pending requests across the home and
// detail cards, then retain up to two full sets of favourites on this device.
const requests=new Map();
async function readPhoto(url){
 const cache=await root.caches.open('meteo74-photos-v1');
 const cached=await cache.match(url);
 if(cached)return {blob:await cached.blob(),cache,stored:true};
 const res=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',cache:'force-cache'});
 if(!res.ok)throw Error('photo');
 return {blob:await res.blob(),cache};
}
async function remember(url,result){
 if(result.stored)return;
 result.stored=true;
 await result.cache.put(url,new Response(result.blob));
 const keys=await result.cache.keys();
 for(const key of keys.slice(0,Math.max(0,keys.length-24)))await result.cache.delete(key);
}
async function loadPhoto(img,scene,item){
 const url=photoURL(item);
 let result,objectURL;
 try{
  if(root.caches){
   if(!requests.has(url))requests.set(url,readPhoto(url).finally(()=>requests.delete(url)));
   result=await requests.get(url);
   if(img.parentNode!==scene)return;
   objectURL=URL.createObjectURL(result.blob);
  }
 }catch{} // A WebView without persistent storage can use its HTTP cache.
 const release=()=>{if(objectURL)URL.revokeObjectURL(objectURL);};
 img.onload=()=>{
  img.onload=img.onerror=null;
  release();
  if(img.parentNode!==scene)return;
  if(objectURL)remember(url,result).catch(()=>{});
  img.classList.add('loaded');
  scene.classList.add('has-photo');
  scene.classList.toggle('archive',item.code==='74150');
 };
 img.onerror=()=>{
  release();
  if(objectURL&&result.stored)result.cache.delete(url).catch(()=>{});
  objectURL=null;
  if(img.parentNode!==scene)return;
  img.onerror=()=>img.remove();
  img.src=photoURL(item,960);
 };
 img.src=objectURL||url;
}
function apply(node,entry){
 const scene=node.querySelector('.weather-scene'),old=scene.querySelector('.local-view');
 const item=forEntry(entry);
 if(old&&old.dataset.code===item?.code)return;
 old?.remove();
 scene.classList.remove('has-photo','archive');
 if(!item)return;
 const img=document.createElement('img');
 img.dataset.code=item.code;
 img.className='local-view';
 img.alt='';
 img.decoding='async';
 img.referrerPolicy='no-referrer';
 if(item.position)img.style.objectPosition=item.position;
 scene.prepend(img);
 loadPhoto(img,scene,item);
}
function credit(){
 const area=document.getElementById('photo-credits');
 if(!area||area.childElementCount)return;
 const fragment=document.createDocumentFragment();
 for(const item of data.items.concat(data.extra).sort((a,b)=>a.name.localeCompare(b.name,'fr'))){
  const row=document.createElement('div'),link=document.createElement('a');
  link.href=item.url;link.textContent=item.name;
  row.append(link,' · '+item.author+' · ');
  const href=licenseURL(item.license);
  if(href){
   const terms=document.createElement('a');
   terms.href=href;terms.textContent=item.license;row.append(terms);
  }else row.append(item.license);
  fragment.append(row);
 }
 area.append(fragment);
}
if(typeof module==='object'&&module.exports)module.exports={match,forEntry,photoURL,licenseURL,search};
else{
 root.PlacePhoto={apply,search,match};
 document.getElementById('photo-sources').addEventListener('toggle',credit);
}
})(globalThis);
