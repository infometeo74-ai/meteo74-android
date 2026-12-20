const test=require('node:test');
const assert=require('node:assert/strict');
const {catalog,timeline,area,url,compose,pair}=require('../app/src/main/assets/web/radar-clouds.js');

const t=Date.parse('2026-12-20T10:30:00Z')/1000;
const iso=s=>new Date(s*1000).toISOString();
function layer(name,stamp,end=stamp,period='PT15M'){
    return `<Layer queryable="1"><Name>${name}</Name>
        <Dimension name="time" default="${iso(stamp)}" units="ISO8601" nearestValue="1">
            2020-09-01T00:00:00.000Z/${iso(end)}/${period}
        </Dimension></Layer>`;
}

test('Chaque couche Meteosat est limitée à sa dernière date disponible',()=>{
    const mask=layer('clm',t,t-900);
    const infrared=layer('msg_fes:ir108',t-1800,t);
    assert.deepEqual(catalog('<Layer>'+infrared+layer('vis006',t)+mask+'</Layer>',t),{clm:t-900,ir108:t-1800});
    assert.deepEqual(catalog(layer('msg_fes:clm',t)+layer('ir108',t+900),t),{clm:t});
});

test('Un catalogue sans masque valide ne permet aucune observation',()=>{
    for(const xml of ['',layer('ir108',t),layer('clm',t+900),layer('clm',t-60),
        layer('clm',t,t,'PT1H'),layer('clm',t).replace('default=','unused=')]){
        assert.throws(()=>catalog(xml,t));
    }
});

test('Deux heures de radar à pas de cinq minutes sont encadrées par les quarts d’heure satellite',()=>{
    const first=t-7200+300,last=t+300;
    const times=Array.from({length:10},(_,i)=>t-7200+i*900);
    assert.deepEqual(timeline(first,last,t+900),times);
    assert.deepEqual(timeline(first,last,t),times.slice(0,-1));
    assert.deepEqual(timeline(t,t,t),[t]);
    assert.deepEqual(timeline(t+1800,t+2100,t),[t]);
    for(const args of [[t+1801,t+2100,t],[t+1,t,t],[t,NaN,t],[t,t,undefined]]){
        assert.deepEqual(timeline(...args),[]);
    }
});

test('Le rectangle Mercator garde le cadrage Leaflet quelle que soit la densité de pixels',()=>{
    const v={left:33792,top:23040,cssW:512,cssH:256,z:8};
    const a=area(v);
    const meters=2*Math.PI*6378137/(256*2**v.z);
    const expected=[1024,9472,1536,9728].map(x=>(x*meters).toFixed(2));
    assert.equal(a.bbox,expected.join(','));
    for(const key of ['left','top','cssW','cssH','z'])assert.ok(Math.abs(a[key]-v[key])<1e-8);
    assert.ok(a.meters>0&&a.width===2*a.height);
    assert.deepEqual(area({...v,w:1024,h:512}),a);
    assert.notEqual(area({...v,left:v.left+1}).key,a.key);
    assert.equal(area({...v,cssW:64,cssH:64}).width,144);
});

test('Les vues larges sont bornées et les zones hors du disque sont écartées',()=>{
    const globe={left:0,top:0,cssW:256,cssH:256,z:0};
    const a=area(globe);
    assert.ok(a.left>0&&a.top>0&&a.left+a.cssW<256&&a.top+a.cssH<256);
    assert.equal(Math.max(a.width,a.height),480);
    assert.equal(area({...globe,cssW:30}),null);
    assert.equal(area({...globe,cssH:10}),null);
});

test('GetMap demande une géométrie commune et un horodatage UTC exact pour le masque et l’infrarouge',()=>{
    const a=area({left:33792,top:23040,cssW:512,cssH:256,z:8});
    for(const [name,format] of [['clm','image/png8'],['ir108','image/jpeg']]){
        const request=new URL(url(a,name,t));
        assert.equal(request.origin+request.pathname,'https://view.eumetsat.int/geoserver/wms');
        const p=request.searchParams;
        const expected={SERVICE:'WMS',VERSION:'1.3.0',REQUEST:'GetMap',LAYERS:'msg_fes:'+name,
            CRS:'EPSG:3857',BBOX:a.bbox,WIDTH:String(a.width),HEIGHT:String(a.height),
            TIME:'2026-12-20T10:30:00Z',FORMAT:format,TRANSPARENT:'TRUE'};
        for(const [key,value] of Object.entries(expected))assert.equal(p.get(key),value,key);
    }
    assert.throws(()=>url(a,'clm',t+300));
    assert.throws(()=>url(a,'vis006',t));
});

// CLM PNG8 colours for clear land, clear sea, clouds and missing coverage.
const land=[0,192,0,255],sea=[0,0,255,255],cloud=[255,255,255,255],missing=[255,255,255,0];
const row=pixels=>Uint8ClampedArray.from(pixels.flat());
const gray=v=>[v,v,v,255];
function strip(mask,ir){
    return compose(row(mask),ir&&row(ir),{width:mask.length,height:1,meters:2000});
}

test('L’infrarouge nuance les nuages sans transformer le sol ou la mer en nuages',()=>{
    const clear=strip([land,sea],[gray(250),gray(250)]);
    assert.deepEqual([...clear.signal],[0,0]);
    assert.ok(clear.rgba.every(x=>x===0));
    const dim=strip([cloud],[gray(80)]),bright=strip([cloud],[gray(200)]),fallback=strip([cloud]);
    assert.equal(bright.infrared,true);
    assert.equal(fallback.infrared,false);
    assert.ok(dim.rgba[3]>0&&dim.rgba[3]<bright.rgba[3]);
    assert.ok(dim.signal[0]>0&&dim.signal[0]<bright.signal[0]);
    assert.ok(fallback.rgba[3]>0&&fallback.signal[0]>0);
});

test('Les bords du masque sont adoucis sans remplir les pixels hors couverture',()=>{
    const {rgba,signal}=strip([land,land,land,land,cloud,cloud,cloud,cloud,cloud,missing,cloud]);
    const alpha=i=>rgba[i*4+3];
    assert.equal(alpha(0),0);
    assert.ok(0<alpha(3)&&alpha(3)<alpha(4)&&alpha(4)<alpha(6));
    assert.equal(alpha(9),0);
    assert.equal(signal[9],65535);
    assert.throws(()=>strip([missing,missing]));
    assert.throws(()=>strip([cloud],[gray(100),gray(120)]));
    assert.throws(()=>compose(row([cloud]),null,{width:2,height:1,meters:1000}));
});

test('La lecture interpole uniquement deux observations consécutives du satellite',()=>{
    const a={time:t-900},b={time:t},c={time:t+900};
    assert.deepEqual(pair([a,b],t-600,t),{a,b,f:1/3,held:false});
    assert.deepEqual(pair([a,b],t-300,t),{a,b,f:2/3,held:false});
    assert.deepEqual(pair([a,c],a.time,c.time),{a,b:null,f:0,held:false});
    for(const time of [a.time-1,t-600,t,t+300,NaN])assert.equal(pair([a,c],time,c.time),null);
    assert.equal(pair([],t,t),null);
});

test('La dernière observation est conservée au plus trente minutes sans extrapolation',()=>{
    const a={time:t};
    assert.deepEqual(pair([a],t,t),{a,b:null,f:0,held:false});
    for(const dt of [1,300,900,1800]){
        assert.deepEqual(pair([a],t+dt,t),{a,b:null,f:0,held:true});
    }
    assert.equal(pair([a],t+1801,t),null);
    assert.equal(pair([a],t+300,t+900),null);
});
