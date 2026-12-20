/* Frames share a geographic extent. Only Leaflet positions their parent on the map. */
(function (root) {
    'use strict';
    const observationDuration = 820; // Screen milliseconds per five weather minutes at 1×.

    function interval(gap, cadence, wraps) {
        const connected = !wraps && gap > 0 && gap === cadence;
        const duration = connected ? observationDuration * gap / 300 : wraps ? 640 : observationDuration;
        return {connected, duration};
    }

    function bufferSufficient(ahead, outstanding, count, period, speed, continuous=false) {
        if (!outstanding) return ahead > 0;
        // For continuous playback cover several parallel loads before starting.
        // The first observation stays visible while the next scans are prepared.
        if(continuous)return ahead>=Math.min(count,Math.max(6,1+Math.ceil(4400*speed/period)));
        const target = Math.min(count, 5, Math.max(2, 1 + Math.ceil(900 * speed / period)));
        return ahead >= target;
    }

    // Linear time keeps the speed continuous at the boundary between scans.
    function fadeFraction(progress,blend=false) {
        return Math.max(0,Math.min(1,blend?progress:(progress-.8)/.2));
    }

    function createPainter(container) {
        const layers = Array.from({length: 2}, () => {
            const node = document.createElement('canvas');
            node.className = 'radar-keyframe';
            container.appendChild(node);
            return {node, ctx: node.getContext('2d'), frame: null, opacity: -1};
        });

        let gpu;
        function motionAvailable(){
            if(gpu===undefined){
                try{gpu=root.RadarFlow?.create(container)||null;}catch{gpu=null;}
            }
            return !!gpu;
        }

        function upload(layer, frame) {
            if (layer.frame === frame) return;
            const {image} = frame, {node, ctx} = layer;
            if (node.width !== image.width || node.height !== image.height) {
                node.width = image.width;
                node.height = image.height;
            }
            ctx.globalCompositeOperation = 'copy';
            ctx.drawImage(image, 0, 0);
            layer.frame = frame;
        }

        function opacity(layer, value) {
            if (layer.opacity === value) return;
            layer.node.style.opacity = value;
            layer.node.style.visibility = value > 0 ? 'visible' : 'hidden';
            layer.opacity = value;
        }

        function show(frame, next, fraction, flow, upcoming) {
            if(flow&&next&&!!frame.weather===!!next.weather&&motionAvailable()){
                try{
                    gpu.draw(frame,next,fraction,flow,upcoming);
                    for(const layer of layers)opacity(layer,0);
                    return;
                }catch{gpu.hide();gpu=null;}
            }
            gpu?.hide();
            const current = layers.find(layer => layer.frame === frame) || layers.find(layer => layer.frame !== next) || layers[0];
            const other = current === layers[0] ? layers[1] : layers[0];
            upload(current, frame);
            if (next) upload(other, next);
            opacity(current, next ? 1 - fraction : 1);
            opacity(other, next ? fraction : 0);
        }

        function clear() {
            gpu?.clear();
            for (const layer of layers) {
                opacity(layer, 0);
                layer.frame = null;
                layer.ctx.clearRect(0, 0, layer.node.width, layer.node.height);
            }
        }
        return {show, clear, motionAvailable};
    }
    const api = {interval, bufferSufficient, createPainter, fadeFraction, observationDuration};
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.RadarPlayback = api;
})(globalThis);
