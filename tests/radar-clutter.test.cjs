const test=require('node:test');
const assert=require('node:assert/strict');
const radar=require('../app/src/main/assets/web/france-radar.js');
const {sampledRate,qualityAt}=require('../app/src/main/assets/web/radar-render.js');
const projection=require('../app/src/main/assets/web/vendor/proj4.js');

// Grid values are OPERA codes, e.g. 51, 65 and 68 correspond to
// 0.01, 0.04 and 0.05 mm/h respectively after the normal conversion.
function scene(extended=true){
    const w=33,h=30,n=w*h;
    const b=new ArrayBuffer(16+n*(extended?2:1)),head=new DataView(b);
    head.setUint32(0,extended?0x4d373451:0x4d373446);
    [w,h,740,2400].forEach((value,i)=>head.setUint16(4+i*2,value,true));
    const frame=radar.decode(b,projection);
    const set=(x,y,v=51)=>{frame.values[y*w+x]=v;};
    const hidden=(x,y)=>!!(frame.hidden?.[(y*w+x)>>3]&(1<<((y*w+x)&7)));
    const filter=()=>{frame.hidden=radar.clutterMask(frame);};
    return {frame,set,filter,hidden};
}

for(const extended of [true,false]){
    test('Les points et les blocs isolés de 2 × 2 sont filtrés avant interpolation, sans modifier la mesure · '+(extended?'M74Q':'M74F'),()=>{
        const {frame:f,set,filter,hidden}=scene(extended);
        set(15,9,65);
        for(const y of [15,16])for(const x of [7,8])set(x,y);
        f.quality?.fill(100);
        const raw=f.values.slice(),q=f.quality?.slice();
        filter();
        assert.ok(hidden(15,9));
        for(const y of [15,16])for(const x of [7,8])assert.ok(hidden(x,y));
        assert.deepEqual(f.values,raw);
        assert.deepEqual(f.quality??undefined,q);
        for(const offset of [0,.25,.5,.75,1]){
            const coord={index:[15*f.width+7],fx:[offset],fy:[offset]};
            assert.equal(sampledRate(f,coord,0),0);
            assert.equal(sampledRate(f,coord,0,true),1);
            assert.equal(qualityAt({data:f,coord},0),null);
        }
    });
}

test('Un écho plus fort, même isolé et à qualité nulle, protège aussi sa bordure',()=>{
    for(const code of [68,78,105,145,230]){
        const {frame,set,filter}=scene();
        set(12,14,code);set(14,16);
        filter();
        assert.equal(frame.hidden,null);
    }
});

test('Une faible averse compacte avec un trou et une bande fine oblique restent visibles',()=>{
    const {frame,set,filter}=scene();
    for(let j=8;j<=10;j++)for(let i=8;i<=10;i++)if(i!==9||j!==9)set(i,j);
    for(let d=0;d<9;d++)set(14+d,16+Math.floor(d/2));
    filter();
    assert.equal(frame.hidden,null);
    assert.equal(frame.values[9*frame.width+9],0);
});

test('Le filtre laisse intacts le sec, les trous de couverture et les bords de grille',()=>{
    const {frame,set,filter}=scene();
    set(1,11);set(18,18,255);set(18,19);
    filter();
    assert.equal(frame.hidden,null);
    const coord={index:[18*frame.width+18],fx:[0],fy:[0]};
    assert.equal(sampledRate(frame,coord,0),-1);
    coord.fy[0]=1;
    assert.equal(sampledRate(frame,coord,0),1);
    coord.index[0]=0;
    assert.equal(sampledRate(frame,coord,0),0);
});
