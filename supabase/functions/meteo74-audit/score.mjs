// One paired comparison per public station, forecast cycle and UTC valid hour.
// Distinct cycles may contribute to the same lead bucket. The lower bound is
// exclusive and the upper bound inclusive. All leads use actual issuance.
const hourMs = 3600000;
const leads = ['0-12', '12-24', '24-48', '48-72', '72-120', '120-168', '168+'];
const limits = [12, 24, 48, 72, 120, 168, Infinity].map(h => h * hourMs);
// name, forecast index (raw index = index + 13), MF field, range in forecast
// units, conversion from MF, and minutes covered by the observation ending at H.
const metrics = [
    ['temp', 1, 'T', -65, 55, 1, 0],
    ['precip', 2, 'RR1', 0, 400, 1, 60],
    ['wind', 3, 'FF', 0, 360, 3.6, 10],
    ['gust', 4, 'FXI3S', 0, 500, 3.6, 60],
    ['humidity', 5, 'U', 0, 100, 1, 0]
];
const number = v => typeof v === 'number' ? v :
    typeof v === 'string' && /^-?\d+(?:\.\d+)?$/.test(v) ? Number(v) : NaN;
const inRange = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
const validStation = id => typeof id === 'string' && /^74\d{6}$/.test(id);

function midnight(day) {
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return NaN;
    const time = Date.parse(day + 'T00:00:00Z');
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day ? time : NaN;
}

function instant(s) {
    if (typeof s !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(s) ||
        !Number.isFinite(midnight(s.slice(0, 10)))) return NaN;
    // PostgreSQL can supply microseconds. A fraction after the millisecond
    // must not allow a cumulative window that has already started.
    return Date.parse(s) + (/\.\d{3}\d*[1-9]/.test(s) ? 0.5 : 0);
}

// A repeated identical sample contributes once. Conflicting copies are
// discarded, independent of input order, including any later copies.
function unique(map, key, sample) {
    if (!map.has(key)) map.set(key, sample);
    else if (JSON.stringify(map.get(key)) !== JSON.stringify(sample)) map.set(key, null);
}

function measured(row, field, lo, hi, factor) {
    const quality = number(row['Q' + field]);
    if (quality !== 0 && quality !== 1) return null;
    if (field === 'FXI3S' && number(row.STATUS_FXI3S) !== 0) return null;
    const value = number(row[field]) * factor;
    return inRange(value, lo, hi) ? value : null;
}

function observationsFor(day, start, observations) {
    const byHour = new Map(), prefix = day.replaceAll('-', '');
    for (const row of observations) {
        const station = String(row?.NUM_POSTE), stamp = String(row?.AAAAMMJJHH);
        if (!validStation(station) || !/^\d{10}$/.test(stamp) || !stamp.startsWith(prefix)) continue;
        const h = Number(stamp.slice(-2));
        if (h > 23) continue;
        const values = metrics.map(([, , field, lo, hi, factor]) => measured(row, field, lo, hi, factor));
        unique(byHour, station + '/' + (start + h * hourMs), {
            lat: number(row.LAT), lon: number(row.LON), z: number(row.ALTI), values
        });
    }
    return byHour;
}

function pairedHours(start, forecasts, byHour) {
    const pairs = new Map();
    for (const row of forecasts) {
        if (!validStation(row?.station) || !Array.isArray(row.hours) ||
            typeof row.version !== 'string' || !/^[\w.+-]{1,64}$/.test(row.version) ||
            !Number.isSafeInteger(row.start_at) || row.start_at % 3600 !== 0 ||
            !inRange(row.lat, 45.5, 46.6) || !inRange(row.lon, 5.7, 7.2) || !inRange(row.z, 200, 4900)) continue;
        const cycle = instant(row.cycle), issued = instant(row.issued_at);
        if (!Number.isFinite(issued) || !Number.isFinite(cycle) || issued < cycle) continue;
        for (const hour of row.hours) {
            if (!Array.isArray(hour) || !Number.isSafeInteger(hour[0]) ||
                hour[0] % 3600 !== 0 || hour[0] < row.start_at) continue;
            const valid = hour[0] * 1000;
            if (valid < start || valid >= start + 24 * hourMs || valid <= issued) continue;
            const key = row.station + '/' + valid;
            const observed = byHour.get(key);
            if (!observed || observed.lat !== row.lat || observed.lon !== row.lon || observed.z !== row.z) continue;
            unique(pairs, key + '/' + cycle, {
                station: row.station, version: row.version, delay: valid - issued, observed: observed.values,
                corrected: hour.slice(1, 6), raw: hour.slice(14, 19)
            });
        }
    }
    return pairs.values();
}

function add(group, name, actual, value, raw) {
    // All errors are sums. Divide abs and signed bias (forecast minus
    // observation) by n for MAE and mean bias. Ties = n - better - worse.
    const stats = group[name] ??= {n: 0, abs: 0, rawAbs: 0, bias: 0, rawBias: 0, better: 0, worse: 0};
    const delta = value - actual, baseline = raw - actual;
    stats.n++;
    stats.abs += Math.abs(delta);
    stats.rawAbs += Math.abs(baseline);
    stats.bias += delta;
    stats.rawBias += baseline;
    const change = Math.abs(delta) - Math.abs(baseline);
    if (change < -1e-8) stats.better++;
    if (change > 1e-8) stats.worse++;
    if (name === 'temp') {
        // Subzero air temperature at the instrument, not road icing.
        if (stats.n === 1) Object.assign(stats, {frost: 0, miss: 0, falseFrost: 0, rawMiss: 0, rawFalseFrost: 0});
        if (actual < 0) {
            stats.frost++;
            if (value >= 0) stats.miss++;
            if (raw >= 0) stats.rawMiss++;
        } else {
            if (value < 0) stats.falseFrost++;
            if (raw < 0) stats.rawFalseFrost++;
        }
    }
    if (name === 'precip') {
        // Detections = wet - miss (raw: wet - rawMiss). Dry correct =
        // n - wet - falseWet. The threshold is inclusive at 0.1 mm/h.
        if (stats.n === 1) Object.assign(stats, {wet: 0, miss: 0, falseWet: 0, rawMiss: 0, rawFalseWet: 0});
        if (actual >= 0.1) {
            stats.wet++;
            if (value < 0.1) stats.miss++;
            if (raw < 0.1) stats.rawMiss++;
        } else {
            if (value >= 0.1) stats.falseWet++;
            if (raw >= 0.1) stats.rawFalseWet++;
        }
    }
}

export function score(day, forecasts, observations) {
    const start = midnight(day);
    if (!Number.isFinite(start) || !Array.isArray(forecasts) || !Array.isArray(observations)) return {day, rows: []};
    const byHour = observationsFor(day, start, observations), groups = new Map();
    for (const pair of pairedHours(start, forecasts, byHour)) {
        if (!pair) continue;
        const {station, version, delay, observed, corrected, raw} = pair;
        const bucket = limits.findIndex(limit => delay <= limit), key = [station, version, bucket].join('/');
        for (const [name, index, , lo, hi, , minutes] of metrics) {
            const i = index - 1;
            if (delay < minutes * 60000 || observed[i] === null ||
                !inRange(corrected[i], lo, hi) || !inRange(raw[i], lo, hi)) continue;
            if (!groups.has(key)) groups.set(key, {station, version, lead: leads[bucket]});
            add(groups.get(key), name, observed[i], corrected[i], raw[i]);
        }
    }
    const rows = [...groups.keys()].sort().map(key => groups.get(key));
    for (const row of rows) {
        for (const [name] of metrics) {
            if (row[name]) for (const field of ['abs', 'rawAbs', 'bias', 'rawBias']) {
                row[name][field] = Number(row[name][field].toFixed(6));
            }
        }
    }
    return {day, rows};
}
