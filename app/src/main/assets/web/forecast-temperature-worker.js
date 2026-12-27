'use strict';
importScripts('forecast-temperature.js');
onmessage=({data:{bytes,sites}})=>{
    const plan=ForecastTemperature.prepare(bytes,sites);
    // Transfer the grid arrays without creating a second copy.
    const buffers=Object.values(plan).filter(ArrayBuffer.isView).map(view=>view.buffer);
    postMessage(plan,buffers);
};
