/* Independent satellite loading. Playback shares the precipitation clock,
   never a second timer, and never holds the radar waiting for a satellite. */
(function(root){
'use strict';
function create({$,storage,map,node,position,clock,current,visible,schedule}){
    const toggle=$('radar-clouds'),slider=$('radar-cloud-opacity'),status=$('radar-cloud-status');
    const note=$('radar-cloud-message'),detail=$('radar-cloud-detail'),source=$('radar-cloud-source');
    const select=$('radar-cloud-product'),link=$('radar-cloud-link'),windowInfo=$('radar-cloud-window');
    const names={clouds:'Nuages',rgb_geocolour:'GeoColour',ir105_hrfi:'Infrarouge HD',vis06_hrfi:'Visible HD',clm:'Masque nuageux'};
    // Earlier versions stored a photograph preference under cloud-product.
    // Always return to the cartographic overlay on the first new launch.
    const choice=storage.get('radar.cloud-style','clouds');
    const contrast=$('radar-cloud-contrast');
    contrast.checked=storage.get('radar.cloud-contrast',true)!==false;
    contrast.onchange=()=>{
        storage.set('radar.cloud-contrast',contrast.checked);
        $('map').classList.toggle('cloud-contrast',contrast.checked);
    };
    let product=RadarClouds.products.includes(choice)?choice:'clouds';
    let step=RadarClouds.period(product),forecast=null,retryAt=0;
    const painter=RadarPlayback.createPainter(node);
    const saved=Number(storage.get('radar.cloud-opacity',.78));
    let opacity=saved>=.2&&saved<=1?saved:.78,enabled=storage.get('radar.clouds',false)===true;
    let worker,local,loading=null,counter=0,scene=null,batch=null,lastCheck=0,active=false;
    let lastTime=null,lastPlaying=false,requestKey='',lastStatus='';
    const release=data=>{
        data?.frame?.image?.close?.();
        data?.frames?.forEach(f=>f.image?.close?.());
    };
    function updateOpacity(){
        const percent=Math.round(opacity*100);
        slider.value=String(percent);slider.setAttribute('aria-valuetext',percent+' %');
        $('radar-cloud-opacity-value').textContent=percent+' %';
        node.style.opacity=product==='clouds'?opacity:opacity*.75;
        $('map').style.setProperty('--cloud-opacity',String(opacity));
    }
    function announce(text,description){
        if(status.textContent!==text)status.textContent=text;
        if(lastStatus!==description){detail.textContent=description;lastStatus=description;}
    }
    function showLayer(on){
        if(active===on)return;
        active=on;node.hidden=!on;$('map').classList.toggle('has-clouds',on);
    }
    function configure(){
        select.value=product;
        $('map').classList.toggle('cloud-contrast',contrast.checked);
        $('radar-cloud-scale').hidden=product!=='clouds';
        link.href='https://view.eumetsat.int/productviewer/productDetails/'+(product==='clm'?'msg_fes':'mtg_fd')+'%3A'+(product==='clouds'?'rgb_cloudtype':product);
        link.textContent=product==='rgb_geocolour'?'EUMETSAT et NASA':'EUMETSAT';
        source.textContent='Meteosat';
        toggle.checked=enabled;status.hidden=!enabled;note.hidden=!enabled;
        $('view-radar').classList.toggle('with-clouds',enabled);
        updateOpacity();
    }
    function dropForecast(){
        release(forecast);forecast=null;windowInfo.hidden=true;
    }
    function clear(){
        dropForecast();
        showLayer(false);painter.clear();release(batch);batch=null;lastTime=null;
    }
    function stop(keepCache=false){
        retryAt=0;
        counter++;loading=null;requestKey='';lastCheck=0;scene=null;
        if(keepCache)worker?.postMessage({type:'stop'});
        else if(worker){worker.terminate();worker=null;}
        if(local){local({type:'stop'});if(!keepCache)local=null;}
        clear();
    }
    function projectTail(){
        const v=current(),latest=batch?.frames.at(-1);
        if(!latest||!v||latest.time>=v.lastTime){dropForecast();return;}
        const real=t=>batch.frames.find(f=>f.time===t&&f.product===latest.product);
        const previous=real(latest.time-step)||real(latest.time-2*step);
        if(!previous){dropForecast();return;}
        const before=real(previous.time-(latest.time-previous.time));
        const samples=[before,previous,latest].filter(Boolean).map(({time,product})=>({time,product}));
        const from=latest.time;
        const interval=v.lastTime-from<=1800?150:300;
        const end=from+Math.min(SatelliteNowcast.horizon,Math.ceil((v.lastTime-from)/interval)*interval);
        const key=[scene.key,latest.product,from,end,samples[0].time].join(':');
        if(forecast?.key===key&&forecast.complete)return;
        if(loading)return;
        dropForecast();
        const id=++counter;
        forecast={id,key,from,end,interval,frames:[],complete:false};
        const task={type:'project',id,samples,end,interval,area:scene};
        if(worker)worker.postMessage(task);else if(local)local(task);
    }
    function forecastInfo(text){
        windowInfo.hidden=!text;
        if(text&&windowInfo.textContent!==text)windowInfo.textContent=text;
    }
    function showForecast(time){
        if(!forecast||time<=forecast.from||time>forecast.end)return false;
        const {from,interval,frames}=forecast;
        const fraction=(time-from)/interval,index=Math.floor(fraction);
        const a=index?frames[index-1]:batch.frames.at(-1),b=frames[index],f=fraction-index;
        if(!a||f&&!b)return false;
        painter.show(a,b||null,f,null,null);showLayer(true);
        const age=Math.max(1,Math.round((time-from)/60));
        const stamp=clock(Math.round(time/60)*60);
        const label=clock(from);
        forecastInfo('Projection +'+age+' min · Dernière image à '+label);
        announce('Projection · '+stamp,names[batch.frames.at(-1).product]+' · Déplacement estimé depuis '+label+'. Incertitude croissante avec le délai.');
        return true;
    }
    function failed(){
        requestKey='';retryAt=Date.now()+45000;
        if(!batch)announce('Radar seul','Image satellite indisponible. Nouvel essai automatique.');
    }
    function receive(m){
        if(m.type.startsWith('forecast')){
            if(!enabled||!visible()||m.id!==forecast?.id){release(m);return;}
            if(m.type==='forecast')forecast.frames.push(m.frame);
            else if(m.type==='forecastEnd')forecast.complete=true;
            else dropForecast();
            lastTime=null;schedule();return;
        }
        if(!enabled||!visible()||m.id!==loading?.id){release(m);return;}
        if(m.type==='progress'){
            loading.status='Nuages · '+m.done+'/'+m.total;
            if(!active)announce(loading.status,'Préparation des images satellite.');
            return;
        }
        lastTime=null;
        if(m.type==='scene'){
            if(!batch)batch={frames:[],latest:m.latest};
            const before=batch.frames.find(f=>f.time===m.frame.time-step);
            if(before)before.move=m.previous;
            batch.frames.push(m.frame);
            batch.frames.sort((a,b)=>a.time-b.time);
        }else{
            if(m.type==='batch'){
                // Keep usable observations through a partial refresh for the
                // same area, but never carry a motion field to a different pair.
                if(batch&&(m.partial||loading.retained)&&scene.key===loading.area.key){
                    const times=RadarClouds.timeline(loading.first,loading.last,m.latest,step);
                    const retained=batch.frames.filter(f=>times.includes(f.time)&&!m.frames.some(x=>x.time===f.time));
                    for(const f of retained){if(!retained.some(n=>n.time===f.time+step))f.move=null;m.frames.push(f);}
                    m.frames.sort((a,b)=>a.time-b.time);
                    batch.frames=batch.frames.filter(f=>!retained.includes(f));
                }
                release(batch);batch=m;
                scene=loading.location;reposition();
            }else if(m.type==='error'){
                failed();
            }
            if(m.partial){
                retryAt=Date.now()+45000;
                if(batch)batch.latest=Math.min(batch.latest,batch.frames.at(-1).time);
            }
            loading=null;
        }
        if(batch){
            const y=new Date(batch.frames[0].time*1000).getUTCFullYear(),end=new Date(batch.frames.at(-1).time*1000).getUTCFullYear();
            const credit='Meteosat '+(product==='clm'?'MSG adapté':product==='clouds'?'MTG + MSG':'MTG')+' · '+y+(end===y?'':'–'+end);
            if(source.textContent!==credit)source.textContent=credit;
            if(!loading)projectTail();
        }
        schedule();
    }
    function fallback(){
        worker?.terminate();worker=null;
        local=RadarClouds.engine(receive);
        if(loading)local({...loading,stream:false,motion:false});
    }
    function start(){
        if(worker||local)return;
        if(root.Worker&&root.OffscreenCanvas&&root.createImageBitmap){
            try{
                worker=new Worker('radar-cloud-worker.js');
                worker.onmessage=e=>receive(e.data);
                worker.onerror=e=>{e.preventDefault();if(worker)fallback();};
                return;
            }catch{}
        }
        fallback();
    }
    function reposition(){if(scene)position(node,scene);}
    function prepare(v,force=false){
        if(!enabled||!visible()||!v)return;
        const area=RadarClouds.area(v,product);
        if(!area){
            stop();
            announce('Nuages indisponibles','Cette zone est hors de la couverture Meteosat.');
            return;
        }
        const key=[product,area.key,Math.floor(v.firstTime/step),Math.ceil(v.lastTime/step)].join(':');
        const age=Date.now()-lastCheck;
        if(key===requestKey&&(loading||!force&&age>=0&&age<120000)){
            if(!loading&&(!forecast||v.lastTime>forecast.end))projectTail();
            return;
        }
        const point=(x,y)=>map.unproject([x,y],area.z);
        const location={...area,nw:point(area.left,area.top),se:point(area.left+area.cssW,area.top+area.cssH)};
        // Do not stretch an old image to a new viewport. Keep it at the
        // original geographic coordinates until the replacement is ready.
        if(scene&&scene.key!==area.key){
            const [w,s,e,n]=scene.bbox.split(',').map(Number),[l,b,r,t]=area.bbox.split(',').map(Number);
            if(l>=e||r<=w||b>=n||t<=s)clear();
        }
        if(!batch){scene=location;reposition();}
        requestKey=key;lastCheck=Date.now();retryAt=0;
        if(!batch)announce('Satellite · chargement','Chargement des images '+names[product]+'.');
        start();
        const job={type:'load',id:++counter,area,first:v.firstTime,last:v.lastTime,force,product,
            retained:batch&&product!=='clm'&&scene.key===area.key?batch.frames.map(f=>f.time):null,
            stream:!batch,target:Number($('radar-range').value),motion:!!((product==='clm'||product==='clouds')&&worker&&painter.motionAvailable())};
        loading={...job,location};
        if(worker)worker.postMessage(job);else local(job);
    }
    function poll(){
        if(!enabled||!visible()||loading||!current())return;
        if(retryAt?Date.now()>=retryAt:Date.now()-lastCheck>=120000)prepare(current(),true);
    }
    function show(time,playing){
        if(!enabled||!batch||!scene||time===lastTime&&playing===lastPlaying)return;
        lastTime=time;lastPlaying=playing;
        // A single isolated image must not blink on for one refresh during
        // a slow download. In pause mode display it immediately.
        const last=batch.frames.at(-1);
        if(time>last.time){
            try{if(showForecast(time))return;}catch{dropForecast();}
        }
        forecastInfo(forecast?.frames.length&&time<=forecast.end?'Satellite jusqu’à '+clock(forecast.from)+' · Projection ensuite':'');
        let p=RadarClouds.pair(batch.frames,time,batch.latest,step,!playing);
        // For one missed scan inside the history both real endpoints are
        // known. Indicate the longer transition instead of making a forecast.
        if(!p&&!loading&&time<last.time){
            let left,right;
            for(const f of batch.frames){if(f.time<time)left=f;else{right=f;break;}}
            if(left&&right&&right.time-left.time===step*2)
                p={a:left,b:right,f:(time-left.time)/(right.time-left.time)};
        }
        if(playing&&!active&&loading?.stream&&p&&time<batch.latest){
            const ahead=Math.min(batch.latest,Math.floor(time/step)*step+2*step);
            if(!batch.frames.some(f=>f.time===ahead)||!batch.frames.some(f=>f.time===Math.floor(time/step)*step+step))return;
        }
        if(!p){
            showLayer(false);
            if(forecast&&time>last.time&&time<=forecast.end&&!forecast.complete)
                announce('Calcul en cours','Projection à partir de la dernière image à '+clock(last.time)+'.');
            else if(time>batch.latest)announce('Radar seul','Dernière image satellite à '+clock(batch.latest)+'. Données insuffisantes pour prolonger la projection.');
            else if(loading)announce(loading.status||'Satellite · chargement','Chargement des images '+names[product]+'.');
            else announce('Radar seul','Il manque une image satellite pour cet horaire.');
            return;
        }
        let {a,b,f}=p;
        if(playing&&!b&&a.move)b=batch.frames.find(x=>x.time===a.time+step);
        const motion=b&&b.time===a.time+step?a.move:null;
        const next=motion?batch.frames.find(x=>x.time===b.time+step):null;
        try{painter.show(a,b,f,motion,next);}
        catch{
            // A lost canvas or invalid bitmap must not break the radar RAF.
            stop();failed();return;
        }
        showLayer(true);
        const stamp=b&&f>0?Math.round(time/60)*60:a.time;
        const band=names[a.product||product];
        const description=b&&f>0?band+' · Transition de '+clock(a.time)+' à '+clock(b.time)+'.':
            product==='clouds'?'Épaisseur estimée à '+clock(a.time)+'.':band+' · Image du satellite à '+clock(a.time)+'.';
        announce((product==='clm'||product==='clouds'?'Nuages':'Satellite')+(b&&f>0?' ≈ ':' · ')+clock(stamp),description);
    }
    select.onchange=()=>{
        if(!RadarClouds.products.includes(select.value)||select.value===product)return;
        stop(true);product=select.value;step=RadarClouds.period(product);
        storage.set('radar.cloud-style',product);configure();
        if(enabled){prepare(current());schedule();}
    };
    toggle.onchange=()=>{
        enabled=toggle.checked;
        storage.set('radar.clouds',enabled);configure();
        if(enabled){prepare(current());schedule();}else stop(true);
    };
    slider.oninput=()=>{
        opacity=Number(slider.value)/100;
        storage.set('radar.cloud-opacity',opacity);updateOpacity();
    };
    node.hidden=true;configure();
    return {prepare,stop,show,reposition,poll,isEnabled:()=>enabled};
}
root.RadarCloudLayer={create};
})(globalThis);
