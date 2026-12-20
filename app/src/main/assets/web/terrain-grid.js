/* One Mercator terrain grid for weather, forecasts and the radar worker.
   Source tiles are lossless Terrarium (512 px), https://mapterhorn.com/attribution/ */
(function(root){
'use strict';
const side=512,overview=9,finest=17,pi=Math.PI;
const sheets=new Map(),jobs=new Map(),misses=new Map();
let ready,reader;
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
const tileKey=(z,x,y)=>z+'/'+x+'/'+y;
const unitX=lon=>(lon+180)/360;
const unitY=lat=>(1-Math.asinh(Math.tan(lat*pi/180))/pi)/2;
const latitude=y=>Math.atan(Math.sinh(pi*(1-2*y)))*180/pi;
const region={west:263/512*360-180,east:267/512*360-180,north:latitude(180/512),south:latitude(184/512)};
const inArea=(lat,lon)=>lat>region.south&&lat<region.north&&lon>region.west&&lon<region.east;
const contains=(level,x,y)=>x>=263*2**(level-9)&&x<267*2**(level-9)&&y>=180*2**(level-9)&&y<184*2**(level-9);
const spacing=(lat,level)=>40075016.686*Math.cos(lat*pi/180)/(side*2**level);
const valid=h=>Number.isFinite(h)&&h>0&&h<5000;
function unpack(bytes){
    const header=new DataView(bytes);
    if(bytes.byteLength<68||header.getUint32(0)!==0x414c5031)throw Error('Paquet de relief invalide');
    const parts=[];
    let at=68;
    for(let i=0;i<16;i++){
        const end=at+header.getUint32(4+i*4,true);
        if(end<=at+16||end>bytes.byteLength||header.getUint32(at)!==0x52494646)throw Error('Tuile de relief absente');
        parts.push(new Uint8Array(bytes,at,end-at));at=end;
    }
    if(at!==bytes.byteLength)throw Error('Taille de relief incorrecte');
    return parts;
}
function decode(rgba){
    if(rgba.length!==4*side*side)throw Error('Taille de relief incorrecte');
    // Decimetres fit the alpine altitude range. Zero represents missing data.
    const terrain=new Uint16Array(side*side);
    let known=0;
    for(let i=0,k=0;i<terrain.length;i++,k+=4){
        const h=(rgba[k]-128)*256+rgba[k+1]+rgba[k+2]/256;
        if(rgba[k+3]===255&&valid(h)){terrain[i]=Math.round(h*10);known++;}
    }
    if(!known)throw Error('Tuile de relief vide');
    return terrain;
}
async function pixels(blob){
    let image,href;
    try{
        if(root.createImageBitmap)image=await createImageBitmap(blob,{colorSpaceConversion:'none',premultiplyAlpha:'none'});
        else{
            href=URL.createObjectURL(blob);
            image=new Image();image.src=href;await image.decode();
        }
        if(image.width!==side||image.height!==side)throw Error('Image de relief incorrecte');
        const canvas=root.OffscreenCanvas?new OffscreenCanvas(side,side):document.createElement('canvas');
        if(!root.OffscreenCanvas)canvas.width=canvas.height=side;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(image,0,0);
        const data=decode(ctx.getImageData(0,0,side,side).data);
        canvas.width=canvas.height=1;
        return data;
    }finally{image?.close?.();if(href)URL.revokeObjectURL(href);}
}
async function bundled(){
    const res=await fetch('assets/alps.bin');
    if(!res.ok)throw Error('Relief régional indisponible');
    const parts=unpack(await res.arrayBuffer());
    // Limit temporary bitmap memory even on WebViews without OffscreenCanvas.
    for(let i=0;i<16;i+=4)await Promise.all(parts.slice(i,i+4).map(async(bytes,j)=>{
        const id=i+j,key=tileKey(9,263+id%4,180+Math.floor(id/4));
        sheets.set(key,await pixels(new Blob([bytes],{type:'image/webp'})));
    }));
}
function load(){
    return ready??=(bundled().then(()=>true).catch(()=>{ready=null;return false;}));
}
async function tile(z,x,y){
    if(z<overview||z>finest||!contains(z,x,y))return null;
    const key=tileKey(z,x,y);
    if(z===overview)await load();
    if(sheets.has(key))return sheets.get(key);
    if(root.navigator?.onLine===false)return null;
    if(jobs.has(key))return jobs.get(key);
    if(misses.get(key)>Date.now())return null;
    misses.delete(key);
    const task=(async()=>{
        const ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),8500);
        try{
            const r=await fetch('https://tiles.mapterhorn.com/'+key+'.webp',{signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer'});
            if(!r.ok){if(r.status===404)misses.set(key,Date.now()+3600000);return null;}
            const data=await pixels(await r.blob());
            if(sheets.size>=44)for(const id of sheets.keys())if(!id.startsWith('9/')){sheets.delete(id);break;}
            sheets.set(key,data);return data;
        }catch{return null;}
        finally{
            clearTimeout(timeout);
            if(!sheets.has(key)&&!misses.has(key))misses.set(key,Date.now()+10000);
            if(misses.size>256)misses.delete(misses.keys().next().value);
        }
    })();
    jobs.set(key,task);
    try{return await task;}finally{jobs.delete(key);}
}
// Pixel centres are half a sample from the tile boundary. Fetch neighbours
// across it when present, clamp to a real cell when the next tile is missing.
function interpolate(data,x,y,z,tx,ty){
    const a=Math.floor(x),b=Math.floor(y),u=x-a,v=y-b;
    function at(ix,iy){
        if(ix>=0&&ix<side&&iy>=0&&iy<side)return data[iy*side+ix];
        const dx=Math.floor(ix/side),dy=Math.floor(iy/side),next=sheets.get(tileKey(z,tx+dx,ty+dy));
        return next?next[(iy-dy*side)*side+ix-dx*side]:data[clamp(iy,0,511)*side+clamp(ix,0,511)];
    }
    const l=at(a,b),r=at(a+1,b),s=at(a,b+1),t=at(a+1,b+1);
    if(!l||!r||!s||!t)return (at(Math.round(x),Math.round(y))||NaN)/10;
    return ((l+(r-l)*u)*(1-v)+(s+(t-s)*u)*v)/10;
}
function sample(lat,lon,maxLevel=finest){
    if(!inArea(lat,lon))return null;
    const ax=unitX(lon),ay=unitY(lat);
    for(let level=Math.min(finest,Math.floor(maxLevel));level>=overview;level--){
        const n=2**level,x=ax*n,y=ay*n,tx=Math.floor(x),ty=Math.floor(y);
        const data=sheets.get(tileKey(level,tx,ty));
        if(!data)continue;
        const z=interpolate(data,(x-tx)*side-.5,(y-ty)*side-.5,level,tx,ty);
        if(valid(z))return {z,level};
    }
    return null;
}
async function read(lat,lon,signal){
    if(signal?.aborted||!inArea(lat,lon))return null;
    const pack=load();
    if(reader&&root.navigator?.onLine!==false){
        const exact=await reader.read(lat,lon,signal).catch(()=>null);
        if(signal?.aborted)return null;
        if(exact&&valid(exact.z))return exact;
    }
    await pack;
    if(signal?.aborted)return null;
    const cell=sample(lat,lon);
    return cell?{z:cell.z,source:cell.level<=12?'Mapterhorn · aperçu':'Mapterhorn · estimation',step:null,level:cell.level,slope:null,aspect:null}:null;
}
// Radar samples the DEM once per viewport. The same array and phase mask
// stay fixed to the ground during the whole loop. No per-frame HTTP calls.
async function surface(v){
    const {w,h,lon,lat,signal}=v;
    if(lon[w-1]<region.west||lon[0]>region.east||lat[0]<region.south||lat[h-1]>region.north)return null;
    await load();
    if(signal.aborted)return null;
    const level=clamp(Math.round(v.z+Math.log2(w/v.cssW)),9,17);
    const n=2**level,rows=[],needed=new Map();
    const column=Float64Array.from(lon,x=>unitX(x)*n);
    const row=Float64Array.from(lat,y=>unitY(y)*n);
    const left=Math.floor(column[0]),right=Math.floor(column[w-1]),top=Math.floor(row[0]),bottom=Math.floor(row[h-1]);
    for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
        if(!contains(level,x,y))continue;
        const name=tileKey(level,x,y);
        needed.set(name,null);
        rows.push(tile(level,x,y).then(data=>needed.set(name,data)));
    }
    // A weak connection should not hold the animation for a full tile timeout.
    let timer;
    await Promise.race([Promise.all(rows),new Promise(resolve=>{timer=setTimeout(resolve,2400);})]);
    clearTimeout(timer);
    if(signal.aborted)return null;
    const heights=new Float32Array(w*h).fill(NaN);
    let complete=true;
    for(let y=0;y<h;y++){
        const ty=Math.floor(row[y]),sy=(row[y]-ty)*side-.5;
        let tx=-1,data;
        for(let x=0;x<w;x++){
            const cx=Math.floor(column[x]);
            if(cx!==tx){tx=cx;data=needed.get(tileKey(level,tx,ty));}
            if(data)heights[y*w+x]=interpolate(data,(column[x]-tx)*side-.5,sy,level,tx,ty);
            if(data!==undefined&&!valid(heights[y*w+x])){
                complete=false;
                heights[y*w+x]=sample(lat[y],lon[x],level-1)?.z??NaN;
            }
        }
    }
    return {heights,level,complete};
}
const api={inArea,region,load,read,tile,sample,surface,spacing,latitude,unpack,interpolate,decode,
    init(fetchJSON){reader=root.TerrainHeight?.create({fetchJSON,proj4:root.proj4});}};
root.MeteoTerrain=api;
if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
