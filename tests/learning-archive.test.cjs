'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const client = import('../supabase/functions/meteo74-learning/archive.mjs');
const day = '2026-12-28';
const midnight = Date.UTC(2026, 11, 28) / 1000;
const temperature = 'temperature_2m_previous_day1_meteofrance_arome_france';
const rain = 'precipitation_previous_day3_meteofrance_arpege_europe';
const unavailable = 'precipitation_previous_day3_meteofrance_arome_france';
function sites(count) {
    return Array.from({length: count}, (_, i) =>
        ({id: String(74000000 + i), lat: 46 + i / 1000, lon: 6 + i / 1000, z: 450 + 5 * i}));
}
function row(site, id) {
    return {
        ...(id === 0 ? {} : {location_id: id}), latitude: site.lat + .001, longitude: site.lon,
        elevation: site.z, utc_offset_seconds: 0,
        hourly_units: {time: 'unixtime', [temperature]: '°C', [rain]: 'mm', [unavailable]: 'mm'},
        hourly: {
            time: Array.from({length: 24}, (_, h) => midnight + h * 3600),
            [temperature]: Array(24).fill(-1.5), [rain]: Array(24).fill(0),
            [unavailable]: Array(24).fill(null)
        }
    };
}

test('Archive UTC à 24 et 72 heures distinguant la pluie absente des données manquantes', async () => {
    const {forecasts} = await client;
    const points = sites(1), original = row(points[0], 0);
    original.hourly[rain][7] = null;
    const result = await forecasts(day, points, async url => {
        const {origin, pathname, searchParams: q} = new URL(url);
        assert.equal(origin + pathname, 'https://previous-runs-api.open-meteo.com/v1/forecast');
        assert.equal(q.get('timeformat'), 'unixtime');
        assert.equal(q.get('timezone'), 'GMT');
        assert.equal(q.get('start_date'), day);
        assert.equal(q.get('end_date'), day);
        assert.deepEqual(q.get('models').split(','), [
            'meteofrance_arome_france', 'meteofrance_arome_france_hd', 'meteofrance_arpege_europe',
            'meteoswiss_icon_ch2', 'icon_seamless', 'gfs_seamless', 'ecmwf_ifs025'
        ]);
        assert.deepEqual(q.get('hourly').split(','), [
            'temperature_2m_previous_day1', 'precipitation_previous_day1',
            'temperature_2m_previous_day3', 'precipitation_previous_day3'
        ]);
        return structuredClone(original);
    });
    assert.deepEqual(result, [original]);
});

test('Quarante-cinq stations, lots de douze, deux requêtes simultanées et indices propres à chaque lot', async () => {
    const {forecasts} = await client;
    const points = sites(45), sizes = [];
    let active = 0, peak = 0;
    const result = await forecasts(day, points, async url => {
        const q = new URL(url).searchParams;
        const heights = q.get('elevation').split(',').map(Number);
        const batch = heights.map(z => points.find(p => p.z === z));
        assert.equal(q.get('latitude'), batch.map(p => p.lat).join(','));
        assert.equal(q.get('longitude'), batch.map(p => p.lon).join(','));
        sizes.push(heights.length);
        peak = Math.max(peak, ++active);
        await new Promise(resolve => setTimeout(resolve, heights[0] === 450 ? 15 : 1));
        active--;
        return batch.map(row).reverse();
    });
    assert.equal(peak, 2);
    assert.deepEqual(sizes, [12, 12, 12, 9]);
    assert.deepEqual(result.map(r => r.elevation), points.map(p => p.z));
    assert.deepEqual(result.map(r => r.location_id ?? 0), points.map((_, i) => i % 12));
});

test('Un lot incomplet, en désordre ou ambigu ne réattribue aucune mesure', async () => {
    const {forecasts} = await client;
    const points = sites(4).map(s => ({...s, z: 450})), r = points.map(row);
    const check = payload => forecasts(day, points, async () => payload);
    assert.deepEqual(await check([r[2], r[0], r[3]]), [null, null, r[2], r[3]]);
    assert.deepEqual(await check([r[1], r[1], r[2], r[3]]), [null, null, r[2], r[3]]);
    assert.deepEqual(await check([r[0], {...r[1], location_id: undefined}, r[2], r[3]]),
        [null, null, r[2], r[3]]);
    assert.deepEqual(await check([{...r[1], location_id: '1'}, {...r[0], location_id: 0},
        {...r[2], location_id: -1}, {...r[3], location_id: 4}]), [{...r[0], location_id: 0}, null, null, null]);
});

test('Altitude, position, horodatage, unités et bornes sont contrôlés par station', async () => {
    const {forecasts} = await client;
    const points = sites(2), [ok, base] = points.map(row);
    for (const corrupt of [
        r => r.elevation += 250, r => r.latitude += 1, r => r.utc_offset_seconds = 3600,
        r => r.hourly.time[4] = r.hourly.time[3], r => r.hourly.time.shift(),
        r => r.hourly_units[temperature] = '°F', r => r.hourly_units[rain] = 'inch',
        r => r.hourly[temperature].pop()
    ]) {
        const bad = structuredClone(base);
        corrupt(bad);
        assert.deepEqual(await forecasts(day, points, async () => [ok, bad]), [ok, null]);
    }
});

test('Un échantillon invalide disparaît sans effacer les autres mesures ni devenir un zéro', async () => {
    const {forecasts} = await client;
    const points = sites(1), original = row(points[0], 0);
    original.hourly[rain][0] = -.03;
    original.hourly[rain][1] = '3';
    original.hourly[temperature][2] = 900;
    const [result] = await forecasts(day, points, async () => original);
    assert.deepEqual(result.hourly[rain].slice(0, 3), [null, null, 0]);
    assert.deepEqual(result.hourly[temperature].slice(0, 3), [-1.5, -1.5, null]);
    assert.equal(original.hourly[rain][0], -.03);
});

test('Les entrées invalides échouent avant tout accès au réseau', async () => {
    const {forecasts} = await client;
    let calls = 0;
    const get = async () => { calls++; };
    assert.deepEqual(await forecasts(day, [], get), []);
    for (const [date, points] of [['2026-02-29', sites(1)], ['2026-2-2', sites(1)],
        [day, sites(46)], [day, [...sites(1), ...sites(1)]], [day, [{...sites(1)[0], z: NaN}]]]) {
        await assert.rejects(forecasts(date, points, get), RangeError);
    }
    assert.equal(calls, 0);
});

test('Une erreur de quota ne déclenche ni reprise ni lot supplémentaire', async () => {
    const {forecasts} = await client;
    let calls = 0;
    await assert.rejects(forecasts(day, sites(45), async () => {
        calls++;
        throw Error('HTTP 429');
    }), /HTTP 429/);
    assert.equal(calls, 2);
    await assert.rejects(forecasts(day, sites(1), async () => ({error: true})), /indisponible/);
});
