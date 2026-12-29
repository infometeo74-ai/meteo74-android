/* EUMETView WMS. The default layer derives a transparent field from
   MSG and MTG. Original photographs are separate, explicit options. */
(function(root){
'use strict';
const cadence=900,hd=['rgb_geocolour','ir105_hrfi','vis06_hrfi'];
const products=['clouds',...hd,'clm'];
const maskTime=t=>Math.round(t/cadence)*cadence;
const mtgBands=[...hd,'rgb_cloudtype','rgb_fog'];
const highRes=product=>product==='clouds'||mtgBands.includes(product);
const period=product=>highRes(product)?600:cadence;
const service='https://view.eumetsat.int/geoserver/';
const capabilities=mtg=>service+(mtg?'mtg_fd':'msg_fes')+'/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities';
const earth=40075016.68557849;
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
function catalog(xml,now=Date.now()/1000,mtg=false){
    const step=mtg?600:cadence;
    // A request past the advertised end can silently return the previous image.
    // Read each layer separately, including when the namespace is omitted.
    const last={};
    for(const block of xml.split(/<Layer\b/)){
        const name=mtg?block.match(/<Name>\s*(?:mtg_fd:)?(rgb_geocolour|vis06_hrfi|ir105_hrfi|rgb_cloudtype|rgb_fog)\s*<\/Name>/)?.[1]:
            block.match(/<Name>\s*(?:msg_fes:)?(clm|ir108)\s*<\/Name>/)?.[1];
        if(!name)continue;
        const dim=block.match(/<Dimension\b([^>]*\bname=["']time["'][^>]*)>([^<]*)<\/Dimension>/i);
        if(!dim)continue;
        const ranges=dim[2].trim().split('/');
        const value=dim[1].match(/\bdefault=["']([^"']+)["']/i)?.[1];
        const stamp=Date.parse(value)/1000,end=Date.parse(ranges[1])/1000;
        if(ranges[2]!==('PT'+step/60+'M')||!Number.isFinite(end)||!Number.isFinite(stamp))continue;
        const t=Math.min(stamp,end);
        if(t%step===0&&t<=now+60)last[name]=t;
    }
    if(mtg?!Object.keys(last).length:!last.clm)throw Error('Catalogue Meteosat indisponible');
    return last;
}
function timeline(first,last,latest,step=cadence){
    if(![first,last,latest].every(Number.isFinite)||first>last||first>latest)return [];
    const start=Math.min(latest,Math.floor(first/step)*step);
    const end=Math.min(latest,Math.ceil(last/step)*step);
    const times=[];
    for(let time=start;time<=end&&times.length<15;time+=step)times.push(time);
    return times;
}
// Request the same projected rectangle as Leaflet, including the pan margin.
// Cap network and GPU work independently of the phone's pixel density.
function area(v,product){
    const meters=earth/(256*2**v.z);
    const west=v.left*meters-earth/2,north=earth/2-v.top*meters;
    const east=west+v.cssW*meters,south=north-v.cssH*meters;
    const x=earth*77/360,y=earth/(2*Math.PI)*Math.asinh(Math.tan(77*Math.PI/180));
    let box=[Math.max(-x,west),Math.max(-y,south),Math.min(x,east),Math.min(y,north)];
    // One fixed Mercator image covers the whole department, even when
    // panning from Geneva to Chamonix or zooming into individual valleys.
    const alps=[450000,5500000,994000,6044000];
    const local=highRes(product)&&west>=alps[0]-.001&&south>=alps[1]-.001&&east<=alps[2]+.001&&north<=alps[3]+.001;
    if(local)box=alps;
    const dx=box[2]-box[0],dy=box[3]-box[1];
    if(dx<=0||dy<=0)return null;
    const longest=Math.max(dx,dy);
    const resolution=local?longest/(product==='vis06_hrfi'?768:640):
        highRes(product)?clamp(product==='vis06_hrfi'?700:950,longest/720,longest/144):
        clamp(1250,longest/480,longest/144);
    const width=Math.max(2,Math.round(dx/resolution)),height=Math.max(2,Math.round(dy/resolution));
    const bbox=box.map(m=>m.toFixed(2)).join(',');
    const latitude=Math.atan(Math.sinh(Math.PI*(box[3]+box[1])/earth));
    return {bbox,width,height,key:bbox+'/'+width+'/'+height,meters:dx/width*Math.cos(latitude),
        left:(box[0]+earth/2)/meters,top:(earth/2-box[3])/meters,cssW:dx/meters,cssH:dy/meters,z:v.z};
}
function url(a,layer,time){
    if(![...mtgBands,'clm','ir108'].includes(layer)||!Number.isInteger(time)||time%period(layer))throw Error('Image invalide');
    const params=new URLSearchParams({SERVICE:'WMS',VERSION:'1.3.0',REQUEST:'GetMap',LAYERS:(mtgBands.includes(layer)?'mtg_fd:':'msg_fes:')+layer,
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
function pair(frames,time,latest,step=cadence,paused=false){
    // This function pairs real observations only. Forecasts are kept separately.
    if(!frames.length||!Number.isFinite(time)||time>latest)return null;
    const t=Math.floor(time/step)*step;
    const a=frames.find(f=>f.time===t);
    if(time===t)return a?{a,b:null,f:0}:null;
    const b=frames.find(f=>f.time===t+step);
    if(paused){
        const near=time-t<=step/2?a:b;
        return near?{a:near,b:null,f:0}:null;
    }
    return a&&b?{a,b,f:(time-t)/step}:null;
}
function canvas(w,h){
    if(typeof OffscreenCanvas==='function')return new OffscreenCanvas(w,h);
    const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
async function pixels(blob,a,direct=false){
    let image,link;
    try{
        if(typeof createImageBitmap==='function')image=await createImageBitmap(blob);
        else {image=new Image();link=URL.createObjectURL(blob);image.src=link;await image.decode();}
        if(image.width!==a.width||image.height!==a.height)throw Error('Dimensions Meteosat inattendues');
        if(direct){const result=image;image=null;return result;}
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
async function request(href,signal,a,stamp){
    const ctl=new AbortController(),abort=()=>ctl.abort();
    if(signal.aborted)throw Error('Annulé');
    signal.addEventListener('abort',abort,{once:true});
    const timer=setTimeout(abort,8500);
    try{
        const res=await fetch(href,{signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:a?'default':'no-store'});
        if(!res.ok)throw Object.assign(Error('Meteosat '+res.status),{status:res.status});
        if(!a)return await res.text();
        if(!/^image\/(png|jpeg)\b/i.test(res.headers.get('content-type')||''))throw Error('Image satellite absente');
        if(stamp){
            const nearest=res.headers.get('warning')?.match(/time=([^ ]+)/i)?.[1];
            if(nearest&&Date.parse(nearest)!==stamp*1000)throw Error('Heure satellite différente');
            // A WMS can silently select a previous file. A file predating
            // the start of the requested scan cannot contain that scan.
            if(Date.parse(res.headers.get('last-modified'))<stamp*1000)throw Error('Scène antérieure');
            return await res.blob();
        }
        return await pixels(await res.blob(),a);
    }finally{clearTimeout(timer);signal.removeEventListener('abort',abort);}
}
// Share the radar's catalogue, time validation and lossless mask decoder.
// Current conditions must never use the projected radar animation.
async function lastMask(signal){
    return catalog(await request(capabilities(false),signal),Date.now()/1000,false).clm;
}
// Keep only the two alternating MSG slots and the latest FCI image.
// The files cover the same fixed region on every device. No coordinates,
// model values or inferred conditions are persisted here.
const skyStore='meteo74-current-scenes-1';
const skySlot=(layer,time)=>layer==='clm'?'msg'+(time/cadence%2):'fci';
const skyKey=slot=>'https://appassets.androidplatform.net/satellite/current/'+slot;
async function saveScene(blob,layer,time){
    if(!root.caches)return;
    const disk=await root.caches.open(skyStore),key=skyKey(skySlot(layer,time));
    const old=await disk.match(key);
    if(old&&Number(old.headers.get('x-scan'))>=time)return;
    await disk.put(key,new Response(blob,{headers:{'x-layer':layer,'x-scan':String(time)}}));
}
async function restoreSky(a,now){
    if(!root.caches)return [];
    const disk=await root.caches.open(skyStore);
    const saved=await Promise.all(['msg0','msg1','fci'].map(async slot=>{
        const res=await disk.match(skyKey(slot));
        if(!res)return;
        const layer=res.headers.get('x-layer'),time=Number(res.headers.get('x-scan'));
        if(!['clm','rgb_cloudtype','rgb_fog'].includes(layer)||!Number.isInteger(time)||
           time%period(layer)||skySlot(layer,time)!==slot||time>now||
           now-time>=(layer==='clm'?50:40)*60)return;
        return {layer,time,rgba:await pixels(await res.blob(),a)};
    }));
    return saved.filter(Boolean).sort((a,b)=>b.time-a.time);
}
async function observed(a,layer,time,signal){
    const blob=await request(url(a,layer,time),signal,a,time);
    const data=await pixels(blob,a);
    if(!signal.aborted)saveScene(blob,layer,time).catch(()=>{});
    return data;
}
function readMask(area,time,signal){
    return observed(area,'clm',time,signal);
}
// MTG-I and MSG are different spacecraft, with different scan times.
// In particular, never infer an FCI timestamp from the MSG cloud mask.
async function lastScene(area,signal){
    const times=catalog(await request(capabilities(true),signal),Date.now()/1000,true);
    for(const layer of ['rgb_fog','rgb_cloudtype']){
        const time=times[layer];
        if(!time)continue;
        const light=root.RadarCloudField.daylight({...area,width:1,height:1},time);
        if((light.weight[0]<64)===(layer==='rgb_fog'))return {time,layer};
    }
}
function readScene(area,scene,signal){
    return observed(area,scene.layer,scene.time,signal);
}
function engine(emit){
    let job;
    const cache=new Map(),catalogs=new Map(),compressed=new Map();
    const masks=new Map();
    const cacheKey=(a,p,t)=>p==='clouds'?'field-v1/'+a.key+'/'+t:url(a,p,t);
    // Retain only the last three fields (or JPEGs in photo mode).
    // Store it atomically, never mix bands or apply an old footprint to a
    // different map. Disabled or over-quota storage must not stop playback.
    const saveKey='https://appassets.androidplatform.net/satellite/recent';
    let saved='';
    function recent(a,product,last){
        const times=[],end=Math.ceil(last/600)*600;
        for(let t=end;t>=last-4800;t-=600)
            if(compressed.has(cacheKey(a,product,t)))times.push(t);
        return times;
    }
    function remember(href,blob){
        compressed.delete(href);compressed.set(href,blob);
        while(compressed.size>40)compressed.delete(compressed.keys().next().value);
    }
    async function restore(a,product,last,signal){
        try{
            if(!root.caches||recent(a,product,last).length>=3)return;
            const entry=await (await root.caches.open('meteo74-mtg-v1')).match(saveKey);
            if(!entry)return;
            const data=await entry.formData();
            if(signal.aborted||data.get('area')!==a.key||data.get('band')!==product)return;
            for(const [stamp,blob] of data){
                const time=Number(stamp);
                if(!Number.isInteger(time)||time%600||time<last-4800||time>Math.ceil(last/600)*600||
                    !(blob instanceof Blob)||blob.size>3000000)continue;
                if(product==='clouds'&&blob.size!==a.width*a.height)continue;
                const href=cacheKey(a,product,time);
                if(!compressed.has(href))remember(href,blob);
            }
        }catch{}
    }
    async function save(a,product,last,signal){
        try{
            if(!root.caches)return;
            const times=recent(a,product,last).slice(0,3);
            const key=[a.key,product,...times].join(':');
            if(times.length<2||times[0]<last-3600||key===saved)return;
            const data=new FormData();
            data.append('area',a.key);data.append('band',product);
            for(const time of times)data.append(String(time),compressed.get(cacheKey(a,product,time)),product==='clouds'?'field.bin':'scan.jpg');
            const disk=await root.caches.open('meteo74-mtg-v1');
            if(signal.aborted)return;
            await disk.put(saveKey,new Response(data));
            saved=key;
        }catch{}
    }
    async function layers(mtg,force,signal){
        const hit=catalogs.get(mtg),age=Date.now()-hit?.checked;
        if(hit&&!force&&age>=0&&age<90000)return hit.last;
        const last=catalog(await request(capabilities(mtg),signal),Date.now()/1000,mtg);
        if(!signal.aborted)catalogs.set(mtg,{last,checked:Date.now()});
        return last;
    }
    // At 10-minute FCI resolution the closest 15-minute mask is always
    // within five minutes. Never ask the server to select a future scan.
    async function cloudLayers(force,signal){
        const [mtg,msg]=await Promise.all([layers(true,force,signal),layers(false,force,signal)]);
        const ceiling=Math.min(Math.max(mtg.rgb_cloudtype||0,mtg.rgb_fog||0,mtg.ir105_hrfi||0),msg.clm+300);
        return {...mtg,clm:msg.clm,clouds:Math.floor(ceiling/600)*600};
    }
    function cloudMask(a,time,signal){
        const href=url(a,'clm',time),hit=masks.get(href);
        if(hit&&!hit.signal.aborted)return hit.task;
        const task=request(href,signal,a,time).then(blob=>pixels(blob,a));
        const entry={task,signal};
        masks.set(href,entry);
        task.catch(()=>{if(masks.get(href)===entry)masks.delete(href);});
        while(masks.size>11)masks.delete(masks.keys().next().value);
        return task;
    }
    async function fieldScene(a,time,signal,last){
        const F=root.RadarCloudField,key=cacheKey(a,'clouds',time),hit=compressed.get(key);
        let field;
        if(hit)field=new Uint8Array(await hit.arrayBuffer());
        else{
            const stamp=maskTime(time);
            if(!(stamp<=last.clm))throw Error('Masque indisponible');
            const light=F.daylight(a,time);
            const read=name=>request(url(a,name,time),signal,a,time).then(blob=>pixels(blob,a));
            let mono=false;
            const diurnal=light.day&&last.rgb_cloudtype>=time;
            async function thermal(){
                if(light.night&&last.rgb_fog>=time){
                    try{return await read('rgb_fog');}
                    catch(e){if(signal.aborted||e.status===429||!(last.ir105_hrfi>=time))throw e;}
                }
                if(!(last.ir105_hrfi>=time))throw Error('Infrarouge indisponible');
                mono=true;
                return read('ir105_hrfi');
            }
            // Do not turn a missing daytime measurement into a photograph.
            // If available, use the same scan's IR fallback behind the mask.
            const dark=light.night||!diurnal?thermal():null;
            const visible=diurnal?read('rgb_cloudtype').catch(e=>{
                if(signal.aborted||e.status===429)throw e;
                return null;
            }):null;
            const [mask,day,infrared]=await Promise.all([cloudMask(a,stamp,signal),visible,dark]);
            const night=day||infrared?infrared:await thermal();
            if(signal.aborted)return;
            field=F.density(mask,day,night,mono,light,a,blur);
            remember(key,new Blob([field]));
        }
        if(!signal.aborted)return {rgba:F.paint(field),signal:field};
    }
    async function directScene(a,product,time,signal,last){
        // Keep compressed files, never a second full decoded animation.
        const href=url(a,product,time),hit=compressed.get(href);
        const blob=hit||await request(href,signal,a,time);
        if(signal.aborted)return;
        const image=await pixels(blob,a,true);
        if(signal.aborted){image.close?.();return;}
        if(product==='vis06_hrfi'){
            // A night-time visible scan is a black rectangle. Use the IR
            // observation at the same instant, and report the change of band.
            const ctx=canvas(16,16).getContext('2d',{willReadFrequently:true});
            ctx.drawImage(image,0,0,16,16);
            const rgb=ctx.getImageData(0,0,16,16).data;
            if(!rgb.some((n,i)=>i%4===0&&n>8)){
                image.close?.();
                if(last.ir105_hrfi>=time)return directScene(a,'ir105_hrfi',time,signal,last);
                throw Object.assign(Error('Canal visible sans éclairage'),{status:404});
            }
        }
        remember(href,blob);
        return {image,product};
    }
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
    // Work entirely from cached observations. This job never fetches a
    // "future" satellite tile and never competes with radar downloads.
    async function project(m,signal){
        const {id,area:a,samples,interval}=m;
        try{
            const last=samples.at(-1),step=last.time-samples.at(-2).time;
            if(!root.SatelliteNowcast||!(step>0)||!(interval>0)||samples.length>3||
                samples.some((f,i)=>f.product!==last.product||last.time-f.time!==step*(samples.length-i-1)))throw Error();
            const images=await Promise.all(samples.map(async f=>{
                if(f.product==='clm')return cache.get(a.key+'/'+f.time)?.rgba;
                const file=compressed.get(cacheKey(a,f.product,f.time));
                if(file&&f.product==='clouds')return root.RadarCloudField.encode(new Uint8Array(await file.arrayBuffer()));
                if(file)return pixels(file,a);
            }));
            if(signal.aborted)return;
            if(images.some(img=>!img))throw Error();
            const field=root.SatelliteNowcast.estimate(images,a,step);
            if(!field)throw Error();
            const end=Math.min(m.end,last.time+root.SatelliteNowcast.horizon);
            for(let time=last.time+interval;time<=end;time+=interval){
                if(signal.aborted)return;
                const rgba=root.SatelliteNowcast.project(images.at(-1),field,(time-last.time)/step);
                const F=root.RadarCloudField;
                const image=bitmap(last.product==='clouds'?F.paint(F.decode(rgba)):rgba,a);
                emit({type:'forecast',id,frame:{time,image}},[image]);
                // Yield to panning, cancellation and observed satellite requests.
                await new Promise(resolve=>setTimeout(resolve,0));
            }
            if(!signal.aborted)emit({type:'forecastEnd',id});
        }catch{
            if(!signal.aborted)emit({type:'forecastError',id});
        }
    }
    return async function handle(m){
        if(m.type==='project'&&job)return project(m,job.signal);
        job?.abort();
        if(m.type!=='load')return;
        job=new AbortController();
        const {signal}=job,{area:a,id}=m,frames=[];
        let delivered=false;
        try{
            const product=m.product||'clm',mtg=highRes(product),step=period(product);
            if(!products.includes(product))throw Error('Produit satellite inconnu');
            let listing,offline=false;
            const recovery=mtg?restore(a,product,m.last,signal):null;
            try{
                listing=product==='clouds'?await cloudLayers(m.force,signal):await layers(mtg,m.force,signal);
            }catch(e){
                if(!mtg)throw e;
                offline=true;
            }
            if(mtg)await Promise.race([recovery,new Promise(resolve=>setTimeout(resolve,300))]);
            if(signal.aborted)return;
            const backup=mtg?recent(a,product,m.last):[];
            if(mtg&&!listing?.[product])offline=true;
            const last=offline?{[product]:backup[0]}:listing,latest=last[product];
            const times=timeline(m.first,m.last,latest,step);
            if(!times.length)throw Error('Image trop ancienne');
            // Prioritize the two images at the cursor. A slow tile elsewhere
            // in the loop should not delay a pause or the start of playback.
            const start=clamp(Math.floor(((m.target||times[0])-times[0])/step),0,times.length-1);
            // Refresh only newly published images. The main thread already
            // owns the decoded bitmaps for the overlapping time span.
            const keep=mtg&&!m.stream&&Array.isArray(m.retained)?new Set(m.retained):null;
            const order=times.map((_,i)=>(i+start)%times.length).filter(i=>!keep?.has(times[i]));
            // When the catalogue is unavailable, limit playback to the
            // observations we actually have. Never guess a server timestamp.
            if(offline)order.splice(0,order.length,...order.filter(i=>backup.includes(times[i])));
            const reduced=[],retry=[];
            let next=0,done=times.length-order.length,count=done;
            function track(i){
                if(!reduced[i]||!reduced[i+1])return;
                try{
                    return root.RadarMotion.estimate(reduced[i],reduced[i+1],140000*step/3600/a.meters);
                }catch{return null;} // Fall back to the same continuous fade as the radar.
            }
            async function load(i,again=false){
                let picture;
                try{
                    if(product==='clouds')picture=await fieldScene(a,times[i],signal,last);
                    else picture=mtg?await directScene(a,product,times[i],signal,last):await scene(a,times[i],last,signal);
                }
                catch(e){
                    if(!again&&(!e.status||e.status>=500||e.status===408))retry.push(i);
                }
                if(signal.aborted||!picture){picture?.image?.close?.();return;}
                const f={time:times[i],product:picture.product||product,infrared:picture.infrared,image:picture.image||bitmap(picture.rgba,a)};
                frames[i]=f;count++;
                if(picture.signal&&m.motion&&root.RadarMotion){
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
                    emit({type:'scene',id,frame:f,previous,latest},transfer);
                }
            }
            async function run(){
                while(next<order.length&&!signal.aborted){
                    await load(order[next++]);
                    if(signal.aborted)return;
                    emit({type:'progress',id,done:++done,total:times.length});
                    if(!count&&done>=3){
                        while(next<order.length&&!backup.includes(times[order[next]]))next++;
                    }
                }
            }
            await Promise.all([run(),run(),run()]);
            if(signal.aborted)return;
            // Retry isolated transient failures only. Do not retry a service
            // outage, a rate limit or a user cancellation.
            if(count&&retry.length<=2)await Promise.all(retry.map(i=>load(i,true)));
            if(signal.aborted)return;
            if(!count)throw Error('Images manquantes');
            if(mtg&&!offline)save(a,product,m.last,signal);
            const result={id,latest,partial:offline||count<times.length};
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
root.RadarClouds={catalog,timeline,area,url,compose,pair,engine,cadence,products,period,maskTime,lastMask,readMask,lastScene,readScene,restoreSky};
if(typeof module==='object'&&module.exports)module.exports=root.RadarClouds;
})(globalThis);
