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
    const {times,quality74,qualityFusion}=await fetchJSON(service+'/frames',signal,22000,headers);
    const now=Date.now()/1000;
    if(!Array.isArray(times))throw Error('Catalogue radar indisponible');
    return [...new Set(times)].filter(t=>Number.isInteger(t)&&t%300===0&&t<=now+60&&t>=now-10800)
        .sort((a,b)=>a-b).slice(-25).map(time=>({time,url:service+'/'+time+'.bin',
            operaUrl:service+'/'+time+(qualityFusion===true?'.fusion.bin':quality74===true?'.74.bin':'.bin')}));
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
// Only the common footprint needs a quality weight. Keep the entire
// reflectivity field, plus the quality band around the Swiss grid with a
// margin (RZC spans OPERA columns 1397–2129 and rows 2699–3362).
// Copy both buffers to release the 3.74 MB response for each of 25 scans.
function forFusion(data){
    if(!data.quality||data.key!=='fr/740/2400/1440/1300')return data;
    const left=1340-740,top=2640-2400,width=840,height=800;
    const quality=new Uint8Array(width*height);
    for(let y=0;y<height;y++){
        const from=(top+y)*data.width+left;
        quality.set(data.quality.subarray(from,from+width),y*width);
    }
    return {...data,values:data.values.slice(),quality,qualityArea:{left,top,width,height}};
}
root.FranceRadar={loadFrames,decode,forFusion,dbz,headers};
if(typeof module==='object'&&module.exports)module.exports=root.FranceRadar;
})(typeof globalThis!=='undefined'?globalThis:this);
