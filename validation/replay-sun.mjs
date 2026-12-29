// node validation/replay-sun.mjs > validation/2026-12-29-previsions-soleil.csv
// Autre bilan de swiss-sun.mjs : node validation/replay-sun.mjs chemin/soleil.csv
// ou node validation/swiss-sun.mjs | node validation/replay-sun.mjs -
// Diagnostic historique des modèles, pas une mesure de la prévision émise par l'application.
// MeteoSwiss, sre000h0 en minutes à la fin de l'heure UTC. Sept jours de
// recul minimum, sans indicateur individuel de validation. Les fichiers peuvent
// être révisés. Exiger les mêmes cumuls que dans le relevé de swiss-sun.mjs.
// https://opendatadocs.meteoswiss.ch/a-data-groundbased/a1-automatic-weather-stations
// https://opendatadocs.meteoswiss.ch/fr/general/faq
// Open-Meteo Previous Runs, uniquement les durées en secondes à H-24 et H-72.
// L'échéance est propre à chaque heure du jour, sans cycle d'émission unique.
// https://open-meteo.com/en/docs/previous-runs-api
// https://open-meteo.com/en/docs
// Un centre de maille proche avec l'altitude demandée ne résout pas tous les
// masques de relief. Comparer les modèles séparément, sans double vote AROME /
// ARPÈGE. Aucun jour de soleil ne suffit à identifier le stratus ou la bise.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const hour = 3600, day = 24*hour;
const iso = t => new Date(t*1000).toISOString().slice(0,10);
const swiss = 'https://data.geo.admin.ch/ch.meteoschweiz.ogd-smn/';
const sites = [
    ['GVE',46.247519,6.127742,411], ['CGI',46.401053,6.227722,458],
    ['PUY',46.512283,6.667517,456], ['VEV',46.471239,6.815056,405],
    ['AIG',46.326647,6.924472,381], ['DOL',46.424794,6.099453,1670]
].map(([id,lat,lon,z]) => ({id,lat,lon,z}));
const models = ['meteofrance_arome_france','meteofrance_arpege_europe','meteoswiss_icon_ch1',
    'meteoswiss_icon_ch2','icon_seamless','gfs_seamless','ecmwf_ifs025'];
const leads = [1,3], variable = d => 'sunshine_duration_previous_day' + d;
const sum = a => a.reduce((x,y) => x+y,0);
assert.ok(process.argv.length<=3,'Usage : node validation/replay-sun.mjs [fichier.csv|-]');
const source = process.argv[2] ?? new URL('./2026-12-29-soleil.csv',import.meta.url);
const target = source==='-'?0:source;
const [header,...reference] = readFileSync(target,'utf8').trim().split(/\r?\n/).map(s => s.split(','));
assert.deepEqual(header,['source','examen_utc','jour_utc',
    ...sites.flatMap(s=>[s.id+'_'+s.z+'m_min',s.id+'_heures_manquantes']),'GVE_moins_CGI_min']);
const days=reference.length;
assert.ok(days>=1 && days<=366,'Période de 1 à 366 jours requise');
const review=reference[0][1], start=Date.parse(reference[0][2])/1000;
const end=start+days*day, today=iso(Date.now()/1000);
assert.ok(Number.isFinite(start) && start>=Date.UTC(2018,0,1)/1000 &&
    iso(end+7*day)===review && review<=today,'Dates UTC incompatibles avec swiss-sun.mjs');
reference.forEach((row,i) => {
    assert.equal(row.length,header.length);
    assert.deepEqual(row.slice(0,3),['MeteoSwiss',review,iso(start+i*day)]);
});

// L'heure finale de la Saint-Sylvestre est dans l'archive de l'année suivante.
function archive(t) {
    const year = new Date(t*1000).getUTCFullYear(), decade=year-year%10;
    return year===+today.slice(0,4)?'recent':'historical_'+decade+'-'+(decade+9);
}
const files = new Set();
for (let t=start+hour;t<=end;t+=hour) files.add(archive(t));

async function get(url) {
    const r = await fetch(url,{signal:AbortSignal.timeout(45000)});
    if (!r.ok) throw Error('HTTP '+r.status+' '+url);
    return r;
}

async function swissRows(file,columns) {
    const text = Buffer.from(await (await get(swiss+file)).arrayBuffer()).toString('latin1');
    const [names,...lines] = text.trimEnd().split(/\r?\n/);
    const fields = names.split(';'), keys = columns.map(k => fields.indexOf(k));
    assert.ok(!keys.includes(-1) && new Set(fields).size===fields.length,file);
    return lines.map(line => {
        const row = line.split(';');
        return keys.map(k => row[k]);
    });
}

const metadata = await swissRows('ogd-smn_meta_stations.csv',
    ['station_abbr','station_coordinates_wgs84_lat','station_coordinates_wgs84_lon','station_height_masl']);
for (const {id,lat,lon,z} of sites) {
    const found = metadata.filter(row => row[0]===id);
    assert.equal(found.length,1,id);
    assert.deepEqual(found[0].slice(1).map(Number),[lat,lon,z],id);
}
async function observed({id,z}) {
    const code = id.toLowerCase();
    const timestamps = new Map(), index = header.indexOf(id+'_'+z+'m_min');
    for (const file of files) {
        const data = await swissRows(code+'/ogd-smn_'+code+'_h_'+file+'.csv',
            ['station_abbr','reference_timestamp','sre000h0']);
        for (const [station,stamp,value] of data) {
            const key=file+'/'+stamp;
            assert.ok(station===id && !timestamps.has(key),id+' '+key);
            timestamps.set(key,value);
        }
    }
    return reference.map((row,i) => {
        const t=start+i*day;
        const seconds = Array.from({length:24},(_,j) => {
            const valid=t+(j+1)*hour, stamp = new Date(valid*1000).toISOString();
            const key = archive(valid)+'/'+stamp.slice(0,10).split('-').reverse().join('.')+' '+stamp.slice(11,16);
            const value = timestamps.get(key);
            if (value==='' || !timestamps.has(key)) return null;
            assert.ok(/^\d+$/.test(value) && +value<=60,id+' '+key);
            return +value*60;
        });
        const missing = seconds.filter(x => x===null).length;
        assert.equal(String(missing),row[index+1],id+' '+iso(t));
        assert.equal(missing?'':String(sum(seconds)/60),row[index],id+' '+iso(t));
        return missing?null:seconds;
    });
}

const list = key => sites.map(s => s[key]).join(',');
const query = new URLSearchParams({
    latitude:list('lat'), longitude:list('lon'), elevation:list('z'),
    models:models.join(','), hourly:leads.map(variable).join(','),
    start_date:iso(start), end_date:iso(end), timezone:'GMT', timeformat:'unixtime'
});
const measurements = await Promise.all(sites.map(observed));
const records = await (await get('https://previous-runs-api.open-meteo.com/v1/forecast?'+query)).json();
assert.equal(records.length,sites.length);
const hourly = sites.map(({lat,lon,z,id},index) => {
    const rows = records.filter(r => (r.location_id===undefined?0:r.location_id)===index);
    assert.equal(rows.length,1,id);
    const [r]=rows, h=r.hourly, u=r.hourly_units;
    assert.ok(Number.isFinite(r.latitude)&&Number.isFinite(r.longitude)&&
        Math.hypot((r.latitude-lat)*111.2,(r.longitude-lon)*77.25)<=8,id);
    assert.equal(r.elevation,z,id);
    assert.equal(r.utc_offset_seconds,0);
    assert.equal(u.time,'unixtime');
    assert.equal(h.time.length,(days+1)*24);
    assert.ok(h.time.every((t,i) => t===start+i*hour));
    for (const lead of leads) for (const model of models) {
        const key=variable(lead)+'_'+model;
        assert.equal(u[key],'s',key);
        assert.equal(h[key].length,h.time.length,key);
        assert.ok(h[key].every(x => x===null || (Number.isFinite(x)&&x>=0&&x<=3600)),key);
    }
    return h;
});

// Seuil horaire de 900 s comme dans forecast-clouds.js. Un événement est
// une heure avec au moins 15 min de soleil, pas une icône de ciel dégagé.
// Les écarts journaliers portent sur les sommes sur (00 h, 00 h suivant].
// Écarter un jour-poste incomplet chez MeteoSwiss pour tous les modèles.
// Pour conserver des comparaisons appariées, écarter une série modèle incomplète.
const table=['debut_utc,fin_utc,poste,altitude_m,echeance_h,modele,jours_postes,obs_min_j,prev_min_j,biais_min_j,mae_min_j,heures_obs_15min,manquees,fausses'];
for (const lead of leads) for (const model of models) {
    const key=variable(lead)+'_'+model;
    const n=sum(hourly.map(h => h[key].slice(1,days*24+1).filter(Number.isFinite).length));
    if (n!==days*24*sites.length) {
        console.error(key+' écarté, heures disponibles '+n+'/'+days*24*sites.length);
        continue;
    }
    function summarize(from,to,selected) {
        let obs=0,pred=0,abs=0,sunny=0,miss=0,extra=0,count=0;
        for (const s of selected) for (let d=from;d<to;d++) {
            const i=sites.indexOf(s), ref=measurements[i][d];
            if (ref===null) continue;
            count++;
            const forecast=hourly[i][key].slice(24*d+1,24*d+25);
            obs+=sum(ref);
            pred+=sum(forecast);
            abs+=Math.abs(sum(forecast)-sum(ref));
            for (let h=0;h<24;h++) {
                if (ref[h]>=900) {
                    sunny++;
                    if (forecast[h]<900) miss++;
                } else if (forecast[h]>=900) extra++;
            }
        }
        if (!count) return;
        const site=selected.length===1?selected[0]:null;
        table.push([iso(start+from*day),iso(start+(to-1)*day),site?.id??'tous',site?.z,
            lead*24,model,count,...[obs,pred,pred-obs,abs].map(x => (x/60/count).toFixed(1)),sunny,miss,extra].join(','));
    }
    summarize(0,days,sites);
    if (days>1) {
        const split = Math.ceil(days/2);
        summarize(0,split,sites);
        summarize(split,days,sites);
    }
    for (const s of sites) summarize(0,days,[s]);
}
assert.ok(table.length>1);
console.log(table.join('\n'));
