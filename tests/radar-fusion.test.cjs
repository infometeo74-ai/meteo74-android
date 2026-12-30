const test=require('node:test');
const assert=require('node:assert/strict');
const France=require('../app/src/main/assets/web/france-radar.js');
const proj4=require('../app/src/main/assets/web/vendor/proj4.js');
const {engine,qualityAt,sampledRate,pointGrid}=require('../app/src/main/assets/web/radar-render.js');

function packet(values,quality){
    const bytes=new ArrayBuffer(16+values.length+(quality?.length||0));
    const header=new DataView(bytes);
    header.setUint32(0,quality?0x4d373451:0x4d373446); // M74Q / M74F
    [2,2,1608,3032].forEach((value,i)=>header.setUint16(4+i*2,value,true));
    new Uint8Array(bytes,16).set(values);
    if(quality)new Uint8Array(bytes,16+values.length).set(quality);
    return bytes;
}
const grid=(data,x=0,y=0,index=0)=>({data,coord:{index:[index],fx:[x],fy:[y]}});
test('M74Q sépare réflectivité et qualité en gardant la projection de la grille France',()=>{
    const codes=[0,255,105,125],quality=[255,255,0,70];
    const current=France.decode(packet(codes,quality),proj4);
    const legacy=France.decode(packet(codes),proj4);
    assert.deepEqual([...current.values],codes);
    assert.deepEqual([...current.quality],quality);
    assert.equal(current.x0,1608000);
    assert.equal(current.y0,-3032000);
    assert.equal(current.key,legacy.key);
    assert.equal(legacy.quality,null);
    assert.equal(qualityAt(grid(legacy),0),null);
    for(const [x,y,rate] of [[0,0,0],[1,0,-1],[0,1,65],[1,1,273]]){
        const {coord}=grid(current,x,y);
        assert.equal(sampledRate(current,coord,0),rate);
        assert.equal(sampledRate(legacy,coord,0),rate);
    }
});
test('M74Q refuse une bande absente, tronquée, surnuméraire ou hors grille',()=>{
    const bytes=packet([0,105,125,255],[0,100,30,255]);
    for(const n of [16,20,23])assert.throws(()=>France.decode(bytes.slice(0,n),proj4));
    assert.throws(()=>France.decode(packet([0,105,125,255],[1,2,3,4,5]),proj4));
    new DataView(bytes).setUint16(8,3799,true);
    assert.throws(()=>France.decode(bytes,proj4));
});
test('Une tuile limitée à la Haute-Savoie ne remplace jamais la grille nationale',async()=>{
    const time=Math.floor(Date.now()/300000)*300;
    for(const qualityFusion of [false,undefined,'true']){
        const [frame]=await France.loadFrames(async()=>({times:[time],quality74:true,qualityFusion}));
        assert.ok(frame.url.endsWith('/'+time+'.bin'));
        assert.equal(frame.operaUrl,frame.url);
    }
});
test('La qualité interpolée pondère la contribution de chaque écho, sans dilution par les cellules sèches',()=>{
    const data={width:2,values:[1,2,0,1],quality:[100,0,255,50],rateTable:[0,100,300]};
    assert.equal(qualityAt(grid(data,.5,.5),0),.3); // (100 + 0 + 0 + 50) / 500
    assert.equal(qualityAt(grid(data,.25,.75),0),.5);
    assert.equal(qualityAt(grid(data,0,.8),0),1);
    assert.equal(qualityAt(grid(data,1,0),0),0);
    assert.equal(qualityAt(grid(data,0,0,-1),0),null);
    assert.equal(qualityAt(grid({...data,quality:[255,0,0,0]}),0),null);
});
test('Au bord d’une lacune, le taux et la qualité utilisent la même cellule valide la plus proche',()=>{
    const data=France.decode(packet([105,255,125,105],[10,255,70,25]),proj4);
    const left=grid(data,.45,.6),right=grid(data,.55,.6);
    assert.equal(sampledRate(data,left.coord,0),273);
    assert.equal(qualityAt(left,0),.7);
    assert.equal(sampledRate(data,right.coord,0),65);
    assert.equal(qualityAt(right,0),.25);
    assert.equal(qualityAt(grid(data,.8,.2),0),null);
});
test('Le point géographique garde sa propre interpolation sans dépendre du pixel affiché',()=>{
    const data={width:2,height:2,dx:1,dy:1,x0:6,y0:47,projection:{forward:p=>p},values:[0,100,200,300]};
    const at=(x,y)=>pointGrid(grid(data,.9,.9),x,y);
    for(const [x,y,rate] of [[6.5,46.5,0],[6.75,46.25,75],[7,46,150],[7.75,45.25,300],[5.9,46,-1],[7,44.9,-1]]){
        assert.equal(sampledRate(data,at(x,y).coord,0),rate);
    }
    data.values[0]=65535;
    assert.equal(sampledRate(data,at(6.7,46.3).coord,0),-1);
});
test('La grille qualité étendue est prioritaire et la grille nationale reste disponible',async()=>{
    const time=Math.floor(Date.now()/300000)*300;
    const [frame]=await France.loadFrames(async()=>({times:[time],quality74:true,qualityFusion:true}));
    assert.ok(frame.operaUrl.endsWith('/'+time+'.fusion.bin'));
    assert.ok(frame.url.endsWith('/'+time+'.bin'));
});

// Exercise the worker itself. The OPERA and Swiss observations may disagree
// even when both refer to the exact same instant and point.
function fixture(t,{provider='france',z=6,code=105,quality=70,ch=.75,offset=0,fail=[],delay=null,common=true}={}){
    const data={width:2,height:2,x0:6,y0:46.5,dx:.01,dy:.01,projection:{forward:p=>p}};
    const values=n=>[n,n,n,n];
    const messages=[],requests=[],time=1200;
    const mocks={
        SwissRadar:{
            loadFrames:async()=>{requests.push('list');if(delay)await delay;return [{time:time+offset,url:'rzc'}];},
            decode:()=>({...data,key:'ch',values:values(ch)})
        },
        FranceRadar:{decode:extended=>({...data,key:'fr',missing:255,values:values(code),
            rateTable:{0:0,105:65},quality:extended?values(quality):null})},
        OffscreenCanvas:class{getContext(){return {
            createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:m=>{this.pixels=m.data;}
        };}},
        fetch:async url=>{
            const radar=['rzc','1200.fusion.bin','1500.fusion.bin','1200.bin'].includes(url);
            if(radar)requests.push(url);
            return {ok:radar&&!fail.includes(url),arrayBuffer:()=>url.endsWith('.fusion.bin')};
        }
    };
    for(const [name,value] of Object.entries(mocks)){
        const old=global[name];global[name]=value;
        t.after(()=>{if(old===undefined)delete global[name];else global[name]=old;});
    }
    const lon=6.0075,lat=46.4925,id=1;
    const scale=256*2**z,left=Math.round((lon+180)/360*scale-32);
    const top=Math.round((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*scale/2-32);
    const view={id,z,left,top,w:64,h:64,cssW:64,cssH:64,common,fusion:true,provider};
    const frame={time,operaUrl:'1200.fusion.bin',nationalUrl:'1200.bin',localUrl:'rzc'};
    const handle=engine(m=>messages.push(m));
    let token=0;
    const last=type=>messages.findLast(m=>m.type===type);
    return {requests,messages,last,frame,view,handle,
        async draw(){await handle({type:'prepare',view});await handle({type:'frame',id,frame});return last('frame');},
        async tap(compare=false,x=lon){
            await handle({type:'sample',id,frame,token:++token,compare,lon:x,lat,x:.5,y:.5});
            return last('sample');
        }
    };
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));

for(const provider of ['france','europe'])test('Vecteurs après actualisation et changement de grille · '+provider,async t=>{
    const {view,handle,last,frame}=fixture(t,{provider});
    let runs=0,serial=0;
    const old=global.RadarMotion;
    t.after(()=>{if(old===undefined)delete global.RadarMotion;else global.RadarMotion=old;});
    global.RadarMotion={
        layout:()=>null,reduce:()=>({}),
        track:()=>({width:1,height:1,scale:.1,data:new Uint8Array([128,128+(++runs),0,255])})
    };
    const next={time:1500,operaUrl:'1500.fusion.bin'};
    const draw=async scan=>{
        await handle({type:'frame',id:view.id,serial:++serial,frame:scan});
        const m=last('frame');
        assert.equal(m.serial,serial);
        const move=m.moves[0];
        if(!move)return null;
        // Emulate postMessage detaching the worker buffer.
        return structuredClone(move,{transfer:[move.field.data.buffer]});
    };
    const prepare=()=>handle({type:'prepare',view:{...view,motion:true,cadence:300}});
    await prepare();
    assert.equal(await draw(next),null);
    const first=await draw(frame);
    assert.deepEqual([first.before,first.after],[2,1]);
    const update=await draw(next);
    assert.deepEqual([update.before,update.after],[2,3]);
    assert.equal(runs,provider==='europe'?2:1);
    if(provider==='france')assert.deepEqual(update.field,first.field);
    const previous=runs;
    await draw({...frame,operaUrl:'1200.bin'});
    assert.equal(runs,previous+1);
    await prepare();
    assert.equal(await draw(frame),null);
    await draw(next);
    assert.equal(runs,previous+2);
});

for(const [provider,z] of [['france',6],['swiss',11],['europe',4]]){
    test('OPERA seul à la même coordonnée, même avec l’ancien réglage de fusion · '+provider,async t=>{
        const f=fixture(t,{provider,z});
        assert.ok(await f.draw());
        const sample=await f.tap();
        assert.equal(sample.source,'france');
        assert.equal(sample.rate,.65);
        assert.equal(sample.quality,.7);
        assert.equal(sample.compare,false);
        assert.deepEqual(f.requests,['1200.fusion.bin']);
    });
}
for(const [code,ch,expected] of [[105,0,.65],[105,.75,.65],[0,2,0],[255,.75,null],[105,NaN,.65]]){
    test('La comparaison ne modifie ni les pixels ni le relevé OPERA · '+code+' / '+ch,async t=>{
        const f=fixture(t,{code,ch,quality:0,z:13});
        const frame=await f.draw(),before=frame.image.pixels.slice();
        assert.deepEqual(f.requests,['1200.fusion.bin']);
        const primary=await f.tap(true);
        assert.equal(primary.rate,expected);
        if(expected>0)assert.equal(primary.quality,0);
        await flush();
        const other=f.last('comparison');
        assert.equal(other.time,primary.time);
        assert.equal(other.token,primary.token);
        assert.equal(other.rate,Number.isFinite(ch)?ch:null);
        assert.equal((await f.tap()).rate,expected);
        assert.deepEqual(frame.image.pixels,before);
        assert.equal(f.messages.filter(m=>m.type==='frame').length,1);
        assert.deepEqual(f.requests,['1200.fusion.bin','list','rzc']);
    });
}
test('Aucune lecture suisse à cinq minutes de décalage',async t=>{
    const f=fixture(t,{offset:300});
    await f.draw();
    assert.equal((await f.tap(true)).rate,.65);
    await flush();
    assert.deepEqual(f.requests,['1200.fusion.bin','list']);
    assert.equal(f.last('comparison').rate,null);
});
test('Une réponse suisse retardée ne peut pas écraser le point suivant',async t=>{
    let release;
    const f=fixture(t,{delay:new Promise(resolve=>{release=resolve;})});
    await f.draw();
    assert.equal((await f.tap(true)).rate,.65);
    assert.equal((await f.tap(false,6.01)).rate,.65);
    release();await flush();
    assert.equal(f.last('comparison'),undefined);
    assert.deepEqual(f.requests,['1200.fusion.bin','list']);
});
test('Une panne du produit étendu conserve le même relevé OPERA sans indice de qualité',async t=>{
    const f=fixture(t,{fail:['1200.fusion.bin'],common:false});
    assert.ok(await f.draw());
    const primary=await f.tap();
    assert.equal(primary.quality,null);
    assert.equal(primary.source,'france');
    assert.equal(primary.rate,.65);
    assert.deepEqual(f.requests,['1200.fusion.bin','1200.bin']);
});
test('Une panne OPERA ne produit jamais une image France partielle à partir de la Suisse',async t=>{
    const f=fixture(t,{fail:['1200.fusion.bin','1200.bin']});
    assert.equal(await f.draw(),undefined);
    assert.equal(f.last('error').key,1200);
    assert.deepEqual(f.requests,['1200.fusion.bin','1200.bin']);
});
test('La source suisse reste disponible en mode local',async t=>{
    const f=fixture(t,{provider:'swiss',common:false});
    delete f.frame.operaUrl;
    f.frame.url='rzc';
    assert.ok(await f.draw());
    const s=await f.tap(true);
    assert.equal(s.source,'swiss');
    assert.equal(s.rate,.75);
    assert.deepEqual(f.requests,['rzc']);
});

for(const [ch,expected,source,trace] of [[0,0,'swiss',false],[.02,0,'swiss',true],[.05,.05,'swiss',false],
    [.15,.15,'swiss',false],[2,2,'swiss',false],[NaN,.65,'france',false]]){
    test('Radar automatique au sol, lecture et couleur cohérentes · '+ch,async t=>{
        const f=fixture(t,{ch,common:false,z:13});
        f.frame.surface={time:f.frame.time,url:'rzc'};
        const frame=await f.draw(),s=await f.tap();
        assert.equal(s.source,source);
        assert.equal(s.rate,expected);
        assert.equal(!!s.trace,trace);
        const alpha=frame.image.pixels[4*(32*64+32)+3];
        assert.equal(alpha,expected===0?0:expected<.1?68:expected<.3?155:245);
        if(source==='swiss'){
            assert.equal((await f.tap(true)).rate,expected);
            await flush();
            assert.equal(f.last('comparison').rate,.65);
            assert.equal(f.requests.filter(url=>url==='1200.fusion.bin').length,1);
        }
    });
}
for(const [time,fail] of [[900,false],[1200,true]])test('Le fond disponible est conservé si RZC manque ou est décalé '+time,async t=>{
    const f=fixture(t,{common:false,z:13,ch:0,fail:fail?['rzc']:[]});
    f.frame.surface={time,url:'rzc'};
    const frame=await f.draw(),s=await f.tap();
    assert.equal(s.rate,.65);
    assert.equal(s.source,'france');
    assert.equal(frame.surfaceFailed,fail);
    assert.equal(f.requests.includes('rzc'),fail);
});
