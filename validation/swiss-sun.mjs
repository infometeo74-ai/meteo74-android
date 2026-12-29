// Node >= 18, contrôle descriptif indépendant. Exemple depuis la racine du dépôt
// node validation/swiss-sun.mjs --from 2026-11-30 --review 2026-12-29
//
// Source: MeteoSwiss. Utilisation libre avec mention de source à la rediffusion.
// https://opendatadocs.meteoswiss.ch/a-data-groundbased/a1-automatic-weather-stations
// https://opendatadocs.meteoswiss.ch/fr/general/faq
// https://opendatadocs.meteoswiss.ch/general/download
// Contrôle manuel généralement à J+5, aucun drapeau qualité par valeur dans ce CSV.
// Garder sept jours pleins de recul. L'archive peut être corrigée ultérieurement,
// --review fixe la borne d'analyse sans recréer une ancienne version de l'archive.
// sre000h0 mesure les minutes de soleil de l'heure se terminant à H UTC.
// Aucune déduction sur les nuages, les prévisions ou les communes du 74.
import {parseArgs} from 'node:util';

const hour=3600000, day=24*hour, iso=t=>new Date(t).toISOString().slice(0,10);
const {values:args}=parseArgs({options:{from:{type:'string'},review:{type:'string'}}});
const today=iso(Date.now()), review=args.review??today;
const end=Date.parse(review)-7*day;
const start=args.from===undefined?end-28*day:Date.parse(args.from);
if(!Number.isFinite(start)||!Number.isFinite(end)||iso(end+7*day)!==review||
    (args.from!==undefined&&iso(start)!==args.from)||review>today||start>=end||
    start<Date.UTC(2018,0,1)||end-start>366*day)throw Error('Période UTC invalide (1 à 366 jours depuis 2018)');

// Genève-Cointrin, Nyon-Changins, Pully, Vevey-Corseaux, Aigle et La Dôle.
// Altitudes des stations selon ogd-smn_meta_stations.csv du 29 décembre 2026.
const stations={GVE:411,CGI:458,PUY:456,VEV:405,AIG:381,DOL:1670};
const base='https://data.geo.admin.ch/ch.meteoschweiz.ogd-smn/';
function archive(t){
    const year=new Date(t).getUTCFullYear(), decade=year-year%10;
    return year===Number(today.slice(0,4))?'recent':`historical_${decade}-${decade+9}`;
}
const files=new Set();
for(let t=start+hour;t<=end;t+=hour)files.add(archive(t));

async function series(id){
    const code=id.toLowerCase(), data=new Map();
    for(const file of files){
        const url=base+`${code}/ogd-smn_${code}_h_${file}.csv`;
        const res=await fetch(url,{signal:AbortSignal.timeout(45000)});
        if(!res.ok)throw Error(`HTTP ${res.status} ${url}`);
        const [header,...lines]=(await res.text()).trimEnd().split(/\r?\n/);
        const cols=header.split(';'), keys=['station_abbr','reference_timestamp','sre000h0'];
        const positions=keys.map(k=>cols.indexOf(k));
        if(positions.includes(-1)||new Set(cols).size!==cols.length)throw Error('Colonnes invalides '+id);
        for(const line of lines){
            const cells=line.split(';');
            const [station,stamp,value]=positions.map(i=>cells[i]);
            const match=/^(\d\d)\.(\d\d)\.(\d{4}) ([01]\d|2[0-3]):00$/.exec(stamp);
            if(!match||station!==id||cells.length!==cols.length)throw Error('Ligne invalide '+id+' '+stamp);
            const [,d,m,y,h]=match, t=Date.UTC(+y,+m-1,+d,+h);
            if(iso(t)!==[y,m,d].join('-'))throw Error('Date invalide '+stamp);
            if(t<=start||t>end)continue;
            if(data.has(t))throw Error('Heure dupliquée '+id+' '+stamp);
            if(value!==''&&(!/^\d+$/.test(value)||+value>60))throw Error('Durée invalide '+id+' '+stamp);
            data.set(t,value===''?null:+value);
        }
    }
    if(!data.size)throw Error('Période absente '+id);
    return data;
}

const ids=Object.keys(stations), records=await Promise.all(ids.map(series));
const columns=ids.flatMap(id=>[id+'_'+stations[id]+'m_min',id+'_heures_manquantes']);
console.log(['source','examen_utc','jour_utc',...columns,'GVE_moins_CGI_min'].join(','));
for(let date=start;date<end;date+=day){
    // Pour le jour UTC entier, prendre les fins d'heure de 01 h à 00 h le lendemain.
    // Une ligne absente ou un champ vide suffit pour écarter le total et l'écart.
    const values=records.flatMap(data=>{
        let total=0, missing=0;
        for(let h=1;h<=24;h++){
            const minutes=data.get(date+h*hour);
            if(minutes==null)missing++;
            else total+=minutes;
        }
        return [missing?null:total,missing];
    });
    const [gve,,cgi]=values;
    console.log(['MeteoSwiss',review,iso(date),...values,gve==null||cgi==null?null:gve-cgi].join(','));
}
