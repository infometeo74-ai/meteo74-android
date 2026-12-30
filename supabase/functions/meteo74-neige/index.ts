import { parseHTML } from "npm:linkedom@0.18.12";
import feeds from "./feeds.json" with { type: "json" };
import {collect,bulletinGroup,regionalBulletin} from "./collect.mjs";
import {documents} from "./documents.mjs";
import {displayReport} from "./reports.mjs";

import { syncState, savedReport, saveReports, claimSync, finishSync, directoryReports } from "./cache.ts";

const sources = new Map<string,Feed>(Object.entries(feeds));
const reports = new Map<string, {until:number, value:unknown}>();
const pending = new Map<string, Promise<unknown>>();
const cors = { "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, apikey, content-type", "Access-Control-Allow-Methods":"GET, OPTIONS" };
const reply = (body:unknown,status=200) => Response.json(body,{status,headers:{...cors,"Cache-Control":"no-store"}});

type Feed = {kind:string,url:string,scope?:string,planUrl?:string,planArea?:string,alternative?:string,alternativeKind?:string};
const groups:string[]=[...new Set([...sources].map(([id,f])=>bulletinGroup(id,f)))];
const groupIds=(group:string)=>[...sources].filter(([id,f])=>bulletinGroup(id,f)===group).map(([id])=>id);

// Each worker handles a fixed, disjoint list. The public route cannot supply
// a URL, a station list, or any of the reports passed between workers.
async function collectGroup(group:string,previous:Record<string,unknown>,regional:Record<string,unknown>){
    const doc=documents(parseHTML);
    const ids=groupIds(group);
    let cursor=0;
    const rows:any[]=[];
    async function worker(){
        while(cursor<ids.length){
            const id=ids[cursor++];
            try{
                const bulletin=await collect(id,sources.get(id),doc,parseHTML,previous[id],true,regional[id]??null);
                if(bulletin)rows.push({station_id:id,checked_at:bulletin.checked_at,bulletin});
            }catch{console.warn("Bulletin indisponible",id);}
        }
    }
    await Promise.all(Array.from({length:4},worker));
    return rows;
}
const internalKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
async function runGroup(group:string,previous:Map<unknown,unknown>,regional:Map<string,unknown>){
    const ids=groupIds(group);
    const subset=(map:Map<any,unknown>)=>Object.fromEntries(ids.map(id=>[id,map.get(id)]));
    if(!internalKey)throw Error("Configuration interne absente");
    const res=await fetch(Deno.env.get("SUPABASE_URL")+"/functions/v1/meteo74-neige?group="+group,{
        method:"POST",redirect:"error",signal:AbortSignal.timeout(34000),
        headers:{Authorization:"Bearer "+internalKey,"Content-Type":"application/json"},
        body:JSON.stringify({previous:subset(previous),regional:subset(regional)})
    });
    if(!res.ok){await res.body?.cancel();throw Error("Groupe "+group+" HTTP "+res.status);}
    const rows=await res.json();
    if(!Array.isArray(rows)||!rows.every(r=>ids.includes(r?.station_id)))throw Error("Lot de bulletins invalide");
    return rows;
}

async function syncBulletins(){
    const cycle=Math.floor(Date.now()/1800000)*1800000+9;
    if(!await claimSync(cycle))return {actualise:false};
    const {previous,radar}=await syncState();
    const doc=documents(parseHTML,radar),regional=new Map<string,unknown>();
    // A single shared request per URL and a single owner of the hourly ETags.
    await Promise.all([...sources].map(async([id,f])=>{
        if(f.kind!=="region"&&!id.startsWith("fond-"))
            regional.set(id,await regionalBulletin(id,doc).catch(()=>null));
    }));
    const batches=await Promise.allSettled(groups.map(group=>runGroup(group,previous,regional)));
    const rows=batches.flatMap((batch,i)=>{
        if(batch.status==="fulfilled")return batch.value;
        console.warn("Groupe indisponible",groups[i],batch.reason?.message);
        return [];
    });
    if(!rows.length)throw Error("Aucun bulletin");
    await saveReports(rows);
    await finishSync(cycle,radar);
    reports.clear();
    return {actualise:true,bulletins:rows.length,groupes:groups.filter((_,i)=>batches[i].status==="fulfilled")};
}
Deno.serve(async req => {
    if (req.method==="OPTIONS") return new Response(null,{status:204,headers:cors});
    if(req.method==="POST"){
        if(!internalKey||req.headers.get("authorization")!=="Bearer "+internalKey)return reply({error:"Accès réservé"},403);
        const group=new URL(req.url).searchParams.get("group");
        if(!group||!groups.includes(group))return reply({error:"Groupe inconnu"},400);
        const {previous,regional}=await req.json();
        return reply(await collectGroup(group,previous,regional));
    }
    if (req.method!=="GET") return reply({error:"Méthode non prise en charge"},405);
    const params=new URL(req.url).searchParams;
    if(params.get("mode")==="directory"){
        try{return reply(await directoryReports());}catch{return reply({error:"Liste momentanément indisponible"},503);}
    }
    if(params.get("sync")==="1"){
        try{return reply(await syncBulletins());}catch(e){console.error("Échec du répertoire",e instanceof Error?e.message:"Erreur");return reply({error:"Synchronisation indisponible"},503);}
    }
    const id = params.get("station") || "";
    if (!sources.has(id)) return reply({error:"Station inconnue"},404);
    // A dated automatic snow gauge can change within a bulletin interval.
    const ttl = (id==="les-contamines-montjoie"?5:15)*60_000;
    // Hourly files are refreshed only by the coordinator. A phone must
    // neither fetch one again nor advance the time of its last check.
    if(sources.get(id)?.kind==="lift"){
        const row=await savedReport(id).catch(()=>null);
        return row?.bulletin?.publisher==="LiftRadar (liftradar.eu)"?
            reply(displayReport({...row.bulletin,checked_at:row.checked_at})):
            reply({error:"Bulletin momentanément indisponible"},503);
    }
    const cached = reports.get(id);
    if (cached && cached.until>Date.now()) return reply(displayReport(cached.value));
    const stored=await savedReport(id).catch(()=>null);
    try {
        if(stored&&Date.now()-Date.parse(stored.checked_at)<ttl){
            const value={...stored.bulletin,checked_at:stored.checked_at};
            reports.set(id,{until:Date.parse(stored.checked_at)+ttl,value});
            return reply(displayReport(value));
        }
        const task = pending.get(id) || collect(id,sources.get(id),documents(parseHTML),parseHTML,
            stored&&{...stored.bulletin,checked_at:stored.checked_at},false).then(async bulletin=>{
            if(!bulletin)throw Error("Bulletin absent");
            reports.set(id,{until:Date.now()+ttl,value:bulletin});
            await saveReports([{station_id:id,checked_at:bulletin.checked_at,bulletin}]).catch(()=>{});
            return bulletin;
        }).finally(()=>pending.delete(id));
        pending.set(id,task);
        return reply(displayReport(await task));
    } catch {
        if(stored){
            // A failed individual refresh does not invalidate a still-current
            // shared check. Keep its original time and the 90-minute cutoff.
            const value=displayReport({...stored.bulletin,checked_at:stored.checked_at});
            reports.set(id,{until:Date.now()+3*60000,value});
            return reply(value);
        }
        return reply({error:"Bulletin momentanément indisponible"},503);
    }
});
