// Snow depth is sampled in geographic coordinates at the same elevation as
// the hillshade. Only the visible part of the department needs a raster.
(function(root){
'use strict';
const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
function area(map,grid){
    const zoom=map.getZoom(),{min,max}=map.getPixelBounds();
    const nw=map.project([grid.north,grid.west]),se=map.project([grid.south,grid.east]);
    // Include a margin for small pans. Whole CSS pixel edges also avoid
    // Leaflet rounding the origin and the image size in opposite directions.
    const x=Math.max(min.x-24,Math.floor(nw.x)),y=Math.max(min.y-24,Math.floor(nw.y));
    const w=Math.min(max.x+24,Math.ceil(se.x))-x,h=Math.min(max.y+24,Math.ceil(se.y))-y;
    if(w<=0||h<=0)return null;
    return {zoom,x,y,w,h,level:Math.max(9,Math.min(17,Math.round(zoom))),
        bounds:[map.unproject([x,y]),map.unproject([x+w,y+h])]};
}
// Reuse the terrain layer's decoded tiles and pending requests, including
// its overzoom fallback where the requested level has no native coverage.
async function tiles(t,v,level,valid){
    const span=256*2**(v.zoom-level),jobs=[];
    async function load(x,y){
        for(let z=level;valid();z=z>Math.max(10,level-3)?z-1:9){
            const scale=2**(level-z),tx=Math.floor(x/scale),ty=Math.floor(y/scale);
            const data=await t.tile(z,tx,ty);
            if(data||z===9)return {x,y,z,tx,ty,data};
        }
    }
    for(let y=Math.floor(v.y/span);y*span<v.y+v.h;y++)
        for(let x=Math.floor(v.x/span);x*span<v.x+v.w;x++)jobs.push(load(x,y));
    return Promise.all(jobs);
}
async function raster(v,level,sheets,field,dem,palette,valid,precision=1){
    const t=root.MeteoTerrain,F=root.ObservationField;
    const ratio=Math.min(level===9&&v.level>9?1:2,Math.sqrt(300000/(v.w*v.h)));
    const w=Math.ceil(v.w*ratio),h=Math.ceil(v.h*ratio),world=256*2**v.zoom;
    const dx=v.w/w,dy=v.h/h,span=world/2**level;
    const lon=Float64Array.from({length:w},(_,i)=>(v.x+(i+.5)*dx)*360/world-180);
    const lat=Float64Array.from({length:h},(_,j)=>t.latitude((v.y+(j+.5)*dy)/world));
    const col=x=>Math.max(0,Math.min(w,Math.ceil((x*span-v.x)/dx-.5)));
    const row=y=>Math.max(0,Math.min(h,Math.ceil((y*span-v.y)/dy-.5)));
    const image=new ImageData(w,h),pixels=image.data;
    let start=performance.now();
    // Inverse-project once per row/column and reuse the decoded tile for
    // every sample. Pixel centres sit half a sample from the tile edges.
    for(const {x,y,z,tx,ty,data} of sheets){
        const x0=col(x),x1=col(x+1),y1=row(y+1),scale=512*2**z/world;
        for(let j=row(y);j<y1;j++){
            const py=v.y+(j+.5)*dy,sy=py*scale-ty*512-.5,b=lat[j];
            for(let i=x0,k=(j*w+x0)*4;i<x1;i++,k+=4){
                const px=v.x+(i+.5)*dx,sx=px*scale-tx*512-.5,a=lon[i];
                const height=(data&&t.interpolate(data,sx,sy,z,tx,ty))||(dem[(field.spatial||F).indexAt(a,b)]&32767);
                const cm=height?field.at(a,b,height):NaN;
                if(!Number.isFinite(cm)){
                    // Distinguish an unavailable estimate from known bare ground.
                    if(field.inside(a,b)){
                        pixels[k]=66;pixels[k+1]=81;pixels[k+2]=92;
                        pixels[k+3]=(px+py)%9<2?95:15;
                    }
                }else if(cm*precision>=.5){
                    const c=palette[Math.min(palette.length-1,Math.round(cm*precision))];
                    pixels[k]=c[0];pixels[k+1]=c[1];pixels[k+2]=c[2];pixels[k+3]=c[3];
                }
                if(field.fade&&pixels[k+3])pixels[k+3]*=field.fade(a,b);
            }
            if((j&3)===3&&performance.now()-start>6){
                await frame();
                if(!valid())return null;
                start=performance.now();
            }
        }
    }
    return image;
}
function attach(map,{pane,field,dem,onDraw,fresh=false}){
    const F=root.ObservationField,t=root.MeteoTerrain;
    const metric=fresh?'fresh':'snow',precision=fresh?10:1;
    const palette=Array.from({length:F.metrics[metric].stops.at(-1)*precision+1},(_,i)=>
        [...F.rgb(metric,i/precision),F.snowAlpha(i/precision,fresh)]);
    // Retain ImageOverlay's pan and animated zoom anchoring without encoding
    // and decoding several large PNGs on the WebView's main thread.
    const CanvasOverlay=L.ImageOverlay.extend({
        _initImage(){
            this._image=L.DomUtil.create('canvas','leaflet-image-layer snow-depth-layer');
            this._image.width=this._image.height=1;
            if(this._zoomAnimated)L.DomUtil.addClass(this._image,'leaflet-zoom-animated');
            this._image.style.pointerEvents='none';
        }
    });
    const layer=new CanvasOverlay('',map.getBounds(),{pane,interactive:false});
    let revision=0,active=false;
    function cancel(){revision++;}
    function refresh(){
        if(!active)return;
        const id=++revision,valid=()=>active&&revision===id;
        const v=area(map,(field.spatial||F).grid);
        if(!v)return;
        async function paint(level,sheets,current){
            const image=await raster(v,level,sheets,field,dem,palette,current,precision);
            if(!image||!current())return;
            const node=layer.getElement();
            node.width=image.width;node.height=image.height;
            node.getContext('2d').putImageData(image,0,0);
            node.dataset.level=String(level);layer.setBounds(v.bounds);
            onDraw?.();
        }
        async function render(){
            await frame();
            if(!valid())return;
            let ready=false;
            const fine=v.level>9&&tiles(t,v,v.level,valid).then(rows=>{
                ready=valid()&&rows.some(r=>r.z>9);
                return rows;
            });
            const base=await tiles(t,v,9,valid),preview=()=>valid()&&!ready;
            if(preview())await paint(9,base,preview);
            const sheets=await fine;
            if(ready&&valid())await paint(v.level,sheets,valid);
        }
        render().catch(error=>{if(valid())console.warn('Carte de neige indisponible',error);});
    }
    layer.suspend=()=>{active=false;cancel();};
    layer.resume=()=>{if(!active){active=true;refresh();}};
    layer.refresh=refresh;
    layer.on('add',()=>{
        map.on('movestart',cancel).on('moveend resize',refresh);
        layer.resume();
    });
    layer.on('remove',()=>{
        layer.suspend();
        map.off('movestart',cancel).off('moveend resize',refresh);
    });
    return layer.addTo(map);
}
root.MeteoSnowLayer={attach};
})(globalThis);
