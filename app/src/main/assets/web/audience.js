// Device-local day and version only. The server receives a bounded gap
// between Paris calendar days, never a device key or installation history.
(function(root){
'use strict';
const key='meteo74.audience.2',legacy='meteo74.audience.1',msDay=86400000;
const validVersion=v=>typeof v==='string'&&/^\d{1,3}\.\d{1,3}\.\d{1,5}$/.test(v);
function ordinal(day){
    if(typeof day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(day))return NaN;
    const t=Date.parse(day);
    return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===day?t/msDay:NaN;
}
function expiry(day){
    // Thirteen calendar months, clamped to the last day of the target month.
    const d=new Date(day*msDay),y=d.getUTCFullYear(),m=d.getUTCMonth()+13;
    return Math.min(Date.UTC(y,m,d.getUTCDate()),Date.UTC(y,m+1,0))/msDay;
}
function create(env,version,change){
    const paris=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'});
    const day=()=>paris.format(env.Date.now());
    let enabled=false,active=false,busy=false,retry=0,failures=0,timer,controller;
    function schedule(){
        env.clearInterval(timer);
        if(active&&enabled)timer=env.setInterval(send,60000);
    }
    function unavailable(){
        enabled=false;schedule();
        change(false,'Stockage indisponible. Comptage suspendu.');
    }
    function read(){
        const raw=env.localStorage.getItem(key);
        if(raw===null)return {};
        const value=JSON.parse(raw);
        if(!validVersion(value?.version)||!Number.isInteger(ordinal(value.day))||
           !Number.isInteger(value.until)||value.until>expiry(ordinal(value.day)))return {off:true};
        if(ordinal(day())>=value.until){
            if(value.off){env.localStorage.setItem(key,'{"off":true}');return {off:true};}
            env.localStorage.removeItem(key);return {};
        }
        return {day:value.day,version:value.version,until:value.until,...(value.off?{off:true}:{})};
    }
    function reload(){
        try{
            const storage=env.localStorage,old=storage.getItem(legacy);
            if(old!==null){
                // Even a pending withdrawal stays off. Never copy or transmit the old token.
                let refused=true;
                try{refused=JSON.parse(old)?.state!=='on';}catch{}
                if(refused)storage.setItem(key,'{"off":true}');
                storage.removeItem(legacy);
            }
            enabled=!read().off;
            change(enabled,'');schedule();send();
        }catch{unavailable();}
    }
    async function send(){
        if(!active||!enabled||env.document.hidden||env.navigator.onLine===false||busy||env.Date.now()<retry)return;
        const service=env.MeteoService;
        if(!service?.base||!service.headers||!validVersion(version))return;
        const stamp=day(),now=ordinal(stamp);
        if(!Number.isInteger(now))return;
        let payload,before,after,timeout;
        try{
            before=read();
            if(before.off){enabled=false;schedule();change(false,'');return;}
            const gap=before.day?Math.min(30,now-ordinal(before.day)):31;
            if(gap<0||(!gap&&before.version===version))return;
            payload={action:'count',version,day:stamp,gap,previous:gap<30?before.version:null};
            after=JSON.stringify({day:stamp,version,until:before.until??expiry(now)});
            // Commit before sending. If the reply is lost, an anonymous hit
            // cannot be safely distinguished from a duplicate on the server.
            env.localStorage.setItem(key,after);
        }catch{unavailable();return;}
        busy=true;
        const request=controller=new env.AbortController();
        try{
            timeout=env.setTimeout(()=>request.abort(),15000);
            const response=await env.fetch(service.base+'meteo74-audience',{
                method:'POST',headers:{...service.headers,'Content-Type':'application/json'},
                cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
                signal:request.signal,body:JSON.stringify(payload)
            });
            if(response.status===204){retry=failures=0;return;}
            if((response.status===429||response.status===503)&&enabled&&!request.signal.aborted){
                retry=env.Date.now()+60000*Math.min(15,2**Math.min(failures++,4));
                try{
                    if(env.localStorage.getItem(key)===after){
                        if(before.day)env.localStorage.setItem(key,JSON.stringify(before));
                        else env.localStorage.removeItem(key);
                    }
                }catch{unavailable();}
            }
        }catch{/* Ambiguous delivery. Keep the reservation until tomorrow. */}
        finally{env.clearTimeout(timeout);busy=false;controller=null;}
    }
    function choose(on){
        if(!on)controller?.abort();
        try{
            const last=read();
            if(on)delete last.off;
            else last.off=true;
            if(on&&!last.day)env.localStorage.removeItem(key);
            else env.localStorage.setItem(key,JSON.stringify(last));
            reload();
        }catch{
            if(!on){
                try{env.localStorage.setItem(key,'{"off":true}');reload();return;}catch{}
            }
            unavailable();
        }
    }
    function pause(){active=false;schedule();}
    function resume(){active=!env.document.hidden;schedule();send();}
    reload();
    return {choose,pause,resume,online:send,reload};
}
if(typeof module==='object'&&module.exports){module.exports={create};return;}
const doc=root.document,settings=doc.getElementById('audience-options');
if(!settings)return;
const version=/Meteo74Android[/](\d+\.\d+\.\d+)/.exec(root.navigator.userAgent)?.[1]??doc.currentScript?.dataset.version;
settings.innerHTML='<details class="credits74"><summary>Statistiques d’utilisation <span></span></summary>'+
    '<label><input type="checkbox" role="switch"> Compter cette installation</label>'+
    '<p>Météo74 estime la fréquentation par jour et par version. Le compteur reçoit la date, la version, le délai depuis le dernier comptage et, sur 30 jours, la version précédente. Aucun identifiant ni position.</p>'+
    '<p>La base du compteur ne garde que des totaux. L’hébergeur traite aussi les journaux techniques de connexion. Le repère local expire après 13 mois. Vous pouvez désactiver le comptage ici.</p>'+
    '<p role="status" hidden></p></details>';
const toggle=settings.querySelector('input'),status=settings.querySelector('[role=status]');
const a=create(root,version,(enabled,warning)=>{
    toggle.checked=enabled;
    settings.querySelector('summary span').textContent=enabled?'Oui':'Non';
    status.textContent=warning;status.hidden=!warning;
});
toggle.onchange=()=>a.choose(toggle.checked);
root.MeteoAudience={pause:a.pause,resume:a.resume};
root.addEventListener('online',a.online);
root.addEventListener('storage',e=>{if(!e.key||e.key===key||e.key===legacy)a.reload();});
root.addEventListener('pagehide',a.pause);
root.addEventListener('pageshow',a.resume);
doc.addEventListener('visibilitychange',()=>doc.hidden?a.pause():a.resume());
a.resume();
})(globalThis);
