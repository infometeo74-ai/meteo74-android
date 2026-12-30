/* Estimate the regional field from forecast points on a fixed Mercator grid. */
(function(root) {
    'use strict';
    const home=[[45.48,5.48],[46.62,7.24]], bounds=[[45.1,5],[47,7.73]], width=300, height=300, count=6;
    const [[south,west],[north,east]]=bounds;
    const merc=lat=>Math.asinh(Math.tan(lat*Math.PI/180));
    const top=merc(north),bottom=merc(south);
    const latAt=y=>Math.atan(Math.sinh(top+(y+.5)*(bottom-top)/height))*180/Math.PI;
    const lonAt=x=>west+(x+.5)*(east-west)/width;
    const validHeight=z=>Number.isFinite(z)&&z>0&&z<5000;
    // Signed distance to the department (0.1 km). The easternmost few
    // columns also taper to zero before the edge of the offline terrain.
    function fade(distance,i){
        const edge=(width-1-i%width)*.70;
        const t=Math.max(0,Math.min(1,(60-distance)/10,edge/6));
        return t*t*(3-2*t);
    }
    function finish(rows) {
        let step;
        do {step=rows.next();} while(!step.done);
        return step.value;
    }
    // Keep input and painting responsive on WebViews without workers and
    // when reading the terrain sampler, which belongs to the main thread.
    async function inSlices(rows) {
        let start=performance.now();
        for(;;){
            const step=rows.next();
            if(step.done)return step.value;
            if(performance.now()-start<6)continue;
            if(root.scheduler?.yield)await root.scheduler.yield();
            else await new Promise(resolve=>setTimeout(resolve,0));
            start=performance.now();
        }
    }
    function* prepareRows(bytes,sites) {
        if(bytes.byteLength!==width*height*2&&bytes.byteLength!==width*height*4)throw Error('Relief thermique incomplet');
        const view=new DataView(bytes);
        const dem=new Uint16Array(width*height);
        const mask=bytes.byteLength===dem.length*4?new Float32Array(dem.length):null;
        for(let i=0;i<dem.length;i++){
            dem[i]=view.getUint16(i*2,true);
            if(mask)mask[i]=fade(view.getInt16(2*(dem.length+i),true)/10,i);
        }
        yield;
        const points=sites.map(({lat,lon})=>{
            const x=Math.min(width-1,Math.max(0,Math.floor((lon-west)*width/(east-west))));
            const y=Math.min(height-1,Math.max(0,Math.floor((merc(lat)-top)*height/(bottom-top))));
            return {lat,lon,z:dem[y*width+x]};
        });
        const indices=new Int16Array(dem.length*count).fill(-1);
        const distance=new Float32Array(indices.length).fill(Infinity), weights=new Float32Array(indices.length);
        // The distances along each axis are separable. Visit each site's
        // 50 km neighbourhood in the original order, including ties.
        const limit=50*50;
        const columns=points.map(({lon})=>{
            const dx2=new Float64Array(width);
            let first=width,last=-1;
            for(let x=0;x<width;x++){
                dx2[x]=((lon-lonAt(x))*77.25)**2;
                if(dx2[x]<=limit){first=Math.min(first,x);last=x;}
            }
            return {dx2,first,last};
        });
        for(let y=0;y<height;y++){
            const lat=latAt(y);
            for(let p=0;p<points.length;p++){
                const dy2=((points[p].lat-lat)*111.2)**2;
                if(dy2>limit)continue;
                const {dx2,first,last}=columns[p];
                for(let x=first;x<=last;x++){
                    const start=(y*width+x)*count,end=start+count,d=dy2+dx2[x];
                    if(d>=distance[end-1]||d>limit)continue;
                    let k=end-1;
                    while(k>start && distance[k-1]>d){distance[k]=distance[k-1];indices[k]=indices[k-1];k--;}
                    distance[k]=d;indices[k]=p;
                }
            }
            for(let k=y*width*count;k<(y+1)*width*count;k++)
                weights[k]=1/((1+distance[k])*(1+Math.sqrt(distance[k])/8));
            yield;
        }
        return {points,dem,indices,distance,weights,mask};
    }
    const prepare=(bytes,sites)=>finish(prepareRows(bytes,sites));
    async function prepareAsync(bytes,sites) {
        if(root.Worker){
            let worker,timeout;
            try{
                worker=new root.Worker('forecast-temperature-worker.js');
                return await new Promise((resolve,reject)=>{
                    timeout=setTimeout(reject,3000);
                    worker.onerror=e=>{e.preventDefault();reject();};
                    worker.onmessageerror=reject;
                    worker.onmessage=({data})=>data?.dem?.length===width*height?resolve(data):reject();
                    // Retain the small input buffer for the local fallback.
                    worker.postMessage({bytes,sites});
                });
            }catch{/* A blocked or failed worker must not hide the map. */}
            finally{clearTimeout(timeout);worker?.terminate();}
        }
        return inSlices(prepareRows(bytes,sites));
    }
    // Sample the bundled grid once. Panning or zooming into detailed tiles
    // must not change the colours of an already displayed forecast.
    function* terrainRows(plan,sample) {
        const dem=plan.dem.slice();
        function at(lat,lon,fallback){
            const z=sample(lat,lon,9)?.z;
            return validHeight(z)?Math.round(z):fallback;
        }
        for(let y=0;y<height;y++){
            const lat=latAt(y);
            for(let x=0;x<width;x++){
                const i=y*width+x;
                dem[i]=at(lat,lonAt(x),dem[i]);
            }
            yield;
        }
        const points=plan.points.map(p=>({...p,z:at(p.lat,p.lon,p.z)}));
        return {...plan,dem,points};
    }
    const withTerrain=(plan,sample)=>finish(terrainRows(plan,sample));
    const withTerrainAsync=(plan,sample)=>inSlices(terrainRows(plan,sample));
    function surface(plan,values,regional,elevations) {
        if(!plan||values.filter(Number.isFinite).length<3)return null;
        const {points,dem,indices,distance,weights}=plan;
        // A forecast already adjusted to a model elevation must retain that
        // reference for both the regression and the change to ground height.
        const heights=points.map((p,i)=>validHeight(elevations?.[i])?elevations[i]:p.z);
        // Fit the local temperature/height relationship, including inversions. At long range the colours describe an area.
        const slopes=points.map((p,j)=>{
            if(regional)return 0;
            let w=0,z=0,t=0,z2=0,zt=0;
            points.forEach((q,i)=>{
                if(!Number.isFinite(values[i]))return;
                const d2=((q.lon-p.lon)*77.25)**2+((q.lat-p.lat)*111.2)**2;
                if(d2>48*48)return;
                const weight=1/(1+d2/300), h=heights[i]-heights[j];
                w+=weight;z+=weight*h;t+=weight*values[i];z2+=weight*h*h;zt+=weight*h*values[i];
            });
            const variance=w?z2-z*z/w:0;
            return variance>0?Math.max(-.009,Math.min(.006,(zt-z*t/w)/(variance+60000))):0;
        });
        const field=new Float32Array(dem.length).fill(NaN), alpha=new Uint8Array(dem.length);
        for(let i=0;i<dem.length;i++){
            let sum=0,total=0,nearest=Infinity;
            for(let k=i*count;k<(i+1)*count;k++){
                const p=indices[k];
                if(p<0||!Number.isFinite(values[p]))continue;
                const adjust=Math.max(-10,Math.min(10,(dem[i]-heights[p])*slopes[p]));
                sum+=weights[k]*(values[p]+adjust);total+=weights[k];nearest=Math.min(nearest,distance[k]);
            }
            if(total){field[i]=sum/total;alpha[i]=220*(plan.mask?.[i]??1)*Math.min(1,(50-Math.sqrt(nearest))/15);}
        }
        return {field,alpha};
    }
    function image(surface) {
        const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
        const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(width,height), {field,alpha}=surface;
        // Use the same continuous temperature ramp as the observations map.
        const lut=Array.from({length:601},(_,n)=>root.ObservationField.rgb('temp',n/10-21));
        for(let i=0;i<field.length;i++){
            if(!Number.isFinite(field[i]))continue;
            const c=lut[Math.min(600,Math.max(0,Math.round((field[i]+21)*10)))], j=4*i;
            pixels.data[j]=c[0];pixels.data[j+1]=c[1];pixels.data[j+2]=c[2];pixels.data[j+3]=alpha[i];
        }
        ctx.putImageData(pixels,0,0);return canvas.toDataURL('image/png');
    }
    const api={home,fade,bounds,width,height,inSlices,prepare,prepareAsync,withTerrain,withTerrainAsync,surface,image};
    if(typeof module==='object'&&module.exports)module.exports=api;else root.ForecastTemperature=api;
})(globalThis);
