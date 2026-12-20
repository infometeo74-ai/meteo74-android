'use strict';
importScripts('vendor/hdf5.js','vendor/proj4.js','terrain-grid.js','swiss-radar.js','radar-colors.js','service.js','france-radar.js','europe-radar.js','observations-field.js','radar-phase.js','radar-motion.js','radar-render.js');
const handle=RadarRender.engine((message,transfer=[])=>self.postMessage(message,transfer));
self.onmessage=event=>handle(event.data);
self.postMessage({type:'ready'});
