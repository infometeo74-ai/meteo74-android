const test=require('node:test');
const assert=require('node:assert/strict');
const France=require('../app/src/main/assets/web/france-radar.js');
const proj4=require('../app/src/main/assets/web/vendor/proj4.js');
const {fuseRate,qualityAt,regionalRate,sampledRate,pointGrid}=require('../app/src/main/assets/web/radar-render.js');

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
const constant=value=>grid({values:[value,value,value,value],width:2});
const view={common:true,fusion:true,mask:new Uint8Array([1])};
function inspect(observation,options={}){
    const v={...view,...options},detail={source:'europe',comparison:null};
    const rate=regionalRate(v,observation,0,detail);
    assert.equal(regionalRate(v,observation,0),rate,'même calcul pour le rendu et le toucher');
    return {rate,...detail};
}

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
    assert.equal(qualityAt(grid(legacy),0),1);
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
test('Le catalogue réserve la tuile qualité aux serveurs qui annoncent explicitement sa présence',async()=>{
    const time=Math.floor(Date.now()/300000)*300;
    for(const quality74 of [true,false,undefined,'true']){
        const [frame]=await France.loadFrames(async()=>({times:[time],quality74}));
        assert.ok(frame.url.endsWith('/'+time+'.bin'));
        assert.equal(frame.operaUrl,quality74===true?frame.url.replace(/\.bin$/,'.74.bin'):frame.url);
    }
});
test('OPERA apporte au plus un quart de l’écart et son influence décroît avec la qualité',()=>{
    // Rapport 2/3, soit un poids de 1/8 à pleine qualité et 1/16 à 50 %.
    assert.equal(fuseRate(160,240),170);
    assert.equal(fuseRate(240,160),230);
    assert.equal(fuseRate(160,240,.5),165);
    assert.equal(fuseRate(160,240,0),160);
    assert.equal(fuseRate(103,89),100);
    assert.equal(fuseRate(125,139,.303),126);
    for(const a of [1,10,30,100,200,500,1000,2000,5000,65534]){
        assert.equal(fuseRate(a,a),a);
        for(const b of [1,9,25,97,145,250,450,600,2450,65400]){
            const value=fuseRate(a,b);
            assert.ok(Number.isInteger(value)&&value>=Math.min(a,b)&&value<=Math.max(a,b));
            assert.ok(Math.abs(value-a)<=Math.abs(b-a)/4+1);
        }
    }
});
test('Un écart au moins triple ou un écho isolé garde la référence suisse, y compris à zéro',()=>{
    for(const [a,b] of [[300,100],[100,300],[100,301],[3500,20],[0,800],[800,0],[0,0]]){
        assert.equal(fuseRate(a,b),a);
    }
    assert.equal(fuseRate(-1,800),800);
    assert.equal(fuseRate(800,-1),800);
    assert.equal(fuseRate(-1,0),0);
    assert.equal(fuseRate(-1,-1),-1);
});
test('L’arrondi final conserve la tranche d’intensité du résultat',()=>{
    assert.equal(fuseRate(98,106),99); // 99,77 centièmes, encore sous 1 mm/h.
    assert.equal(fuseRate(100,104),101);
    const swiss=grid({width:2,values:[99,100,99,100]},.6,.5);
    assert.equal(inspect({swiss}).comparison.swiss,.99);
});
test('La qualité interpolée pondère la contribution de chaque écho, sans dilution par les cellules sèches',()=>{
    const data={width:2,values:[1,2,0,1],quality:[100,0,255,50],rateTable:[0,100,300]};
    assert.equal(qualityAt(grid(data,.5,.5),0),.3); // (100 + 0 + 0 + 50) / 500
    assert.equal(qualityAt(grid(data,.25,.75),0),.5);
    assert.equal(qualityAt(grid(data,0,.8),0),1);
    assert.equal(qualityAt(grid(data,1,0),0),0);
    assert.equal(qualityAt(grid(data,0,0,-1),0),0);
    assert.equal(qualityAt(grid({...data,quality:[255,0,0,0]}),0),0);
});
test('Au bord d’une lacune, le taux et la qualité utilisent la même cellule valide la plus proche',()=>{
    const data=France.decode(packet([105,255,125,105],[10,255,70,25]),proj4);
    const left=grid(data,.45,.6),right=grid(data,.55,.6);
    assert.equal(sampledRate(data,left.coord,0),273);
    assert.equal(qualityAt(left,0),.7);
    assert.equal(sampledRate(data,right.coord,0),65);
    assert.equal(qualityAt(right,0),.25);
    assert.equal(qualityAt(grid(data,.8,.2),0),0);
});
test('La limite du département et une panne du relief ne coupent pas le croisement',()=>{
    const pair={swiss:constant(160),france:constant(240)};
    for(const mask of [null,[0],undefined]){
        assert.deepEqual(inspect(pair,{mask}),inspect(pair));
        assert.equal(inspect(pair,{mask}).rate,170);
    }
    assert.deepEqual(inspect(pair,{common:false}),{rate:-1,source:'europe',comparison:null});
    assert.deepEqual(inspect(pair,{fusion:false}),{rate:160,source:'swiss',comparison:null});
    assert.equal(inspect({france:pair.france},{fusion:false}).rate,-1);
});
test('Le point géographique garde sa propre interpolation sans dépendre du pixel affiché',()=>{
    const data={width:2,height:2,dx:1,dy:1,x0:6,y0:47,projection:{forward:p=>p},values:[0,100,200,300]};
    const at=(x,y)=>pointGrid(grid(data,.9,.9),x,y);
    for(const [x,y,rate] of [[6.5,46.5,0],[6.75,46.25,75],[7,46,150],[7.75,45.25,300],[5.9,46,-1],[7,44.9,-1]]){
        assert.equal(inspect({swiss:at(x,y)}).rate,rate);
    }
    data.values[0]=65535;
    assert.equal(inspect({swiss:at(6.7,46.3),france:constant(123)}).source,'france');
    assert.equal(inspect({swiss:at(6.7,46.3),france:constant(123)}).rate,123);
});
test('La grille qualité étendue est prioritaire et la grille nationale reste disponible',async()=>{
    const time=Math.floor(Date.now()/300000)*300;
    const [frame]=await France.loadFrames(async()=>({times:[time],quality74:true,qualityFusion:true}));
    assert.ok(frame.operaUrl.endsWith('/'+time+'.fusion.bin'));
    assert.ok(frame.url.endsWith('/'+time+'.bin'));
});
test('Le détail distingue la fusion, une qualité nulle et une divergence prioritaire',()=>{
    const france=grid(France.decode(packet([105,105,105,105],[0,100,0,100]),proj4),.5,.5);
    assert.deepEqual(inspect({swiss:constant(100),france}),{
        rate:98,source:'fusion',comparison:{swiss:1,france:.65,status:'blend',quality:.5}
    });
    france.coord.fx=[0];
    assert.deepEqual(inspect({swiss:constant(100),france}),{
        rate:100,source:'swiss',comparison:{swiss:1,france:.65,status:'quality',quality:0}
    });
    assert.deepEqual(inspect({swiss:constant(195),france}),{
        rate:195,source:'swiss',comparison:{swiss:1.95,france:.65,status:'gap',quality:0}
    });
    assert.deepEqual(inspect({swiss:constant(0),france:constant(0)}),{
        rate:0,source:'fusion',comparison:{swiss:0,france:0,status:'blend',quality:null}
    });
});
test('Les observations absentes ne deviennent ni un zéro ni une seconde confirmation',()=>{
    const empty=constant(65535),france=grid(France.decode(packet([105,105,105,105]),proj4));
    assert.deepEqual(inspect({swiss:empty,france}),{
        rate:65,source:'france',comparison:{swiss:null,france:.65,status:'single',quality:null}
    });
    assert.deepEqual(inspect({swiss:constant(0),france:empty}),{
        rate:0,source:'swiss',comparison:{swiss:0,france:null,status:'single',quality:null}
    });
    assert.deepEqual(inspect({swiss:empty}),{rate:-1,source:'europe',comparison:null});
});

test('Le recadrage en mémoire garde la qualité des quatre voisins et la grille nationale',()=>{
    const width=1440,height=1300,n=width*height,buffer=new ArrayBuffer(16+2*n);
    const header=new DataView(buffer);
    header.setUint32(0,0x4d373451);
    [width,height,740,2400].forEach((value,i)=>header.setUint16(4+i*2,value,true));
    const full=France.decode(buffer,proj4);
    full.values.fill(105);
    for(let i=0;i<n;i++)full.quality[i]=(i*37)%101;
    const compact=France.forFusion(full);
    assert.ok(compact.quality.length<n/2);
    assert.notEqual(compact.values.buffer,buffer);
    assert.deepEqual(compact.values,full.values);
    for(const [col,row] of [[1397,2699],[1680,3100],[2129,3362]]){
        const index=(row-2400)*width+col-740;
        for(const [x,y] of [[.3,.7],[.95,.5],[1,1],[0,0]]){
            assert.equal(qualityAt(grid(full,x,y,index),0),qualityAt(grid(compact,x,y,index),0));
        }
        compact.values[index]=full.values[index]=255;
        assert.equal(qualityAt(grid(full,.6,.35,index),0),qualityAt(grid(compact,.6,.35,index),0));
    }
});

// Three camera sizes, independent of the DEM or the European background.
// All clicks refer to the same point, far from the centre of one wide pixel.
test('Le moteur conserve une pluie localisée aux trois zooms avec ou sans seconde source',async t=>{
    const R=require('../app/src/main/assets/web/radar-render.js');
    const data={width:2,height:2,x0:6,y0:46.5,dx:.01,dy:.01,projection:{forward:p=>p}};
    const mocks={
        SwissRadar:{decode:()=>({...data,key:'ch',values:[0,1,2,3]})},
        FranceRadar:{decode:()=>({...data,key:'fr',values:[105,105,105,105],rateTable:{105:65},quality:[70,70,70,70]}),forFusion:x=>x},
        OffscreenCanvas:class{getContext(){return {createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}};}},
        fetch:async url=>({ok:url==='rzc'||url==='scan.fusion.bin',arrayBuffer:()=>new ArrayBuffer(0)})
    };
    for(const [name,value] of Object.entries(mocks)){
        const old=global[name];global[name]=value;
        t.after(()=>{if(old===undefined)delete global[name];else global[name]=old;});
    }
    const lon=6.0075,lat=46.4925;
    let id=0;
    for(const single of [false,true])for(const [provider,z] of [['swiss',11],['france',6],['europe',4]]){
        const scale=256*2**z,left=Math.round((lon+180)/360*scale-32);
        const top=Math.round((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*scale/2-32);
        const view={id:++id,z,left,top,w:64,h:64,cssW:64,cssH:64,common:true,fusion:true,provider};
        const operaUrl=single?'missing.fusion.bin':'scan.fusion.bin';
        const frame={time:1200,url:provider==='swiss'?'rzc':provider==='france'?operaUrl:undefined,
            localUrl:provider==='swiss'?undefined:'rzc',operaUrl};
        let sample,image;
        const handle=R.engine(m=>{if(m.type==='sample')sample=m;if(m.type==='frame')image=m;});
        await handle({type:'prepare',view});
        await handle({type:'frame',id,frame});
        assert.equal(image.paired,!single);
        await handle({type:'sample',id,frame,lon,lat,x:.5,y:.5});
        assert.equal(sample.source,single?'swiss':'fusion');
        assert.equal(sample.comparison.swiss,.75);
        assert.equal(sample.comparison.france,single?null:.65);
        assert.equal(sample.rate,single?.75:.74);
    }
});

test('Le raccord vers OPERA conserve les échos quand le radar suisse est éloigné',()=>{
    const {activeSites}=require('../app/src/main/assets/web/swiss-radar.js');
    assert.deepEqual(activeSites('WMO:06699\0'),[[2497057,1142408]]);
    assert.equal(activeSites().length,5);
    const dry=constant(0),france=grid(France.decode(packet([125,125,125,125],[0,0,0,0]),proj4));
    // The test pixel is due west of La Dôle. Its distance alone changes.
    Object.assign(dry.data,{sites:activeSites('WMO:06699'),dx:1000,dy:1000,y0:1142908});
    const at=km=>{
        dry.data.x0=2496557-1000*km;
        return inspect({swiss:dry,france});
    };
    assert.equal(at(80).rate,0);
    assert.equal(at(125).rate,137);
    assert.equal(at(125).comparison.status,'range');
    assert.equal(at(170).rate,273);
    assert.equal(at(170).source,'france');
    assert.equal(at(242).rate,273);
    assert.equal(at(242).comparison.quality,0);
    let last=0;
    for(let d=0;d<=246;d+=.25){
        const {rate}=at(d);
        assert.ok(rate>=last&&rate-last<=2);
        last=rate;
    }
    assert.equal(inspect({swiss:dry,france:constant(65535)}).rate,0);
    assert.equal(inspect({swiss:constant(65535),france}).rate,273);
    // Losing the near radar must change the weight even on the same grid.
    dry.data.x0=2496557;
    dry.data.sites=activeSites('WMO:06661');
    assert.equal(inspect({swiss:dry,france}).rate,273);
    dry.data.sites=activeSites('WMO:06661,WMO:06699');
    assert.equal(inspect({swiss:dry,france}).rate,0);
});
