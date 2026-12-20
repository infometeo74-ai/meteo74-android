const test=require('node:test');
const assert=require('node:assert/strict');
const {deflateSync,gunzipSync}=require('node:zlib');
const service='../supabase/functions/meteo74-radar-france/';
const pixels=128*112;

// Two-band tiled TIFF. The 74 crop straddles the boundary between tile rows 5 and 6.
function fixture(task='pl.imgw.quality.qi_total'){
    const meta=Buffer.from('<GDALMetadata><Item sample="0" role="description">DBZH</Item>'+
        '<Item name="task" sample="1">'+task+'</Item><Item sample="1" role="description">quality1</Item></GDALMetadata>\0');
    const header=Buffer.alloc(4096);
    header.writeUInt16LE(0x4949,0);header.writeUInt16LE(42,2);header.writeUInt32LE(8,4);
    let count=0;
    function field(tag,data,type=4,length=1){
        const start=10+12*count++;
        header.writeUInt16LE(tag,start);header.writeUInt16LE(type,start+2);
        header.writeUInt32LE(length,start+4);header.writeUInt32LE(data,start+8);
    }
    for(const [tag,value] of [[256,3800],[257,4400],[258,32],[259,8],[277,2],[284,1],[317,1],
        [322,512],[323,512],[339,3]])field(tag,value);
    field(324,512,4,72);field(325,1024,4,72);
    field(33550,1536,12,2);header.writeDoubleLE(1000,1536);header.writeDoubleLE(1000,1544);
    field(33922,1600,12,6);field(34736,1700,12,2);
    header.writeDoubleLE(55,1700);header.writeDoubleLE(10,1708);
    field(42112,1800,2,meta.length);meta.copy(header,1800);
    header.writeUInt16LE(count,8);
    const tile=new Float32Array(512*512*2);
    const empty=deflateSync(tile);
    const start=(472*512+72)*2;
    tile.set([20,0,30,1,NaN,.714,-9999000,-9999000,10,NaN,10,-.01,10,1.01,10,.126],start);
    const north=deflateSync(tile);
    tile.fill(0);tile.set([25,.5],2*72);tile.set([40,.99],2*(71*512+199));
    const south=deflateSync(tile);
    tile.fill(0);tile.set([45,.93],2*(115*512+131)); // col 2179, row 3699
    const east=deflateSync(tile);
    for(let i=0;i<72;i++){
        const upper=i===5*8+3, lower=i===6*8+3, eastern=i===7*8+4;
        const offset=header.length+(upper||lower||eastern?empty.length:0)+(lower||eastern?north.length:0)+(eastern?south.length:0);
        header.writeUInt32LE(offset,512+4*i);
        header.writeUInt32LE((upper?north:lower?south:eastern?east:empty).length,1024+4*i);
    }
    const b=Buffer.concat([header,empty,north,south,east]);
    return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
}

test('M74Q conserve les pixels de M74F et ajoute la qualité de la deuxième bande',async()=>{
    const {extractProducts}=await import(service+'grid.mjs');
    const raw=await extractProducts(fixture()),fr=gunzipSync(raw.france),local=gunzipSync(raw.department);
    const common=gunzipSync(raw.fusion);
    assert.equal(common.toString('ascii',0,4),'M74Q');
    assert.deepEqual([4,6,8,10].map(i=>common.readUInt16LE(i)),[1440,1300,740,2400]);
    assert.equal(common.length,16+2*1440*1300);
    assert.equal(common[16+1440*1300-1],155);
    assert.equal(common.at(-1),93);
    assert.equal(fr.toString('ascii',0,4),'M74F');
    assert.equal(fr.length,16+1280*1300);
    assert.equal(local.toString('ascii',0,4),'M74Q');
    assert.equal(local.length,16+2*pixels);
    assert.deepEqual([4,6,8,10].map(i=>local.readUInt16LE(i)),[128,112,1608,3032]);
    for(let y=0;y<112;y++){
        const a=16+128*y,b=16+(3032-2400+y)*1280+1608-740;
        const c=16+(3032-2400+y)*1440+1608-740+1440*1300;
        assert.deepEqual(local.subarray(a,a+128),fr.subarray(b,b+128));
        assert.deepEqual(local.subarray(a+pixels,a+pixels+128),common.subarray(c,c+128));
    }
    const z=local.subarray(16,16+pixels),q=local.subarray(16+pixels);
    assert.deepEqual([...z.subarray(0,4)],[105,125,0,255]);
    assert.deepEqual([...q.subarray(0,8)],[0,100,71,255,255,255,255,13]);
    assert.equal(z[40*128],115);assert.equal(q[40*128],50);
    assert.equal(z.at(-1),145);assert.equal(q.at(-1),99);
});

test('Une bande mal identifiée ne fournit aucune qualité et préserve le produit national',async()=>{
    const {extractGrid,extractProducts}=await import(service+'grid.mjs');
    const {france,department}=await extractProducts(fixture('quality.other'));
    assert.equal(gunzipSync(department).subarray(16+pixels).every(v=>v===255),true);
    assert.deepEqual(france,await extractGrid(fixture()));
});

test('Les trois produits OPERA pour le même instant partagent le téléchargement et le cache',
    {skip:!process.features.typescript},async t=>{
    const stamp=Math.floor(Date.now()/300000)*300;
    const iso=new Date(stamp*1000).toISOString().slice(0,16).replace(/[-:]/g,'');
    const key=iso.slice(0,4)+'/'+iso.slice(4,6)+'/'+iso.slice(6,8)+'/OPERA/COMP/OPERA@'+iso+'@0@DBZH.tiff';
    let handler,downloads=0;
    const previous=global.Deno;
    t.after(()=>{if(previous===undefined)delete global.Deno;else global.Deno=previous;});
    global.Deno={serve:fn=>{handler=fn;}};
    t.mock.method(global,'fetch',async url=>{
        if(url.includes('?'))return new Response('<Key>'+key+'</Key>');
        assert.ok(url.endsWith('/'+key));downloads++;
        return new Response(fixture());
    });
    await import(service+'index.ts');
    const get=path=>handler(new Request('https://example.test/meteo74-radar-france/'+path));
    assert.deepEqual(await (await get('frames')).json(),{times:[stamp],quality74:true,qualityFusion:true});
    const products=await Promise.all([get(stamp+'.74.bin'),get(stamp+'.bin'),get(stamp+'.fusion.bin')]);
    for(const [i,res] of products.entries()){
        assert.equal(res.status,200);assert.equal(res.headers.get('Content-Encoding'),'gzip');
        const raw=gunzipSync(await res.arrayBuffer());
        assert.equal(raw.toString('ascii',0,4),i===1?'M74F':'M74Q');
        assert.equal(raw.readUInt16LE(4),[128,1280,1440][i]);
    }
    assert.equal((await get(stamp+'.74.bin')).status,200);
    assert.equal((await get(stamp+'.bin')).status,200);
    assert.equal((await get(stamp+'.fusion.bin')).status,200);
    assert.equal((await get(stamp+'.73.bin')).status,404);
    assert.equal((await get((stamp-300)+'.74.bin')).status,404);
    assert.equal(downloads,1);
});
