// Département du point affiché. Aucune vigilance française par défaut.
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const normalize=(node?require('./core.js'):root.MeteoCore).normalizeSearch;
// Découpage administratif (geo.api.gouv.fr/departements), métropole.
const names='|Ain|Aisne|Allier|Alpes-de-Haute-Provence|Hautes-Alpes|Alpes-Maritimes|Ardèche|Ardennes|Ariège|Aube|Aude|Aveyron|Bouches-du-Rhône|Calvados|Cantal|Charente|Charente-Maritime|Cher|Corrèze||Côte-d’Or|Côtes-d’Armor|Creuse|Dordogne|Doubs|Drôme|Eure|Eure-et-Loir|Finistère|Gard|Haute-Garonne|Gers|Gironde|Hérault|Ille-et-Vilaine|Indre|Indre-et-Loire|Isère|Jura|Landes|Loir-et-Cher|Loire|Haute-Loire|Loire-Atlantique|Loiret|Lot|Lot-et-Garonne|Lozère|Maine-et-Loire|Manche|Marne|Haute-Marne|Mayenne|Meurthe-et-Moselle|Meuse|Morbihan|Moselle|Nièvre|Nord|Oise|Orne|Pas-de-Calais|Puy-de-Dôme|Pyrénées-Atlantiques|Hautes-Pyrénées|Pyrénées-Orientales|Bas-Rhin|Haut-Rhin|Rhône|Haute-Saône|Saône-et-Loire|Sarthe|Savoie|Haute-Savoie|Paris|Seine-Maritime|Seine-et-Marne|Yvelines|Deux-Sèvres|Somme|Tarn|Tarn-et-Garonne|Var|Vaucluse|Vendée|Vienne|Haute-Vienne|Vosges|Yonne|Territoire de Belfort|Essonne|Hauts-de-Seine|Seine-Saint-Denis|Val-de-Marne|Val-d’Oise'.split('|');
const labels=new Map([['2A','Corse-du-Sud'],['2B','Haute-Corse']]);
names.forEach((v,i)=>{if(v)labels.set(String(i).padStart(2,'0'),v);});
const lookup=new Map([...labels].map(([k,v])=>[normalize(v),k]));
const code=x=>String(x??'').trim().toUpperCase().padStart(2,'0');
const name=x=>labels.get(code(x))||'';
function url(x){
 const slug=code(x)==='90'?'terr-de-belfort':code(x)==='93'?'seine-st-denis':normalize(name(x)).replaceAll(' ','-');
 return 'https://vigilance.meteofrance.fr/fr/'+slug;
}
// Projection des points du catalogue sur les contours communaux
// d'Etalab (geo.api.gouv.fr, 31 décembre 2026). Une coordonnée
// déplacée ne doit pas hériter du code de l'ancien point.
const ski={
 '46.27565,6.72104':'74001','46.2587,6.6956':'74001',
 '46.19129,6.77444':'74191',
 '46.26667,6.84243':'74063','46.21402,6.80795':'74063',
 '46.29233,6.78121':'74058','46.27378,6.7641':'74001','46.29114,6.79976':'74058','46.31008,6.82568':'74058',
 '46.15674,6.66838':'74134','46.13449,6.72551':'74294','46.16077,6.66981':'74134','46.16879,6.64713':'74134',
 '46.21372,6.76113':'74188',
 '46.17989,6.70192':'74191',
 '46.22611,6.64139':'74238','46.19892,6.61256':'74238',
 '46.20949,6.57648':'74032',
 '46.35611,6.68968':'74033','46.33854,6.71591':'74286',
 '46.39043,6.71717':'74279','46.37178,6.74252':'74279',
 '46.24561,6.50606':'74032','46.22988,6.49489':'74174',
 '46.24457,6.47124':'74140',
 '46.16857,6.46388':'74241','46.16334,6.44285':'74241',
 '46.28924,6.50909':'74155','46.28515,6.50862':'74155',
 '46.11981,6.17057':'74016','46.11596,6.1645':'74016',
 '46.00345,6.6916':'74159','45.97665,6.70244':'74208',
 '46.02472,6.64447':'74014','46.03107,6.69744':'74014',
 '46.08145,6.68059':'74190',
 '46.0765,6.7212':'74258',
 '46.04499,6.76665':'74273','46.04332,6.77618':'74273',
 '46.14793,6.58427':'74276','46.1479,6.5635':'74183',
 '46.16156,6.5566':'74183','46.15255,6.57103':'74183',
 '45.90313,6.42211':'74080','45.89664,6.50151':'74080',
 '45.94497,6.43496':'74136','45.95967,6.47635':'74136',
 '45.87975,6.40721':'74160','45.86744,6.40959':'74160','45.85774,6.41533':'74160','45.85999,6.42546':'74160',
 '45.78185,6.10761':'74148','45.7969,6.10421':'74310',
 '45.80548,6.25026':'74275','45.8042,6.24645':'74275',
 '46.00255,6.50822':'74221','46.00991,6.50036':'74221',
 '46.0496,6.4937':'74189','46.02912,6.49916':'74189',
 '46.02807,6.57441':'74196','46.02253,6.57998':'74196',
 '45.92421,6.86308':'74056','45.93351,6.83772':'74056','45.94175,6.88531':'74056','45.97406,6.87502':'74056','45.97892,6.92828':'74056','45.94802,6.94506':'74056','46.00406,6.94732':'74056','46.03054,6.96248':'74290',
 '45.88957,6.78886':'74143','45.88074,6.7503':'74236',
 '46.03346,6.93328':'74290','46.01806,6.9178':'74290','46.01458,6.91438':'74290',
 '45.85566,6.61802':'74173','45.82958,6.69264':'74236',
 '45.89044,6.70813':'74236','45.86263,6.71605':'74236',
 '45.88848,6.61082':'74083','45.86169,6.53234':'73123',
 '45.91268,6.59532':'74089','45.91129,6.57703':'74089',
 '45.80095,6.71985':'74085','45.79972228,6.66024488':'74085',
 '45.95242,6.73982':'74208','45.96,6.75295':'74208',
 '45.8333,6.57087':'74215','45.80273,6.58302':'74215',
 '46.078887,6.621923':'74252',
 '46.2478,6.51538':'74032',
 '46.19862,6.46408':'74205',
 '46.03279,6.42678':'74049',
 '45.92467,6.87275':'74056',
 '46.29311,6.78125':'74058',
 '46.072,6.24014':'74059',
 '45.91985,6.47791':'74080',
 '45.79447,6.71622':'74085',
 '46.14502,6.69392':'74294',
 '45.97656,6.34946':'74212',
 '45.94191,6.43027':'74136',
 '46.08339,6.72697':'74258',
 '45.83604,6.64158':'74173',
 '46.26832,6.464777':'74140',
 '46.17914,6.7091':'74191',
 '46.02732,6.32344':'74253',
 '46.11948,6.17164':'74193',
 '45.79042,6.10191':'74148',
 '45.712166,6.315839':'74123',
 '45.755068,6.533152':'73132','45.783436,6.595279':'73132',
 '45.685294,6.565901':'73034','45.649578,6.529806':'73034',
 '45.792562,6.503287':'73094','45.785968,6.525796':'73094',
 '45.823664,6.543436':'73114','45.812442,6.558081':'73186',
 '45.809785,6.520326':'73186','45.781188,6.589338':'73186',
 '45.878583,6.5261':'73123','45.861744,6.532543':'73123',
 '45.633403,6.823239':'73285','45.66373,6.897021':'73176',
 '45.603307,6.783228':'73054','45.55166,6.847482':'73054',
 '45.560223,6.737404':'73150','45.497196,6.772692':'73071',
 '45.506237,6.921143':'73296','45.413584,6.874556':'73071',
 '45.641097,5.982988':'73098','45.646596,5.970701':'73098',
 '45.640723,6.063458':'73004','45.635619,6.034952':'73004',
 '45.576472,6.893527':'73232','45.572942,6.927083':'73232',
 '45.430966,6.619795':'73227','45.383432,6.610502':'73227',
 '45.383441,6.714849':'73206','45.395263,6.748378':'73206',
 '46.174494,5.848253':'01104','46.175459,5.854351':'01104',
 '46.037838,5.691466':'01187','46.028177,5.709078':'01187',
 '46.452882,6.057277':'39441','46.444819,6.067059':'39441',
 '46.304307,5.943789':'01210','46.287383,5.962299':'01135',
 '46.557113,6.068287':'39047','46.550266,6.080503':'39047',
 '45.761675,6.552889':'73132',
 '45.561037,6.545409':'73187',
 '45.641304,5.98903':'73098',
 '45.454307,6.751779':'73071',
 '46.089219,5.715358':'01187',
 '45.98306,5.628607':'01185',
 '46.614901,6.092296':'25121',
 '46.492293,6.102377':'39470'
};
const extra={'saint-nicolas-la-chapelle':'73262',flumet:'73114',chambery:'73065',albertville:'73011',
 'aix-les-bains':'73008',chaucisse:'73262','crest-voland':'73094','bourg-st-maurice':'73054',
 beaufort:'73034',hauteluce:'73132',grenoble:'38185'};
const memo=new Map(),pending=new Map();
function insee(value){
 const id=String(value??'').toUpperCase();
 return /^(?:\d\d|2[AB])\d{3}$/.test(id)&&labels.has(id.slice(0,2))?id:null;
}
function identify(entry){
 const p=entry?.place||entry?.station||entry;
 if(!p)return;
 const country=p.country_code||p.countryCode||p.country;
 if(country&&!['fr','fra','france','france metropolitaine'].includes(normalize(country)))return;
 if(p.areas){
  const pt=p.areas[entry.area??0]?.points?.[entry.level??0];
  const id=p.region<8&&pt&&ski[pt[0]+','+pt[1]];
  return id?{dep:id.slice(0,2),id}:null;
 }
 if(/^(smn-|slf-|nime-|vda-|unil-|lexplore-|metar-L[SI])/.test(p.id))return;
 const lat=p.latitude??p.lat,lon=p.longitude??p.lon;
 const valid=[lat,lon].every(Number.isFinite)&&lat>=41&&lat<=52&&lon>=-6&&lon<=10;
 const point=lat+','+lon;
 const admin=normalize(p.admin2).replace(/^departement (?:de |d )?(?:la |l |du |des )?/,'');
 const mf=/^mf-(\d\d)\d{6}$/.exec(p.id);
 let dep=p.codeDepartement!=null?code(p.codeDepartement):mf?.[1]||lookup.get(admin);
 if(dep&&!labels.has(dep))return;
 let id=insee(p.insee??p.code);
 if(!id&&valid){
  const data=node?require('./places-data.js'):root.MeteoPhotos74;
  const exact=v=>v.point[0]===lon&&v.point[1]===lat;
  id=insee(data?.items.find(exact)?.code)||extra[data?.extra.find(v=>!v.stationId&&exact(v))?.code]||ski[point];
 }
 if(id&&dep&&dep!==id.slice(0,2))return;
 if(id)return {dep:id.slice(0,2),id};
 // Aucun appel pour un GPS en cours de résolution ou un lieu non identifié.
 // CREA et Sensor.Community diffusent aussi des relevés des pays
 // voisins. Le serveur marque les capteurs hors département.
 const sensor=/^(?:ff-|owm-|wl-|metar-LF)/.test(p.id)||!p.outside&&/^(?:crea|sc)-\d+$/.test(p.id);
 if(!valid||entry.key==='location'||p.name==='Position enregistrée'||!country&&!dep&&!sensor)return {dep};
 const cached=memo.get(point);
 return cached&&(!dep||dep===cached.dep)?cached:{dep,point};
}
const department=p=>identify(p)?.dep||null;
const commune=p=>identify(p)?.id||null;
async function lookupPoint(point,fetchJSON,signal){
 const rows=await fetchJSON('https://geo.api.gouv.fr/communes?lat='+point.replace(',','&lon=')+'&fields=codeDepartement,code',signal,6000);
 if(signal?.aborted||!Array.isArray(rows)||!rows.length)return;
 const id=insee(rows[0]?.code),dep=code(rows[0]?.codeDepartement??id?.slice(0,2));
 if(!labels.has(dep)||rows.some(r=>code(r?.codeDepartement??insee(r?.code)?.slice(0,2))!==dep||
    insee(r?.code)!==id)||id&&id.slice(0,2)!==dep)return;
 const result={dep,id};
 if(memo.size>=128)memo.delete(memo.keys().next().value);
 memo.set(point,result);
 return result;
}
async function resolveKey(p,fetchJSON,signal,k){
 if(signal?.aborted)return null;
 const data=identify(p);
 if(data?.[k])return data[k];
 const point=data?.point;
 if(!point||!fetchJSON)return null;
 let job=pending.get(point);
 if(!job||job.signal?.aborted){
  job={signal,request:lookupPoint(point,fetchJSON,signal)};
  pending.set(point,job);
 }
 try{
  const result=await job.request;
  if(signal?.aborted||data.dep&&data.dep!==result?.dep)return null;
  return result?.[k]||null;
 }catch{return null;}
 finally{if(pending.get(point)===job)pending.delete(point);}
}
const resolve=(p,fetchJSON,signal)=>resolveKey(p,fetchJSON,signal,'dep');
const municipality=(p,fetchJSON,signal)=>resolveKey(p,fetchJSON,signal,'id');
const api={department,resolve,commune,municipality,name,url};
if(node)module.exports=api;
else root.MeteoVigilancePlaces=api;
})(globalThis);
