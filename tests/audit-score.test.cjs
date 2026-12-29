'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const client = import('../supabase/functions/meteo74-audit/score.mjs');
const day = '2026-12-27', start = Date.parse(day + 'T00:00:00Z') / 1000;
const run = (fc, obs, date = day) => client.then(({score}) => score(date, fc, obs));
const iso = seconds => new Date(seconds * 1000).toISOString();
const station = '74256001', version = '0.10.75';
function hour(h = 12, values = [6, 0.1, 36, 76, 49], raw = [3, 0, 40, 71, 51]) {
    return [start + h * 3600, ...values, 61, 90, 0, 'rain', 800, 0, 0, 75, ...raw];
}
function forecast(patch = {}) {
    return {station, version, lat: 45.931667, lon: 6.640333, z: 542, cycle: iso(start), issued_at: iso(start),
        start_at: start, profile_day: '2026-12-24', hours: [hour()], ...patch};
}
function obs(h = 12, patch = {}) {
    return {NUM_POSTE: Number(station), AAAAMMJJHH: 2026122700 + h, LAT: 45.931667, LON: 6.640333, ALTI: 542,
        T: 5, QT: 1, RR1: 0.1, QRR1: 0, FF: 10, QFF: 0, FXI3S: 20, QFXI3S: 1, STATUS_FXI3S: 0,
        U: 50, QU: 1, ...patch};
}

test('hourly pairs, corrected and raw sums, units, ties and measured gusts', async () => {
    const result = await run([forecast()], [obs()]);
    assert.deepEqual(result, {day, rows: [{
        station, version, lead: '0-12',
        temp: {n: 1, abs: 1, rawAbs: 2, bias: 1, rawBias: -2, better: 1, worse: 0,
            frost: 0, miss: 0, falseFrost: 0, rawMiss: 0, rawFalseFrost: 0},
        precip: {n: 1, abs: 0, rawAbs: 0.1, bias: 0, rawBias: -0.1, better: 1, worse: 0,
            wet: 1, miss: 0, falseWet: 0, rawMiss: 1, rawFalseWet: 0},
        wind: {n: 1, abs: 0, rawAbs: 4, bias: 0, rawBias: 4, better: 1, worse: 0},
        gust: {n: 1, abs: 4, rawAbs: 1, bias: 4, rawBias: -1, better: 0, worse: 1},
        humidity: {n: 1, abs: 1, rawAbs: 1, bias: -1, rawBias: 1, better: 0, worse: 0}
    }]});
    assert.deepEqual(await run([forecast()], [Object.fromEntries(
        Object.entries(obs()).map(([k, v]) => [k, String(v)]))]), result);
});

test('precipitation threshold includes 0.1 mm, with both kinds of errors and dry hours', async () => {
    const samples = [[0.1, 0.1, 0], [1, 0.09, 1], [0, 0.1, 0], [0, 0, 0.2], [0.09, 0, 0]];
    const hours = samples.map(([, c, r], i) => hour(i + 1, [5, c, 0, 0, 0], [5, r, 0, 0, 0]));
    const {rows} = await run([forecast({hours})], samples.map(([RR1], i) => obs(i + 1, {RR1})));
    assert.deepEqual(rows[0].precip, {n: 5, abs: 1.1, rawAbs: 0.39, bias: -0.9, rawBias: 0.01,
        better: 2, worse: 2, wet: 2, miss: 1, falseWet: 1, rawMiss: 1, rawFalseWet: 1});
});

test('MF flags, measured gust status and nulls are checked independently for each metric', async () => {
    for (const invalid of [null, undefined, '', ' ', false, [], NaN, 2, 9]) {
        const flags = {QT: invalid, QRR1: invalid, QU: invalid, QFF: invalid, QFXI3S: invalid};
        assert.deepEqual((await run([forecast()], [obs(12, flags)])).rows, []);
        const {rows} = await run([forecast()], [obs(12, {STATUS_FXI3S: invalid, T: null})]);
        assert.deepEqual(Object.keys(rows[0]).sort(), ['humidity', 'lead', 'precip', 'station', 'version', 'wind']);
    }
    const {rows} = await run([forecast()], [obs(12, {T: '', U: 101, FF: -1, STATUS_FXI3S: 1, RR1: 0})]);
    assert.deepEqual(Object.keys(rows[0]).sort(), ['lead', 'precip', 'station', 'version']);
    assert.equal(rows[0].precip.wet, 0);
    const bad = {T: 75, RR1: -0.1, U: -1, FF: '', FXI3S: null};
    assert.deepEqual((await run([forecast()], [obs(12, bad)])).rows, []);
});

test('both forecasts must exist for that variable and hour', async () => {
    const sample = hour(12, [null, 0.1, 0, 6, 105], [5, -1, Infinity, 4, 50]);
    const {rows} = await run([forecast({hours: [sample]})], [obs()]);
    assert.deepEqual(Object.keys(rows[0]).sort(), ['gust', 'lead', 'station', 'version']);
    assert.deepEqual((await run([forecast({hours: [hour().slice(0, 14)]})], [obs()])).rows, []);
});

test('effective issuance excludes overlapping RR1, FXI3S and 10 minute FF periods', async () => {
    const keys = async issued_at => {
        const {rows} = await run([forecast({issued_at})], [obs()]);
        return Object.keys(rows[0] ?? {}).filter(k => rows[0][k].n);
    };
    assert.deepEqual(await keys(day + 'T11:00:00Z'), ['temp', 'precip', 'wind', 'gust', 'humidity']);
    assert.deepEqual(await keys(day + 'T11:00:00.000001+00:00'), ['temp', 'wind', 'humidity']);
    assert.deepEqual(await keys(day + 'T12:50:00+01:00'), ['temp', 'wind', 'humidity']);
    assert.deepEqual(await keys(day + 'T11:50:00.001Z'), ['temp', 'humidity']);
    assert.deepEqual(await keys(day + 'T12:00:00Z'), []);
    assert.deepEqual(await keys(day + 'T12:30:00Z'), []);
});

test('actual lead boundaries, distinct cycles, station and version groups', async () => {
    const fc = [12, 24, 48, 72, 120, 168, 169].flatMap(h => [0, 1].map(offset => {
        const issued = start + (12 - h) * 3600 - offset;
        return forecast({cycle: iso(issued - 3600), issued_at: iso(issued)});
    }));
    fc.push(forecast({station: '74083002'}), forecast({version: '0.10.76'}));
    const {rows} = await run(fc, [obs(), obs(12, {NUM_POSTE: 74083002})]);
    assert.equal(rows.length, 9);
    assert.deepEqual(rows.filter(r => r.station === station && r.version === version).map(r => [r.lead, r.temp.n]),
        [['0-12', 1], ['12-24', 2], ['24-48', 2], ['48-72', 2], ['72-120', 2], ['120-168', 2], ['168+', 3]]);
});

test('UTC day only, exact site and altitude, valid cycles and hourly timestamps', async () => {
    for (const patch of [{ALTI: 543}, {LAT: 45.931668}, {LON: 6.640334}, {AAAAMMJJHH: 2026122612},
        {AAAAMMJJHH: 2026122812}, {AAAAMMJJHH: 2026122724}, {AAAAMMJJHH: null}, {NUM_POSTE: 74083002}]) {
        assert.deepEqual((await run([forecast()], [obs(12, patch)])).rows, []);
    }
    for (const patch of [{cycle: null}, {cycle: iso(start + 1)}, {issued_at: '2026-12-27T00:00'},
        {issued_at: '2026-02-31T12:00:00Z'}, {start_at: start + 13 * 3600}, {version: ''},
        {hours: [hour(11.5), hour(13), hour(24)]}, {hours: null}]) {
        assert.deepEqual((await run([forecast(patch)], [obs()])).rows, []);
    }
    assert.deepEqual((await run([forecast()], [obs()], '2026-02-31')).rows, []);
    assert.deepEqual((await run(null, null)).rows, []);
    const fc = forecast({cycle: iso(start - 3600), issued_at: iso(start - 3600), hours: [hour(0), hour(23)]});
    assert.equal((await run([fc], [obs(0), obs(23)])).rows.length, 2);
});

test('deduplicate identical samples and reject conflicts in either input order', async () => {
    const f = forecast(), o = obs();
    assert.deepEqual(await run([f, forecast()], [o, obs()]), await run([f], [o]));
    const alternative = forecast({hours: [hour(12, [8, 0, 0, 0, 0])]});
    for (const fc of [[f, alternative], [alternative, f, f], [forecast({hours: [...f.hours, ...alternative.hours]})]]) {
        assert.deepEqual((await run(fc, [o])).rows, []);
    }
    assert.deepEqual((await run([f], [o, obs(12, {T: 6}), o])).rows, []);
});

test('two daily runs across 18 stations keep the aggregate compact without coordinates or samples', async () => {
    const fc = [], observations = [];
    for (let i = 0; i < 18; i++) {
        const id = 74000001 + i;
        for (let h = 0; h < 24; h++) observations.push(obs(h, {NUM_POSTE: id}));
        for (let j = 0; j < 20; j++) {
            const cycle = iso(start - j * 12 * 3600);
            fc.push(forecast({station: String(id), cycle, issued_at: cycle, hours: Array.from({length: 24}, (_, h) => hour(h))}));
        }
    }
    const result = await run(fc, observations), json = JSON.stringify(result);
    assert.equal(result.rows.length, 18 * 7);
    assert.equal(result.rows.reduce((n, r) => n + r.temp.n, 0), 18 * (20 * 24 - 1));
    assert.ok(Buffer.byteLength(json) < 150000);
    assert.doesNotMatch(json, /LAT|lat|lon|issued_at|cycle|hours|ALTI|45\.931667/);
});

test('subzero threshold, false alarms at 0°C and missed freezing air', async () => {
    const hours = [hour(1, [0,0,0,0,0], [-1]), hour(2, [-1,0,0,0,0], [0]), hour(3, [-1,0,0,0,0], [1])];
    const {rows} = await run([forecast({hours})], [obs(1,{T:-1}), obs(2,{T:0}), obs(3,{T:-0.1})]);
    const {frost,miss,falseFrost,rawMiss,rawFalseFrost} = rows[0].temp;
    assert.deepEqual([frost,miss,falseFrost,rawMiss,rawFalseFrost], [2,1,1,1,0]);
});
