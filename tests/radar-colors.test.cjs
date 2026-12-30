const test=require('node:test');
const assert=require('node:assert/strict');
const colors=require('../app/src/main/assets/web/radar-colors.js');
const europe=require('../app/src/main/assets/web/europe-radar.js');
const france=require('../app/src/main/assets/web/france-radar.js');
const renderer=require('../app/src/main/assets/web/radar-render.js');
const proj4=require('../app/src/main/assets/web/vendor/proj4.js');

function franceGrid(raw){
    const buffer=new ArrayBuffer(20),header=new DataView(buffer);
    header.setUint32(0,0x4d373446);
    header.setUint16(4,2,true);header.setUint16(6,2,true);
    new Uint8Array(buffer,16).set(raw);
    return france.decode(buffer,proj4);
}
function color(rate,neige,blend=false){
    const rgba=new Uint8ClampedArray(4);
    colors.paint(rgba,0,rate,neige,blend);
    return [...rgba];
}
test('the historic Swiss rain and snow colours and the nine legend thresholds stay in sync',()=>{
    const thresholds=[0,.1,.3,1,2,5,10,20,50];
    assert.deepEqual(colors.intensityBands.map(b=>b.from),thresholds);
    for(const [i,band] of colors.intensityBands.entries()){
        for(const snow of [false,true]){
            const rgb=color(100*band.from,snow);
            assert.equal('#'+Buffer.from(rgb.slice(0,3)).toString('hex'),band[snow?'snow':'rain']);
            assert.equal(rgb[3],i===0?0:i===1?(snow?177:155):245);
        }
    }
    assert.deepEqual(color(50000,false),color(5000,false));
});
test('a French echo and both European phases match a Swiss rate pixel for pixel',()=>{
    const examples=[
        // dBZ, independently rounded hundredths of mm/h, provider RGBA rain/snow.
        [10,15,'cec08796','bfffffff'],[20,65,'00a3e0ff','7fbfffff'],
        [30,273,'005588ff','4f8fffff'],[40,1153,'ffaa00ff','2f6fffff'],
        [50,4862,'c10000ff','0f4fffff']
    ];
    for(const [dbz,rate,rain,snow] of examples){
        const encoded=1+2*(dbz+32);
        const data=franceGrid([encoded,encoded,encoded,encoded]);
        const fr=renderer.sampledRate(data,{index:[0],fx:[.2],fy:[.7]},0);
        assert.equal(fr,rate);
        for(const [hex,frozen] of [[rain,false],[snow,true]]){
            const code=europe.decode(Buffer.from(hex,'hex')).values[0];
            assert.equal(!!(code&europe.snowFlag),frozen);
            assert.equal(europe.rates[code],rate);
            assert.deepEqual(color(europe.rates[code],frozen),color(fr,frozen));
        }
    }
});
test('interpolation uses intensity rather than reflectivity or display colours',()=>{
    const d=franceGrid([0,145,0,145]); // dry beside a 40 dBZ cell
    assert.equal(renderer.sampledRate(d,{index:[0],fx:[.5],fy:[.5]},0),1153/2);
});
test('European decoding handles canvas alpha rounding, transparency, undocumented phases and saturation',()=>{
    const decode=rgba=>europe.decode(Uint8Array.from(rgba));
    assert.equal(decode([0,0,0,0]).values[0],0);
    assert.equal(decode([255,156,185,255]).hasUnknown,true);
    const source=[146,136,113,100];
    const rounded=source.map((c,i)=>i===3?c:Math.round(255*Math.round(c*source[3]/255)/source[3]));
    assert.equal(decode(rounded).values[0],decode(source).values[0]);
    assert.equal(europe.rates[decode(source).values[0]],7);
    assert.deepEqual(color(europe.rates[decode([255,255,255,255]).values[0]],false),color(5000,false));
});
test('Les neuf seuils ont une teinte constante, de part et d’autre de chaque borne',()=>{
    for(const snow of [true,false,.5]){
        for(let i=0;i<colors.intensityBands.length;i++){
            const start=Math.max(colors.firstVisible,100*colors.intensityBands[i].from);
            const end=Math.round((colors.intensityBands[i+1]?.from??120)*100)-1;
            const expected=color(start,snow);
            assert.equal(expected[3],Math.round(i===0?68+49*snow:i===1?155+22*snow:245));
            for(let k=start;k<=end;k++)assert.deepEqual(color(k,snow),expected);
            if(i<8)assert.notDeepEqual(color(end+1,snow),expected);
        }
        assert.equal(color(NaN,snow)[3],0);
        assert.equal(color(-1,snow)[3],0);
        assert.deepEqual(color(99.6,snow),color(99,snow));
        assert.deepEqual(color(99.49,snow),color(99,snow));
    }
});

test('Le dégradé reprend les repères de la légende pour la pluie, la neige et leur mélange',()=>{
    for(const snow of [false,true,.5]){
        const sample=value=>{
            const rgba=new Uint8ClampedArray(4);
            colors.paint(rgba,0,value,snow,true);
            assert.equal(colors.tint(value,snow,true),'rgba('+[...rgba.slice(0,3),rgba[3]/255].join(',')+')');
            return [...rgba];
        };
        const legend=colors.gradient(snow);
        assert.equal(sample(-1)[3],0);
        assert.equal(sample(0)[3],0);
        const first=snow===true?2:5;
        for(let i=1;i<first;i++)assert.equal(sample(i)[3],0);
        for(let i=first;i<=30;i++)assert.ok(sample(i)[3]>sample(i-1)[3]);
        for(const b of colors.intensityBands){
            const rate=b.from*100||first;
            if(snow===.5){
                const rain=color(rate,false,true),ice=color(rate,true,true);
                for(let c=0;c<3;c++)assert.equal(sample(rate)[c],Math.round((rain[c]*rain[3]+ice[c]*ice[3])/(rain[3]+ice[3])));
            }else assert.deepEqual(sample(rate).slice(0,3),color(rate,snow).slice(0,3));
            assert.ok(legend.includes(colors.tint(rate,snow,true)));
        }
        assert.deepEqual(sample(65000),color(5000,snow));
        const count=new Set();
        for(let i=200;i<500;i++)count.add(sample(i).join());
        assert.ok(count.size>(snow?40:200));
        assert.deepEqual(color(200,snow),color(499,snow));
    }
});

test('Les traces sont transparentes, puis les bleus gagnent en opacité',()=>{
    const previous=[[96,197,224],[50,159,219],[23,124,200]];
    for(const [i,rate] of [1,10,30].entries()){
        const rgb=color(rate,false);
        for(let c=0;c<3;c++)assert.ok(rgb[c]<previous[i][c]);
        assert.equal(rgb[3],[0,155,245][i]);
    }
});
test('Pluie et neige mêlées, un fondu continu en couleurs prémultipliées même avec les seuils fixes',()=>{
    for(const blend of [false,true])for(const rate of [0,1,6,10,24,30,99,100,146,200,256,500,820,1000,2000,5000,65000]){
        const rain=color(rate,false,blend),snow=color(rate,true,blend);
        assert.deepEqual(color(rate,0,blend),rain);
        assert.deepEqual(color(rate,1,blend),snow);
        assert.deepEqual(color(rate,'transition',blend),color(rate,.5,blend));
        let previous=rain;
        for(let i=1;i<=255;i++){
            const t=i/255,rgb=color(rate,t,blend);
            const alpha=rain[3]*(1-t)+snow[3]*t,fraction=alpha?t*snow[3]/alpha:t;
            assert.equal(rgb[3],Math.round(alpha));
            for(let c=0;c<3;c++){
                assert.ok(Math.abs(rgb[c]-(rain[c]*(1-fraction)+snow[c]*fraction))<=.500001);
                assert.ok(Math.abs(rgb[c]-previous[c])<=(rate<30?2:1));
            }
            previous=rgb;
        }
    }
});
test('Les proportions de couleur sont bornées et les données de phase absentes restent neutres',()=>{
    for(const bad of [NaN,undefined,null,-.5])assert.deepEqual(color(176,bad),color(176,false));
    assert.deepEqual(color(176,1.3),color(176,true));
    assert.equal(color(-1,.35,true)[3],0);
});
test('La texture de mouvement conserve toutes les couleurs et la transparence des relevés',()=>{
    for(const blend of [true,false]){
        const table=colors.motionPalette(blend);
        assert.equal(table.length,512*20*4);
        for(const [phase,snow] of [false,true].entries()){
            const rgba=new Uint8ClampedArray(4),offset=phase*4;
            for(let rate=0;rate<=5000;rate++){
                colors.paint(rgba,0,rate,snow,blend);
                const index=offset+rate*8;
                assert.equal(table[index+3],rgba[3]);
                for(let c=0;c<3;c++)assert.equal(table[index+c],Math.round(rgba[c]*rgba[3]/255));
            }
            assert.deepEqual([...table.slice(offset+5001*8,offset+5001*8+4)],[26,30,32,70]);
        }
    }
});

test('Le seuil de visibilité ne fait pas remonter une trace interpolée dans la classe supérieure',()=>{
    for(const blend of [true,false])for(const snow of [true,false,.5]){
        assert.equal(color(4.99,snow,blend)[3]>0,snow===true);
        assert.ok(color(5,snow,blend)[3]>0);
        assert.ok(color(10,snow,blend)[3]<color(30,snow,blend)[3]);
        assert.equal(color(30,snow,blend)[3],245);
    }
});
