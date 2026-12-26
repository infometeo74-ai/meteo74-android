// node release/check-valleys.cjs model.json snow.json [previous-observations-field.js] · Python 3 + Pillow
// Compare two engines, or the same engine with and without the drainage graph.
const fs=require('node:fs'),path=require('node:path');
const web=path.resolve(__dirname,'../app/src/main/assets/web');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const model=read(process.argv[2]),snow=read(process.argv[3]);
const F=require(web+'/observations-field.js'),T=require(web+'/terrain-grid.js');
const {fade}=require(web+'/forecast-temperature.js');
const terrain=Uint8Array.from(fs.readFileSync(web+'/assets/forecast/altitudes.bin')).buffer;
const pixels=require('node:child_process').execFileSync('python3',['-c',`
import io, struct, sys
from PIL import Image
with open(sys.argv[1],'rb') as f:
    assert f.read(4)==b'ALP1'
    for size in struct.unpack('<16I',f.read(64)):
        sys.stdout.buffer.write(Image.open(io.BytesIO(f.read(size))).convert('RGBA').tobytes())
`,web+'/assets/alps.bin'],{maxBuffer:20*1024*1024});
const tiles=Array.from({length:16},(_,i)=>T.decode(pixels.subarray(i*1048576,(i+1)*1048576)));
function sample(lat,lon){
 const x=(lon+180)/360*512,y=(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*512,i=Math.floor(x),j=Math.floor(y);
 if(i<263||i>266||j<180||j>183)return;
 return {z:T.interpolate(tiles[(j-180)*4+i-263],(x-i)*512-.5,(y-j)*512-.5,9,i,j)};
}
const build=(engine=F)=>engine.regional().regionalSnow(terrain,model,snow.stations,snow.retrievedAt,sample,fade);
if(process.argv[4])require(web+'/valley-grid.js');
const before=process.argv[4]?build(require(path.resolve(process.argv[4]))):build();
require(web+'/valley-grid.js');
const after=build();
const n=1080,nodes=new Map(),rows=[],climbs=[];
for(const {k,down} of F.valleyCells()){
 const lon=5+(k%n)*.2/77.25,lat=45.1+Math.floor(k/n)*.2/111.2;
 const z=sample(lat,lon)?.z;
 const cm=[before,after].map(f=>f.at(lon,lat,z));
 if(!cm.every(Number.isFinite))continue;
 const parent=nodes.get(down),drop=[0,0];
 nodes.set(k,{parent,z,cm});
 let p=parent,compared=false;
 for(let j=0;j<35&&p;j++,p=p.parent){
  if(!compared&&z-p.z>=100){
   compared=true;
   if(z-p.z<=200&&Math.min(...p.cm)>=1)climbs.push(cm.map((v,t)=>v-p.cm[t]));
  }
  if(z-p.z<=20||z-p.z>=300)continue;
  for(let t=0;t<2;t++)drop[t]=Math.max(drop[t],p.cm[t]-cm[t]);
 }
 rows.push({cm,drop});
}
console.log(rows.length,'points');
for(const threshold of [3,5,10,20]){
 const counts=[0,1].map(t=>rows.filter(r=>r.drop[t]>threshold).length);
 console.log('Baisse >',threshold,'cm',...counts,'dont nouveaux',rows.filter(r=>r.drop[0]<=threshold&&r.drop[1]>threshold).length);
}
console.log('Baisse > 3 cm vers moins de 0,5 cm',...[0,1].map(t=>rows.filter(r=>r.drop[t]>3&&r.cm[t]<.5).length));
console.log(climbs.length,'montées de 100 à 200 m avec au moins 1 cm en aval');
for(const t of [0,1])console.log('Hausses',climbs.filter(c=>c[t]>0).length,
 'dont plus de 1 cm',climbs.filter(c=>c[t]>1).length,'baisses de plus de 1 cm',climbs.filter(c=>c[t]<-1).length);
