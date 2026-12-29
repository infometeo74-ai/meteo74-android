import {timingSafeEqual} from "node:crypto";
import * as mobile from "./mobile.mjs";
import {run} from "./run.mjs";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const reply = (value: unknown, status: number) => Response.json(value, {
    status, headers: {"Cache-Control":"no-store", "X-Content-Type-Options":"nosniff"}
});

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
            throw Object.assign(Error("Source météo indisponible"), {status: r.status});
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

export async function handler(req: Request): Promise<Response> {
    if (req.method !== "POST") return reply({error:"Méthode refusée"}, 405);
    const secret = req.headers.get("x-learning-key") ?? "";
    if (!uuid.test(secret)) return reply({error:"Accès refusé"}, 403);
    if (new URL(req.url).search) return reply({error:"Paramètres non admis"}, 400);
    try {
        const services = clients(AbortSignal.timeout(84000));
        const [state] = await services.db("meteo74_skill?id=eq.1&select=token,report");
        const bytes = new TextEncoder();
        if (!uuid.test(state?.token) || !timingSafeEqual(bytes.encode(state.token),bytes.encode(secret))) {
            return reply({error:"Accès refusé"}, 403);
        }
        // Never forward the body, query string or headers to a provider.
        const result = await run(Date.now(), mobile, state.report, services);
        return reply(result, result.ok ? 200 : 503);
    } catch {
        return reply({error:"Vérification indisponible"}, 503);
    }
}

Deno.serve(handler);
