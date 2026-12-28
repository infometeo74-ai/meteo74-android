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
// Terrarium zero marks a void. Repair isolated cells only when samples
// bracket them on the same row or column. For a larger blank area use
// the parent tile, which can be joined to adjoining slopes as a whole.
const repairs=new WeakMap();
function completeTile(data){
    if(!data)return null;
    if(repairs.has(data))return repairs.get(data);
    let result=data;
    for(let k=data.indexOf(0);k>=0;k=data.indexOf(0,k+1)){
        const x=k%512,y=k>>9;
        let sum=0,n=0;
        if(x>0&&x<511&&data[k-1]&&data[k+1]){sum+=data[k-1]+data[k+1];n+=2;}
        if(y>0&&y<511&&data[k-512]&&data[k+512]){sum+=data[k-512]+data[k+512];n+=2;}
        if(!n){result=null;break;}
        if(result===data)result=data.slice();
        result[k]=Math.round(sum/n);
    }
    repairs.set(data,result);
    return result;
}
// Reuse the terrain layer's decoded tiles and pending requests, including
// its overzoom fallback where the requested level has no native coverage.
async function tiles(t,v,level,valid){
    const span=256*2**(v.zoom-level),jobs=[];
    async function load(x,y){
        for(let z=level;valid();z=z>Math.max(10,level-3)?z-1:9){
            const scale=2**(level-z),tx=Math.floor(x/scale),ty=Math.floor(y/scale);
            const source=await t.tile(z,tx,ty),data=z===9?source:completeTile(source);
            if(data||z===9)return {x,y,z,tx,ty,data};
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
    if(sheets.every(s=>s.z===sheets[0].z))return;
    const width=Math.min(.25,Math.max(1/32,2**(level-Math.min(...sheets.map(o=>o.z)))/256));
    const at=(x,y)=>sheets.find(s=>s.x===x&&s.y===y&&s.data);
    function sample(s,x,y){
        const scale=512/2**(level-s.z);
        return t.interpolate(s.data,x*scale-s.tx*512-.5,y*scale-s.ty*512-.5,s.z,s.tx,s.ty);
    }
    const seams=new Map();
    function edge(s,b,x,y,dx,dy){
        if(!b||s.z===b.z)return ()=>0;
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
            if(group.every(o=>o.z===s.z))continue;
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
async function raster(v,level,sheets,field,dem,palette,valid,fresh){
    const t=root.MeteoTerrain,F=root.ObservationField;
    const ratio=Math.min(level===9&&v.level>9?1:2,Math.sqrt(300000/(v.w*v.h)));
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
                const cm=height?field.at(a,b,height):NaN;
                if(!Number.isFinite(cm)){
                    // Distinguish an unavailable estimate from known bare ground.
                    if(field.inside(a,b)){
                        pixels[k]=66;pixels[k+1]=81;pixels[k+2]=92;
                        pixels[k+3]=(px+py)%9<2?95:15;
                    }
                }else if(cm>=(fresh ? .05 : .5)){
                    const c=palette[Math.min(palette.length-1,Math.round(cm*10))];
                    pixels[k]=c[0];pixels[k+1]=c[1];pixels[k+2]=c[2];pixels[k+3]=!fresh&&cm<1.25?F.snowAlpha(cm):c[3];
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
    return {image,heightAt:terrainQuery(v,w,h,heights)};
}
function attach(map,{pane,field,dem,onDraw,fresh=false}){
    const F=root.ObservationField,t=root.MeteoTerrain;
    const metric=fresh?'fresh':'snow';
    const palette=Array.from({length:F.metrics[metric].stops.at(-1)*10+1},(_,i)=>
        [...F.rgb(metric,i/10),F.snowAlpha(i/10,fresh)]);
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
    layer.heightAt=()=>NaN;
    let revision=0,active=false;
    function cancel(){revision++;}
    function refresh(){
        if(!active)return;
        const id=++revision,valid=()=>active&&revision===id;
        const v=area(map,(field.spatial||F).grid);
        if(!v)return;
        async function paint(level,sheets,current){
            const result=await raster(v,level,sheets,field,dem,palette,current,fresh);
            if(!result||!current())return;
            const {image,heightAt}=result;
            const node=layer.getElement();
            node.width=image.width;node.height=image.height;
            node.getContext('2d').putImageData(image,0,0);
            layer.heightAt=heightAt;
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
    layer.suspend=()=>{active=false;cancel();layer.heightAt=()=>NaN;};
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
