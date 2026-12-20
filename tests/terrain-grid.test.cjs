'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const grid=require('../app/src/main/assets/web/terrain-grid.js');
const script=fs.readFileSync(require.resolve('../app/src/main/assets/web/terrain-grid.js'),'utf8');
const pack=fs.readFileSync(require.resolve('../app/src/main/assets/web/assets/alps.bin'));
const bytes=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-5,actual+' ≠ '+expected);
const column=(x,z=9)=>(x/2**z)*360-180;
const row=(y,z=9)=>Math.atan(Math.sinh(Math.PI*(1-2*y/2**z)))*180/Math.PI;
const color=(h,alpha=255)=>[128+Math.floor(h/256),Math.floor(h)%256,Math.round((h%1)*256),alpha];
const pixels=h=>Buffer.alloc(512*512*4,Buffer.from(color(h)));

test('Les 16 images embarquées sont complètes et au format WebP sans perte',()=>{
    const parts=grid.unpack(bytes(pack));
    assert.equal(parts.length,16);
    for(const part of parts){
        const b=Buffer.from(part);
        assert.equal(b.toString('ascii',8,16),'WEBPVP8L');
        assert.equal(b.readUInt32LE(4),b.length-8);
        const size=b.readUInt32LE(21);
        assert.equal((size&16383)+1,512);
        assert.equal(((size>>>14)&16383)+1,512);
    }
    const broken=Buffer.from(pack);
    broken[68]=0;
    for(const b of [pack.subarray(0,30),pack.subarray(0,-1),broken,Buffer.concat([pack,Buffer.alloc(1)])])
        assert.throws(()=>grid.unpack(bytes(b)));
});

test('Le décodage Terrarium garde les décimètres et exclut le vide et les pixels transparents',()=>{
    const rgba=pixels(0);
    for(const [i,c] of [color(482.75),color(4805.5),color(450,128),color(5000),[127,255,255,255]].entries())
        rgba.set(c,i*4);
    const data=grid.decode(rgba);
    assert.deepEqual([...data.slice(0,6)],[4828,48055,0,0,0,0]);
    assert.throws(()=>grid.decode(rgba.subarray(4)));
    assert.throws(()=>grid.decode(pixels(0)));
});

test('Les coordonnées de la grille sont en Mercator et la distance au sol décroît avec le zoom',()=>{
    for(const [lat,lon] of [[46.1333,6.26667],[45.83262,6.86517],[46.2037,6.15531],[45.8298,7.0839]])
        assert.ok(grid.inArea(lat,lon));
    for(const [lat,lon] of [[48.85,2.35],[NaN,6.265],[46,grid.region.west],[grid.region.north,6]])
        assert.equal(grid.inArea(lat,lon),false);
    close(grid.region.south,row(184));close(grid.region.east,column(267));
    close(grid.spacing(46.1,17),.414074806);
    close(grid.spacing(46.1,16),2*grid.spacing(46.1,17));
});

test('Interpolation entre les centres des cellules sans transformer un manque en altitude zéro',()=>{
    const h=new Uint16Array(512*512);
    h[0]=1000;h[1]=2000;h[512]=3000;h[513]=4000;
    const at=(x,y)=>grid.interpolate(h,x,y,10,528,364);
    close(at(.25,.5),225);
    close(at(-.5,0),100);
    h[1]=0;
    close(at(.25,.25),100);
    assert.ok(Number.isNaN(at(.75,.25)));
});

// Run the actual loader, decoder, Mercator lookup and radar surface together.
// Simulate only browser bitmap I/O and network responses. In the 4 × 4
// regional pack, tile i has the constant height (i + 1) × 100 m.
function setup(timers={}){
    let count=0;
    const s={now:1e6,assets:0,requests:[],closed:0,readerCalls:0,network:async()=>null};
    const context={
        Math,Number,AbortController,setTimeout,clearTimeout,...timers,Date:{now:()=>s.now},navigator:{onLine:true},
        TerrainHeight:{create:()=>({read(...args){s.readerCalls++;return s.exact(...args);}})},
        Blob:class{constructor(){this.alt=100*(1+count++%16);}},
        async createImageBitmap(blob){
            return {width:512,height:512,data:blob.data||pixels(blob.alt),close(){s.closed++;}};
        },
        OffscreenCanvas:class{getContext(){return {
            drawImage(image){this.image=image;},getImageData(){return this.image;}
        };}},
        async fetch(url,options){
            if(url==='assets/alps.bin'){
                s.assets++;return {ok:!s.badPack,arrayBuffer:async()=>bytes(pack)};
            }
            s.requests.push(url);
            const data=await s.network(url,options);
            return data instanceof Uint8Array?{ok:true,blob:async()=>({data})}:{ok:false,status:data||503};
        }
    };
    vm.runInNewContext('(function(Math,Number){'+script+'})(Math,Number)',context);
    s.grid=context.MeteoTerrain;s.grid.init(()=>{});
    s.nav=context.navigator;
    return s;
}
function viewport(){
    const x=[128,129,130],y=[128,129];
    return {z:10,w:3,h:2,cssW:3,signal:new AbortController().signal,
        lon:x.map(i=>column(528+(i+.5)/512,10)),lat:y.map(i=>row(364+(i+.5)/512,10))};
}

test('Hors connexion le paquet local suffit et l’interpolation traverse quatre tuiles',async()=>{
    const s=setup(),g=s.grid;
    s.nav.onLine=false;
    assert.equal(g.sample(46,6),null);
    const pending=g.read(row(182),column(264));
    assert.deepEqual(await Promise.all([g.load(),g.load()]),[true,true]);
    const data=await pending;
    assert.equal(s.assets,1);assert.equal(s.closed,16);
    assert.equal(s.readerCalls,0);assert.equal(s.requests.length,0);
    close(data.z,(500+600+900+1000)/4);
    assert.equal(data.level,9);
    assert.match(data.source,/Mapterhorn.*aperçu/);
    assert.equal(data.step,null);
    assert.equal(g.sample(46,6,8),null);
    close(g.sample(row(180.5),column(263.5)).z,100);
    close(g.sample(row(183.5),column(266.5)).z,1600);
});

test('Le point exact a priorité, une panne retrouve le relief local et une annulation reste définitive',async()=>{
    const s=setup(),g=s.grid,v=viewport(),lat=v.lat[0],lon=v.lon[0];
    const exact={z:1019.46,step:.5,source:'IGN LiDAR HD',slope:25,aspect:180};
    s.exact=async()=>exact;
    assert.equal(await g.read(0,0),null);
    assert.equal(await g.read(lat,lon,AbortSignal.abort()),null);
    assert.equal(s.assets,0);assert.equal(s.readerCalls,0);
    assert.deepEqual(await g.read(lat,lon),exact);
    s.exact=async()=>{throw Error('offline');};
    assert.equal((await g.read(lat,lon)).z,1000);
    s.exact=async()=>({z:-99999});
    assert.equal((await g.read(lat,lon)).level,9);
    let resolve;
    const ctl=new AbortController();
    s.exact=()=>new Promise(r=>{resolve=r;});
    const task=g.read(lat,lon,ctl.signal);
    ctl.abort();resolve(exact);
    assert.equal(await task,null);
});

test('Le chargement local reprend après une erreur et le cache ne double pas les requêtes de détail',async()=>{
    const s=setup(),g=s.grid;
    s.badPack=true;
    assert.equal(await g.load(),false);
    s.badPack=false;
    assert.equal(await g.load(),true);
    assert.equal(s.assets,2);
    for(const args of [[8,132,91],[18,135168,93184],[10,525,364],[10,528,368]])
        assert.equal(await g.tile(...args),null);
    assert.equal(s.requests.length,0);
    s.network=async()=>pixels(1342.5);
    const loaded=await Promise.all([g.tile(10,528,364),g.tile(10,528,364)]);
    assert.equal(loaded[0],loaded[1]);
    assert.equal(await g.tile(10,528,364),loaded[0]);
    assert.deepEqual(s.requests,['https://tiles.mapterhorn.com/10/528/364.webp']);
    const {lat,lon}=viewport();
    close(g.sample(lat[1],lon[2]).z,1342.5);
    close(g.sample(lat[1],lon[2],9).z,1000);
});

test('Les erreurs 404 et 503 ont des délais distincts, y compris au deuxième échec',async()=>{
    const s=setup(),tile=()=>s.grid.tile(10,528,364);
    assert.equal(await tile(),null);
    assert.equal(await tile(),null);
    assert.equal(s.requests.length,1);
    s.now+=11000;
    await tile();await tile();
    assert.equal(s.requests.length,2);
    s.network=async()=>404;
    s.now+=11000;
    await tile();
    s.now+=3599000;
    await tile();
    assert.equal(s.requests.length,3);
    s.now+=2000;s.network=async()=>pixels(1031);
    assert.equal((await tile())[0],10310);
});

test('La surface radar suit les lignes nord-sud et retrouve le terrain régional en cas de panne',async()=>{
    const s=setup(),g=s.grid,v=viewport();
    assert.equal(await g.surface({...v,lon:[1,2,3]}),null);
    assert.equal(s.assets,0);
    const coarse=await g.surface(v);
    assert.equal(coarse.complete,false);
    assert.deepEqual([...coarse.heights],Array(6).fill(1000));
    s.now+=11000;
    s.network=async()=>{
        const data=pixels(1200);
        for(let i=0;i<6;i++)data.set(color(1201+i),4*((128+Math.floor(i/3))*512+128+i%3));
        return data;
    };
    const fine=await g.surface(v);
    assert.equal(fine.level,10);assert.equal(fine.complete,true);
    assert.deepEqual([...fine.heights],[1201,1202,1203,1204,1205,1206]);
    assert.deepEqual([...coarse.heights],Array(6).fill(1000));
    assert.equal(await g.surface({...v,signal:AbortSignal.abort()}),null);
    assert.equal(s.requests.length,2);
});

test('Un pixel absent dans une tuile valide reçoit le même repli au toucher et sur le radar',async()=>{
    const s=setup(),g=s.grid,v=viewport();
    s.network=async()=>{
        const data=pixels(1200);
        data[4*(128*512+129)+3]=0;
        return data;
    };
    const fine=await g.surface(v);
    assert.equal(g.sample(v.lat[0],v.lon[1]).level,9);
    assert.equal(fine.heights[1],g.sample(v.lat[0],v.lon[1]).z);
    assert.equal(fine.heights[0],1200);
    assert.equal(fine.complete,false);
});

test('La surface hors connexion ne tente pas de téléchargement et reprend au retour du réseau',async()=>{
    const s=setup(),g=s.grid,v=viewport();
    s.nav.onLine=false;
    const data=await g.surface(v);
    assert.deepEqual([...data.heights],Array(6).fill(1000));
    assert.equal(s.requests.length,0);
    s.nav.onLine=true;
    s.network=async()=>pixels(1398);
    assert.equal((await g.surface(v)).heights[0],1398);
});

test('Une tuile trop lente ne bloque pas la surface et son arrivée ne déplace pas le relief en lecture',async()=>{
    const timers=new Map();
    const s=setup({
        setTimeout(fn,ms){timers.set(ms,fn);return ms;},
        clearTimeout(ms){timers.delete(ms);}
    });
    let finish;
    s.network=()=>new Promise(resolve=>{finish=resolve;});
    const v=viewport(),g=s.grid;
    await g.load();
    const task=g.surface(v);
    await new Promise(resolve=>setImmediate(resolve));
    const deadline=Math.min(...timers.keys());
    assert.ok(deadline>0&&deadline<3000);
    timers.get(deadline)();
    const initial=await task;
    assert.equal(initial.complete,false);
    assert.deepEqual([...initial.heights],Array(6).fill(1000));
    finish(pixels(1801));
    await new Promise(resolve=>setImmediate(resolve));
    const next=await g.surface(v);
    assert.equal(next.complete,true);
    assert.deepEqual([...next.heights],Array(6).fill(1801));
    assert.deepEqual([...initial.heights],Array(6).fill(1000));
    assert.equal(s.requests.length,1);
});

test('À la limite du paquet, la grille ne prolonge ni une altitude ni un zéro hors emprise',async()=>{
    const s=setup(),g=s.grid;
    s.nav.onLine=false;
    const v={...viewport(),z:9,lon:[column(262.9),column(263.1),column(263.2)],lat:[row(180.2),row(180.3)]};
    const surface=await g.surface(v);
    for(const i of [0,3])assert.ok(Number.isNaN(surface.heights[i]));
    for(const i of [1,2,4,5])close(surface.heights[i],100);
    assert.equal(await g.read(v.lat[0],v.lon[0]),null);
    assert.equal(s.requests.length,0);
});
