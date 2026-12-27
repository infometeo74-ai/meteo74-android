'use strict';
importScripts('vendor/hdf5.js','vendor/proj4.js','swiss-radar.js','radar-colors.js','observations-field.js');
onmessage=event=>{
 try{
  const {bytes,terrain,points,time}=event.data;
  const frame=SwissRadar.decode(bytes,hdf5,proj4,'CPC',time);
  if(points){
   const samples=SwissRadar.sampleCPC(frame,points);
   postMessage({time,samples:samples.buffer},[samples.buffer]);
   return;
  }
  const dem=new Uint16Array(terrain),R=ObservationField.regional();
  const field=dem.length===R.grid.width*R.grid.height?R:ObservationField;
  const values=field.sampleRain(frame,SwissRadar.valueAt,dem);
  postMessage({values:values.buffer},[values.buffer]);
 }catch{postMessage({error:'Cumul de pluie illisible'});}
};
