'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const F=require('../app/src/main/assets/web/observations-field.js');
const terrain=require('../app/src/main/assets/web/terrain-grid.js');
const script=fs.readFileSync(require.resolve('../app/src/main/assets/web/snow-layer.js'),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const zoom=11.25,world=256*2**zoom;
const cx=Math.round(1060*world/2048),cy=Math.round(730*world/2048);
const seam=1060*360/2048-180;
const heights=z=>new Uint16Array(512*512).fill(z*10);
const base=heights(1200),low=heights(1300),high=heights(1800);
const site={inside:()=>true,at:(lon,lat,z)=>(z-1000)/10};
// A fractional zoom crossing four adjacent tiles. Only DOM and tile I/O
// are mocked, the production Mercator and elevation interpolation run here.
function setup(field,detail,fresh=false,options={}){
    const calls=[],events={},node={style:{},dataset:{},getContext:()=>({
        putImageData(image){calls.push({...image,data:image.data.slice()});}
    })};
    const map={
        getPixelBounds:()=>({min:{x:cx-8,y:cy-8},max:{x:cx+8,y:cy+8}}),
        getZoom:()=>zoom,getBounds:()=>[],unproject:p=>p,
        project:([lat,lon])=>({x:(lon+180)*world/360,y:world*(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2}),
        on(name,fn){events[name]=fn;return this;},off(name){delete events[name];return this;}
    };
    const L={DomUtil:{create:()=>node},ImageOverlay:{extend:spec=>class{
        on(name,fn){this[name]=fn;}
        addTo(){spec._initImage.call(this);this.add();return this;}
        getElement(){return node;}
        setBounds(b){this.bounds=b;}
    }}};
    const context={L,ObservationField:F,MeteoTerrain:{...terrain,tile:(z,x,y)=>z===9?base:detail(z,x,y)},
        ImageData:class{constructor(w,h){this.width=w;this.height=h;this.data=new Uint8ClampedArray(w*h*4);}},
        performance:{now:()=>0},requestAnimationFrame:cb=>cb()};
    vm.runInNewContext(script,context);
    const layer=context.MeteoSnowLayer.attach(map,{field,dem:[],fresh,...options});
    return {calls,events,layer,map,context};
}
test('La couleur suit la maille du relief à chaque centre de pixel, sans joint entre les tuiles',async()=>{
    const {calls,layer}=setup(site,(z,x)=>x<1060?low:high);
    await tick();
    const {width:w,height:h,data}=calls.at(-1);
    assert.deepEqual(Array.from(layer.bounds[0]),[cx-32,cy-32]);
    for(let i=0;i<w;i++){
        const lon=(cx-32+(i+.5)*64/w)*360/world-180;
        const color=[...F.rgb('snow',lon<seam?30:80),225];
        for(let j=0;j<h;j++)assert.deepEqual([...data.subarray((i+j*w)*4,(i+j*w+1)*4)],color);
    }
});
test('Un secteur sans estimation est hachuré, le sol nu et les zones extérieures restent transparents',async()=>{
    const {calls}=setup({inside:lon=>lon<seam,at:lon=>lon<seam-.01?0:NaN},()=>null);
    await tick();
    const {width:w,data}=calls[0];
    const alpha=i=>data[4*i+3];
    assert.equal(alpha(0),0);
    assert.ok(alpha(w/2-3)>0);
    assert.equal(alpha(w-1),0);
});
test('Le relief embarqué reste disponible et un téléchargement tardif ne repeint pas une carte fermée',async()=>{
    let resolve;
    const promise=new Promise(done=>{resolve=done;});
    const {calls,layer,events}=setup(site,()=>promise);
    await tick();
    assert.deepEqual([...calls[0].data.subarray(0,4)],[...F.rgb('snow',20),225]);
    layer.suspend();resolve(high);await tick();
    assert.equal(calls.length,1);
    layer.resume();await tick();
    assert.deepEqual([...calls.at(-1).data.subarray(0,4)],[...F.rgb('snow',80),225]);
    const count=calls.length;
    layer.refresh();layer.remove();await tick();
    assert.equal(calls.length,count);assert.deepEqual(events,{});
});
test('La neige passe du bordeaux au noir opaque dès 300 cm et conserve les hauteurs supérieures',async()=>{
    assert.deepEqual(F.rgb('snow',250),[98,14,51]);
    assert.deepEqual(F.rgb('snow',275),[49,7,26]);
    for(const cm of [0,250,275,300,420]){
        const {calls}=setup({...site,at:()=>cm},()=>low);
        await tick();
        const color=[...calls.at(-1).data.slice(0,4)];
        if(cm>=300)assert.deepEqual(color,[0,0,0,255]);
        else if(cm===0)assert.equal(color[3],0);
        else assert.deepEqual(color,[...F.rgb('snow',cm),cm===250?225:240]);
    }
});
test('La neige fraîche montre les dixièmes, conserve les zéros transparents et passe au noir dès 60 cm',async()=>{
    for(const cm of [0,.03,.1,.3,1,4.2,50,60,80]){
        const {calls}=setup({...site,at:()=>cm},()=>low,true);
        await tick();
        const color=[...calls.at(-1).data.slice(0,4)];
        if(cm>=60)assert.deepEqual(color,[0,0,0,255]);
        else if(cm<.05)assert.equal(color[3],0);
        else assert.deepEqual(color,[...F.rgb('fresh',cm),cm<.8?F.snowAlpha(cm,true):225]);
    }
});
test('Cluses : deux pixels de part et d’autre de 0,05 cm ne tracent plus une bordure blanche',async()=>{
    let previous=0;
    for(const cm of [.04950,.050153,.061,.10,.165,.235,.425,.6,.8,1]){
        const {calls,context}=setup({...site,at:()=>cm},()=>low,true);
        await tick();
        const alpha=calls.at(-1).data[3];
        assert.equal(alpha,F.snowAlpha(cm,true));
        assert.ok(alpha>=previous);
        if(cm<=.061)assert.ok(alpha<=1);
        if(cm>=.1&&cm<=.6)assert.ok(alpha>previous&&alpha<225);
        if(cm===.425)assert.ok(Math.abs(alpha-112.5)<1);
        if(cm>=.8)assert.equal(alpha,225);
        const field={...site,at:()=>cm,dem:[],spatial:{grid:F.grid,snowTerrain:()=>485}};
        context.MeteoTerrain.sample=()=>({z:485});
        assert.equal(context.MeteoSnowLayer.overview(field,true,4).pixels[3],alpha);
        previous=alpha;
    }
});
test('Les cumuls animés conservent les nuances faibles et atteignent le noir à 150 cm',async()=>{
    const at=cm=>({...site,at:()=>cm});
    const {calls,layer}=setup(at(0),()=>low,true,{animation:true,metric:'forecastSnow'});
    await tick();
    assert.equal(calls.at(-1).data[3],0);
    for(const cm of [.1,1,2,5,10,20,40,60,80,100,125,149,150,185]){
        layer.setField(at(cm));
        await tick();
        const pixel=[...calls.at(-1).data.slice(0,4)];
        if(cm>=150)assert.deepEqual(pixel,[0,0,0,255]);
        else{
            const alpha=cm<=100?225:Math.round(225+(cm-100)*30/50);
            assert.deepEqual(pixel,[...F.rgb(cm<=20?'fresh':'forecastSnow',cm),alpha]);
            assert.notDeepEqual(pixel.slice(0,3),[0,0,0]);
        }
    }
    assert.notDeepEqual(F.rgb('forecastSnow',60),F.rgb('forecastSnow',100));
    assert.deepEqual(F.rgb('fresh',60),[0,0,0]);
    assert.notDeepEqual(F.rgb('snow',150),[0,0,0]);
});
test('La limite de neige au sol suit la hauteur avant arrondi, sans modifier la neige fraîche',async()=>{
    let last=-1;
    for(const cm of [0,.49,.5,.61,.8,1,1.25,2]){
        const {calls}=setup({...site,at:()=>cm},()=>low);
        await tick();
        const alpha=calls.at(-1).data[3];
        assert.equal(alpha,F.snowAlpha(cm));
        if(cm>=.5&&cm<=1.25)assert.ok(alpha>last);
        if(cm<.5)assert.equal(alpha,0);
        if(cm>=1.25)assert.equal(alpha,225);
        last=alpha;
    }
    assert.equal(F.snowAlpha(.8,true),225);
    assert.equal(F.snowAlpha(.1,true,F.metrics.forecastSnow.stops),225);
});
test('Une tuile de secours garde le versant continu à la jonction et au coin des trois autres tuiles',async()=>{
    for(const missing of [ (x,y)=>x>=1060,(x,y)=>y>=730,(x,y)=>x===1060&&y===730,(x,y)=>(x<1060)!==(y<730) ]){
        const {layer}=setup(site,(z,x,y)=>z===11&&!missing(x,y)?low:null);
        await tick();
        const get=(x,y)=>layer.heightAt((cx+x)*360/world-180,terrain.latitude((cy+y)/world));
        assert.ok(Number.isNaN(get(-60,10)));
        let gap=0;
        for(let i=-30;i<=30;i++)for(let j=-30;j<=30;j++){
            const h=get(i,j);
            assert.ok(h>=1199&&h<=1301,h);
            gap=Math.max(gap,Math.abs(h-get(i+1,j)),Math.abs(h-get(i,j+1)));
        }
        assert.ok(gap<20,'Rupture de '+gap+' m');
        assert.equal(get(-30,-30),1300);
        const corner=get(30,30);
        assert.equal(corner,missing(1060,730)?1200:1300);
    }
});
test('Le relief détaillé des autres tuiles reste intact et la lecture suit la surface affichée',async()=>{
    const ramp=heights(1200);
    for(let i=0;i<512;i++)for(let j=0;j<512;j++)ramp[j*512+i]=12000+i+2*j;
    const {calls,layer}=setup(site,(z,x,y)=>z===11&&x<1060?ramp:null);
    await tick();
    const {width:w,height:h,data}=calls.at(-1);
    for(let i=0;i<w;i+=3)for(let j=0;j<h;j+=5){
        const lon=(cx-32+(i+.5)*64/w)*360/world-180,lat=terrain.latitude((cy-32+(j+.5)*64/h)/world);
        const z=layer.heightAt(lon,lat),cm=(z-1000)/10;
        const expected=[...F.rgb('snow',Math.round(cm*10)/10),225];
        assert.deepEqual([...data.slice((j*w+i)*4,(j*w+i+1)*4)],expected);
    }
    layer.remove();
    assert.ok(Number.isNaN(layer.heightAt(seam,terrain.latitude(cy/world))));
});
test('Une lacune isolée suit les cellules voisines, une grande lacune utilise son parent sans écrire dans le cache partagé',async()=>{
    for(const sparse of [true,false]){
        const sheet=heights(1300),start=490*512+490;
        sheet.fill(0,start,start+(sparse?1:1200));
        const {layer}=setup(site,(z,x,y)=>z===11?sheet:null);
        await tick();
        const lon=(1059+490.5/512)*360/2048-180;
        const lat=terrain.latitude((729+490.5/512)/2048);
        assert.equal(layer.heightAt(lon,lat),sparse?1300:1200);
        assert.equal(sheet[start],0);
    }
});
test('Une lacune hors du cadre laisse toutes les altitudes visibles à leur résolution native',async()=>{
    const sheet=heights(1300);
    for(let j=215;j<261;j++)sheet.fill(0,j*512+80,j*512+310);
    let parents=0;
    const {layer}=setup(site,z=>{if(z===11)return sheet;parents++;return null;});
    await tick();
    assert.equal(parents,0);
    for(let j=-30;j<=30;j+=2)for(let i=-30;i<=30;i+=2)
        assert.equal(layer.heightAt((cx+i)*360/world-180,terrain.latitude((cy+j)/world)),1300);
    assert.equal(sheet[240*512+130],0);
});
test('Une zone manquante utilise le niveau inférieur localement et conserve la pente voisine',async()=>{
    const sheet=heights(1300);
    for(let j=470;j<485;j++)sheet.fill(0,j*512+470,j*512+485);
    const {layer}=setup(site,(z,x,y)=>z!==11?null:x===1059&&y===729?sheet:low);
    await tick();
    const at=i=>layer.heightAt((1059+(i+.5)/512)*360/2048-180,terrain.latitude((729+477.5/512)/2048));
    assert.equal(at(477),1200);
    assert.equal(at(505),1300);
    for(let i=478;i<=505;i++)assert.ok(at(i)>=at(i-1)&&at(i)-at(i-1)<12);
    assert.equal(sheet[477*512+477],0);
});

test('Une couche récente sous 0,5 cm reste visible à sa propre altitude, sans révéler le bruit du modèle',async()=>{
    for(const trace of [0,.15,.4]){
        const {calls}=setup({...site,at:()=>.4,trace:(x,y,h)=>Number.isFinite(h)?trace:0},()=>low);
        await tick();
        const alpha=calls.at(-1).data[3];
        assert.equal(alpha,F.snowAlpha(.4,false,undefined,trace));
        assert.equal(alpha>0,trace>0);
    }
    assert.equal(F.snowAlpha(0,false,undefined,1),0);
});

test('Le fond de déplacement utilise le relief local, le bon cumul et le même fondu que le détail',()=>{
    const grid={north:47,south:45,west:5,east:7};
    const context={ObservationField:F,MeteoTerrain:{...terrain,sample:(lat,lon,level)=>{
        assert.equal(level,9);
        return lon<6?null:{z:lat>46?1600:1100};
    }}};
    vm.runInNewContext(script,context);
    const field={
        spatial:{grid,snowTerrain:()=>1350},inside:()=>true,
        at:(lon,lat,z)=>z===1100?0:z===1350?.2:12,
        fade:(lon,lat)=>lon<5.4?0:lon>6.75?.5:1
    };
    const rgba=(snow,x,y)=>Array.from(snow.pixels.slice((y*8+x)*4,(y*8+x+1)*4));
    const main=context.MeteoSnowLayer.overview(field,false,8);
    const fresh=context.MeteoSnowLayer.overview(field,true,8);
    assert.deepEqual(rgba(main,4,0),[...F.rgb('snow',12),F.snowAlpha(12)]);
    assert.deepEqual(rgba(fresh,4,0),[...F.rgb('fresh',12),F.snowAlpha(12,true)]);
    assert.equal(rgba(main,4,7)[3],0);
    assert.equal(rgba(fresh,0,0)[3],0);
    assert.equal(rgba(main,2,0)[3],0);
    assert.ok(rgba(fresh,2,0)[3]>0);
    assert.ok(Math.abs(rgba(main,7,0)[3]-.5*rgba(main,4,0)[3])<=.5);
});

test('Prévision animée : réutilise le relief et efface les pixels fondus, sans repeindre les heures dépassées',async()=>{
    let tiles=0;
    const first={...site,dem:[]},drawn=[];
    const {calls,layer}=setup(first,(z,x)=>{tiles++;return x<1060?low:high;},true,
        {animation:true,onDraw:field=>drawn.push(field)});
    await tick();
    assert.ok(tiles>0);
    const count=tiles,bounds=layer.bounds,heightAt=layer.heightAt;
    assert.deepEqual(drawn,[first]);
    assert.equal(first.overview,undefined);
    const skipped={...site,at:()=>1},melt={...site,at:(lon,lat,z)=>z<1500?0:4};
    layer.setField(skipped);
    layer.setField(melt);
    await tick();
    assert.deepEqual(drawn,[first,melt]);
    assert.equal(calls.length,2);
    assert.equal(tiles,count);
    assert.equal(layer.bounds,bounds);
    assert.equal(layer.heightAt,heightAt);
    assert.deepEqual([...calls.at(-1).data.slice(0,4)],[0,0,0,0]);
    assert.deepEqual([...calls.at(-1).data.slice(-4)],[...F.rgb('fresh',4),225]);
    layer.setField(first);
    layer.remove();
    await tick();
    assert.deepEqual(drawn,[first,melt]);
    assert.equal(setup(site,()=>low,true).layer.setField,undefined);
    assert.equal(setup(site,()=>low,false,{animation:true}).layer.setField,undefined);
});

test('Prévision animée : le relief détaillé tardif et le zoom respectent la dernière heure demandée',async()=>{
    let resolve,tiles=0;
    const late=new Promise(done=>{resolve=done;}),drawn=[];
    const {calls,events,layer,map}=setup(site,z=>{tiles++;return z===11?late:low;},true,
        {animation:true,onDraw:field=>drawn.push(field)});
    const next={...site,at:(lon,lat,z)=>z/100};
    layer.setField(next);
    await tick();
    assert.deepEqual(drawn,[next]);
    assert.deepEqual([...calls.at(-1).data.slice(0,4)],[...F.rgb('fresh',12),225]);
    const count=tiles;
    const last={...site,at:(lon,lat,z)=>z/100+1};
    layer.setField(last);
    await tick();
    assert.deepEqual([...calls.at(-1).data.slice(0,4)],[...F.rgb('fresh',13),225]);
    resolve(high);
    await tick();
    assert.deepEqual(drawn,[next,last,last]);
    assert.deepEqual([...calls.at(-1).data.slice(0,4)],[...F.rgb('fresh',19),225]);
    assert.equal(tiles,count);
    events.movestart();
    layer.setField(next);
    const project=map.project;
    map.project=ll=>{const p=project(ll);return {x:p.x*2,y:p.y*2};};
    map.getZoom=()=>zoom+1;
    map.getPixelBounds=()=>({min:{x:cx*2+32,y:cy*2-8},max:{x:cx*2+48,y:cy*2+8}});
    events['moveend resize']();
    await tick();
    assert.ok(tiles>count);
    assert.equal(drawn.at(-1),next);
    assert.deepEqual(Array.from(layer.bounds[0]),[cx*2+8,cy*2-32]);
    assert.deepEqual([...calls.at(-1).data.slice(0,4)],[...F.rgb('fresh',13),225]);
});

test('Prévision animée : le canevas reste intact entre deux tranches et la lecture peut avancer hors zone',async()=>{
    const drawn=[],pending=[];
    const {calls,layer,context,map,events}=setup(site,()=>low,true,
        {animation:true,onDraw:field=>drawn.push(field)});
    await tick();
    let ms=0,samples=0;
    context.performance.now=()=>ms+=8;
    context.requestAnimationFrame=cb=>pending.push(cb);
    layer.setField({...site,at:()=>{samples++;return 0;}});
    pending.shift()();
    await tick();
    assert.ok(samples>0&&samples<calls[0].width*calls[0].height);
    assert.equal(calls.length,1);
    assert.equal(calls[0].data[3],225);
    const next={...site,at:()=>5};
    context.requestAnimationFrame=cb=>cb();
    layer.setField(next);
    pending.shift()();
    await tick();
    assert.deepEqual(drawn,[site,next]);
    assert.equal(calls.length,2);
    assert.deepEqual([...calls[1].data.slice(0,4)],[...F.rgb('fresh',5),225]);
    events.movestart();
    map.getPixelBounds=()=>({min:{x:0,y:0},max:{x:8,y:8}});
    events['moveend resize']();
    layer.setField(site);
    await tick();
    assert.deepEqual(drawn,[site,next,site]);
    assert.equal(calls.length,2);
});
