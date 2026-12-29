import { timingSafeEqual } from "node:crypto";
import { observations } from "./records.mjs";
import { forecasts } from "./archive.mjs";
import { sitesFor, pack, learn } from "./scores.mjs";

const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
};
const reply = (value: unknown, status = 200) => Response.json(value, {
    status, headers: { ...cors, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
});
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const minSites = 24;
const dayAt = (time: number) => new Date(time).toISOString().slice(0, 10);

function clients(deadline: AbortSignal) {
    const url = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) throw Error("Configuration absente");
    const signal = (ms: number) => AbortSignal.any([deadline, AbortSignal.timeout(ms)]);
    // Keep service credentials on the REST origin. No request headers or
    // other inputs from the caller are copied to either weather service.
    async function getJSON(source: string) {
        const r = await fetch(source, { redirect: "error", signal: signal(18000) });
        if (!r.ok) {
            await r.body?.cancel();
            throw Error("Source météo indisponible");
        }
        return await r.json();
    }
    async function db(path: string, method = "GET", data?: unknown, prefer = "return=minimal") {
        const r = await fetch(url + "/rest/v1/" + path, {
            method, redirect: "error", signal: signal(8000),
            headers: {
                apikey: key!, Authorization: "Bearer " + key, "Content-Type": "application/json",
                ...(method === "GET" ? {} : { Prefer: prefer })
            },
            body: JSON.stringify(data)
        });
        if (!r.ok) {
            await r.body?.cancel();
            throw Error("Stockage indisponible");
        }
        if (method === "GET" || prefer === "return=representation") {
            const rows = await r.json();
            if (!Array.isArray(rows)) throw Error("Réponse de stockage invalide");
            return rows;
        }
        await r.body?.cancel();
        return [];
    }
    return { getJSON, db };
}

async function update(secret: string, { db, getJSON }: ReturnType<typeof clients>) {
    const [state] = await db("meteo74_skill?id=eq.1&select=token,through_day,revision:report->>revision");
    const bytes = new TextEncoder();
    if (!uuid.test(state?.token) || !timingSafeEqual(bytes.encode(state.token), bytes.encode(secret))) {
        return reply({ error: "Accès refusé" }, 403);
    }
    // Allow time for quality flags to be published in the hourly archive.
    const target = Date.now() - 2 * 86400000;
    const day = dayAt(target), start = dayAt(target - 27 * 86400000);
    if (state.through_day > day || (state.through_day === day && state.revision === "2")) return reply({ day, updated: false });

    // Insert at most once. A second run after a failed publication can
    // reuse the complete day without downloading the forecasts again.
    const stored = await db("meteo74_learning?select=day&day=eq." + day);
    if (!stored.length) {
        const rows = await observations(day, getJSON);
        const sites = sitesFor(day, rows);
        if (sites.length < minSites) throw Error("Relevés insuffisants");
        const samples = pack(day, rows, sites, await forecasts(day, sites, getJSON));
        if (samples.length < minSites) throw Error("Prévisions insuffisantes");
        await db("meteo74_learning?on_conflict=day", "POST", { day, samples },
            "resolution=ignore-duplicates,return=minimal");
    }
    const history = await db("meteo74_learning?select=day,samples&day=gte." + start +
        "&day=lte." + day + "&order=day.asc&limit=28");
    if (history.at(-1)?.day !== day) throw Error("Journée absente");
    const report = learn(history);
    await db("meteo74_learning?day=lt." + start, "DELETE");
    if (!report) return reply({ day, days: history.length, updated: false });
    if (report.through !== day || report.sites.length < minSites) throw Error("Rapport incomplet");
    // The date predicate is checked by PostgreSQL at write time too.
    const published = await db("meteo74_skill?id=eq.1&or=(through_day.is.null,through_day.lte." +
        day + ")&select=id", "PATCH", { report }, "return=representation");
    return reply({ day, days: history.length, updated: published.length === 1 });
}

export async function handler(req: Request): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    try {
        if (req.method === "GET") {
            const { db } = clients(AbortSignal.timeout(8000));
            const [state] = await db("meteo74_skill?id=eq.1&select=report");
            if (!state) throw Error("Rapport absent");
            return reply(state.report);
        }
        if (req.method !== "POST") return reply({ error: "Méthode non prise en charge" }, 405);
        const secret = req.headers.get("x-learning-key") ?? "";
        if (!uuid.test(secret)) return reply({ error: "Accès refusé" }, 403);
        // This is a fixed scheduled job. No payload, site or date is used.
        if (new URL(req.url).search) return reply({ error: "Paramètres non admis" }, 400);
        return await update(secret, clients(AbortSignal.timeout(84000)));
    } catch {
        return reply({ error: "Apprentissage momentanément indisponible" }, 503);
    }
}

Deno.serve(handler);
