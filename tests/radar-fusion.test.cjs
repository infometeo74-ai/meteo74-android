const test=require('node:test');
const assert=require('node:assert/strict');
const France=require('../app/src/main/assets/web/france-radar.js');
const proj4=require('../app/src/main/assets/web/vendor/proj4.js');
const {fuseRate,qualityAt,regionalRate,sampledRate}=require('../app/src/main/assets/web/radar-render.js');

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
test('Hors du 74 et en mode natif la source ne change pas, le mode commun seul conserve RZC',()=>{
    const pair={swiss:constant(160),france:constant(240)};
    for(const options of [{common:false},{mask:null},{mask:[0]}]){
        assert.deepEqual(inspect(pair,options),{rate:-1,source:'europe',comparison:null});
    }
    assert.deepEqual(inspect(pair,{fusion:false}),{rate:160,source:'swiss',comparison:null});
    assert.equal(inspect({france:pair.france},{fusion:false}).rate,-1);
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
