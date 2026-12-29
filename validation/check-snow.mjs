// Node >= 18, depuis la racine du dépôt
// node validation/check-snow.mjs --from 2026-11-30 --to 2026-12-27
// Ajouter --file Q_74.csv.gz pour rejouer une copie figée (les codes peuvent évoluer).
// Source Météo-France, Licence Ouverte, fichier quotidien « autres-parametres »
// https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-quotidiennes
// https://static.data.gouv.fr/resources/donnees-climatologiques-de-base-quotidiennes/20260603-085232/climatologie-donnees-quotidiennes-descriptif-20260603.pdf
//
// HNEIGEF de J = neige fraîche tombée depuis J 06 UTC restant au sol à J+1 06 UTC
// (cm entiers). Un zéro reste compatible avec une chute suivie de fonte. Aucune
// comparaison avec les cumuls des modèles. Les deux dates de début J sont incluses.
// Q0 définitif et Q1 validé uniquement. Une case vide ou un poste absent ce jour
// reste inconnu. Inclure tous les sites de l'audit et tous les postes renseignés,
// même si les seules données sont Q9 (premiers filtres) ou autrement écartées.
// terrain_exact compare uniquement les identités. jours_valides_site_audit
// compte les mesures Q0/1 d'un site aux mêmes numéro, altitude et coordonnées.
import {readFileSync} from 'node:fs';
import {parseArgs} from 'node:util';
import {gunzipSync} from 'node:zlib';
import {sites} from '../supabase/functions/meteo74-audit/terrain.mjs';

const {values:{from,to,file}}=parseArgs({options:{
    from:{type:'string'},to:{type:'string'},file:{type:'string'}
}});
const day=86400000;
const valid=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
if(!valid(from)||!valid(to)||from>to||Date.parse(to)+day+6*3600000>Date.now())throw Error('Période UTC invalide ou non terminée');
const length=(Date.parse(to)-Date.parse(from))/day+1;
const year=new Date().getUTCFullYear();
const url='https://meteofrance.s3.sbg.io.cloud.ovh.net/data/synchro_ftp/BASE/QUOT/'+
    `Q_74_latest-${year-1}-${year}_autres-parametres.csv.gz`;
async function download(){
    const res=await fetch(url,{signal:AbortSignal.timeout(45000)});
    if(!res.ok)throw Error(`HTTP ${res.status} ${url}`);
    return Buffer.from(await res.arrayBuffer());
}
const archive=file?readFileSync(file):await download();
const [header,...lines]=gunzipSync(archive).toString('utf8').replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/);
const cols=header.split(';'), keys=['NUM_POSTE','NOM_USUEL','LAT','LON','ALTI','AAAAMMJJ','HNEIGEF','QHNEIGEF'];
const index=keys.map(k=>cols.indexOf(k));
if(index.includes(-1)||new Set(cols).size!==cols.length)throw Error('Colonnes Q_74 invalides');
const audit=new Map(sites.map(s=>[s.id,s]));
if(audit.size!==sites.length)throw Error('Doublon dans terrain.mjs');
const same=(a,b)=>a.id===b.id&&a.lat===b.lat&&a.lon===b.lon&&a.z===b.z;
const rows=new Map(), dates=new Set();
for(const line of lines){
    const cells=line.split(';');
    const [id,name,lat,lon,z,stamp,value,q]=index.map(i=>cells[i]);
    const date=stamp?.replace(/^(\d{4})(\d\d)(\d\d)$/,'$1-$2-$3');
    if(cells.length!==cols.length||!valid(date))throw Error('Ligne Q_74 invalide '+stamp);
    if(date<from||date>to)continue;
    if(!/^74\d{6}$/.test(id)||![lat,lon,z].every(v=>v.trim()&&Number.isFinite(+v))||
        +lat<45||+lat>47||+lon<5||+lon>8||+z<0||+z>4900)throw Error('Poste invalide '+id);
    const site={id,name,lat:+lat,lon:+lon,z:+z};
    if(!rows.has(id))rows.set(id,{...site,days:new Set(),values:[],q0:0,q9:0,other:0});
    const row=rows.get(id);
    if(!same(row,site)||row.days.has(date))throw Error('Poste déplacé ou jour dupliqué '+id+' '+date);
    dates.add(date);
    row.days.add(date);
    if(value==='')continue;
    if(q==='9'){row.q9++;continue;}
    if(q!=='0'&&q!=='1'){row.other++;continue;}
    if(!/^\d+$/.test(value))throw Error('Hauteur invalide '+id+' '+date);
    if(q==='0')row.q0++;
    row.values.push({date,cm:+value});
}
if(dates.size!==length)throw Error('Journée absente du fichier départemental');
const out=[['source','debut_J','fin_J','num_poste','nom','lat','lon','altitude_m','terrain_exact','jours_valides_site_audit',
    'q0','q1','q9_exclus','autres_exclus','manquants','premier_J_valide','dernier_J_valide',
    'jours_zero','jours_positifs','min_cm','max_cm','dates_J_positives']];
for(const id of [...new Set([...audit.keys(),...rows.keys()])].sort()){
    const ref=audit.get(id), row=rows.get(id), site=row??ref;
    const match=!ref?'hors_audit':!row?'absent_Q74':same(ref,row)?'oui':'id_seul';
    const {values=[],q0=0,q9=0,other=0}=row??{};
    const n=values.length;
    if(!ref&&!n&&!q9&&!other)continue;
    values.sort((a,b)=>a.date.localeCompare(b.date));
    const amounts=values.map(v=>v.cm), positive=values.filter(v=>v.cm>0).map(v=>v.date);
    out.push(['Météo-France',from,to,id,'"'+site.name.replaceAll('"','""')+'"',site.lat,site.lon,site.z,match,
        match==='oui'?n:0,q0,n-q0,q9,other,length-n-q9-other,values[0]?.date,values.at(-1)?.date,n-positive.length,positive.length,
        n?Math.min(...amounts):null,n?Math.max(...amounts):null,positive.join('|')]);
}
console.log(out.map(row=>row.join(',')).join('\n'));
