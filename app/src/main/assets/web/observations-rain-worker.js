'use strict';
importScripts('vendor/hdf5.js','vendor/proj4.js','swiss-radar.js','radar-colors.js','observations-field.js');
onmessage=event=>{
 try{
  const {bytes,terrain}=event.data;
  const frame=SwissRadar.decode(bytes,hdf5,proj4,'CPC');
  const values=ObservationField.sampleRain(frame,SwissRadar.valueAt,new Uint16Array(terrain));
  const R=ObservationField.regional();
  const outer=R.sampleRain(frame,SwissRadar.valueAt,new Uint16Array(R.grid.width*R.grid.height).fill(32768));
  postMessage({values:values.buffer,outer:outer.buffer},[values.buffer,outer.buffer]);
 }catch{postMessage({error:'Cumul de pluie illisible'});}
};
