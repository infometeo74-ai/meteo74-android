'use strict';
importScripts('radar-motion.js','radar-nowcast.js','radar-clouds.js');
const handle=RadarClouds.engine((message,transfer=[])=>self.postMessage(message,transfer));
self.onmessage=event=>handle(event.data);
