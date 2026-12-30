import {sites, sample} from './terrain.mjs';

const fields = ['temperature_2m', 'precipitation', 'wind_speed_10m', 'wind_gusts_10m', 'relative_humidity_2m',
    'weather_code', 'cloud_cover', 'sunshine_duration', 'localPhase', 'snowfall_height',
    'snowfall', 'thunderRisk', 'precipitation_probability'];
const units = ['°C', 'mm', 'km/h', 'km/h', '%', 'wmo code', '%', 's', null, 'm', 'cm', null, '%'];
const place = s => ({name: s.name, latitude: s.lat, longitude: s.lon, ground: s.z, elevation: s.z});
const point = s => ({lat: s.lat, lon: s.lon, ground: s.z});
const hour = 3600000;
const storage = {get: () => null, set() {}, remove() {}};

function primaryURL(C, batch) {
    const url = new URL(C.forecastURL(place(batch[0]), true));
    for (const [param, key] of [['latitude','lat'], ['longitude','lon'], ['elevation','z']]) {
        url.searchParams.set(param, batch.map(s => s[key]).join(','));
    }
    return url.href;
}

function indexed(response, batch) {
    const rows = Array.isArray(response) ? response : [response];
    if (rows.length !== batch.length) throw Error('Lot incomplet');
    const ordered = [];
    for (const row of rows) {
        // Open-Meteo omits the zero location_id. No implicit renumbering.
        const id = row?.location_id ?? 0;
        if (!Number.isInteger(id) || !batch[id] || ordered[id]) throw Error('Identifiant de prévision invalide');
        ordered[id] = row;
    }
    return ordered;
}

function matches(s, data) {
    if (data?.elevation !== s.z || !Number.isFinite(data.latitude) || !Number.isFinite(data.longitude) ||
        Math.hypot((data.latitude-s.lat)*111.2, (data.longitude-s.lon)*77.25) > 8) return false;
    const time = data.hourly?.time;
    return data.hourly_units?.time === 'unixtime' && Array.isArray(time) && time.length >= 240 &&
        time.every((t,i) => Number.isSafeInteger(t) && t % 3600 === 0 && (!i || t === time[i-1]+3600));
}

async function runSite(e, s, primary, model, cycleStart) {
    if (!matches(s, primary) || !matches(s, model) || model.hourly.time[0] !== cycleStart / 1000 ||
        !units.every((u, k) => !u || primary.hourly_units[fields[k]] === u)) return null;
    const raw = primary.hourly;
    // The WebView trims and mutates its own copy. Keep the baseline intact.
    // No phone cache, observation anchor, local time conversion or personal location.
    const C = e.MeteoCore;
    const store = e.MeteoWeatherStore.create({
        C, storage, ground: () => s.z, online: () => true,
        fetchJSON: () => structuredClone(primary),
        clouds: {check: e.ForecastClouds.check, compare: () => new Map([[s.lat + ',' + s.lon, model]])}
    });
    const row = await store.ensureWeather(place(s), true);
    if (!row?.data?.skyCompared) return null;
    const h = row.data.hourly, hours = [];
    for (const [i, t] of h.time.entries()) {
        if (t <= cycleStart / 1000 || t !== raw.time[i]) continue;
        hours.push([t, ...fields.map(k => h[k]?.[i] ?? null), ...fields.slice(0,5).map(k => raw[k]?.[i] ?? null),
            h.cloud_cover_low?.[i] ?? null, h.lowAllowed?.[i] ?? null, h.skySunshine?.[i] ?? null,
            h.wet_bulb_temperature_2m?.[i] ?? null, h.freezing_level_height?.[i] ?? null,
            h.cape?.[i] ?? null, h.sunThroughCloud?.[i] ?? null, raw.weather_code?.[i] ?? null]);
    }
    return hours.length >= 210 ? hours : null;
}

export async function capture({engine, version, digest}, report, cycleStart, done, getJSON, insert) {
    const todo = sites.filter(s => !done.has(s.id));
    if (!todo.length) return {saved: 0, missing: 0};
    const e = engine();
    e.MeteoTerrain = {sample};
    await e.MeteoLearning.init({storage, service: {base: ''}, fetchJSON: () => report});
    const C = e.MeteoCore, S = e.ForecastClouds;
    const needsExtra = s => e.MeteoLearning.needsArpege([point(s)], C.forecastAltitude);
    let saved = 0;
    // Group only requests that would select identical models on the phone.
    for (const extra of [false, true]) {
        const group = todo.filter(s => needsExtra(s) === extra);
        for (let k=0; k<group.length; k+=6) {
            const batch = group.slice(k,k+6), points = batch.map(point);
            const [base, members] = await Promise.all([
                getJSON(primaryURL(C, batch)),
                getJSON(S.url(points, true, 240)).catch(error => {
                    if (![400,422].includes(error?.status)) throw error;
                    return getJSON(S.url(points, true, 240, false));
                })
            ]);
            const a = indexed(base,batch), b = indexed(members,batch).map(row => S.withHistory(row,240)), rows = [];
            for (const [i,s] of batch.entries()) {
                const hours = await runSite(e,s,a[i],b[i],cycleStart);
                if (!hours) continue;
                const match = e.MeteoLearning.match(s,s.z);
                rows.push({station: s.id, lat: s.lat, lon: s.lon, z: s.z, version, digest,
                    profile_day: match ? report.through : null, profile_station: match?.site.id ?? null,
                    cycle: new Date(cycleStart).toISOString(), start_at: b[i].hourly.time[0], hours});
            }
            if (rows.length) await insert(rows);
            saved += rows.length;
        }
    }
    return {saved, missing: todo.length-saved};
}

export const cycleAt = now => Math.floor(now/hour)*hour;
