/* Open 1 km OPERA reflectivity observations produced by Météo-France / EUMETNET. */
(function(root){
'use strict';
const backend=root.MeteoService||require('./service.js');
const service=backend.base+'meteo74-radar-france';
const colors=root.RadarColors||require('./radar-colors.js');
const dbz=code=>(code-1)/2-32;
const rateTable=new Uint16Array(256);
for(let code=1;code<255;code++)rateTable[code]=colors.reflectivityRate(dbz(code));
const headers=backend.headers;
const projection='+proj=laea +lat_0=55 +lon_0=10 +x_0=1950000 +y_0=-2100000 +units=m +ellps=WGS84';
async function loadFrames(fetchJSON,signal){
    const {times,qualityFusion}=await fetchJSON(service+'/frames',signal,22000,headers);
    const now=Date.now()/1000;
    if(!Array.isArray(times))throw Error('Catalogue radar indisponible');
    return [...new Set(times)].filter(t=>Number.isInteger(t)&&t%300===0&&t<=now+60&&t>=now-10800)
        .sort((a,b)=>a-b).slice(-25).map(time=>({time,url:service+'/'+time+'.bin',
            operaUrl:service+'/'+time+(qualityFusion===true?'.fusion.bin':'.bin')}));
}
function decode(buffer,proj4){
    const h=new DataView(buffer);
    const hasQuality=h.getUint32(0)===0x4d373451;
    if(!hasQuality&&h.getUint32(0)!==0x4d373446)throw Error('Grille France invalide');
    const width=h.getUint16(4,true),height=h.getUint16(6,true),col=h.getUint16(8,true),row=h.getUint16(10,true);
    if(width<2||height<2||buffer.byteLength!==16+width*height*(hasQuality?2:1)||col+width>3800||row+height>4400)throw Error('Grille France incomplète');
    return {width,height,dx:1000,dy:1000,rateTable,x0:col*1000,y0:-row*1000,missing:255,
        key:['fr',col,row,width,height].join('/'),projection:proj4('EPSG:4326',projection),
        values:new Uint8Array(buffer,16,width*height),quality:hasQuality?new Uint8Array(buffer,16+width*height):null};
}
// Display only. Work on the original kilometre grid, before resampling,
// animation and snow colouring. A quality flag alone cannot distinguish
// clutter from real weak precipitation, especially in the mountains.
function clutterMask({values,width:w,height:h}){
    if(w<13||h<13)return null;
    const wet=new Uint8Array(values.length);
    for(let i=0;i<values.length;i++){
        const c=values[i],r=rateTable[c];
        // 1 = trace up to 0.04 mm/h. Larger echoes and gaps protect
        // their surroundings. A mask never changes the input codes.
        wet[i]=c===255?255:r>4?2:r>0?1:0;
    }
    // Length of a connected thread in one direction, allowing an oblique
    // or curved band to shift by one cell per step. Only walk up to 6 km.
    function reach(i,along,across){
        let live=1<<6;
        for(let d=1;d<=6;d++){
            let next=0;
            const possible=live|(live<<1)|(live>>1);
            for(let s=-d;s<=d;s++){
                const bit=1<<(s+6);
                if((possible&bit)&&wet[i+d*along+s*across]===1)next|=bit;
            }
            if(!next)return d-1;
            live=next;
        }
        return 6;
    }
    let mask=null;
    // At crop boundaries keep the original signal when context is missing.
    for(let y=6;y<h-6;y++)for(let x=6,i=y*w+6;x<w-6;x++,i++){
        if(wet[i]!==1)continue;
        // A nearly full 3x3 core or a dense window supports drizzle.
        // Preserve the full fringe of any stronger return or no-data patch.
        let count=0,core=false;
        for(let j=i-2*w;j<=i+2*w;j+=w){
            for(let k=j-2;k<=j+2;k++){
                if(wet[k]>1){core=true;break;}
                count+=wet[k];
            }
            if(core)break;
        }
        if(core||count>=16)continue;
        // Test all nine 3x3 squares containing this pixel. Never erode the
        // outline of a small solid shower, even at 0.01 mm/h.
        if(count>=8){
            for(let j=i-2*w;j<=i&&!core;j+=w)for(let k=j-2;k<=j;k++){
                const n=wet[k]+wet[k+1]+wet[k+2]+wet[k+w]+wet[k+w+1]+wet[k+w+2]+
                    wet[k+2*w]+wet[k+2*w+1]+wet[k+2*w+2];
                if(n>=8){core=true;break;}
            }
            if(core)continue;
        }
        if(reach(i,1,w)+reach(i,-1,w)>=6||reach(i,w,1)+reach(i,-w,1)>=6)continue;
        if(!mask)mask=new Uint8Array(Math.ceil(values.length/8));
        mask[i>>3]|=1<<(i&7);
    }
    return mask;
}
root.FranceRadar={loadFrames,decode,dbz,headers,clutterMask};
if(typeof module==='object'&&module.exports)module.exports=root.FranceRadar;
})(typeof globalThis!=='undefined'?globalThis:this);
