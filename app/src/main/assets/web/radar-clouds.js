/* Meteosat MSG, full disk, EUMETView WMS. Cloud mask determines coverage.
   The optional 10.8 µm channel adds texture only inside detected clouds. */
(function(root){
'use strict';
const cadence=900,hold=1800;
const service='https://view.eumetsat.int/geoserver/';
const capabilities=service+'msg_fes/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities';
const earth=40075016.68557849;
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
function catalog(xml,now=Date.now()/1000){
    // A request past the advertised end can silently return the previous image.
    // Read each layer separately, including when the namespace is omitted.
    const last={};
    for(const block of xml.split(/<Layer\b/)){
        const name=block.match(/<Name>\s*(?:msg_fes:)?(clm|ir108)\s*<\/Name>/)?.[1];
        if(!name)continue;
        const dim=block.match(/<Dimension\b([^>]*\bname=["']time["'][^>]*)>([^<]*)<\/Dimension>/i);
        if(!dim)continue;
        const ranges=dim[2].trim().split('/');
        const value=dim[1].match(/\bdefault=["']([^"']+)["']/i)?.[1];
        const stamp=Date.parse(value)/1000,end=Date.parse(ranges[1])/1000;
        if(ranges[2]!=='PT15M'||!Number.isFinite(end)||!Number.isFinite(stamp))continue;
        const t=Math.min(stamp,end);
        if(t%cadence===0&&t<=now+60)last[name]=t;
    }
    if(!last.clm)throw Error('Catalogue Meteosat indisponible');
    return last;
}
function timeline(first,last,latest){
    if(![first,last,latest].every(Number.isFinite)||first>last||first-latest>hold)return [];
    const start=Math.min(latest,Math.floor(first/cadence)*cadence);
    const end=Math.min(latest,Math.ceil(last/cadence)*cadence);
    const times=[];
    for(let time=start;time<=end&&times.length<15;time+=cadence)times.push(time);
    return times;
}
// Request the same projected rectangle as Leaflet, including the pan margin.
// Cap network and GPU work independently of the phone's pixel density.
function area(v){
    const meters=earth/(256*2**v.z);
    const west=v.left*meters-earth/2,north=earth/2-v.top*meters;
    const east=west+v.cssW*meters,south=north-v.cssH*meters;
    const x=earth*77/360,y=earth/(2*Math.PI)*Math.asinh(Math.tan(77*Math.PI/180));
    const box=[Math.max(-x,west),Math.max(-y,south),Math.min(x,east),Math.min(y,north)];
    const dx=box[2]-box[0],dy=box[3]-box[1];
    if(dx<=0||dy<=0)return null;
    const resolution=clamp(1250,Math.max(dx,dy)/480,Math.max(dx,dy)/144);
    const width=Math.max(2,Math.round(dx/resolution)),height=Math.max(2,Math.round(dy/resolution));
    const bbox=box.map(m=>m.toFixed(2)).join(',');
    const latitude=Math.atan(Math.sinh(Math.PI*(box[3]+box[1])/earth));
    return {bbox,width,height,key:bbox+'/'+width+'/'+height,meters:dx/width*Math.cos(latitude),
        left:(box[0]+earth/2)/meters,top:(earth/2-box[3])/meters,cssW:dx/meters,cssH:dy/meters,z:v.z};
}
function url(a,layer,time){
    if(!['clm','ir108'].includes(layer)||!Number.isInteger(time)||time%cadence)throw Error('Image invalide');
    const params=new URLSearchParams({SERVICE:'WMS',VERSION:'1.3.0',REQUEST:'GetMap',LAYERS:'msg_fes:'+layer,
        STYLES:'',CRS:'EPSG:3857',BBOX:a.bbox,WIDTH:a.width,HEIGHT:a.height,
        FORMAT:layer==='clm'?'image/png8':'image/jpeg',TRANSPARENT:'TRUE',
        TIME:new Date(time*1000).toISOString().replace('.000Z','Z')});
    return service+'wms?'+params;
}
function blur(values,w,h,r){
    // Separable running sums, clamped at the edge of the requested footprint.
    const tmp=new Uint8Array(w*h),length=2*r+1;
    for(let y=0;y<h;y++){
        const row=y*w;
        let s=0;
        for(let i=-r;i<=r;i++)s+=values[row+clamp(i,0,w-1)];
        for(let i=0;i<w;i++){
            tmp[row+i]=Math.round(s/length);
            s+=values[row+Math.min(i+r+1,w-1)]-values[row+Math.max(i-r,0)];
        }
    }
    for(let x=0;x<w;x++){
        let s=0;
        for(let i=-r;i<=r;i++)s+=tmp[x+clamp(i,0,h-1)*w];
        for(let i=0;i<h;i++){
            values[x+i*w]=Math.round(s/length);
            s+=tmp[x+Math.min(i+r+1,h-1)*w]-tmp[x+Math.max(i-r,0)*w];
        }
    }
}
function compose(mask,ir,a){
    const {width:w,height:h}=a,n=w*h;
    if(mask.length!==4*n||ir&&ir.length!==4*n)throw Error('Taille de scène invalide');
    const alpha=new Uint8Array(n),tone=new Uint8Array(n);
    let valid=0;
    for(let i=0;i<n;i++){
        const k=i*4;
        if(mask[k+3])valid++;
        // CLM palette: white = cloud, green/blue = clear land/water, transparent = no data.
        alpha[i]=Math.round(mask[k]*mask[k+3]/255);
        tone[i]=ir&&ir[k+3]?clamp(Math.round((ir[k]-74)*2.12),0,255):108;
    }
    if(!valid)throw Error('Scène satellite vide');
    const radius=clamp(Math.round(1000/a.meters),1,10);
    blur(alpha,w,h,radius);blur(alpha,w,h,radius);
    if(ir)blur(tone,w,h,Math.max(1,Math.floor(radius*.6)));
    const rgba=new Uint8ClampedArray(n*4),signal=new Uint16Array(n);
    for(let i=0;i<n;i++){
        const k=i*4;
        if(!mask[k+3]){signal[i]=65535;continue;}
        const strength=tone[i]/255,cover=alpha[i]/255;
        if(!cover)continue;
        rgba[k]=163+92*strength;rgba[k+1]=182+73*strength;rgba[k+2]=204+51*strength;
        rgba[k+3]=cover*(180+75*strength);
        signal[i]=Math.round(cover*(22+450*strength*strength));
    }
    return {rgba,signal,infrared:!!ir};
}
function pair(frames,time,latest){
    // Never bridge a missing satellite scan or invent a position after the last one.
    if(!frames.length||!Number.isFinite(time))return null;
    const start=Math.floor(time/cadence)*cadence;
    const t=Math.min(start,latest),a=frames.find(f=>f.time===t);
    if(!a)return null;
    if(time===t)return {a,b:null,f:0,held:false};
    if(t===latest)return time-t<=hold?{a,b:null,f:0,held:true}:null;
    const b=frames.find(f=>f.time===t+cadence);
    return b?{a,b,f:(time-t)/cadence,held:false}:null;
}
function canvas(w,h){
    if(typeof OffscreenCanvas==='function')return new OffscreenCanvas(w,h);
    const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
async function pixels(blob,a){
    let image,link;
    try{
        if(typeof createImageBitmap==='function')image=await createImageBitmap(blob);
        else {image=new Image();link=URL.createObjectURL(blob);image.src=link;await image.decode();}
        if(image.width!==a.width||image.height!==a.height)throw Error('Dimensions Meteosat inattendues');
        const ctx=canvas(a.width,a.height).getContext('2d',{willReadFrequently:true});
        ctx.drawImage(image,0,0);
        return ctx.getImageData(0,0,a.width,a.height).data;
    }finally{image?.close?.();if(link)URL.revokeObjectURL(link);}
}
function bitmap(data,a){
    const c=canvas(a.width,a.height),ctx=c.getContext('2d');
    ctx.putImageData(new ImageData(data,a.width,a.height),0,0);
    return c.transferToImageBitmap?c.transferToImageBitmap():c;
}
async function request(href,signal,a){
    const ctl=new AbortController(),abort=()=>ctl.abort();
    if(signal.aborted)throw Error('Annulé');
    signal.addEventListener('abort',abort,{once:true});
    const timer=setTimeout(abort,12000);
    try{
        const res=await fetch(href,{signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:a?'default':'no-store'});
        if(!res.ok)throw Object.assign(Error('Meteosat '+res.status),{status:res.status});
        if(!a)return await res.text();
        if(!/^image\/(png|jpeg)\b/i.test(res.headers.get('content-type')||''))throw Error('Image satellite absente');
        return await pixels(await res.blob(),a);
    }finally{clearTimeout(timer);signal.removeEventListener('abort',abort);}
}
function engine(emit){
    let job,listing=null,checked=0;
    const cache=new Map();
    async function scene(a,time,last,signal){
        const key=a.key+'/'+time;
        const hit=cache.get(key);
        if(hit&&(hit.infrared||time>last.ir108||Date.now()-hit.at<180000))return hit;
        const [mask,ir]=await Promise.all([
            request(url(a,'clm',time),signal,a).catch(e=>e),
            time<=last.ir108?request(url(a,'ir108',time),signal,a).catch(()=>null):null
        ]);
        if(signal.aborted)return;
        if(mask instanceof Error){if(hit)return hit;throw mask;}
        const image=compose(mask,ir,a);
        image.at=Date.now();
        cache.set(key,image);
        while(cache.size>18)cache.delete(cache.keys().next().value);
        return image;
    }
    return async function handle(m){
        job?.abort();
        if(m.type!=='load')return;
        job=new AbortController();
        const {signal}=job,{area:a,id}=m,frames=[];
        let delivered=false;
        try{
            if(!listing||m.force||Date.now()-checked>=120000||Date.now()<checked){
                const current=catalog(await request(capabilities,signal));
                if(signal.aborted)return;
                listing=current;checked=Date.now();
            }
            const last=listing,times=timeline(m.first,m.last,last.clm);
            if(!times.length)throw Error('Image trop ancienne');
            // Prioritize the two images at the cursor. A slow tile elsewhere
            // in the loop should not delay a pause or the start of playback.
            const start=clamp(Math.floor(((m.target||times[0])-times[0])/cadence),0,times.length-1);
            const order=times.map((_,i)=>(i+start)%times.length);
            const reduced=[],retry=[];
            let next=0,done=0,count=0;
            function track(i){
                if(!reduced[i]||!reduced[i+1])return;
                try{
                    return root.RadarMotion.estimate(reduced[i],reduced[i+1],140000*cadence/3600/a.meters);
                }catch{return null;} // Fall back to the same continuous fade as the radar.
            }
            async function load(i,again=false){
                let picture;
                try{picture=await scene(a,times[i],last,signal);}
                catch(e){
                    if(!again&&(!e.status||e.status>=500||e.status===408))retry.push(i);
                }
                if(signal.aborted||!picture)return;
                const f={time:times[i],infrared:picture.infrared,image:bitmap(picture.rgba,a)};
                frames[i]=f;count++;
                if(m.motion&&root.RadarMotion){
                    try{reduced[i]=root.RadarMotion.reduce(picture.signal,a.width,a.height);}catch{}
                    // Either neighbour may already be available. Each pair is
                    // computed and transferred exactly once, in chronological order.
                    if(frames[i-1])frames[i-1].move=track(i-1);
                    if(frames[i+1])f.move=track(i);
                }
                if(m.stream){
                    const previous=frames[i-1]?.move,transfer=[f.image];
                    if(f.move)transfer.push(f.move.data.buffer);
                    if(previous)transfer.push(previous.data.buffer);
                    emit({type:'scene',id,frame:f,previous,latest:last.clm},transfer);
                }
            }
            async function run(){
                while(next<order.length&&!signal.aborted){
                    await load(order[next++]);
                    if(signal.aborted)return;
                    emit({type:'progress',id,done:++done,total:times.length});
                    if(!count&&done>=3)next=order.length;
                }
            }
            await Promise.all([run(),run(),run()]);
            if(signal.aborted)return;
            // Retry isolated transient failures only. Do not retry a service
            // outage, a rate limit or a user cancellation.
            if(count&&retry.length<=2)await Promise.all(retry.map(i=>load(i,true)));
            if(signal.aborted)return;
            if(!count)throw Error('Images manquantes');
            const result={id,latest:last.clm,partial:count<times.length};
            if(m.stream)emit({type:'complete',...result});
            else{
                const sorted=frames.filter(Boolean);
                emit({type:'batch',...result,frames:sorted},
                    sorted.flatMap(f=>f.move?[f.image,f.move.data.buffer]:[f.image]));
                delivered=true;
            }
        }catch{
            if(!signal.aborted)emit({type:'error',id});
        }finally{
            // The caller owns streamed frames and completed batches. Release
            // any untransferred bitmaps from a cancelled background refresh.
            if(!m.stream&&!delivered)frames.forEach(f=>f.image.close?.());
        }
    };
}
root.RadarClouds={catalog,timeline,area,url,compose,pair,engine,cadence,hold};
if(typeof module==='object'&&module.exports)module.exports=root.RadarClouds;
})(globalThis);
