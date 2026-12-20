/* A transparent hillshade above the existing meteorological fields. Neither
   the weather palette nor the underlying observations enter this calculation. */
(function(root){
'use strict';
const terrain=root.MeteoTerrain||require('./terrain-grid.js');
// Both maps share the canvases. Yield between uncached tiles so a dense
// first view cannot monopolise the UI thread after the pack is decoded.
const rendered=new Map();
let nextDraw=Promise.resolve();
function scheduleDraw(){
    return nextDraw=nextDraw.then(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
}
const interval=z=>z<11?0:z<12?200:z<13?100:z<14?50:z<15?25:z<16?20:z<17?10:5;
function shade(d,level,ty){
    const rgba=new Uint8ClampedArray(512*512*4),contour=interval(level);
    for(let y=0;y<512;y++){
        const step=terrain.spacing(terrain.latitude((ty+(y+.5)/512)/2**level),level);
        const row=y*512,up=Math.max(0,y-1)*512,down=Math.min(511,y+1)*512;
        const dy=1/((down-up)/512*10*step);
        for(let x=0;x<512;x++){
            const l=Math.max(0,x-1),r=Math.min(511,x+1),i=row+x,k=4*i;
            const a=d[row+l],b=d[row+r],c=d[up+x],e=d[down+x];
            if(!(a&&b&&c&&e&&d[i]))continue;
            const gx=(b-a)/((r-l)*10*step),gy=(e-c)*dy,g2=gx*gx+gy*gy;
            // Cool shadows, diffuse highlights. The normal faces a NW light.
            const light=(.69+.55*gx+.47*gy)/Math.sqrt(1+g2)-.69;
            let density=0;
            if(contour&&g2>.00025){
                const z=d[i]/10,q=Math.round(z/contour),major=q%5===0;
                const mpp=Math.sqrt(g2)*step;
                const distance=Math.abs(z-q*contour)/mpp;
                // Thin out secondary contours before they can merge on cliffs.
                if(major||mpp*5<contour)density=(major?.37:.2)*Math.max(0,1-distance/(major?2.1:1.35));
            }
            const tone=Math.max(-.49,Math.min(.36,light*(level<12?.97:1.15)))-density;
            rgba[k]=tone<0?14:255;rgba[k+1]=tone<0?36:254;rgba[k+2]=tone<0?53:241;
            rgba[k+3]=255*Math.abs(tone);
        }
    }
    return rgba;
}
function attach(map,{pane}){
    let active=true;
    function draw(data,z,x,y){
        const id=z+'/'+x+'/'+y;
        if(rendered.has(id))return rendered.get(id);
        const node=document.createElement('canvas');node.width=node.height=512;
        const ctx=node.getContext('2d'),image=ctx.createImageData(512,512);
        image.data.set(shade(data,z,y));ctx.putImageData(image,0,0);
        if(rendered.size>=16)rendered.delete(rendered.keys().next().value);
        rendered.set(id,node);
        return node;
    }
    const {north,south,west,east}=terrain.region;
    const regional=L.gridLayer({pane,noWrap:true,updateWhenIdle:true,updateWhenZooming:false,
        bounds:[[south,west],[north,east]],minNativeZoom:9,maxNativeZoom:17,
        keepBuffer:1,attribution:'<a href="https://mapterhorn.com/attribution/">Mapterhorn</a> · IGN · swisstopo'});
    const visible=new Map();
    function paint(canvas,coords){
        const id=++canvas.generation,valid=()=>active&&visible.has(canvas)&&canvas.generation===id;
        async function render(){
            const {z,x,y}=coords;
            // A stable regional overview remains visible during network
            // requests. Draw only the portion of the parent under this tile.
            const copy=async(data,level,tx,ty)=>{
                if(!data||!valid())return;
                if(!rendered.has(level+'/'+tx+'/'+ty))await scheduleDraw();
                if(!valid())return;
                const source=draw(data,level,tx,ty),ctx=canvas.getContext('2d');
                const size=512/2**(z-level);
                ctx.clearRect(0,0,512,512);
                ctx.drawImage(source,x*size-tx*512,y*size-ty*512,size,size,0,0,512,512);
                canvas.dataset.level=String(level);
            };
            const scale=2**(z-9),bx=Math.floor(x/scale),by=Math.floor(y/scale);
            const base=await terrain.tile(9,bx,by);
            if(!valid())return;
            if(!canvas.dataset.level)await copy(base,9,bx,by);
            // Overzoom the best available tile where native coverage ends.
            for(let level=z;valid()&&level>Math.max(9,z-4);level--){
                const factor=2**(z-level),tx=Math.floor(x/factor),ty=Math.floor(y/factor);
                const data=await terrain.tile(level,tx,ty);
                if(data){await copy(data,level,tx,ty);break;}
            }
        }
        render().catch(()=>{});
    }
    regional.createTile=function(coords){
        const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
        canvas.generation=0;visible.set(canvas,coords);paint(canvas,coords);return canvas;
    };
    regional.on('tileunload',event=>visible.delete(event.tile));
    regional.addTo(map);
    function refresh(){
        if(!active)return;
        for(const [canvas,coords] of visible)if(Number(canvas.dataset.level||0)<coords.z)paint(canvas,coords);
    }
    return {refresh,suspend(){active=false;},resume(){if(!active){active=true;refresh();}}};
}
Object.assign(terrain,{attach,shade,interval});
if(typeof module==='object'&&module.exports)module.exports={shade,interval};
})(globalThis);
