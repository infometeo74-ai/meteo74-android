// Rejeu hors ligne sous Node >= 18. Même tableau JSON UTC que replay-learning.mjs.
// node validation/replay-rain.mjs --from 2026-11-30 --to 2026-12-27 < historique.json
// --stations ajoute un groupe par poste. Sans bornes, toute la période est prise.
//
// Entrée produite par pack() dans supabase/functions/meteo74-learning/scores.mjs
// [{day:"YYYY-MM-DD",samples:[{id,lat,lon,z,r1:[...],r3:[...]}]}].
// Chaque ligne r1 (+24 h) ou r3 (+72 h) = [heure UTC, RR1, FR, ICON, GFS, CH2, IFS].
// RR1 est le cumul de l'heure se terminant à H (mm, Météo-France H_74, QRR1=1).
// Les cinq prévisions Open-Meteo Previous Runs en mm sont les champs
// precipitation_previous_day{1,3} des modèles meteofrance_arome_france à 24 h
// ou meteofrance_arpege_europe à 72 h, icon_seamless, gfs_seamless,
// meteoswiss_icon_ch2 et ecmwf_ifs025. pack vérifie les unités, les heures,
// les coordonnées et altitudes et exclut les données absentes. Une ligne
// commune aux cinq modèles par poste et par heure, séparément par échéance.
// Ce contrôle ne reconstitue pas la prévision finale affichée par le téléphone.
import {readFileSync} from 'node:fs';
import {parseArgs} from 'node:util';

const {values: options} = parseArgs({options: {
    from: {type: 'string'}, to: {type: 'string'}, stations: {type: 'boolean'}
}});
const validDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
const history = JSON.parse(readFileSync(0, 'utf8'));
if (!Array.isArray(history) || history.some(d => !validDay(d?.day))) throw Error('Journées UTC invalides');
const days = history.filter(({day}) => (options.from === undefined || day >= options.from) &&
    (options.to === undefined || day <= options.to)).sort((a, b) => a.day.localeCompare(b.day));
if (!days.length || (options.from !== undefined && options.from !== days[0].day) ||
    (options.to !== undefined && options.to !== days.at(-1).day) ||
    days.some((d, i) => i && Date.parse(d.day) - Date.parse(days[i-1].day) !== 86400000)) {
    throw Error('Période UTC absente, incomplète ou dupliquée');
}

const inRange = (x, a, b) => Number.isFinite(x) && x >= a && x <= b;
const sites = new Map(), data = {r1: [], r3: []};
for (const {day, samples} of days) {
    const seen = new Set();
    for (const {id, lat, lon, z, r1, r3} of samples) {
        const site = [lat, lon, z].join('/');
        if (typeof id !== 'string' || !/^74\d{6}$/.test(id) || !inRange(lat,45.5,46.6) ||
            !inRange(lon,5.7,7.2) || !inRange(z,200,4900) || seen.has(id) ||
            (sites.has(id) && sites.get(id) !== site)) throw Error('Poste invalide, déplacé ou dupliqué ' + id + ' ' + day);
        sites.set(id, site);
        seen.add(id);
        const observed = new Map();
        for (const [key, rows] of Object.entries({r1, r3})) {
            const hours = new Set();
            for (const row of rows) {
                if (!Array.isArray(row) || row.length !== 7 || !Number.isInteger(row[0]) ||
                    !inRange(row[0],0,23) || hours.has(row[0]) || !row.slice(1).every(v => inRange(v,0,400)) ||
                    (observed.has(row[0]) && observed.get(row[0]) !== row[1])) {
                    throw Error('Heure, cumul ou doublon incohérent ' + [id, day, key, row?.[0]].join(' '));
                }
                const [hour, rain, ...values] = row;
                hours.add(hour);
                observed.set(hour, rain);
                const median = [...values].sort((a, b) => a - b)[2];
                data[key].push({id, day, z, rain, forecasts: [...values, median]});
            }
        }
    }
}

// La médiane donne un vote de 3 sur 5 au seuil commun. Le contrôle des
// traces abaisse uniquement le seuil prévu à > 0, l'observation reste à
// >= 0,1. Les erreurs de quantité emploient toujours les valeurs intégrales.
// Le CSI exclut les vrais secs. Les cumuls additionnent des heures-postes,
// ils ne représentent pas un cumul géographique. Le biais vaut prévu - RR1.
function summarize(rows, index) {
    let wet = 0, hit = 0, falseWet = 0, dry = 0, missed1 = 0;
    let obs = 0, predicted = 0, abs = 0, better = 0, worse = 0;
    let traceHit = 0, traceFalse = 0, traceMissed1 = 0;
    for (const {rain, forecasts} of rows) {
        const v = forecasts[index], err = Math.abs(v - rain);
        const diff = err - Math.abs(forecasts[0] - rain);
        if (diff < -1e-8) better++;
        if (diff > 1e-8) worse++;
        obs += rain;
        predicted += v;
        abs += err;
        if (rain >= 0.1) {
            wet++;
            if (v >= 0.1) hit++;
            if (v > 0) traceHit++;
            if (rain >= 1 && v < 0.1) missed1++;
            if (rain >= 1 && v === 0) traceMissed1++;
        } else {
            if (v >= 0.1) falseWet++;
            else dry++;
            if (v > 0) traceFalse++;
        }
    }
    const csi = wet + falseWet ? (hit / (wet + falseWet)).toFixed(4) : '';
    return [wet, hit, wet - hit, falseWet, dry, missed1, csi, obs.toFixed(2), predicted.toFixed(2),
        ((predicted - obs) / rows.length).toFixed(5), (abs / rows.length).toFixed(5), better, worse,
        wet - traceHit, traceFalse, traceMissed1];
}

const output = ['debut_utc,fin_utc,echeance_h,groupe,modele,postes,z_min_m,z_max_m,heures_postes,' +
    'heures_humides,detectees,manquees,fausses_alertes,vrais_secs,manquees_ge1mm,csi,somme_obs_mm,somme_prev_mm,' +
    'biais_mm,mae_mm,meilleures_vs_fr,aggravees_vs_fr,manquees_si_traces,fausses_si_traces,manquees_ge1mm_si_traces'];
for (const [key, rows] of Object.entries(data)) {
    if (!rows.length) throw Error('Aucune heure commune ' + key);
    const lead = key === 'r1' ? 24 : 72;
    const models = [lead === 24 ? 'AROME' : 'ARPEGE', 'ICON', 'GFS', 'CH2', 'IFS', 'mediane5'];
    const groups = new Map([['total', rows], ['z<800', rows.filter(r => r.z < 800)],
        ['800<=z<1500', rows.filter(r => r.z >= 800 && r.z < 1500)], ['z>=1500', rows.filter(r => r.z >= 1500)]]);
    if (days.length > 1) {
        const split = days[Math.ceil(days.length / 2)].day;
        groups.set('periode_1', rows.filter(r => r.day < split));
        groups.set('periode_2', rows.filter(r => r.day >= split));
    }
    if (options.stations) for (const id of [...sites.keys()].sort()) groups.set(id, rows.filter(r => r.id === id));
    for (const [group, subset] of groups) {
        if (!subset.length) continue;
        const stations = new Map(subset.map(r => [r.id, r.z]));
        const meta = [subset[0].day, subset.at(-1).day, lead, group];
        const coverage = [stations.size, Math.min(...stations.values()), Math.max(...stations.values()), subset.length];
        models.forEach((name, i) => output.push([...meta, name, ...coverage, ...summarize(subset, i)].join(',')));
    }
}
console.log(output.join('\n'));
