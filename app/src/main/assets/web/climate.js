(function(root){
'use strict';
const fields=['temperature_2m_min','temperature_2m_mean','temperature_2m_max','precipitation_sum'];
const months=['Janv.','Févr.','Mars','Avr.','Mai','Juin','Juil.','Août','Sept.','Oct.','Nov.','Déc.'];
function url(place){
 const q=new URLSearchParams({latitude:place.latitude,longitude:place.longitude,start_date:'1991-01-01',end_date:'2020-12-31',daily:fields.join(','),timezone:'auto',models:'era5_seamless'});
 return 'https://archive-api.open-meteo.com/v1/archive?'+q;
}
// Average monthly totals, giving leap and non-leap years equal weight.
function normals(data){
 const d=data?.daily;
 if(!Array.isArray(d?.time)||d.time.length!==10958||fields.some((k,i)=>data.daily_units?.[k]!== (i===3?'mm':'°C')))throw Error('Série incomplète');
 const rows=months.map(()=>[0,0,0,0]);
 let index=0;
 for(let year=1991;year<=2020;year++)for(let m=0;m<12;m++){
  const days=new Date(Date.UTC(year,m+1,0)).getUTCDate();
  const prefix=year+'-'+String(m+1).padStart(2,'0')+'-';
  for(let day=1;day<=days;day++,index++){
   if(d.time[index]!==prefix+String(day).padStart(2,'0'))throw Error('Date incorrecte');
   fields.forEach((key,i)=>{
    const value=d[key]?.[index];
    if(!Number.isFinite(value)||(i===3&&value<0))throw Error('Valeur absente');
    rows[m][i]+=value/(30*(i===3?1:days));
   });
  }
 }
 return rows.map(row=>row.map(v=>Math.round(v*10)/10));
}
const fmt=v=>v.toLocaleString('fr-FR',{maximumFractionDigits:1});
function markup(rows){
 const temps=rows.map(r=>r[1]),rain=rows.map(r=>r[3]);
 const lo=Math.floor(Math.min(0,...temps)/5)*5,hi=Math.max(5,Math.ceil(Math.max(...temps)/5)*5);
 const cap=Math.max(20,Math.ceil(Math.max(...rain)/20)*20);
 const tx=i=>42+i*23,ty=v=>177-150*(v-lo)/(hi-lo);
 let grid='',bars='',line='',table='';
 for(let i=0;i<=4;i++){
  const y=177-i*37.5;
  grid+='<path d="M30 '+y+'H307" stroke="var(--line)"/><text x="26" y="'+(y+4)+'" text-anchor="end" fill="var(--cl-temp)">'+fmt(lo+(hi-lo)*i/4)+'</text><text x="311" y="'+(y+4)+'" fill="var(--blue)">'+cap*i/4+'</text>';
 }
 rows.forEach((r,i)=>{
  const x=tx(i),h=150*r[3]/cap;
  bars+='<rect x="'+(x-7)+'" width="14" y="'+(177-h)+'" height="'+h+'" rx="3" fill="var(--blue)" opacity=".55"/><text x="'+x+'" y="196" text-anchor="middle" fill="var(--ink)">'+months[i][0]+'</text>';
  line+=(i?'L':'M')+x+' '+ty(r[1]);
  table+='<tr><th scope="row">'+months[i]+'</th>'+r.map(v=>'<td>'+fmt(v)+'</td>').join('')+'</tr>';
 });
 return '<div class="cl-legend"><b>Temp. moyenne · °C</b><b>Précip. · mm</b></div>'+
  '<svg viewBox="0 0 345 204" role="img" aria-label="Températures moyennes et cumuls mensuels moyens de janvier à décembre. Valeurs dans le tableau.">'+grid+bars+
  '<path d="'+line+'" stroke="var(--surface)" stroke-width="6" fill="none"/><path d="'+line+'" stroke="var(--cl-temp)" stroke-width="3" stroke-linejoin="round" fill="none"/></svg>'+
  '<table aria-label="Moyennes mensuelles 1991 à 2020, températures en degrés Celsius et précipitations en millimètres"><thead><tr><th>Mois</th><th>Min °</th><th>Moy °</th><th>Max °</th><th>mm</th></tr></thead><tbody>'+table+'</tbody></table>'+
  '<small>Estimations · ERA5 / ERA5-Land, Copernicus · <a href="https://open-meteo.com/en/docs/historical-weather-api">Open-Meteo</a></small>';
}
let task;
function stop(){task?.controller.abort();task?.observer?.disconnect();task=null;}
function show(place,fetchJSON,storage){
 const key=[place.latitude,place.longitude].join(',');
 if(task?.key===key)return;
 stop();
 const box=document.getElementById('climate-data');
 const job=task={key,controller:new AbortController()};
 const cache=storage.get('monthly-v1',[]);
 const hit=Array.isArray(cache)&&cache.find(c=>c?.key===key);
 if(hit?.rows?.length===12&&hit.rows.every(r=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite))){
  box.innerHTML=markup(hit.rows);return;
 }
 box.textContent='Chargement du climat…';
 async function load(){
  job.observer?.disconnect();
  if(job!==task)return;
  try{
   const data=await fetchJSON(url(place),job.controller.signal,35000);
   if(job!==task)return;
   const rows=normals(data);
   box.innerHTML=markup(rows);
   storage.set('monthly-v1',[{key,rows},...(Array.isArray(cache)?cache:[])].slice(0,12));
  }catch{
   if(job!==task)return;
   box.innerHTML='<button class="text-button">Climat indisponible · Réessayer</button>';
   box.firstElementChild.onclick=()=>{stop();show(place,fetchJSON,storage);};
  }
 }
 if(!root.IntersectionObserver){load();return;}
 job.observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))load();},{rootMargin:'500px'});
 job.observer.observe(box);
}
const api={normals,url,markup,show,stop};
if(typeof module==='object'&&module.exports)module.exports=api;else root.MeteoClimate=api;
})(globalThis);
