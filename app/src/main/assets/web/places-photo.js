(function(root){
'use strict';
const C=typeof module==='object'&&module.exports?require('./core.js'):root.MeteoCore;
const data=typeof module==='object'&&module.exports?require('./places-data.js'):root.MeteoPhotos74;
const byName=new Map(data.items.map(item=>[C.normalizeSearch(item.name),item]));
for(const [alias,name] of Object.entries({
 'Reignier':'Reignier-Ésery','Ésery':'Reignier-Ésery','Saint-Gervais':'Saint-Gervais-les-Bains',
 'Évian':'Évian-les-Bains','Chamonix':'Chamonix-Mont-Blanc','Thonon':'Thonon-les-Bains',
 'Annecy-le-Vieux':'Annecy','Seynod':'Annecy','Cran-Gevrier':'Annecy','Meythet':'Annecy',
 'Pringy':'Annecy','Faverges':'Faverges-Seythenex','Thorens-Glières':'Fillière',
 'Talloires':'Talloires-Montmin','Épagny':'Epagny Metz-Tessy','Le Petit-Bornand-les-Glières':'Glières-Val-de-Borne',
 'Marlens':'Val de Chaise','Cons-Sainte-Colombe':'Val de Chaise'
}))byName.set(C.normalizeSearch(alias),byName.get(C.normalizeSearch(name)));
function search(text,remote=[]){
 const q=C.normalizeSearch(text);
 if(q.length<2)return remote;
 const exact=byName.get(q);
 const hits=data.items.filter(i=>i===exact||C.normalizeSearch(i.name).startsWith(q));
 const used=new Set();
 const local=hits.sort((a,b)=>Number(b===exact)-Number(a===exact)||a.name.localeCompare(b.name,'fr')).slice(0,8)
  .map(item=>{
    const same=remote.find(p=>match(p)===item&&C.normalizeSearch(p.name)===C.normalizeSearch(item.name));
    if(same){
     used.add(same);
     if(same.latitude===item.point[1]&&same.longitude===item.point[0])return same;
    }
    // A town has the same reference point online, offline and on the map.
    // Neighbourhoods and former municipalities retain their own coordinates.
    return {name:item.name,longitude:item.point[0],latitude:item.point[1],
     admin2:'Haute-Savoie',admin1:'Auvergne-Rhône-Alpes',country:'France',country_code:'FR'};
  });
 return [...local,...remote.filter(p=>!used.has(p))].slice(0,15);
}
function photoURL(item,width){
 if(!item.file)return data.base+item.code+'.webp';
 if(!width)return data.album+item.code+'.webp';
 const filename=item.file.split('/').pop();
 return 'https://upload.wikimedia.org/wikipedia/commons/thumb/'+item.file+'/'+width+'px-'+filename;
}
function licenseURL(license){
 if(license==='CC0')return 'https://creativecommons.org/publicdomain/zero/1.0/';
 if(!license.startsWith('CC BY'))return '';
 return 'https://creativecommons.org/licenses/'+license.slice(3).toLowerCase().replace(' ','/')+'/';
}
function match(p){
 if(!C.validPlace(p)||p.country_code&&p.country_code!=='FR')return null;
 const item=byName.get(C.normalizeSearch(p.name));
 if(!item)return null;
 const [w,s,e,n]=item.bounds;
 return p.longitude>=w&&p.longitude<=e&&p.latitude>=s&&p.latitude<=n?item:null;
}
function apply(node,entry){
 const scene=node.querySelector('.weather-scene'),old=scene.querySelector('.local-view');
 const item=node.classList.contains('compact')?null:match(entry.place);
 scene.classList.remove('archive');
 if(old?.classList.contains('loaded')&&item?.code==='74150'&&old.dataset.code===item.code)scene.classList.add('archive');
 if(old&&old.dataset.code===item?.code)return;
 old?.remove();
 if(!item)return;
 const img=document.createElement('img');
 img.dataset.code=item.code;
 img.className='local-view';
 img.alt='';
 img.decoding='async';
 img.referrerPolicy='no-referrer';
 img.onload=()=>{
  if(img.parentNode!==scene)return;
  img.classList.add('loaded');
  if(item.code==='74150')scene.classList.add('archive');
 };
 img.loading='lazy';
 let retried=false;
 img.onerror=()=>{
  if(!retried&&item.file&&img.parentNode===scene){
   retried=true;img.src=photoURL(item,960);
  }else img.remove();
 };
 img.src=photoURL(item);
 scene.prepend(img);
}
function credit(){
 const area=document.getElementById('photo-credits');
 if(!area||area.childElementCount)return;
 const fragment=document.createDocumentFragment();
 for(const item of data.items.slice().sort((a,b)=>a.name.localeCompare(b.name,'fr'))){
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
if(typeof module==='object'&&module.exports)module.exports={match,photoURL,licenseURL,search};
else{
 root.PlacePhoto={apply,search,match};
 document.getElementById('photo-sources').addEventListener('toggle',credit);
}
})(globalThis);
