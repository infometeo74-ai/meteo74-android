'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const clouds = require('../app/src/main/assets/web/forecast-clouds.js');
const file = '../supabase/functions/meteo74-audit/terrain.mjs';
const sha256 = value => createHash('sha256').update(value).digest('hex');

test('Audit météo · les altitudes des postes H_74 restent distinctes du relief moyen', async () => {
    const {sites, sample} = await import(file);
    assert.deepEqual(sites.map(s => s.id), [
        '74256001', '74083002', '74236002', '74056001', '74056005', '74119002',
        '74119003', '74258002', '74014002', '74014004', '74042003', '74087001',
        '74136005', '74182001', '74285002', '74056006', '74211002', '74063002'
    ]);
    assert.deepEqual(sites.map(s => s.z), [
        542, 1183, 1833, 1042, 1500, 395, 725, 785, 1151, 1611, 453, 452, 1430, 455, 452, 3845, 747, 1155
    ]);
    const peak = sites.find(s => s.id === '74056006');
    assert.equal(Math.round(sample(peak.lat, peak.lon, 9).z), 3732);
    assert.equal(sample(peak.lat, peak.lon, 8), null);
    assert.equal(sample(NaN, peak.lon, 9), null);
    assert.equal(sample(peak.lat + 0.00001, peak.lon, 9), null);
});

test('Audit météo · les 450 lectures du moteur concordent avec le relief embarqué', async t => {
    const {sites, sample} = await import(file);
    const pack = fs.readFileSync(require.resolve('../app/src/main/assets/web/assets/alps.bin'));
    assert.ok(fs.readFileSync(require.resolve(file), 'utf8').includes(sha256(pack)), 'Régénérer terrain.mjs');
    const previous = globalThis.MeteoTerrain;
    t.after(() => {globalThis.MeteoTerrain = previous;});
    const heights = [];
    globalThis.MeteoTerrain = {sample(lat, lon, level) {
        assert.equal(level, 9);
        const cell = sample(lat, lon, level);
        assert.ok(Number.isFinite(cell?.z), [lat, lon].join(','));
        heights.push(Math.round(cell.z * 10));
        return cell;
    }};
    for (const site of sites) {
        const count = heights.length;
        globalThis.MeteoTerrain.sample(site.lat, site.lon, 9);
        clouds.check({elevation: site.z, hourly: {time: []}}, null, null, site);
        assert.equal(heights.length - count, 25);
    }
    // Recorded from terrain-grid.js with the 16 original WebP tiles, in
    // decimetres. Run build-audit-terrain.cjs --check for full precision.
    assert.equal(sha256(JSON.stringify(heights)), '3777e02c005b1f4608b0147d3b8ba714f7e6b84d3c89ea4d3c708dab8ff72304');
});
