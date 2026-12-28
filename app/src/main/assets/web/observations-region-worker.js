'use strict';
importScripts('radar-colors.js','observations-field.js','forecast-temperature.js');
const R=ObservationField.regional();
const count=R.grid.width*R.grid.height;
// The controller terminates this worker after one job, so ownership of
// the large profile and slope grids can move directly to the renderer.
async function snowField(bytes,model,records,now,fine){
 importScripts('terrain-grid.js','valley-grid.js');
 if(fine&&!await MeteoTerrain.load())throw Error('Relief indisponible');
 const args=[bytes,model,records,now,fine?MeteoTerrain.sample:null,ForecastTemperature.fade,{prepare:true}];
 const snow=R.regionalSnow(...args)||R.localSnow(...args);
 const arrays=[snow.table,snow.bias,snow.slope?.height,snow.slope?.level,snow.slope?.edge,snow.slope?.mass];
 postMessage({snow},arrays.filter(Boolean).map(a=>a.buffer));
}
onmessage=({data:{metric,bytes,model,records,radar,now,prepareSnow,fine}})=>{
 if(prepareSnow){
  snowField(bytes,model,records,now,fine).catch(()=>postMessage({error:true}));
  return;
 }
 const dem=R.terrain(bytes.slice(0,count*2)),distance=new Int16Array(bytes,count*2);
 for(let i=0;i<count;i++)if(distance[i]<600)dem[i]|=32768;
 const {values,confidence,stations}=R.regionalSurface(metric,dem,records,model,radar,now);
 const pixels=new Uint8ClampedArray(count*4);
 for(let i=0;i<count;i++){
  const alpha=ForecastTemperature.fade(distance[i]/10,i);
  if(!alpha||!Number.isFinite(values[i])){values[i]=NaN;continue;}
  const v=metric==='snow'?Math.round(values[i]):values[i];
  const c=R.rgb(metric,v);
  if(!c||metric==='snow'&&v<1)continue;
  const j=i*4;
  pixels[j]=c[0];pixels[j+1]=c[1];pixels[j+2]=c[2];
  pixels[j+3]=alpha*(confidence?confidence[i]:metric==='snow'?R.snowAlpha(v):metric==='temp'?218:v===0?128:194);
 }
 postMessage({pixels,values,stations},[pixels.buffer,values.buffer]);
};
