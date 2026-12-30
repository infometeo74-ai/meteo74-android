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
test('Rapport inaccessible sans code valide, même en modifiant le rôle local',async()=>{
    let called=0;
    const rpc=async(name,args)=>{
        called++;
        assert.equal(name,'meteo74_private_report');
        assert.equal(args.p_hash,hash('owner:'+code));
        return null;
    };
    for(const input of [{action:'report'},{action:'report',code:'admin'},{action:'report',code,admin:true},{action:'report',code}]){
        const res=await call(input,rpc);
        assert.equal(res.status,403);
        assert.equal(await res.text(),'');
    }
    assert.equal(called,1);
    const res=await call({action:'report',code},async(name,args)=>args.p_hash===hash('owner:'+code)?{days:[]}:null);
    assert.equal(res.status,200);assert.deepEqual(await res.json(),{days:[]});
});
test('Le comptage et le retrait ne renvoient jamais de données, seules les empreintes arrivent en base',async()=>{
    const calls=[];
    const rpc=async(name,args)=>{calls.push([name,args]);return true;};
    for(const body of [{action:'record',version,token},{action:'erase',token}]){
        const res=await call(body,rpc);
        assert.equal(res.status,204);assert.equal(await res.text(),'');
    }
    assert.deepEqual(calls,[false,true].map(p_erase=>['meteo74_participate',{
        p_id:hash('installation:'+token),p_erase,p_version:p_erase?null:version
    }]));
    assert.equal((await call({action:'record',version,token},async()=>false)).status,429);
});
test('Les champs non prévus, les paramètres d’URL et les origines tierces sont refusés avant le calcul',async()=>{
    let calls=0;
    const rpc=async()=>{calls++;return true;};
    const record={action:'record',version,token};
    for(const item of [{...record,lat:46},{...record,role:'owner'},{...record,version:'<tag>'},{...record,token:'x'.repeat(500)},
        {action:'erase',token,version},{action:'record',version,token:1},{action:'report',code:token}]){
        assert.ok((await call(item,rpc)).status>=400);
    }
    assert.equal((await call(record,rpc,{headers:{Origin:'https://example.org'}})).status,403);
    assert.equal((await call(record,rpc,{query:'?key=invalid'})).status,400);
    assert.equal((await call(undefined,rpc,{method:'GET'})).status,405);
    assert.equal((await call(undefined,rpc,{method:'OPTIONS'})).status,204);
    assert.equal(calls,0);
    const failure=await call({action:'report',code},async()=>{throw Error('private data');});
    assert.equal(failure.status,503);assert.equal(await failure.text(),'');
});
