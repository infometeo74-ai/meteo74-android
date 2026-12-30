import {forecast} from './store.mjs';

const cors={
    'Access-Control-Allow-Origin':'*',
    'Access-Control-Allow-Methods':'GET, OPTIONS',
    'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info',
    'Access-Control-Expose-Headers':'Retry-After'
};

export async function handler(req:Request):Promise<Response>{
    if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
    const reply=(value:unknown,status:number)=>Response.json(value,{
        status,headers:{...cors,'Cache-Control':status===200?'private, max-age=300':'no-store',
            'X-Content-Type-Options':'nosniff',...(status===503?{'Retry-After':'60'}:{})}
    });
    if(req.method!=='GET')return reply({error:'Méthode refusée'},405);
    if(new URL(req.url).search)return reply({error:'Paramètres non admis'},400);
    const base=Deno.env.get('SUPABASE_URL'),token=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if(base&&token){
        // No incoming coordinates, headers or query parameters reach MET.
        const payload=await forecast(base,token).catch(()=>null);
        if(payload)return reply(payload,200);
    }
    return reply({error:'Prévisions de secours indisponibles'},503);
}

Deno.serve(handler);
