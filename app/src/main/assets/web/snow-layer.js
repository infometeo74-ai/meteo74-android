// Snow depth is sampled in geographic coordinates at the same elevation as
// the hillshade. Only the visible part needs a high-resolution raster.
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
// Keep valid terrain at native resolution. A void outside the view must
// never demote the whole tile. Only bridge isolated gaps between two
// known heights. Store the distance to larger voids for a short blend
// with the parent, without modifying the shared hillshade cache.
const repairs=new WeakMap(),border=16;
function repair(data){
    if(repairs.has(data))return repairs.get(data);
    let result=data,distance;
    for(let k=data.indexOf(0);k>=0;k=data.indexOf(0,k+1)){
        const x=k%512,y=k>>9;
        let sum=0,n=0;
        if(x>0&&x<511&&data[k-1]&&data[k+1]){sum+=data[k-1]+data[k+1];n+=2;}
        if(y>0&&y<511&&data[k-512]&&data[k+512]){sum+=data[k-512]+data[k+512];n+=2;}
        if(!n){
            distance??=new Uint8Array(data.length).fill(border);
            distance[k]=0;
            continue;
        }
        if(result===data)result=data.slice();
        result[k]=Math.round(sum/n);
    }
    if(distance){
        for(let i=0;i<distance.length;i++){
            if(i%512)distance[i]=Math.min(distance[i],distance[i-1]+1);
            if(i>=512)distance[i]=Math.min(distance[i],distance[i-512]+1);
        }
        for(let i=distance.length-1;i>=0;i--){
            if(i%512<511)distance[i]=Math.min(distance[i],distance[i+1]+1);
            if(i<distance.length-512)distance[i]=Math.min(distance[i],distance[i+512]+1);
        }
    }
    const grid={data:result,distance};
    repairs.set(data,grid);
    return grid;
}
function needsParent(s,v){
    const span=256*2**(v.zoom-s.z),scale=512/span;
    const left=Math.max(0,Math.floor(v.x*scale-s.tx*512)-1);
    const top=Math.max(0,Math.floor(v.y*scale-s.ty*512)-1);
    const right=Math.min(512,Math.ceil((v.x+v.w)*scale-s.tx*512)+1);
    const bottom=Math.min(512,Math.ceil((v.y+v.h)*scale-s.ty*512)+1);
    for(let y=top;y<bottom;y++)for(let x=left;x<right;x++)
        if(s.distance[y*512+x]<border)return true;
    return false;
}
function fillTerrain(t,s,parent){
    const scale=2**(parent.z-s.z),data=s.data.slice();
    const x0=(s.tx*scale-parent.tx)*512,y0=(s.ty*scale-parent.ty)*512;
    for(let k=0;k<data.length;k++){
        if(s.distance[k]===border)continue;
        const x=x0+(k%512+.5)*scale-.5,y=y0+((k>>9)+.5)*scale-.5;
        const h=t.interpolate(parent.data,x,y,parent.z,parent.tx,parent.ty);
        if(!Number.isFinite(h))continue;
        const f=Math.max(0,(s.distance[k]-2)/(border-2));
        data[k]=Math.round(h*10+(data[k]-h*10)*f*f*(3-2*f));
    }
    return {...s,data,patched:true};
}
// Share pending requests with the terrain layer. Only fetch lower levels
// for missing tiles or for voids that affect the current raster.
async function tiles(t,v,level,valid){
    const span=256*2**(v.zoom-level),jobs=[];
    async function load(x,y){
        const patches=[];
        for(let z=level;valid();z=z>Math.max(10,level-3)?z-1:9){
            const scale=2**(level-z),tx=Math.floor(x/scale),ty=Math.floor(y/scale);
            const source=await t.tile(z,tx,ty);
            if(!source&&z!==9)continue;
            let sheet={x,y,z,tx,ty,...(z===9?{data:source}:repair(source))};
            if(sheet.distance&&needsParent(sheet,v)){patches.push(sheet);continue;}
            while(patches.length){
                const s=patches.pop();
                sheet=sheet.data?fillTerrain(t,s,sheet):s;
            }
            return sheet;
        }
    }
    for(let y=Math.floor(v.y/span);y*span<v.y+v.h;y++)
        for(let x=Math.floor(v.x/span);x*span<v.x+v.w;x++)jobs.push(load(x,y));
    return Promise.all(jobs);
}
// A single missing Mercator tile can put a coarse preview next to a fine
// slope. Join heights along their shared edge before any snow calculation.
// Only the overlap is adjusted, retaining the more accurate side's detail.
// Bilinear corner correction makes both directions meet at the same height.
function joinTerrain(t,sheets,level){
    if(sheets.every(s=>s.z===sheets[0].z&&!s.patched))return;
    const width=Math.min(.25,Math.max(1/32,2**(level-Math.min(...sheets.map(o=>o.z)))/256));
    const at=(x,y)=>sheets.find(s=>s.x===x&&s.y===y&&s.data);
    function sample(s,x,y){
        const scale=512/2**(level-s.z);
        return t.interpolate(s.data,x*scale-s.tx*512-.5,y*scale-s.ty*512-.5,s.z,s.tx,s.ty);
    }
    const seams=new Map();
    function edge(s,b,x,y,dx,dy){
        if(!b||s.z===b.z&&!s.patched&&!b.patched)return ()=>0;
        const id=x+'/'+y+'/'+dx;
        if(!seams.has(id)){
            const delta=new Float32Array(513);
            for(let i=0;i<=512;i++){
                const u=x+dx*i/512,v=y+dy*i/512;
                delta[i]=sample(b,u,v)-sample(s,u,v)||0;
            }
            seams.set(id,{from:s,delta});
        }
        const {from,delta}=seams.get(id),w=(from===s?1:-1)/(1+2**(s.z-b.z));
        return f=>{
            const i=Math.max(0,Math.min(511,Math.floor(f*512)));
            return w*(delta[i]+(delta[i+1]-delta[i])*(f*512-i));
        };
    }
    for(const s of sheets){
        if(!s.data)continue;
        const {x,y}=s,corners=[];
        for(const j of [0,1])for(const i of [0,1]){
            const a=x+i,b=y+j,h=at(x+2*i-1,y),v=at(x,y+2*j-1),d=at(x+2*i-1,y+2*j-1);
            const group=[s,h,v,d].filter(Boolean);
            if(group.every(o=>o.z===s.z&&!o.patched))continue;
            const left=edge(s,h,a,y,0,1),top=edge(s,v,x,b,1,0);
            let weight=0,sum=0;
            for(const o of group){
                const z=sample(o,a,b);
                if(Number.isFinite(z)){sum+=z*2**o.z;weight+=2**o.z;}
            }
            const corner=sum/weight-sample(s,a,b)-left(j)-top(i)||0;
            corners[j*2+i]={left,top,corner};
        }
        if(!corners.length)continue;
        const taper=q=>q>=1?0:1-q*q*(3-2*q);
        s.offset=(u,v)=>{
            const i=+(u>.5),j=+(v>.5),c=corners[j*2+i];
            if(!c)return 0;
            const dx=taper(Math.abs(u-i)/width),dy=taper(Math.abs(v-j)/width);
            return (dx?dx*c.left(v):0)+(dy?dy*c.top(u):0)+dx*dy*c.corner;
        };
    }
}
function terrainQuery(v,w,h,heights){
    const world=256*2**v.zoom;
    return (lon,lat)=>{
        const x=((lon+180)/360*world-v.x)*w/v.w-.5;
        const y=((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*world/2-v.y)*h/v.h-.5;
        if(!(x>=-.5&&x<w-.5&&y>=-.5&&y<h-.5))return NaN;
        const i=Math.max(0,Math.floor(x)),j=Math.max(0,Math.floor(y));
        const u=Math.max(0,x-i),q=Math.max(0,y-j),k=j*w+i,l=Math.min(k+w,(h-1)*w+i),r=+(i+1<w);
        return (heights[k]*(1-u)+heights[k+r]*u)*(1-q)+(heights[l]*(1-u)+heights[l+r]*u)*q;
    };
}
function colors(F,fresh,metric=fresh?'fresh':'snow'){
    const {stops}=F.metrics[metric];
    const rgba=Array.from({length:stops.at(-1)*10+1},(_,i)=>
        [...F.rgb(metric,i/10),F.snowAlpha(i/10,fresh,stops)]);
    return {rgba,stops};
}
function color(pixels,k,cm,field,palette,fresh,a,b,px,py,F,h){
    if(!Number.isFinite(cm)){
        // Distinguish an unavailable estimate from known bare ground.
        if(field.inside(a,b)){
            pixels[k]=66;pixels[k+1]=81;pixels[k+2]=92;
            pixels[k+3]=(px+py)%9<2?95:15;
        }
    }else if(cm>=(fresh||field.trace ? .05 : .5)){
        const c=palette.rgba[Math.min(palette.rgba.length-1,Math.round(cm*10))];
        pixels[k]=c[0];pixels[k+1]=c[1];pixels[k+2]=c[2];
        // Only the hue uses tenths. Rounding opacity would draw contour
        // lines across gentle slopes and the valley floor.
        const trace=!fresh&&cm<1.25&&field.trace?field.trace(a,b,h):0;
        pixels[k+3]=cm<1.25?F.snowAlpha(cm,fresh,palette.stops,trace):c[3];
    }
    if(field.fade&&pixels[k+3])pixels[k+3]*=field.fade(a,b);
}
// Compute a geographic underlay once per field in the snow worker. A pan
// can then show any part of the domain on the very first compositor frame,
// even when no detailed tile has arrived yet. Use identical snow physics.
function overview(field,fresh,size=512,metric){
    const F=root.ObservationField,spatial=field.spatial||F,t=root.MeteoTerrain;
    const {north,south,west,east}=spatial.grid;
    const merc=lat=>(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2;
    const top=merc(north),step=(merc(south)-top)/size;
    const palette=colors(F,fresh,metric),pixels=new Uint8ClampedArray(4*size*size);
    for(let y=0,k=0;y<size;y++){
        const lat=t.latitude(top+(y+.5)*step);
        for(let x=0;x<size;x++,k+=4){
            const lon=west+(x+.5)*(east-west)/size;
            if(field.fade&&!field.fade(lon,lat))continue;
            const z=t.sample(lat,lon,9)?.z??spatial.snowTerrain(field.dem,lon,lat);
            const cm=Number.isFinite(z)?field.at(lon,lat,z):NaN;
            color(pixels,k,cm,field,palette,fresh,lon,lat,x,y,F,z);
        }
    }
    return {pixels,size};
}
// Cut out the *whole* detailed rectangle, including its transparent
// pixels. An exposed valley and a zero snowfall stay genuinely clear.
function clipOverview(node,map,grid,v){
    const start=map.project([grid.north,grid.west],v.zoom);
    const end=map.project([grid.south,grid.east],v.zoom);
    const pct=v=>Math.min(100,Math.max(0,100*v))+'%';
    const l=pct((v.x-start.x)/(end.x-start.x)),r=pct((v.x+v.w-start.x)/(end.x-start.x));
    const a=pct((v.y-start.y)/(end.y-start.y)),b=pct((v.y+v.h-start.y)/(end.y-start.y));
    node.style.clipPath='polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,'+
        [l+' '+a,l+' '+b,r+' '+b,r+' '+a,l+' '+a].join(',')+')';
}
async function raster(v,level,sheets,field,dem,palette,valid,fresh,backing,animation){
    const t=root.MeteoTerrain,F=root.ObservationField;
    const preview=level===9&&v.level>9;
    const budget=(backing||animation)&&preview?48000:animation?150000:300000;
    const ratio=Math.min(preview?1:2,Math.sqrt(budget/(v.w*v.h)));
    const w=Math.ceil(v.w*ratio),h=Math.ceil(v.h*ratio),world=256*2**v.zoom;
    const dx=v.w/w,dy=v.h/h,span=world/2**level;
    const lon=Float64Array.from({length:w},(_,i)=>(v.x+(i+.5)*dx)*360/world-180);
    const lat=Float64Array.from({length:h},(_,j)=>t.latitude((v.y+(j+.5)*dy)/world));
    const col=x=>Math.max(0,Math.min(w,Math.ceil((x*span-v.x)/dx-.5)));
    const row=y=>Math.max(0,Math.min(h,Math.ceil((y*span-v.y)/dy-.5)));
    const image=new ImageData(w,h),pixels=image.data;
    const heights=new Float32Array(w*h),spatial=field.spatial||F;
    joinTerrain(t,sheets,level);
    let start=performance.now();
    // Inverse-project once per row/column and reuse the decoded tile for
    // every sample. Pixel centres sit half a sample from the tile edges.
    for(const {x,y,z,tx,ty,data,offset} of sheets){
        const x0=col(x),x1=col(x+1),y1=row(y+1),scale=512*2**z/world;
        for(let j=row(y);j<y1;j++){
            const py=v.y+(j+.5)*dy,sy=py*scale-ty*512-.5,b=lat[j];
            for(let i=x0,k=(j*w+x0)*4;i<x1;i++,k+=4){
                const px=v.x+(i+.5)*dx,sx=px*scale-tx*512-.5,a=lon[i];
                let height=data&&t.interpolate(data,sx,sy,z,tx,ty);
                if(height&&offset)height=Math.max(.1,Math.min(4999.9,height+offset(px/span-x,py/span-y)));
                if(!height)height=t.sample(b,a,z-1)?.z??spatial.snowTerrain?.(dem,a,b)??NaN;
                heights[k/4]=height;
                if(animation)continue;
                const cm=height?field.at(a,b,height):NaN;
                color(pixels,k,cm,field,palette,fresh,a,b,px,py,F,height);
            }
            if((j&3)===3&&performance.now()-start>6){
                await frame();
                if(!valid())return null;
                start=performance.now();
            }
        }
    }
    const heightAt=terrainQuery(v,w,h,heights);
    return animation?{image,heightAt,lon,lat,heights,v,level}:{image,heightAt};
}
// A forecast hour changes the colours only. Reuse the projected pixel
// centres and elevations, including any seam repairs and local fallbacks.
async function recolor({image,lon,lat,heights,v},field,palette,valid){
    const {width:w,height:h,data:pixels}=image,F=root.ObservationField;
    const dx=v.w/w,dy=v.h/h;
    pixels.fill(0);
    let start=performance.now();
    for(let j=0,k=0;j<h;j++){
        const py=v.y+(j+.5)*dy,b=lat[j];
        for(let i=0;i<w;i++,k++){
            const a=lon[i],z=heights[k];
            color(pixels,k*4,z?field.at(a,b,z):NaN,field,palette,true,a,b,v.x+(i+.5)*dx,py,F);
        }
        if((j&3)===3&&performance.now()-start>6){
            await frame();
            if(!valid())return;
            start=performance.now();
        }
    }
}
function attach(map,{pane,field,dem,onDraw,onError,fresh=false,animation=false,metric}){
    const F=root.ObservationField,t=root.MeteoTerrain;
    const palette=colors(F,fresh,metric),grid=(field.spatial||F).grid;
    animation=animation&&fresh;
    let backing;
    // A WebView without a functioning worker can use a smaller local
    // preview. The bundled altitude grid remains available offline.
    // A static preview would show the wrong forecast hour during a pan.
    if(!animation&&!field.overview&&field.dem&&t.latitude&&t.sample)field.overview=overview(field,fresh,256,metric);
    if(!animation&&field.overview){
        const {north,south,west,east}=grid,{pixels,size}=field.overview;
        const Background=L.ImageOverlay.extend({
            _initImage(){
                const node=this._image=L.DomUtil.create('canvas','leaflet-image-layer snow-region-layer');
                node.width=node.height=size;
                node.style.pointerEvents='none';
                node.dataset.level='9';node.style.zIndex='1';
                node.getContext('2d').putImageData(new ImageData(pixels,size,size),0,0);
                if(this._zoomAnimated)L.DomUtil.addClass(node,'leaflet-zoom-animated');
            }
        });
        backing=new Background('',[[south,west],[north,east]],{pane,interactive:false,zIndex:1});
    }
    // Retain ImageOverlay's pan and animated zoom anchoring without encoding
    // and decoding several large PNGs on the WebView's main thread.
    const CanvasOverlay=L.ImageOverlay.extend({
        _initImage(){
            this._image=L.DomUtil.create('canvas','leaflet-image-layer snow-depth-layer');
            this._image.width=this._image.height=1;
            if(this._zoomAnimated)L.DomUtil.addClass(this._image,'leaflet-zoom-animated');
            this._image.style.pointerEvents='none';this._image.style.zIndex='2';
        }
    });
    const layer=new CanvasOverlay('',map.getBounds(),{pane,interactive:false,zIndex:2});
    layer.heightAt=()=>NaN;
    let revision=0,active=false,geometry,outside=false,drawId=0;
    function cancel(){revision++;drawId++;geometry=null;outside=false;}
    function show({image,heightAt},v,level){
        const node=layer.getElement();
        if(node.width!==image.width)node.width=image.width;
        if(node.height!==image.height)node.height=image.height;
        node.getContext('2d').putImageData(image,0,0);
        if(layer.heightAt!==heightAt){
            layer.heightAt=heightAt;
            node.dataset.level=String(level);layer.setBounds(v.bounds);
            if(backing)clipOverview(backing.getElement(),map,grid,v);
        }
    }
    // Independent revisions let a slider drag supersede a colour pass
    // without cancelling the pending, more detailed terrain request.
    async function redraw(){
        const id=++drawId,valid=()=>active&&drawId===id;
        await frame();
        if(!valid())return;
        try{
            if(geometry){
                await recolor(geometry,field,palette,valid);
                if(!valid())return;
                show(geometry,geometry.v,geometry.level);
            }
            onDraw?.(field);
        }catch(error){if(valid()){console.warn('Animation de neige indisponible',error);onError?.();}}
    }
    if(animation)layer.setField=next=>{
        field=next;
        if(active&&(geometry||outside))redraw();
    };
    function refresh(){
        if(!active)return;
        cancel();
        const id=revision,valid=()=>active&&revision===id;
        const v=area(map,(field.spatial||F).grid);
        if(!v){
            if(animation){outside=true;redraw();}
            return;
        }
        async function paint(level,sheets,current){
            const result=await raster(v,level,sheets,field,dem,palette,current,fresh,backing,animation);
            if(!result||!current())return;
            if(animation){geometry=result;redraw();return;}
            show(result,v,level);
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
        render().catch(error=>{if(valid()){console.warn('Carte de neige indisponible',error);onError?.();}});
    }
    layer.suspend=()=>{active=false;cancel();layer.heightAt=()=>NaN;};
    layer.resume=()=>{if(!active){active=true;refresh();}};
    layer.refresh=refresh;
    layer.on('add',()=>{
        backing?.addTo(map);
        map.on('movestart',cancel).on('moveend resize',refresh);
        layer.resume();
    });
    layer.on('remove',()=>{
        layer.suspend();
        if(backing)map.removeLayer(backing);
        map.off('movestart',cancel).off('moveend resize',refresh);
    });
    return layer.addTo(map);
}
root.MeteoSnowLayer={attach,overview};
})(globalThis);
