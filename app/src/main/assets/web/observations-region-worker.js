'use strict';
importScripts('radar-colors.js','observations-field.js','forecast-temperature.js');
const R=ObservationField.regional(),D=ObservationField;
const count=R.grid.width*R.grid.height;
onmessage=({data:{metric,bytes,model,records,radar,now,central,heights}})=>{
 const dem=R.terrain(bytes.slice(0,count*2)),distance=new Int16Array(bytes,count*2);
 for(let i=0;i<count;i++)if(distance[i]<600)dem[i]|=32768;
 const {values}=R.analyze(metric,dem,records,model,radar,now);
 const pixels=new Uint8ClampedArray(count*4);
 for(let i=0;i<count;i++){
  const km=distance[i]/10,x=i%R.grid.width,y=Math.floor(i/R.grid.width);
  const alpha=ForecastTemperature.fade(km,i);
  if(!alpha||!Number.isFinite(values[i])){values[i]=NaN;continue;}
  const k=D.indexAt(R.cols[x],R.rows[y]);
  if(metric==='snow'?km<0:k>=0&&(heights[k]&32768)){values[i]=NaN;continue;}
  // Cross-fade along the outline, avoiding transfer over a steep slope.
  if(k>=0&&km<4&&metric!=='rain'&&metric!=='snow'){
   const cx=k%D.grid.width,cy=Math.floor(k/D.grid.width);
   let best=16,near=NaN;
   for(let b=Math.max(0,cy-9);b<=Math.min(D.grid.height-1,cy+9);b++)
    for(let a=Math.max(0,cx-9);a<=Math.min(D.grid.width-1,cx+9);a++){
     const j=b*D.grid.width+a;
     if(!Number.isFinite(central[j])||!(heights[j]&32768))continue;
     const dz=(dem[i]&32767)-(heights[j]&32767);
     const d=((a-cx)*.48)**2+((b-cy)*.48)**2+(dz/100)**2;
     if(d<best){best=d;near=central[j];}
    }
   if(Number.isFinite(near))values[i]+=(near-values[i])*(1-Math.sqrt(best)/4);
  }
  const v=metric==='snow'?Math.round(values[i]):values[i];
  const c=R.rgb(metric,v);
  if(!c||metric==='snow'&&v<1)continue;
  const j=i*4;
  pixels[j]=c[0];pixels[j+1]=c[1];pixels[j+2]=c[2];
  pixels[j+3]=alpha*(metric==='snow'?R.snowAlpha(v):metric==='temp'?218:v===0?128:194);
 }
 postMessage({pixels,values},[pixels.buffer,values.buffer]);
};
