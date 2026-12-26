(function(root){
'use strict';
const C=typeof module==='object'&&module.exports?require('./core.js'):root.MeteoCore;
const data=typeof module==='object'&&module.exports?require('./places-data.js'):root.MeteoPhotos74;
const byName=new Map(data.items.map(item=>[C.normalizeSearch(item.name),item]));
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
 if(old&&old.dataset.code===item?.code)return;
 old?.remove();
 if(!item)return;
 const img=document.createElement('img');
 img.dataset.code=item.code;
 img.className='local-view';
 img.alt='';
 img.decoding='async';
 img.referrerPolicy='no-referrer';
 img.onload=()=>img.classList.add('loaded');
 img.onerror=()=>img.remove();
 img.src=data.base+item.code+'.webp';
 scene.prepend(img);
}
function credit(){
 const area=document.getElementById('photo-credits');
 if(!area||area.childElementCount)return;
 for(const item of data.items){
  const row=document.createElement('div'),link=document.createElement('a');
  link.href=item.url;link.textContent=item.name;
  row.append(link,' · '+item.author+' · '+item.license);
  area.append(row);
 }
}
if(typeof module==='object'&&module.exports)module.exports={match};
else{
 root.PlacePhoto={apply};
 document.getElementById('photo-sources').addEventListener('toggle',credit);
}
})(globalThis);
