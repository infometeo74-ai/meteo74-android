'use strict';
importScripts('radar-colors.js','observations-field.js','forecast-temperature.js');
const R=ObservationField.regional();
const count=R.grid.width*R.grid.height;
onmessage=({data:{metric,bytes,model,records,radar,now}})=>{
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
