import { service } from './forecast.mjs';

const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type',
 'Access-Control-Allow-Methods':'GET, OPTIONS','X-Content-Type-Options':'nosniff'};
const load=service(async (url:string)=>{
 const response=await fetch(url,{signal:AbortSignal.timeout(4500),redirect:'error'});
 if(!response.ok||Number(response.headers.get('content-length'))>1500000){
  await response.body?.cancel();
  throw Error('Source indisponible');
 }
 const text=await response.text();
 if(text.length>1500000)throw Error('Réponse trop longue');
 return text;
});

Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='GET')return new Response(null,{status:405,headers:cors});
 try{
  return Response.json(await load(),{headers:{...cors,'Cache-Control':'public, max-age=60'}});
 }catch{
  return Response.json({error:'Vigilance indisponible'},{status:503,headers:{...cors,'Cache-Control':'no-store'}});
 }
});
