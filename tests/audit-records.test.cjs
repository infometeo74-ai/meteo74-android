'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const client = import('../supabase/functions/meteo74-audit/records.mjs');
const day = '2026-12-27';
const id = 'ecc5739f-2e98-4600-a1c4-79e05a7991c9';
const item = (id, name) => ({id, url: 'https://example.org/BASE/HOR/' + name + '.csv.gz'});
const catalog = {data: [item(id, 'H_74_latest-2025-2026')]};
const records = (date, get) => client.then(({observations}) => observations(date, get));
const fields = 'NUM_POSTE,LAT,LON,ALTI,AAAAMMJJHH,T,QT,RR1,QRR1,FF,QFF,FXI3S,QFXI3S,STATUS_FXI3S,U,QU';

function page(url) {
    const q = new URL(url).searchParams;
    const first = Number(q.get('AAAAMMJJHH__greater')), last = Number(q.get('AAAAMMJJHH__less'));
    assert.equal(last, first + 3);
    const data = [];
    for (let hour = last; hour >= first; hour--) {
        data.push({
            NUM_POSTE: 74014002, LAT: 46.024667, LON: 6.644, ALTI: 1151,
            AAAAMMJJHH: hour, T: -1.5, QT: 2, RR1: hour === first ? 0 : null, QRR1: 1,
            FF: hour === first ? 0 : null, QFF: 1, FXI3S: 4.5, QFXI3S: 1, STATUS_FXI3S: 1,
            U: 95, QU: 9
        });
    }
    return {data, links: {next: null}, meta: {page: 1, total: data.length, page_size: 200}};
}

test('Audit MF sur 24 heures UTC, sans altérer les scores qualité, les valeurs absentes ou les rafales calculées', async () => {
    const windows = [];
    let active = 0, peak = 0, calls = 0;
    const rows = await records(day, async url => {
        const {origin, pathname, searchParams: q} = new URL(url);
        if (++calls === 1) {
            assert.equal(origin + pathname, 'https://www.data.gouv.fr/api/2/datasets/6569b4473bedf2e7abad3b72/resources/');
            assert.equal(q.get('q'), 'HOR_departement_74_periode');
            return catalog;
        }
        assert.equal(origin + pathname, 'https://tabular-api.data.gouv.fr/api/resources/' + id + '/data/');
        assert.equal(q.get('columns'), fields);
        assert.equal(q.get('page_size'), '200');
        windows.push(Number(q.get('AAAAMMJJHH__greater')));
        peak = Math.max(peak, ++active);
        await new Promise(resolve => setImmediate(resolve));
        active--;
        const result = page(url);
        result.data.push({...result.data[0]}, {...result.data[3], NUM_POSTE: 74014004, STATUS_FXI3S: 0});
        result.meta.total += 2;
        return result;
    });
    assert.equal(calls, 7);
    assert.ok(peak <= 3);
    assert.deepEqual(windows, [0,4,8,12,16,20].map(h => 2026122700 + h));
    assert.equal(rows.length, 30);
    assert.deepEqual(rows.filter(r => r.NUM_POSTE === 74014002).map(r => r.AAAAMMJJHH),
        Array.from({length: 24}, (_, h) => 2026122700 + h));
    assert.equal(rows[0].NUM_POSTE, 74014002);
    assert.equal(rows[1].NUM_POSTE, 74014004);
    assert.equal(rows[0].STATUS_FXI3S, 1);
    assert.equal(rows[1].STATUS_FXI3S, 0);
    assert.equal(rows[0].T, -1.5);
    assert.equal(rows[0].QT, 2);
    assert.equal(rows[0].QU, 9);
    assert.equal(rows[0].RR1, 0);
    assert.equal(rows[0].FF, 0);
    assert.equal(rows[2].RR1, null);
    assert.equal(rows[2].QRR1, 1);
    assert.equal(rows[2].FF, null);
});

test('Audit MF avec la ressource de l’année demandée, y compris au changement de millésime', async () => {
    const next = '11111111-2222-3333-4444-555555555555';
    const data = [item(next, 'H_74_latest-2027-2028'), item(id, 'H_74_previous-2025-2026')];
    for (const [date, expected] of [['2026-12-31', id], ['2027-01-01', next], ['2028-02-29', next]]) {
        const rows = await records(date, async url => {
            if (url.startsWith('https://www.data.gouv.fr/')) return {data};
            assert.equal(new URL(url).pathname, '/api/resources/' + expected + '/data/');
            return page(url);
        });
        const prefix = date.replaceAll('-', '');
        assert.equal(rows[0].AAAAMMJJHH, Number(prefix + '00'));
        assert.equal(rows[23].AAAAMMJJHH, Number(prefix + '23'));
    }
});

test('Audit MF refuse un jour invalide et ne change ni de département ni de millésime', async () => {
    let calls = 0;
    for (const date of ['2026-02-29', '2026-12-31T23:00Z', '2026-1-01', '2026-13-01', null, [day]]) {
        await assert.rejects(records(date, () => calls++), RangeError);
    }
    assert.equal(calls, 0);
    const data = [item(id, 'H_73_latest-2025-2026'), item(id, 'H_74_previous-2020-2024'),
        item('../invalid', 'H_74_latest-2025-2026')];
    await assert.rejects(records(day, async () => { calls++; return {data}; }), /ressource/);
    assert.equal(calls, 1);
});

test('Audit MF refuse les réponses tronquées, heures manquantes, postes étrangers et relevés contradictoires', async () => {
    for (const corrupt of [
        r => r.meta.total++, r => r.meta.page++, r => delete r.meta, r => r.links.next = 'suite',
        r => { r.data.pop(); r.meta.total--; }, r => r.data[0].AAAAMMJJHH++,
        r => r.data[0].AAAAMMJJHH = 2026122623, r => r.data[0].AAAAMMJJHH = '2026122723',
        r => r.data[0].NUM_POSTE = 73014002,
        ...fields.split(',').map(k => r => delete r.data[0][k]),
        ...['T', 'QFF', 'FXI3S', 'STATUS_FXI3S', 'U', 'ALTI'].map(k => r => {
            r.data.push({...r.data[0], [k]: 8});
            r.meta.total++;
        })
    ]) {
        await assert.rejects(records(day, async url => {
            if (url.startsWith('https://www.data.gouv.fr/')) return catalog;
            const result = page(url);
            if (result.data[0].AAAAMMJJHH === 2026122723) corrupt(result);
            return result;
        }), /incomplète|manquante|invalide|contradictoires/);
    }
});

test('Audit MF interrompt la collecte en cas de quota sans répéter la demande', async () => {
    let calls = 0;
    await assert.rejects(records(day, async () => {
        if (++calls === 1) return catalog;
        throw Error('HTTP 429');
    }), /HTTP 429/);
    assert.equal(calls, 4);
});
