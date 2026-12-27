import { parseHTML } from "npm:linkedom@0.18.12";
import feeds from "./feeds.json" with { type: "json" };
import {collect} from "./collect.mjs";
import {documents} from "./documents.mjs";
import {displayReport} from "./reports.mjs";

import { syncState, savedReport, saveReports, claimSync, finishSync, directoryReports } from "./cache.ts";

const sources = new Map<string,Feed>(Object.entries(feeds));
const reports = new Map<string, {until:number, value:unknown}>();
const pending = new Map<string, Promise<unknown>>();
const cors = { "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, apikey, content-type", "Access-Control-Allow-Methods":"GET, OPTIONS" };
const reply = (body:unknown,status=200) => Response.json(body,{status,headers:{...cors,"Cache-Control":"no-store"}});

type Feed = {kind:string,url:string,scope?:string,planUrl?:string,planArea?:string,alternative?:string,alternativeKind?:string};
async function syncBulletins(){
    const cycle=Math.floor(Date.now()/1800000)*1800000+8;
    if(!await claimSync(cycle))return {actualise:false};
    const {previous,radar}=await syncState();
    const doc=documents(parseHTML,radar);
    const ids=[...sources.keys()];
    let cursor=0;
    const rows:any[]=[];
    async function worker(){
        while(cursor<ids.length){
            const id=ids[cursor++];
            try{
                const bulletin=await collect(id,sources.get(id),doc,parseHTML,previous.get(id),true);
                if(bulletin)rows.push({station_id:id,checked_at:bulletin.checked_at,bulletin});
            }catch{console.warn("Bulletin indisponible",id);}
        }
    }
    await Promise.all(Array.from({length:7},worker));
    if(!rows.length)throw Error("Aucun bulletin");
    await saveReports(rows);
    await finishSync(cycle,radar);
    reports.clear();
    return {actualise:true,bulletins:rows.length};
}
Deno.serve(async req => {
    if (req.method==="OPTIONS") return new Response(null,{status:204,headers:cors});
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
            const value=displayReport({...stored.bulletin,checked_at:stored.checked_at},Date.now(),true);
            reports.set(id,{until:Date.now()+3*60000,value});
            return reply(value);
        }
        return reply({error:"Bulletin momentanément indisponible"},503);
    }
});
