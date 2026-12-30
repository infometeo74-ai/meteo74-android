'use strict';
// Offline point replay, not an archived run at a fixed lead. See VALIDATION.md.
// node validation/replay-snow.cjs WEB Q_74.csv.gz MONTH.json [MONTH.json ...]
// Optional DAYS=5 compares total depth from an initially bare ground.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {gunzipSync} = require('node:zlib');
const path = require('node:path');
const {loadGrid} = require('./build-audit-terrain.cjs');
const [root, archive, ...months] = process.argv.slice(2);
assert(root && archive && months.length, 'WEB, fichier quotidien et données de modèles requis');
const web = path.resolve(root);
const F = require(path.join(web, 'forecast-clouds.js'));
const S = require(path.join(web, 'forecast-snow.js'));
const sites = [
    {id:'74056400', lat:45.923333, lon:6.867333, z:1043},
    {id:'74286400', lat:46.315333, lon:6.673333, z:790}
];
const days = Number(process.env.DAYS ?? 1);
assert([1,5].includes(days));
const lead = days*24;
const field = days === 1 ? 'HNEIGEF' : 'NEIGETOT06';
const observations = new Map();
const [header, ...lines] = gunzipSync(fs.readFileSync(archive)).toString().replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/);
const cols = header.split(';');
const fields = ['NUM_POSTE','AAAAMMJJ','LAT','LON','ALTI',field,'Q'+field].map(k => cols.indexOf(k));
assert(!fields.includes(-1));
for (const line of lines) {
    const row = line.split(';');
    const [id, date, lat, lon, z, depth, flag] = fields.map(i => row[i]);
    const p = sites.find(s => s.id === id);
    if (!p || !['0','1'].includes(flag) || !depth || !(+depth >= 0)) continue;
    if (+lat !== p.lat || +lon !== p.lon || +z !== p.z) continue;
    const key = id + '-' + date;
    assert(!observations.has(key));
    observations.set(key, +depth);
}
assert(observations.size);

function slice(row, first, last, primary) {
    const hourly = {}, hourly_units = {};
    for (const [k,v] of Object.entries(row.hourly)) {
        if (k !== 'time' && k.endsWith('_best_match') !== primary) continue;
        const key = k.replace(/_best_match$/, '');
        hourly[key] = v.slice(first, last);
        hourly_units[key] = row.hourly_units[k];
    }
    return {hourly, hourly_units, elevation:row.elevation};
}

// Each archive covers a month and the first day of the following
// month (for 06 UTC). Merge only contiguous archives, removing overlaps.
function blocks() {
    const groups = [];
    for (const month of months) {
        const rows = JSON.parse(fs.readFileSync(month));
        assert.equal(rows.length, sites.length);
        for (const [k,row] of rows.entries()) {
            const p = sites[k], times = row.hourly.time;
            assert.equal(row.elevation, p.z);
            assert(Math.abs(row.latitude-p.lat)<.03 && Math.abs(row.longitude-p.lon)<.03);
            assert.equal(times[0]%86400, 0);
            assert(times.every((t,i) => t === times[0] + i*3600));
        }
        assert.deepEqual(rows[0].hourly.time, rows[1].hourly.time);
        const last = groups.at(-1);
        const gap = last && rows[0].hourly.time[0] - last[0].hourly.time.at(-1);
        if (!last || gap > 3600) groups.push(rows);
        else {
            assert.equal(gap,-23*3600);
            rows.forEach((row,k)=>{
                assert.deepEqual(row.hourly_units,last[k].hourly_units);
                for (const [key,values] of Object.entries(row.hourly)) {
                    last[k].hourly[key].splice(-24,24,...values);
                }
            });
        }
    }
    return groups;
}

async function replay() {
    global.MeteoTerrain = await loadGrid(fs.readFileSync(path.join(web,'assets/alps.bin')));
    console.log('poste,date_utc,altitude_m,observe_cm,estime_cm');
    const done = new Set();
    for (const rows of blocks()) {
        for (const [index,p] of sites.entries()) {
            const row = rows[index], times = row.hourly.time;
            for (let i=6; i+lead+2<times.length; i+=24) {
                const start = times[i], date = new Date(start*1000).toISOString().slice(0,10);
                const key = p.id + '-' + date.replaceAll('-','');
                if (days>1 && observations.get(key)!==0) continue;
                const end = new Date(times[i+lead]*1000).toISOString().slice(0,10);
                const target = days===1 ? key : p.id + '-' + end.replaceAll('-','');
                if (!observations.has(target)) continue;
                assert(!done.has(key));
                done.add(key);
                // Keep 5 hours for recent valley weather, 6 for the soil and
                // two after the observation to complete the episode window.
                const data = slice(row,i-6,i+lead+3,true);
                data.current = {time:start};
                const m = F.withHistory(slice(row,i-5,i+lead+3,false),lead+3);
                assert(F.snowGuidance.aligned(data,m));
                F.check(data,m,null,p);
                const series = S.series(data,m,start*1000,p);
                assert.equal(series.support[lead],lead,'Modèles incomplets ' + key);
                const value = S.depth(S.atHour(series,lead),p.z);
                assert(Number.isFinite(value));
                console.log([p.id,date,p.z,observations.get(target),value.toFixed(5)].join(','));
            }
        }
    }
    assert(done.size);
}
replay().catch(e=>{console.error(e);process.exitCode=1;});
