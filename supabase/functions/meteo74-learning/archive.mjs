// Fixed 24 h and 72 h leads for each verification hour, never a later run.
const models = [
    'meteofrance_arome_france', 'meteofrance_arome_france_hd', 'meteofrance_arpege_europe',
    'meteoswiss_icon_ch2', 'icon_seamless', 'gfs_seamless', 'ecmwf_ifs025'
];
const variables = [
    'temperature_2m_previous_day1', 'precipitation_previous_day1',
    'temperature_2m_previous_day3', 'precipitation_previous_day3'
];
const batchSize = 12;
const inside = (x, min, max) => Number.isFinite(x) && x >= min && x <= max;

function request(day, batch) {
    const params = new URLSearchParams({
        latitude: batch.map(s => s.lat).join(','),
        longitude: batch.map(s => s.lon).join(','),
        elevation: batch.map(s => s.z).join(','),
        models: models.join(','), hourly: variables.join(','),
        start_date: day, end_date: day, timezone: 'GMT', timeformat: 'unixtime'
    });
    return 'https://previous-runs-api.open-meteo.com/v1/forecast?' + params;
}

function checked(row, site, midnight) {
    const h = row?.hourly, units = row?.hourly_units;
    if (row?.utc_offset_seconds !== 0 || units?.time !== 'unixtime' ||
        !Array.isArray(h?.time) || h.time.length !== 24 ||
        !h.time.every((t, i) => t === midnight + 3600 * i)) return null;
    // Open-Meteo returns the grid centre. Allow a small horizontal offset,
    // but require the requested station elevation for the downscaled series.
    if (!inside(row.elevation, site.z - 1, site.z + 1) ||
        !inside(row.latitude, -90, 90) || !inside(row.longitude, -180, 180) ||
        Math.hypot((row.latitude - site.lat) * 111.2, (row.longitude - site.lon) * 77.25) > 8) return null;
    let valid = false, hourly = h;
    for (const model of models) for (const variable of variables) {
        const key = variable + '_' + model, values = h[key];
        if (values == null) continue;
        if (!Array.isArray(values) || values.length !== 24) return null;
        const temperature = variable.startsWith('temperature');
        for (let i = 0; i < values.length; i++) {
            const value = values[i];
            // Short-range models legitimately return 24 nulls at 72 h.
            if (value === null) continue;
            if (units[key] !== (temperature ? '°C' : 'mm')) return null;
            if (temperature ? inside(value, -90, 60) : inside(value, 0, 400)) valid = true;
            else {
                // A spurious negative accumulation occasionally occurs
                // in IFS. Lose that sample only, not a whole station-day.
                if (hourly === h) hourly = {...h};
                if (hourly[key] === values) hourly[key] = values.slice();
                hourly[key][i] = null;
            }
        }
    }
    if (!valid) return null;
    return hourly === h ? row : {...row, hourly};
}

function ordered(response, batch, midnight) {
    const rows = Array.isArray(response) ? response : [response];
    const result = Array(batch.length).fill(null), seen = new Set();
    // The provider omits the zero index. Infer that one index only when
    // all locations arrived and every other index is unambiguous.
    const complete = rows.length === batch.length &&
        rows.filter(row => row?.location_id === undefined).length === 1 &&
        batch.every((_, id) => id === 0 || rows.some(row => row?.location_id === id));
    for (const row of rows) {
        const id = complete && row?.location_id === undefined ? 0 : row?.location_id;
        if (!Number.isInteger(id) || id < 0 || id >= batch.length) continue;
        result[id] = seen.has(id) ? null : checked(row, batch[id], midnight);
        seen.add(id);
    }
    return result;
}

export async function forecasts(day, sites, getJSON) {
    const epoch = Date.parse(day + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(epoch) ||
        new Date(epoch).toISOString().slice(0, 10) !== day) throw new RangeError('Jour UTC invalide');
    if (!Array.isArray(sites) || sites.length > 45 ||
        !sites.every(s => typeof s?.id === 'string' && s.id.length > 0 &&
            inside(s.lat, -90, 90) && inside(s.lon, -180, 180) && inside(s.z, 1, 5000)) ||
        new Set(sites.map(s => s.id)).size !== sites.length) throw new RangeError('Stations invalides');
    const result = Array(sites.length).fill(null);
    let next = 0;
    async function worker() {
        while (next < sites.length) {
            const start = next;
            next += batchSize;
            const batch = sites.slice(start, start + batchSize);
            try {
                const response = await getJSON(request(day, batch));
                if (response?.error) throw new Error('Archive indisponible');
                const rows = ordered(response, batch, epoch / 1000);
                rows.forEach((row, i) => { result[start + i] = row; });
            } catch (error) {
                next = sites.length; // Do not schedule more requests after an error.
                throw error;
            }
        }
    }
    await Promise.all([worker(), worker()]);
    return result;
}
