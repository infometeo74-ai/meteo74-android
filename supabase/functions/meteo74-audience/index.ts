import {handle} from './gateway.mjs';

const base=Deno.env.get('SUPABASE_URL');
const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

async function rpc(name:string,params:Record<string,unknown>){
    if(!base||!key)throw new Error('Unavailable');
    // Only the two hard-coded procedures in gateway.mjs can be reached.
    const response=await fetch(base+'/rest/v1/rpc/'+name,{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
        headers:{'Content-Type':'application/json',apikey:key,Authorization:'Bearer '+key},
        body:JSON.stringify(params)
    });
    if(!response.ok){await response.body?.cancel();throw new Error('Unavailable');}
    return response.json();
}
Deno.serve((request:Request)=>handle(request,rpc));
