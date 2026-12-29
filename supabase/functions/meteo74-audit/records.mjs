const catalog = 'https://www.data.gouv.fr/api/2/datasets/6569b4473bedf2e7abad3b72/resources/?q=HOR_departement_74_periode&page_size=25';
// Preserve missing values, quality flags and the measured / derived gust
// distinction. The scorer, not the collector, decides what is comparable.
const fields = ['NUM_POSTE', 'LAT', 'LON', 'ALTI', 'AAAAMMJJHH', 'T', 'QT', 'RR1', 'QRR1',
    'FF', 'QFF', 'FXI3S', 'QFXI3S', 'STATUS_FXI3S', 'U', 'QU'];
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function resource(list, year) {
    // At New Year yesterday can already be in the previous archive.
    let id;
    if (!Array.isArray(list?.data)) throw Error('Catalogue horaire Météo-France indisponible');
    for (const item of list.data) {
        const period = /\/H_74_(?:(latest|previous)-)?(\d{4})-(\d{4})\.csv\.gz$/i.exec(item?.url);
        if (!period || year < Number(period[2]) || year > Number(period[3]) ||
            typeof item.id !== 'string' || !uuid.test(item.id)) continue;
        id = item.id;
        if (period[1] === 'latest') break;
    }
    if (!id) throw Error('Aucune ressource horaire Météo-France pour le 74 en ' + year);
    return 'https://tabular-api.data.gouv.fr/api/resources/' + id + '/data/?';
}

async function windowRows(url, first, getJSON) {
    // Both tabular-api bounds are inclusive. Four hours keep even the
    // extra 06 UTC reports inside the provider's 200-row page limit.
    const last = first + 3;
    const body = await getJSON(url + 'AAAAMMJJHH__greater=' + first + '&AAAAMMJJHH__less=' + last +
        '&page_size=200&columns=' + fields.join(','));
    if (!Array.isArray(body?.data) || body.meta?.page !== 1 || body.meta.total !== body.data.length ||
        body.data.length > 200 || body.links?.next) throw Error('Réponse Météo-France incomplète à ' + first);
    const rows = new Map(), hours = new Set();
    for (const row of body.data) {
        if (!row || !fields.every(k => Object.hasOwn(row, k)) || !Number.isInteger(row.NUM_POSTE) ||
            !/^74\d{6}$/.test(row.NUM_POSTE) || !Number.isInteger(row.AAAAMMJJHH) ||
            !/^\d{10}$/.test(row.AAAAMMJJHH) || row.AAAAMMJJHH < first || row.AAAAMMJJHH > last) {
            throw Error('Ligne horaire Météo-France invalide à ' + first);
        }
        const key = row.NUM_POSTE + '-' + row.AAAAMMJJHH;
        const other = rows.get(key);
        if (other && fields.some(k => row[k] !== other[k])) throw Error('Relevés contradictoires pour ' + key);
        rows.set(key, row);
        hours.add(Number(row.AAAAMMJJHH));
    }
    if (hours.size !== 4) throw Error('Heure Météo-France manquante entre ' + first + ' et ' + last);
    return [...rows.values()];
}

export async function observations(day, getJSON) {
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new RangeError('Jour UTC invalide');
    const epoch = Date.parse(day + 'T00:00:00Z');
    if (!Number.isFinite(epoch) || new Date(epoch).toISOString().slice(0, 10) !== day) {
        throw new RangeError('Jour UTC invalide');
    }
    const url = resource(await getJSON(catalog), Number(day.slice(0, 4)));
    const midnight = Number(day.replaceAll('-', '') + '00');
    const rows = [];
    for (const start of [midnight, midnight + 12]) {
        const pages = await Promise.all([0, 4, 8].map(h => windowRows(url, start + h, getJSON)));
        rows.push(...pages.flat());
    }
    return rows.sort((a, b) => a.AAAAMMJJHH - b.AAAAMMJJHH || a.NUM_POSTE - b.NUM_POSTE);
}
