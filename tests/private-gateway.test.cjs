'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes,createHash}=require('node:crypto');
const gateway=import('../supabase/functions/meteo74-audience/gateway.mjs');
const build=require('node:fs').readFileSync(require.resolve('../app/build.gradle'),'utf8');
const version=build.match(/versionName '([^']+)'/)[1];
const token=randomBytes(32).toString('hex'),code=randomBytes(24).toString('base64url');
const url='https://example.test/functions/v1/meteo74-audience';
const android='https://appassets.androidplatform.net';
const hash=s=>createHash('sha256').update('meteo74:'+s).digest('hex');
async function call(body,rpc,modify={}){
    const req=new Request(url+(modify.query??''),{
        method:modify.method||'POST',headers:{Origin:android,'Content-Type':'application/json',...modify.headers},
        body:body&&JSON.stringify(body)
    });
    const res=await (await gateway).handle(req,rpc);
    assert.ok(res.headers.get('Cache-Control').includes('no-store'));
    assert.equal(res.headers.get('Access-Control-Allow-Origin'),android);
    return res;
}
test('Version affichée, Android et compteur synchronisés',()=>{
    const page=require('node:fs').readFileSync(require.resolve('../app/src/main/assets/web/index.html'),'utf8');
    assert.ok(page.includes('data-version="'+version+'"')&&page.includes('Version Android '+version));
});
test('Le code privé seul ne suffit plus. Le zéro initial du code numérique doit être conservé.',async()=>{
    const pin='0'+String(require('node:crypto').randomInt(100000)).padStart(5,'0');
    let called=0;
    const rpc=async(name,args)=>{
        called++;
        assert.equal(name,'meteo74_owner_report');
        assert.deepEqual(args,{p_key:hash('owner:'+code),p_proof:hash('access:'+code+':'+pin)});
        return null;
    };
    for(const input of [{action:'report',code},{action:'owner',pin},{action:'owner',code},{action:'owner',code,pin:parseInt(pin,10)},
        {action:'owner',code,admin:true,pin},{action:'owner',code,pin}]){
        const res=await call(input,rpc);
        assert.equal(res.status,403);
        assert.equal(await res.text(),'');
    }
    assert.equal(called,1);
    const auth={action:'owner',code,pin};
    const res=await call(auth,async(name,args)=>args.p_proof===hash('access:'+code+':'+pin)?{days:[]}:null);
    assert.equal(res.status,200);assert.deepEqual(await res.json(),{days:[]});
    assert.equal((await call(auth,async()=>({limited:true}))).status,429);
    const failure=await call(auth,async()=>{throw Error('private data');});
    assert.equal(failure.status,503);assert.equal(await failure.text(),'');
});
const count={action:'count',day:'2026-12-30',version,gap:31,previous:null};
test('Seuls les compteurs agrégés sont appelés, aucun ancien jeton transmis à la base',async()=>{
    const calls=[];
    const rpc=async(name,args)=>{calls.push([name,args]);return true;};
    for(const body of [{action:'record',version,token},{action:'erase',token},count]){
        const res=await call(body,rpc);
        assert.equal(res.status,204);assert.equal(await res.text(),'');
    }
    assert.deepEqual(calls,[['meteo74_count',{p_day:count.day,p_version:version,p_gap:31,p_previous:null}]]);
    assert.equal((await call(count,async()=>false)).status,429);
    assert.equal((await call({...count,gap:0,previous:'0.10.100'},rpc)).status,204);
});
test('Refus de l’identifiant, de la position et des valeurs hors limites avant tout appel à la base',async()=>{
    let calls=0;
    const rpc=async()=>{calls++;return true;};
    for(const item of [{lat:46},{token},{role:'owner'},{version:'<tag>'},{token:'x'.repeat(500)},
        {gap:-1},{gap:1},{gap:1.5,previous:version},{gap:32},{gap:0,previous:version},{day:'hier'},{previous:version}]){
        assert.ok((await call({...count,...item},rpc)).status>=400);
    }
    assert.equal((await call(count,rpc,{headers:{Origin:'https://example.org'}})).status,403);
    assert.equal((await call(count,rpc,{query:'?key=invalid'})).status,400);
    assert.equal((await call(undefined,rpc,{method:'GET'})).status,405);
    assert.equal((await call(undefined,rpc,{method:'OPTIONS'})).status,204);
    assert.equal(calls,0);
});
