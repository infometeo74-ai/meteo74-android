'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const client = import('../supabase/functions/meteo74-learning/records.mjs');
const day = '2026-12-28';
const id = 'ecc5739f-2e98-4600-a1c4-79e05a7991c9';
const next = '11111111-2222-3333-4444-555555555555';
const item = (id, name) => ({id, url: 'https://example.org/BASE/HOR/' + name + '.csv.gz'});
const catalog = {data: [item(id, 'H_74_latest-2025-2026')]};
const records = (day, get) => client.then(({observations}) => observations(day, get));

function page(url) {
    const q = new URL(url).searchParams;
    const first = Number(q.get('AAAAMMJJHH__greater')), last = Number(q.get('AAAAMMJJHH__less'));
    assert.equal(last, first + 3);
    const data = [];
    for (let hour = last; hour >= first; hour--) {
        data.push({
            NUM_POSTE: 74014002, NOM_USUEL: 'LES CARROZ', LAT: 46.024667, LON: 6.644, ALTI: 1151,
            AAAAMMJJHH: hour, T: -1.5, QT: 2, RR1: hour === first ? 0 : null, QRR1: hour === first ? 1 : null
        });
    }
    return {data, links: {next: null}, meta: {page: 1, total: data.length, page_size: 200}};
}

test('Une journée UTC en six plages inclusives, trois requêtes simultanées au plus', async () => {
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
        assert.equal(q.get('columns'), 'NUM_POSTE,NOM_USUEL,LAT,LON,ALTI,AAAAMMJJHH,T,QT,RR1,QRR1');
        assert.equal(q.get('page_size'), '200');
        windows.push(Number(q.get('AAAAMMJJHH__greater')));
        peak = Math.max(peak, ++active);
        await new Promise(resolve => setImmediate(resolve));
        active--;
        const result = page(url);
        result.data.push({...result.data[0]});
        result.meta.total++;
        return result;
    });
    assert.equal(calls, 7);
    assert.ok(peak <= 3);
    assert.deepEqual(windows, [2026122800, 2026122804, 2026122808, 2026122812, 2026122816, 2026122820]);
    assert.deepEqual(rows.map(r => r.AAAAMMJJHH), Array.from({length: 24}, (_, h) => 2026122800 + h));
    assert.equal(rows[0].QT, 2);
    assert.equal(rows[0].T, -1.5);
    assert.equal(rows[0].RR1, 0);
    assert.equal(rows[1].RR1, null);
    assert.equal(rows[1].QRR1, null);
});

test('Le jour UTC demandé détermine la ressource et les bornes, même au changement d’année', async () => {
    const data = [item(next, 'H_74_latest-2027-2028'), item(id, 'H_74_previous-2025-2026')];
    for (const [date, expected] of [['2026-12-31', id], ['2027-01-01', next], ['2028-02-29', next]]) {
        const rows = await records(date, async url => {
            if (url.startsWith('https://www.data.gouv.fr/')) return {data};
            assert.equal(new URL(url).pathname, '/api/resources/' + expected + '/data/');
            return page(url);
        });
        const prefix = date.replaceAll('-', '');
        assert.equal(rows.length, 24);
        assert.equal(rows[0].AAAAMMJJHH, Number(prefix + '00'));
        assert.equal(rows[23].AAAAMMJJHH, Number(prefix + '23'));
    }
});

test('Jour invalide refusé avant le réseau et aucune substitution de département ou de millésime', async () => {
    let calls = 0;
    for (const value of ['2026-02-29', '2026-12-31T23:00Z', '2026-1-01', '2026-13-01', null, [day]]) {
        await assert.rejects(records(value, () => calls++), RangeError);
    }
    assert.equal(calls, 0);
    const data = [item(id, 'H_73_latest-2025-2026'), item(id, 'H_74_previous-2020-2024'),
        item('../invalid', 'H_74_latest-2025-2026')];
    await assert.rejects(records(day, async () => { calls++; return {data}; }), /ressource/);
    assert.equal(calls, 1);
});

test('Une page tronquée, une heure absente ou un doublon contradictoire invalide la journée', async () => {
    for (const corrupt of [
        r => r.meta.total++, r => r.meta.page++, r => delete r.meta, r => r.links.next = 'suite',
        r => { r.data.pop(); r.meta.total--; }, r => delete r.data[0].QRR1,
        r => r.data[0].AAAAMMJJHH++, r => r.data[0].AAAAMMJJHH = 2026122723,
        r => r.data[0].NUM_POSTE = 73014002,
        r => { r.data.push({...r.data[0], T: 8}); r.meta.total++; }
    ]) {
        await assert.rejects(records(day, async url => {
            if (url.startsWith('https://www.data.gouv.fr/')) return catalog;
            const result = page(url);
            if (result.data[0].AAAAMMJJHH === 2026122823) corrupt(result);
            return result;
        }), /incomplète|manquante|invalide|contradictoires/);
    }
});

test('Un échec HTTP interrompt la collecte sans relance ni deuxième lot', async () => {
    let calls = 0;
    await assert.rejects(records(day, async () => {
        if (++calls === 1) return catalog;
        throw Error('HTTP 429');
    }), /HTTP 429/);
    assert.equal(calls, 4);
});
