const origin='https://appassets.androidplatform.net';
const headers={
    'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS',
    'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info',
    'Vary':'Origin','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'
};
const reply=(status,data)=>data===undefined?new Response(null,{status,headers}):
    Response.json(data,{status,headers});
async function digest(scope,key){
    const bytes=new TextEncoder().encode('meteo74:'+scope+':'+key);
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    return Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('');
}
async function read(req){
    const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
    let size=0,body='';
    try{
        for(;;){
            const {done,value}=await reader.read();
            if(done)break;
            if((size+=value.length)>384){await reader.cancel();return null;}
            body+=decoder.decode(value,{stream:true});
        }
        return JSON.parse(body+decoder.decode());
    }finally{reader.releaseLock();}
}
export async function handle(req,rpc){
    if(req.headers.has('origin')&&req.headers.get('origin')!==origin)return reply(403);
    if(req.method==='OPTIONS')return reply(204);
    if(req.method!=='POST')return reply(405);
    if(new URL(req.url).search||!req.body||Number(req.headers.get('content-length'))>384||
       req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return reply(400);
    const b=await read(req).catch(()=>null);
    if(!b||typeof b!=='object'||Array.isArray(b))return reply(400);
    const keys=Object.keys(b).sort().join(',');
    try{
        if(b.action==='owner'){
            if(keys!=='action,code,pin'||typeof b.code!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(b.code)||
               typeof b.pin!=='string'||!/^\d{6}$/.test(b.pin))return reply(403);
            const result=await rpc('meteo74_owner_report',{
                p_key:await digest('owner',b.code),
                p_proof:await digest('access',b.code+':'+b.pin)
            });
            if(result?.limited===true)return reply(429);
            if(!result||!Array.isArray(result.days))return reply(403);
            return reply(200,result);
        }
        // Retired clients cannot access a report with only a bearer code.
        // Discard any legacy enrolment or erasure message without storing it.
        if(b.action==='report')return reply(403);
        if(b.action==='record'||b.action==='erase')return reply(204);
        const version=v=>typeof v==='string'&&/^\d{1,3}\.\d{1,3}\.\d{1,5}$/.test(v);
        if(b.action!=='count'||keys!=='action,day,gap,previous,version'||
           !version(b.version)||typeof b.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(b.day)||
           !Number.isInteger(b.gap)||b.gap<0||b.gap>31||
           (b.gap<30?!version(b.previous):b.previous!==null)||
           (b.gap===0&&b.previous===b.version))return reply(400);
        const accepted=await rpc('meteo74_count',{
            p_day:b.day,p_version:b.version,p_gap:b.gap,p_previous:b.previous
        });
        return reply(accepted===true?204:429);
    }catch{return reply(503);}
}
