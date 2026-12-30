import {brassesFigures} from './brasses.mjs';
// Two shared regional bulletins, plus individual LiftRadar files only for
// uncovered areas. documentFor coalesces requests and controls revalidation.
const skiinfo = 'https://www.skiinfo.fr/haute-savoie/bulletin-neige';
const bergfex = 'https://www.bergfex.fr/frankreich/schneebericht/';
const liftIds = new Map([
    ['les-brasses', 'les-brasses'],
    ['praz-sur-arly', 'praz-sur-arly'],
    ['praz-de-lyssommand', 'praz-de-lys-sommand'],
    ['combloux', 'portes-du-mont-blanc'],
    ['saint-jean-daulps', 'roc-d-enfer'],
    ['bellevaux-la-chevrerie', 'roc-d-enfer']
]);
const skiIds = new Map([
    ['les-carroz-daraches', 'les-carroz'],
    ['saint-gervais-les-bains', 'saint-gervais-mont-blanc'],
    ['chamonix-mont-blanc', 'chamonix'],
    ['praz-de-lyssommand', 'praz-de-lys-sommand'],
    ['passy-plaine-joux', 'passy'],
    ['montriond-ardent', 'avoriaz'],
    ['bellevaux-la-chevrerie', 'saint-jean-daulps']
]);
const bergIds = new Set(['bellevaux-hirmentaz', 'les-houches', 'combloux', 'thollon-les-memises',
    'abondance', 'la-clusaz', 'le-grand-bornand']);
const domains = new Map([
    ['saint-jean-daulps', 'Roc d’Enfer'],
    ['bellevaux-la-chevrerie', 'Roc d’Enfer'],
    ['combloux', 'Les Portes du Mont-Blanc'],
    ['avoriaz', 'Domaine d’Avoriaz'],
    ['montriond-ardent', 'Domaine d’Avoriaz'],
    ['chamonix-mont-blanc', 'Vallée de Chamonix'],
    ['megeve', 'Évasion Mont-Blanc'],
    ['la-clusaz', 'La Clusaz – Manigod'],
    ['les-gets', 'Morzine – Les Gets'],
    ['morzine', 'Morzine – Les Gets']
]);
const paris = new Intl.DateTimeFormat('fr-CA', {timeZone:'Europe/Paris', year:'numeric', month:'2-digit', day:'2-digit'});
const day = 86400000;
function validDate(s) {
    return typeof s === 'string' && /^20\d\d-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) &&
        new Date(s).toISOString().slice(0,10) === s;
}
function timestamp(s) {
    if (typeof s !== 'string' || !validDate(s.slice(0,10)) || !/T\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(s)) return NaN;
    return Date.parse(s);
}
function publication(ms, now) {
    if (!Number.isFinite(ms) || ms > +now + 60000) return null;
    const date = paris.format(ms);
    if (Date.parse(paris.format(now)) - Date.parse(date) > 2 * day) return null;
    return {date, reportedAt: new Date(ms).toISOString()};
}
const number = v => Number.isFinite(v) && v >= 0 && v <= 1000;
const label = v => typeof v === 'string' && v.trim() && v.length <= 100 ? v.trim() : null;
const point = (name, cm) => number(cm) ? {name, cm} : null;
function count(metric, distance=false) {
    const {open, total} = metric || {};
    const valid = value => number(value) && (distance || Number.isInteger(value));
    if (!valid(open) || (total != null && (!valid(total) || total < open || total === 0))) return null;
    return {open, total:total ?? null};
}
function empty(publisher, sourceUrl, scope) {
    return {publisher, sourceUrl, scope, credits:[{name:publisher,url:sourceUrl}],
        snow:[], routes:[], lifts:null, trails:null, km:null, date:null};
}
const useful = row => row && (row.snow.length || row.lifts || row.trails || row.km);

// Retain just the last parsed table per regional source. Re-check freshness
// against the caller's clock even when the underlying HTML has not changed.
function table(parse) {
    let last = null, rows = new Map();
    return (html, slug) => {
        if (typeof html !== 'string' || !html) return null;
        if (html !== last) {
            rows = parse(html);
            last = html;
        }
        return rows.get(slug);
    };
}
const skiTable = table(html => {
    // The Next.js stream may split a record between scripts. Decode JSON only.
    const fragments = [];
    for (const match of html.matchAll(/<script[^>]*>self\.__next_f\.push\((\[1,.*?\])\)<\/script>/gs)) {
        try {
            const [,fragment] = JSON.parse(match[1]);
            if (typeof fragment === 'string') fragments.push(fragment);
        } catch { /* An incomplete fragment is not a report. */ }
    }
    const fields = new Map(), rows = new Map();
    for (const line of fragments.join('').split('\n')) {
        // Some regional pages inline all resorts under the skireport route.
        if(line.length<2000000 && line.includes('"route":"skireport"')){
            try{
                let node=JSON.parse(line.slice(line.indexOf(':')+1));
                for(let depth=0;depth<10&&Array.isArray(node);depth++){
                    const props=node[3];
                    if(props?.route==='skireport'){
                        for(const page of Object.values(props.resorts||{}))
                            for(const row of page?.data||[])if(row?.slug&&row.updatedAt)rows.set(row.slug,row);
                        break;
                    }
                    node=props?.children;
                }
            }catch{ /* Ignore incomplete stream records. */ }
        }
        const part = /^([a-f0-9]+):(\{.{1,4096}\})$/.exec(line);
        if (!part) continue;
        try { fields.set(part[1], JSON.parse(part[2])); } catch { /* Non-JSON flight record. */ }
    }
    const resolve = v => typeof v === 'string' && v.startsWith('$') ? fields.get(v.slice(1)) : v;
    for (const item of fields.values()) {
        if (!item.slug || !item.updatedAt) continue;
        const row = {...item};
        for (const key of ['snow','status','runs','lifts','km']) row[key] = resolve(row[key]);
        rows.set(item.slug,row);
    }
    return rows;
});
export function skiReport(html, id, now, source) {
    const slug = source ? id : skiIds.get(id) || id;
    const row = skiTable(html,slug);
    if (!row || row.country_code!==(source?.country||'FR-FR') || row.region!==(source?.region||'alpes-du-nord')) return null;
    const out = empty('Skiinfo','https://www.skiinfo.fr/'+row.region+'/'+slug+'/bulletin-neige',domains.get(id) || label(row.title));
    // Calendar dates are forecasts. They can be current even when the counters
    // are still from the preceding winter, but never imply an operating status.
    const {openingDate:start, closingDate:end} = row.status || {};
    if (validDate(start) && validDate(end) && start < end && end >= paris.format(now)
        && Date.parse(end)-Date.parse(start) <= 250*day && Date.parse(start)-now <= 180*day) {
        out.seasonStart = start;
        out.seasonEnd = end;
    }
    const when = publication(timestamp(row.updatedAt), now);
    if (when) {
        const snow = row.snow || {};
        out.snow = [point('Bas des pistes',snow.base),point('Mi-pente',snow.middle),point('Haut des pistes',snow.summit)].filter(Boolean);
        for(const reading of out.snow){
            const z=reading.name==='Bas des pistes'?source?.base:reading.name==='Haut des pistes'?source?.summit:null;
            if(Number.isFinite(z))reading.altitude=z;
        }
        out.lifts = count(row.lifts);
        out.trails = count(row.runs);
        out.km = count(row.km,true);
        if (useful(out)) {
            if (number(snow.last24)) out.freshCm = snow.last24;
            return Object.assign(out,when);
        }
    }
    return out.seasonStart ? out : null;
}

const bergTable = table(html => {
    const rows = new Map();
    for (const [,row] of html.matchAll(/<tr class="tr\d">([\s\S]*?)<\/tr>/g)) {
        const cells = [...row.matchAll(/<td[^>]*data-value="([^"]*)"[^>]*>([\s\S]*?)<\/td>/g)];
        if (cells.length !== 6) continue;
        const slug = /href="\/([a-z0-9-]+)\/schneebericht\/"/.exec(cells[0][2])?.[1];
        if (!bergIds.has(slug)) continue;
        // A missing value can sort as 0. Require visible units on the page.
        const depth = cell => /^\d+$/.test(cell[1]) && /\d+\s*cm\b/.test(cell[2]) ? Number(cell[1]) : null;
        const lift = /^(\d+)\s*\/\s*(\d+)$/.exec(cells[4][2].replace(/<[^>]+>/g,'').trim());
        rows.set(slug,{name:cells[0][1], base:depth(cells[1]), summit:depth(cells[2]),
            lifts:lift ? count({open:Number(lift[1]),total:Number(lift[2])}) : null, local:cells[5][1]});
    }
    return rows;
});
function bergReport(html, id, now) {
    const row = bergTable(html,id);
    if (!row || !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(row.local)) return null;
    // The page gives local time. Verify it against Europe/Paris on the day
    // in question rather than treating a summer timestamp as winter time.
    const iso = row.local.replace(' ','T');
    const ms = ['+01:00','+02:00'].map(offset=>timestamp(iso+offset)).find(time=>
        Number.isFinite(time) && paris.format(time) === iso.slice(0,10) &&
        new Date(time).toLocaleTimeString('fr-FR',{timeZone:'Europe/Paris',hourCycle:'h23'}) === iso.slice(11));
    const when = publication(ms,now);
    if (!when) return null;
    const scope = id === 'combloux' ? domains.get(id) : label(row.name);
    const out = empty('Bergfex','https://www.bergfex.fr/'+id+'/schneebericht/',scope);
    out.lifts = row.lifts;
    out.snow = [point('Bas des pistes',row.base),point('Haut des pistes',row.summit)].filter(Boolean);
    return useful(out) ? Object.assign(out,when) : null;
}

const publishers = new Map([['mole-brasses.com','Môle & Brasses'], ['lumiplan.com','Lumiplan'], ['meteofrance.com','Météo-France'], ['rocdenfer.com','Roc d’Enfer']]);
function radarReport(data, id, now) {
    const slug = liftIds.get(id);
    // no_report is accompanied by zero counters. These aren't closures.
    if (!data || data.id !== slug || data.country !== 'fr' || data.region !== 'Haute-Savoie' ||
        !['open','closed'].includes(data.status)) return null;
    const times = [data.fetched_at, ...[data.status_from,data.lifts_updated_at].filter(v=>v!=null)].map(timestamp);
    const when = publication(Math.min(...times), now);
    if (!when || Math.max(...times) > +now+60000) return null;
    const out = empty('LiftRadar (liftradar.eu)','https://liftradar.eu/fr/resort/fr/'+slug,domains.get(id) || label(data.name));
    out.credits[0].url = 'https://liftradar.eu/fr/api';
    for (const entry of data.source_details?.conditions || []) {
        try {
            const url = new URL(entry.url);
            if (url.protocol !== 'https:' || url.username || url.password) continue;
            const host = url.hostname.replace(/^www\./,'');
            out.credits.push({name:publishers.get(host) || host, url:url.href});
        } catch { /* Invalid upstream credit URL. */ }
    }
    out.lifts = count(data.lifts);
    out.trails = count(data.slopes);
    if (data.slopes?.open_km_estimated === false) out.km = count({open:data.slopes.open_km,total:data.slopes.total_km},true);
    const snow = data.snow || {};
    for (const station of snow.stations || []) {
        const name = label(station?.name);
        if (!name || !number(station.depth_cm)) continue;
        const row = {name,cm:station.depth_cm};
        if (Number.isInteger(station.elevation_m) && station.elevation_m > 0 && station.elevation_m <= 4850) row.altitude = station.elevation_m;
        if (label(station.condition)) row.quality = label(station.condition);
        out.snow.push(row);
    }
    if (!out.snow.length) out.snow = [point('Minimum du domaine',snow.valley_cm),point('Maximum du domaine',snow.mountain_cm)].filter(Boolean);
    if (label(snow.condition)) out.quality = label(snow.condition);
    if (validDate(snow.last_snowfall) && snow.last_snowfall <= when.date) out.lastSnowDate = snow.last_snowfall;
    if(id==='les-brasses')return brassesFigures(Object.assign(out,when));
    return useful(out) ? Object.assign(out,when) : null;
}

export async function alpineReport(id, documentFor, signal, now=Date.now()) {
    if (!id || id.startsWith('fond-') || ['le-saleve-la-croisette','lullin-col-du-feu','vallorcine'].includes(id)) return null;
    const slug = liftIds.get(id);
    const safe = async fn => {try { return await fn(); } catch { return null; }};
    if(id==='les-brasses')return safe(async()=>radarReport(
        await documentFor.json('https://liftradar.eu/json/fr/'+slug+'.json',signal),id,now));
    const [ski,berg,radar] = await Promise.all([
        safe(async()=>skiReport(await documentFor.text(skiinfo,signal),id,now)),
        bergIds.has(id) && safe(async()=>bergReport(await documentFor.text(bergfex,signal),id,now)),
        slug && safe(async()=>radarReport(await documentFor.json('https://liftradar.eu/json/fr/'+slug+'.json',signal),id,now))
    ]);
    // Keep counters and measurements from a single bulletin. Calendar dates
    // can be attached separately, retaining the planning source credit.
    const best = [radar,berg,ski].filter(useful).sort((a,b)=>b.reportedAt.localeCompare(a.reportedAt))[0];
    if (!best) return ski;
    if (ski?.seasonStart && best !== ski) {
        best.seasonStart = ski.seasonStart;
        best.seasonEnd = ski.seasonEnd;
        best.credits.push(...ski.credits);
    }
    return best;
}
