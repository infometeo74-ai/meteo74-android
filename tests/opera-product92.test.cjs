const test=require('node:test');
const assert=require('node:assert/strict');

const primary='https://object-store.os-api.cci1.ecmwf.int/openradar-24h-backup';
const alternate='https://s3.r1.cloud.eumetsat.int/openradar-24h';
const stamp=Math.floor(Date.now()/300000)*300;
const times=Array.from({length:25},(_,i)=>stamp-(24-i)*300);
function key(time){
    const s=new Date(time*1000).toISOString().slice(0,16).replace(/[-:]/g,'');
    return [s.slice(0,4),s.slice(4,6),s.slice(6,8),'OPERA','COMP','OPERA@'+s+'@0@DBZH.tiff'].join('/');
}

async function setup(t,main,backup){
    let handler;
    const previous=global.Deno,requests=[],listings=[];
    t.after(()=>{if(previous===undefined)delete global.Deno;else global.Deno=previous;});
    global.Deno={serve:fn=>{handler=fn;}};
    t.mock.method(global,'fetch',async url=>{
        const host=url.startsWith(primary)?primary:alternate;
        assert.ok(url.startsWith(host));
        if(url.includes('?')){
            listings.push(host);
            const prefix=new URL(url).searchParams.get('prefix');
            const keys=(host===primary?main:backup).map(key).filter(k=>k.startsWith(prefix));
            return new Response(keys.map(k=>'<Key>'+k+'</Key>').join(''));
        }
        requests.push(url);
        return new Response(null,{status:503});
    });
    await import('../supabase/functions/meteo74-radar-france/index.ts?scenario='+encodeURIComponent(t.name));
    return {get:path=>handler(new Request('https://example.test/meteo74-radar-france/'+path)),requests,listings};
}

test('OPERA utilise un seul catalogue complet et change de miroir si le TIFF échoue',
    {skip:!process.features.typescript}, async t=>{
        const {get,requests,listings}=await setup(t,times,[]);
        const frames=await (await get('frames')).json();
        assert.equal(frames.qualityFusion,true);
        assert.deepEqual(frames.times,times);
        assert.ok(listings.length>0&&listings.every(url=>url===primary));
        const first=stamp+'.fusion.bin';
        assert.equal((await get(first)).status,503);
        assert.deepEqual(requests,[primary+'/'+key(stamp),alternate+'/'+key(stamp)]);
        assert.equal((await get(stamp+'.fusion.74.bin')).status,404);
        assert.equal((await get((stamp+300)+'.fusion.bin')).status,404);
        assert.equal(requests.length,2);
    });

test('OPERA complète les deux heures par les seules échéances manquantes du second catalogue',
    {skip:!process.features.typescript},async t=>{
        const hole=times[7];
        const {get,requests,listings}=await setup(t,times.filter(v=>v!==hole),[times[0]-300,hole,stamp]);
        assert.deepEqual((await (await get('frames')).json()).times,times);
        assert.ok(listings.includes(primary)&&listings.includes(alternate));
        assert.equal((await get(hole+'.fusion.bin')).status,503);
        assert.equal((await get(stamp+'.fusion.bin')).status,503);
        assert.deepEqual(requests,[alternate+'/'+key(hole),primary+'/'+key(hole),primary+'/'+key(stamp),alternate+'/'+key(stamp)]);
    });

test('Une image sortie de la boucle reste lisible à son heure, sans rouvrir le catalogue',
    {skip:!process.features.typescript}, async t=>{
        const {get,requests,listings}=await setup(t,times.slice(1),[]);
        const previous=stamp-7500;
        assert.equal((await get(previous+'.bin')).status,503);
        assert.deepEqual(requests,[primary+'/'+key(previous),alternate+'/'+key(previous)]);
        assert.equal(listings.length,0);
        for(const invalid of [previous+1,stamp-11100,stamp+600]){
            assert.equal((await get(invalid+'.fusion.bin')).status,404);
        }
        assert.equal(requests.length,2);
    });

test('Une panne de liste ne bloque pas la recherche du fichier daté sur les deux miroirs',
    {skip:!process.features.typescript}, async t=>{
        const {get,requests}=await setup(t,[],[]);
        const when=stamp-300;
        assert.equal((await get(when+'.fusion.bin')).status,503);
        assert.deepEqual(requests,[primary+'/'+key(when),alternate+'/'+key(when)]);
        assert.equal((await get('frames')).status,503);
    });
