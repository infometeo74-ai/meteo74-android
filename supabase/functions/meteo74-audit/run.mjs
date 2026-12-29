import {capture,cycleAt} from './capture.mjs';
import {observations} from './records.mjs';
import {score} from './score.mjs';

const dayMs = 86400000;
const dayAt = n => new Date(n).toISOString().slice(0,10);
const archive = 'meteo74_audit_forecasts', scores = 'meteo74_audit_scores';
const once = 'resolution=ignore-duplicates,return=minimal';

async function record(now, mobile, report, db, getJSON) {
    const cycle = cycleAt(now);
    const previous = await db(archive + '?select=station&cycle=eq.' + new Date(cycle).toISOString());
    const done = new Set(previous.map(r => r.station));
    return await capture(mobile, report, cycle, done, getJSON,
        rows => db(archive + '?on_conflict=cycle,station', 'POST', rows, once));
}

async function verify(now, db, getJSON) {
    // At J-2 allow for publication of the quality flags. Catch up one
    // missing day per run for up to a week without replaying new forecasts.
    const recent = await db(scores + '?select=day&day=gte.' + dayAt(now-8*dayMs));
    const [oldest] = await db(archive + '?select=cycle&order=cycle.asc&limit=1');
    if (!oldest) return null;
    const first = dayAt(Date.parse(oldest.cycle));
    const candidates = [];
    for (let d=2; d<=8; d++) {
        const day = dayAt(now-d*dayMs);
        if (day >= first && !recent.some(r => r.day === day)) candidates.push(day);
    }
    // A consistently late J-2 or one incomplete older archive must not
    // block the entire queue. Rotate the fallback on each scheduled slot.
    if (!candidates.length) return null;
    const slot = Math.floor(now/(dayMs/2))*2 + Number(new Date(now).getUTCMinutes() >= 30);
    const attempt = [candidates[0]];
    if (candidates.length>1) attempt.push(candidates[1 + slot%(candidates.length-1)]);
    let failed = false;
    for (const day of attempt) {
        const forecasts = await db('rpc/meteo74_audit_for_day', 'POST', {target:day}, 'return=representation');
        if (!forecasts.length) continue;
        let result;
        try {
            const data = await observations(day,getJSON);
            result = score(day,forecasts,data);
        } catch { failed = true; continue; }
        if (!result.rows.length) { failed = true; continue; }
        await db(scores + '?on_conflict=day', 'POST', {day,scores:result.rows}, once);
        return {day, groups:result.rows.length, ...(failed ? {error:'journée en attente'} : {})};
    }
    if (failed) throw Error('Aucun appariement validé');
    return null;
}

export async function run(now, mobile, report, {db,getJSON}) {
    // A provider outage must not prevent the independent job from running.
    const [issued,checked] = await Promise.allSettled([
        record(now,mobile,report,db,getJSON), verify(now,db,getJSON)
    ]);
    await db(archive + '?cycle=lt.' + dayAt(now-45*dayMs), 'DELETE');
    await db(scores + '?day=lt.' + dayAt(now-365*dayMs), 'DELETE');
    const capture = issued.status === 'fulfilled' ? issued.value : {error:'collecte'};
    const check = checked.status === 'fulfilled' ? checked.value : {error:'vérification'};
    return {capture,check,ok:!capture.error && !capture.missing && !check?.error};
}
