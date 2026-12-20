const test=require('node:test');
const assert=require('node:assert/strict');
const {catalog,timeline,area,url,compose,pair,period,products}=require('../app/src/main/assets/web/radar-clouds.js');

const t=Date.parse('2026-12-20T10:30:00Z')/1000;
const hd=['rgb_geocolour','ir105_hrfi','vis06_hrfi'];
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

test('Un catalogue MSG sans masque valide ne permet aucune observation',()=>{
    for(const xml of ['',layer('ir108',t),layer('clm',t+900),layer('clm',t-60),
        layer('clm',t,t,'PT1H'),layer('clm',t).replace('default=','unused=')]){
        assert.throws(()=>catalog(xml,t));
    }
});

test('Les trois produits MTG suivent leur propre date et restent indépendants du masque MSG',()=>{
    const colour=layer('mtg_fd:rgb_geocolour',t,t-600,'PT10M');
    const infrared=layer('ir105_hrfi',t,t,'PT10M');
    const visible=layer('mtg_fd:vis06_hrfi',t-1200,t,'PT10M');
    const xml=colour+layer('clm',t)+infrared+visible;
    assert.deepEqual(catalog(xml,t,true),{rgb_geocolour:t-600,ir105_hrfi:t,vis06_hrfi:t-1200});
    assert.deepEqual(catalog(xml,t),{clm:t});
    assert.deepEqual(catalog(visible,t,true),{vis06_hrfi:t-1200});
    for(const invalid of [layer('clm',t),layer('rgb_geocolour',t),layer('ir105_hrfi',t-300,t,'PT10M'),
        layer('vis06_hrfi',t+600,t+600,'PT10M')])assert.throws(()=>catalog(invalid,t,true));
});

test('Deux heures de radar à pas de cinq minutes sont encadrées par les dates satellite publiées',()=>{
    const first=t-7200+300,last=t+300;
    assert.deepEqual(new Set(products),new Set([...hd,'clm','clouds']));
    for(const product of products){
        const step=product==='clm'?900:600;
        assert.equal(period(product),step);
        const times=Array.from({length:7200/step+2},(_,i)=>t-7200+i*step);
        assert.deepEqual(timeline(first,last,t+step,step),times);
        assert.deepEqual(timeline(first,last,t,step),times.slice(0,-1));
        assert.deepEqual(timeline(t,t+300,t,step),[t]);
        assert.deepEqual(timeline(t+1,t+300,t,step),[]);
    }
    assert.deepEqual(timeline(t,t,t),[t]);
    for(const args of [[t+1800,t+2100,t],[t+1,t,t],[t,NaN,t],[t,t,undefined]])assert.deepEqual(timeline(...args),[]);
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
    for(const product of hd){
        const wide=area(globe,product);
        assert.equal(wide.bbox,a.bbox);
        assert.equal(Math.max(wide.width,wide.height),720);
    }
    assert.equal(area({...globe,cssW:30}),null);
    assert.equal(area({...globe,cssH:10}),null);
});

// Project a padded mobile viewport into Leaflet's global pixel coordinates.
function view(lat,lon,z){
    const size=256*2**z,cssW=498,cssH=740;
    const x=(lon/360+.5)*size,y=(.5-Math.asinh(Math.tan(lat*Math.PI/180))/(2*Math.PI))*size;
    return {z,cssW,cssH,left:Math.round(x-cssW/2),top:Math.round(y-cssH/2)};
}

test('Le zoom et le déplacement entre Reignier, Chamonix et Annecy réutilisent toute la scène HD',()=>{
    const towns=[[46.134,6.268],[45.923,6.869],[45.899,6.129]];
    const reference=area(view(...towns[0],8),'rgb_geocolour');
    for(const product of hd){
        const local=area(view(...towns[0],8),product);
        assert.equal(local.bbox,reference.bbox);
        assert.equal(local.width,product==='vis06_hrfi'?768:640);
        assert.equal(local.height,local.width);
        for(const [lat,lon] of towns)for(const z of [8,8.35,10,14]){
            const v=view(lat,lon,z),a=area(v,product);
            assert.equal(a.key,local.key);
            assert.equal(url(a,product,t),url(local,product,t));
            assert.equal(a.z,z);
            assert.ok(a.left<=v.left&&a.top<=v.top);
            assert.ok(a.left+a.cssW>=v.left+v.cssW&&a.top+a.cssH>=v.top+v.cssH);
        }
        assert.notEqual(area(view(48.86,2.35,10),product).key,local.key);
        assert.notEqual(area(view(...towns[0],6),product).key,local.key);
    }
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
    assert.throws(()=>url(a,'clm',t+600));
    assert.throws(()=>url(a,'vis006',t));
});

test('Les requêtes HD ciblent MTG à dix minutes, sans arrondir un créneau invalide',()=>{
    for(const product of hd){
        const a=area(view(46.134,6.268,9),product);
        const p=new URL(url(a,product,t+600)).searchParams;
        assert.equal(p.get('LAYERS'),'mtg_fd:'+product);
        assert.equal(p.get('TIME'),'2026-12-20T10:40:00Z');
        assert.equal(p.get('FORMAT'),'image/jpeg');
        assert.equal(p.get('BBOX'),a.bbox);
        assert.equal(+p.get('WIDTH'),a.width);
        assert.equal(+p.get('HEIGHT'),a.height);
        for(const dt of [1,300,900])assert.throws(()=>url(a,product,t+dt));
    }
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
    for(const step of [600,900]){
        const a={time:t-step},b={time:t},c={time:t+step};
        for(let dt=300;dt<step;dt+=300){
            assert.deepEqual(pair([a,b],a.time+dt,t,step),{a,b,f:dt/step});
        }
        assert.deepEqual(pair([a,c],a.time,c.time,step),{a,b:null,f:0});
        for(const time of [a.time-1,a.time+300,t,t+300,NaN])assert.equal(pair([a,c],time,c.time,step),null);
        assert.equal(pair([],t,t,step),null);
    }
});

test('En pause, seule la scène réelle la plus proche apparaît, la plus ancienne à égalité',()=>{
    for(const step of [600,900]){
        const a={time:t-step},b={time:t};
        for(const dt of [0,step/2-1,step/2,step/2+1,step-1,step]){
            const nearest=dt<=step/2?a:b;
            assert.deepEqual(pair([a,b],a.time+dt,t,step,true),{a:nearest,b:null,f:0});
        }
        assert.equal(pair([a],t-1,t,step,true),null);
    }
});

test('Au-delà de la dernière publication le radar reste seul, en lecture comme en pause',()=>{
    const a={time:t};
    for(const step of [600,900])for(const paused of [false,true]){
        assert.deepEqual(pair([a],t,t,step,paused),{a,b:null,f:0});
        for(const dt of [1,300,600,900,1800])assert.equal(pair([a],t+dt,t,step,paused),null);
    }
    assert.equal(pair([a],t+300,t+900),null);
});
