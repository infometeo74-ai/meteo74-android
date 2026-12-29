const url=Deno.env.get("SUPABASE_URL")+"/rest/v1/";
const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const headers={apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"};
async function api(path:string,opts:RequestInit={}){
    const r=await fetch(url+path,{...opts,headers:{...headers,...opts.headers},signal:AbortSignal.timeout(4000)});
    if(!r.ok){await r.body?.cancel();throw Error("Cache indisponible");}
    return r;
}
type Loader=(previous:any,rateLimited:(retryAfter:string|null)=>void,leased:boolean)=>Promise<any>;
// The existing SQL lease already prevents concurrent workers from claiming
// the same row. A future lease with no owner marks a quota pause, not a job
// to wait for. Keep both the last successful cycle and its data intact.
const paused=(row:any)=>row?.lease_cycle===null&&Date.parse(row.lease_until)>Date.now();
export async function sharedCache(name:string,cycle:number,load:Loader,usable:(value:any)=>boolean,complete?:(value:any)=>boolean){
    const row="meteo74_map_cache?name=eq."+name;
    const read=async()=>(await (await api(row+"&select=cycle,payload,lease_cycle,lease_until")).json())[0];
    let previous,claimed:boolean|undefined;
    try{
        previous=await read();
        // The model can be complete for the whole three-hour cycle, or usable
        // while waiting for the next retry window after a partial upstream response.
        if(previous?.payload&&(previous.cycle===cycle||complete?.(previous.payload))&&usable(previous.payload))return previous.payload;
        if(paused(previous))claimed=false;
        else{
            const r=await api("rpc/meteo74_claim_map_cache",{method:"POST",body:JSON.stringify({p_name:name,p_cycle:cycle})});
            claimed=await r.json();
        }
    }catch{/* Source requests can still be served without database connectivity. */}
    if(claimed===false){
        if(previous?.payload&&usable(previous.payload))return previous.payload;
        if(paused(previous))throw Error("Quota temporairement atteint");
        for(let attempt=0;attempt<10;attempt++){
            await new Promise(resolve=>setTimeout(resolve,1700));
            try{
                const next=await read();
                if(next?.payload&&usable(next.payload))return next.payload;
                if(paused(next))break;
            }catch{break;}
        }
        throw Error("Mise à jour en cours");
    }
    let retryAt=0;
    function rateLimited(header:string|null){
        const now=Date.now(),value=header?.trim()||"";
        const requested=/^\d+$/.test(value)?now+Number(value)*1000:Date.parse(value);
        retryAt=Math.max(retryAt,now+600000,Math.min(requested||0,now+86400000));
    }
    async function save(values:object){
        const lease=retryAt?{lease_cycle:null,lease_until:new Date(retryAt).toISOString()}:{lease_until:null};
        if(claimed)try{
            const r=await api(row+"&lease_cycle=eq."+cycle,{method:"PATCH",body:JSON.stringify({...values,...lease})});
            await r.body?.cancel();
        }catch{/* Serve the completed response if persistent storage is unavailable. */}
    }
    try{
        const next=await load(previous?.payload,rateLimited,claimed===true);
        await save({cycle,payload:next});
        return next;
    }catch(error){
        if(retryAt)await save({});
        if(previous?.payload&&usable(previous.payload))return previous.payload;
        throw error;
    }
}
