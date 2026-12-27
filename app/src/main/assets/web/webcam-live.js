(function(root){
'use strict';

// The viewer and all visible dashboard tiles share one bundled decoder.
let decoder;
function loadDecoder(){
    if(root.Hls)return Promise.resolve(root.Hls);
    if(!decoder)decoder=new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        const fail=()=>{decoder=null;script.remove();reject();};
        script.onload=()=>root.Hls?resolve(root.Hls):fail();
        script.onerror=fail;
        script.src='vendor/hls.light.min.js';
        document.head.append(script);
    });
    return decoder;
}

// One disposable stream per visible surface. Setting the preview flag disables
// controls in the tile. The full viewer still exposes the operator's controls.
function stream(box,camera,{preview=false,waiting,ready,failed,blocked}){
    const {live,town,title}=camera;
    const frame=live.type==='youtube'||live.type==='player';
    const media=document.createElement(frame?'iframe':live.type==='mjpeg'?'img':'video');
    let disposed=false,timer,hls,removeListener;
    function close(){
        if(disposed)return;
        disposed=true;
        clearTimeout(timer);
        removeListener?.();
        hls?.destroy();
        if(media.tagName==='VIDEO'){
            media.pause();media.removeAttribute('src');media.load();
        }else if(media.tagName==='IMG')media.removeAttribute('src');
        box.replaceChildren();
    }
    function fail(){
        if(disposed)return;
        close();failed();
    }
    function wait(){
        if(disposed||timer)return;
        timer=setTimeout(fail,22000);
        waiting();
    }
    function show(){
        if(disposed)return;
        clearTimeout(timer);timer=null;
        ready();
    }
    function start(){
        if(disposed)return;
        media.play().catch(error=>{
            if(disposed)return;
            if(error.name==='NotAllowedError'&&!preview){show();blocked();}
            else if(error.name!=='AbortError')fail();
        });
    }
    function native(){
        if(disposed)return;
        if(!media.canPlayType('application/vnd.apple.mpegurl'))return fail();
        media.src=live.url;
        start();
    }
    media.title=town+' · '+title+' en direct';
    media.onerror=fail;
    if(preview)media.tabIndex=-1;
    wait();
    if(frame){
        media.allow='autoplay; encrypted-media';
        media.referrerPolicy='strict-origin-when-cross-origin';
        media.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');
        // A cross-origin load only confirms the operator's page. Do not mask
        // provider messages or navigate anywhere outside the permitted embed.
        media.onload=show;
        if(live.type==='youtube'){
            const host='https://www.youtube-nocookie.com';
            media.src=host+'/embed/'+live.id+'?playsinline=1&autoplay=1&mute=1&fs=0&rel=0'+
                (preview?'&controls=0&disablekb=1&enablejsapi=1&origin='+encodeURIComponent(root.location.origin):'');
            if(preview){
                media.id='meteo-yt-'+live.id;
                // If the player reports a removed or blocked broadcast, let
                // the dashboard show the camera's own photo and retry later.
                const listen=e=>{
                    if(disposed||e.source!==media.contentWindow||e.origin!==host)return;
                    let data;
                    try{data=typeof e.data==='string'?JSON.parse(e.data):e.data;}catch{return;}
                    const state=data?.event==='onStateChange'?data.info:data?.info?.playerState;
                    if(data?.event==='onError'||data?.event==='onAutoplayBlocked'||state===0)return fail();
                    if(state===1)show();
                    else if(state===2||state===3)wait();
                };
                root.addEventListener('message',listen);
                removeListener=()=>root.removeEventListener('message',listen);
                media.onload=()=>{
                    if(disposed)return;
                    // The iframe load alone does not establish playback. With no
                    // still, leave the provider visible until its signal arrives.
                    if(!camera.image)ready('YouTube');
                    const send=msg=>media.contentWindow?.postMessage(JSON.stringify({...msg,id:media.id}),host);
                    send({event:'listening'});
                    for(const name of ['onError','onAutoplayBlocked','onStateChange']){
                        send({event:'command',func:'addEventListener',args:[name]});
                    }
                };
            }
        }else{
            // Angelcam supplies its own controls and no playback signal.
            if(preview)media.onload=()=>{
                if(disposed)return;
                clearTimeout(timer);timer=null;
                ready('Angelcam');
            };
            media.src=live.url+(preview?'&muted=1':'');
        }
        box.replaceChildren(media);
    }else if(live.type==='mjpeg'){
        media.alt=media.title;
        media.onload=show;
        box.replaceChildren(media);
        media.src=live.url;
    }else{
        media.playsInline=true;
        media.muted=media.defaultMuted=true;
        media.autoplay=preview;
        media.controls=!preview;
        media.disablePictureInPicture=true;
        media.setAttribute('controlslist','nodownload noremoteplayback nofullscreen');
        media.onplaying=show;
        if(!preview)media.onloadeddata=show;
        media.onwaiting=wait;
        media.onended=fail;
        box.replaceChildren(media);
        loadDecoder().then(Hls=>{
            if(disposed)return;
            if(!Hls.isSupported())return native();
            hls=new Hls({enableWorker:false,lowLatencyMode:false,
                maxBufferLength:preview?7:12,backBufferLength:preview?1:4,capLevelToPlayerSize:true,
                ...(preview?{startLevel:0,maxBufferSize:5000000,maxMaxBufferLength:18}:{})});
            hls.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal)fail();});
            hls.on(Hls.Events.LEVEL_LOADED,(_,data)=>{
                // A finished broadcast can keep serving an archived playlist.
                if(!data.details.live)fail();
            });
            hls.on(Hls.Events.MANIFEST_PARSED,start);
            hls.attachMedia(media);
            hls.loadSource(live.url);
        },native).catch(fail);
    }
    return {close};
}

function create($){
    const dialog=$('cam-dialog'),box=$('cam-player'),mode=$('cam-mode'),status=$('cam-video-status');
    let current=null,run=null;
    function message(text){
        status.textContent=text;
        status.hidden=!text;
    }
    function stop(note=''){
        run?.close();run=null;
        box.hidden=true;
        dialog.classList.remove('cam-playing');
        mode.hidden=false;
        mode.textContent=current&&!current.image?'Relancer le direct':'Voir le direct';
        message(note);
    }
    function play(){
        if(!current||run||!dialog.open||document.hidden)return;
        if(navigator.onLine===false){stop('Direct indisponible hors connexion.');return;}
        dialog.classList.remove('cam-clean');
        dialog.classList.add('cam-playing');
        mode.hidden=!current.image;
        mode.textContent='Voir la photo';
        box.hidden=false;
        run=stream(box,current,{
            waiting:()=>message('Connexion au direct…'),
            ready:()=>message(''),
            failed:()=>stop('Direct indisponible pour le moment.'),
            blocked:()=>message('Touchez ▶ pour démarrer la vidéo.')
        });
    }
    mode.onclick=()=>{if(run)stop();else play();};
    return {
        open(camera){
            stop();
            current=camera?.live?camera:null;
            dialog.classList.toggle('cam-no-still',!!current&&!current.image);
            $('cam-playback').hidden=!current;
            const source=$('cam-provider');
            if(!current){source.removeAttribute('href');return;}
            source.href=current.live.source;
            source.textContent=current.live.type==='youtube'?'Ouvrir YouTube ↗':'Site du diffuseur ↗';
            play();
        },
        playing:()=>!!run,
        suspend(){if(run)stop(current.image?'':'Lecture arrêtée.');},
        close(){current=null;stop();$('cam-playback').hidden=true;}
    };
}
root.MeteoWebcamLive={create,stream};
})(globalThis);
