/* Independent satellite loading. Playback shares the precipitation clock,
   never a second timer, and never holds the radar waiting for a satellite. */
(function(root){
'use strict';
function create({$,storage,map,node,position,clock,current,visible,schedule}){
    const toggle=$('radar-clouds'),slider=$('radar-cloud-opacity'),status=$('radar-cloud-status');
    const note=$('radar-cloud-message'),detail=$('radar-cloud-detail'),source=$('radar-cloud-source');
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
        node.style.opacity=opacity;
        $('map').style.setProperty('--cloud-base',String(1-.35*opacity));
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
        toggle.checked=enabled;status.hidden=!enabled;note.hidden=!enabled;
        $('view-radar').classList.toggle('with-clouds',enabled);
        updateOpacity();
    }
    function clear(){
        showLayer(false);painter.clear();release(batch);batch=null;lastTime=null;
    }
    function stop(keepCache=false){
        counter++;loading=null;requestKey='';lastCheck=0;scene=null;
        if(keepCache)worker?.postMessage({type:'stop'});
        else if(worker){worker.terminate();worker=null;}
        if(local){local({type:'stop'});if(!keepCache)local=null;}
        clear();
    }
    function receive(m){
        if(!enabled||!visible()||m.id!==loading?.id){release(m);return;}
        if(m.type==='progress'){
            loading.status='Nuages · '+m.done+'/'+m.total;
            if(!active)announce(loading.status,'Préparation des images satellite.');
            return;
        }
        lastTime=null;
        if(m.type==='scene'){
            if(!batch)batch={frames:[],latest:m.latest};
            const before=batch.frames.find(f=>f.time===m.frame.time-RadarClouds.cadence);
            if(before)before.move=m.previous;
            batch.frames.push(m.frame);
            batch.frames.sort((a,b)=>a.time-b.time);
        }else{
            if(m.type==='batch'){
                // Keep usable observations through a partial refresh for the
                // same area, but never carry a motion field to a different pair.
                if(batch&&m.partial){
                    const times=RadarClouds.timeline(loading.first,loading.last,m.latest);
                    const retained=batch.frames.filter(f=>times.includes(f.time)&&!m.frames.some(x=>x.time===f.time));
                    for(const f of retained){f.move=null;m.frames.push(f);}
                    m.frames.sort((a,b)=>a.time-b.time);
                    batch.frames=batch.frames.filter(f=>!retained.includes(f));
                }
                release(batch);batch=m;
            }else if(m.type==='error'){
                requestKey='';
                if(!batch)announce('Nuages indisponibles','Les images satellite sont indisponibles. Le radar reste actif.');
            }
            loading=null;
        }
        if(batch){
            const y=new Date(batch.frames[0].time*1000).getUTCFullYear(),end=new Date(batch.frames.at(-1).time*1000).getUTCFullYear();
            source.textContent='Produits Meteosat modifiés · '+y+(end===y?'':'–'+end);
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
        const area=RadarClouds.area(v);
        if(!area){
            stop();
            announce('Nuages indisponibles','Cette zone est hors de la couverture Meteosat.');
            return;
        }
        const key=[area.key,Math.floor(v.firstTime/900),Math.ceil(v.lastTime/900)].join(':');
        const age=Date.now()-lastCheck;
        if(key===requestKey&&(loading||!force&&age>=0&&age<180000))return;
        if(scene?.key!==area.key)clear();
        const point=(x,y)=>map.unproject([x,y],area.z);
        scene={...area,nw:point(area.left,area.top),se:point(area.left+area.cssW,area.top+area.cssH)};
        reposition();requestKey=key;lastCheck=Date.now();
        if(!batch)announce('Nuages · chargement','Préparation des images satellite.');
        start();
        loading={type:'load',id:++counter,area,first:v.firstTime,last:v.lastTime,force,
            stream:!batch,target:Number($('radar-range').value),motion:!!(worker&&painter.motionAvailable())};
        if(worker)worker.postMessage(loading);else local(loading);
    }
    function show(time,playing){
        if(!enabled||!batch||!scene||time===lastTime&&playing===lastPlaying)return;
        lastTime=time;lastPlaying=playing;
        const p=RadarClouds.pair(batch.frames,time,batch.latest);
        if(!p){
            showLayer(false);
            if(loading)announce(loading.status||'Nuages · chargement','Préparation des images satellite.');
            else if(time-batch.latest>RadarClouds.hold)
                announce('Nuages en retard','Dernière image satellite à '+clock(batch.latest)+'. Au-delà de 30 min de décalage, les nuages sont masqués.');
            else announce('Nuages indisponibles','Il manque une image satellite pour cet horaire.');
            return;
        }
        let {a,b,f}=p;
        // A stopped radar displays an actual, separately dated satellite image.
        if(!playing&&b){if(f>=.5)a=b;b=null;f=0;}
        if(playing&&!b&&!p.held&&a.move)b=batch.frames.find(x=>x.time===a.time+RadarClouds.cadence);
        const motion=b?a.move:null;
        const next=motion?batch.frames.find(x=>x.time===b.time+RadarClouds.cadence):null;
        painter.show(a,b,f,motion,next);
        showLayer(true);
        const estimate=!!b&&f>0;
        const stamp=estimate?Math.round(time/60)*60:a.time;
        const info=p.held?'Dernière image satellite à '+clock(a.time)+', conservée au maximum 30 min.':
            estimate?'Nuages estimés entre '+clock(a.time)+' et '+clock(b.time)+'.':
            'Couverture nuageuse observée à '+clock(a.time)+'.';
        announce((p.held?'Satellite · ':estimate?'Nuages ≈ ':'Nuages · ')+clock(stamp),info);
    }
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
    return {prepare,stop,show,reposition};
}
root.RadarCloudLayer={create};
})(globalThis);
