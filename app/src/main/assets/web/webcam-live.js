(function(root){
'use strict';

// Load the bundled decoder only for the first HLS stream actually opened.
let decoder;
function loadDecoder(){
    if(root.Hls)return Promise.resolve(root.Hls);
    if(!decoder)decoder=new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.onload=()=>root.Hls?resolve(root.Hls):reject();
        script.onerror=()=>{decoder=null;script.remove();reject();};
        script.src='vendor/hls.light.min.js';
        document.head.append(script);
    });
    return decoder;
}

function create($){
    const dialog=$('cam-dialog'),box=$('cam-player'),mode=$('cam-mode'),status=$('cam-video-status');
    let current=null,run=null;
    function message(text){
        status.textContent=text;
        status.hidden=!text;
    }
    function stop(note=''){
        const job=run;
        run=null;
        if(job){
            clearTimeout(job.timer);
            job.hls?.destroy();
            const media=job.media;
            if(media.tagName==='VIDEO'){
                media.pause();
                media.removeAttribute('src');
                media.load();
            }else if(media.tagName==='IMG')media.removeAttribute('src');
            box.replaceChildren();
        }
        box.hidden=true;
        dialog.classList.remove('cam-playing');
        mode.hidden=false;
        mode.textContent=current&&!current.image?'Relancer le direct':'Voir le direct';
        message(note);
    }
    function play(){
        if(!current||run||!dialog.open||document.hidden)return;
        if(navigator.onLine===false){stop('Direct indisponible hors connexion.');return;}
        const {live,town,title}=current;
        const frame=live.type==='youtube'||live.type==='player';
        const media=document.createElement(frame?'iframe':live.type==='mjpeg'?'img':'video');
        const job=run={media};
        const active=()=>run===job&&dialog.open&&!document.hidden;
        const fail=()=>{if(active())stop('Direct indisponible pour le moment.');};
        const ready=()=>{if(active()){clearTimeout(job.timer);message('');}};
        function waiting(){
            if(!active())return;
            clearTimeout(job.timer);
            job.timer=setTimeout(fail,22000);
            message('Connexion au direct…');
        }
        dialog.classList.remove('cam-clean');
        dialog.classList.add('cam-playing');
        mode.hidden=!current.image;
        mode.textContent='Voir la photo';
        box.hidden=false;
        media.title=town+' · '+title+' en direct';
        media.onerror=fail;
        waiting();
        if(frame){
            // No third-party script runs in the app document. The provider owns its controls.
            media.allow='autoplay; encrypted-media';
            media.referrerPolicy='strict-origin-when-cross-origin';
            media.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');
            // A cross-origin frame loading only confirms the player document.
            // Keep the provider's link accessible if streaming is blocked.
            media.onload=ready;
            media.src=live.type==='youtube'
                ?'https://www.youtube-nocookie.com/embed/'+live.id+'?playsinline=1&autoplay=1&mute=1&fs=0&rel=0'
                :live.url;
            box.replaceChildren(media);
            return;
        }
        if(live.type==='mjpeg'){
            media.alt=media.title;
            media.onload=ready;
            box.replaceChildren(media);
            media.src=live.url;
            return;
        }
        media.playsInline=true;
        media.muted=true;
        media.controls=true;
        media.disablePictureInPicture=true;
        media.setAttribute('controlslist','nodownload noremoteplayback nofullscreen');
        media.onplaying=ready;
        media.onloadeddata=ready;
        media.onwaiting=waiting;
        media.onended=fail;
        box.replaceChildren(media);
        function start(){
            if(!active())return;
            media.play().catch(error=>{
                if(!active())return;
                if(error.name==='NotAllowedError'){ready();message('Touchez ▶ pour démarrer la vidéo.');}
                else if(error.name!=='AbortError')fail();
            });
        }
        function native(){
            if(!active())return;
            if(!media.canPlayType('application/vnd.apple.mpegurl'))return fail();
            media.src=live.url;
            start();
        }
        loadDecoder().then(Hls=>{
            if(!active())return;
            if(!Hls.isSupported())return native();
            const hls=job.hls=new Hls({enableWorker:false,lowLatencyMode:false,
                maxBufferLength:12,backBufferLength:4,capLevelToPlayerSize:true});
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
root.MeteoWebcamLive={create};
})(globalThis);
