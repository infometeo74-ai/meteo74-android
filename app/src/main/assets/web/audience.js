// No identifier or request until express consent. A single local record
// atomically switches from participation to an erase-only outbox on refusal.
(function(root){
'use strict';
const key='meteo74.audience.1',hex=/^[a-f0-9]{64}$/;
function create(env,version,change){
    const paris=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'});
    const day=()=>paris.format(env.Date.now());
    let current=null,active=false,busy=false,retry=0,failures=0,warning='',timer;
    function load(){
        try{
            const value=JSON.parse(env.localStorage.getItem(key));
            if(value?.state==='off')return {state:'off'};
            if(['on','erase'].includes(value?.state)&&typeof value.token==='string'&&hex.test(value.token))return value;
        }catch{/* Unavailable or unreadable preferences never imply consent. */}
        return null;
    }
    function render(){change(current?.state||'ask',warning);}
    function store(value){
        try{
            env.localStorage.setItem(key,JSON.stringify(value));
            warning='';return true;
        }catch{
            warning='Impossible d’enregistrer ce choix. Libérez de l’espace et réessayez.';
            return false;
        }
    }
    function schedule(){
        env.clearInterval(timer);
        if(active&&(current?.state==='on'||current?.state==='erase'))
            timer=env.setInterval(send,60000);
    }
    async function send(){
        if(!active||env.document.hidden||env.navigator.onLine===false||busy||env.Date.now()<retry)return;
        const entry=current;
        if(!entry||entry.state==='off')return;
        const token=entry.token,erase=entry.state==='erase',stamp=day();
        if(!erase&&entry.day===stamp&&entry.version===version)return;
        const service=env.MeteoService;
        if(!service?.base||!service.headers||!/^\d+\.\d+\.\d+$/.test(version))return;
        busy=true;
        let timeout;
        try{
            const controller=new env.AbortController();
            timeout=env.setTimeout(()=>controller.abort(),15000);
            const response=await env.fetch(service.base+'meteo74-audience',{
                method:'POST',headers:{...service.headers,'Content-Type':'application/json'},
                cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
                signal:controller.signal,
                body:JSON.stringify(erase?{action:'erase',token}:{action:'record',token,version})
            });
            if(response.status!==204)throw Error();
            if(current===entry){
                current=erase?{state:'off'}:{state:'on',token,day:stamp,version};
                store(current);retry=failures=0;
                if(erase){schedule();render();}
            }
        }catch{
            if(current===entry)retry=env.Date.now()+60000*Math.min(15,2**Math.min(failures++,4));
        }finally{
            env.clearTimeout(timeout);
            busy=false;
            // Do not race a withdrawal against a record already in transit.
            if(!erase&&current?.state==='erase')send();
        }
    }
    function choose(yes){
        if(current?.state==='erase')return;
        if(yes){
            if(current?.state==='on')return;
            try{
                const bytes=env.crypto.getRandomValues(new Uint8Array(32));
                const token=Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
                const entry={state:'on',token,day:'',version:''};
                if(store(entry))current=entry;
            }catch{warning='Participation indisponible sur cet appareil.';}
        }else{
            current=current?.state==='on'?{state:'erase',token:current.token}:{state:'off'};
            if(!store(current)){
                // Failing to persist a shorter refusal must not restore opt-in on restart.
                try{env.localStorage.removeItem(key);store(current);}catch{}
            }
        }
        retry=failures=0;
        schedule();render();send();
    }
    function pause(){active=false;schedule();}
    function resume(){active=!env.document.hidden;schedule();send();}
    function online(){retry=0;send();}
    function reload(){current=load();warning='';retry=failures=0;schedule();render();send();}
    reload();
    return {choose,pause,resume,online,reload};
}
if(typeof module==='object'&&module.exports){module.exports={create};return;}
const doc=root.document,settings=doc.getElementById('audience-options'),home=doc.getElementById('view-now');
if(!settings||!home)return;
const version=/Meteo74Android[/](\d+\.\d+\.\d+)/.exec(root.navigator.userAgent)?.[1]??doc.currentScript?.dataset.version;
const info='<p>Le propriétaire de Météo74 consulte les statistiques. L’application envoie un code aléatoire et sa version, sans nom ni localisation.</p>'+
    '<p>Le serveur garde une empreinte de ce code, les dates de première et dernière activité, la dernière version et les jours actifs sur 30 jours. Retrait dans Paramètres. Effacement au retrait ou après 12 mois sans activité. Une empreinte de blocage subsiste moins d’une heure pour éviter les envois tardifs.</p>';
const controls='<div class="audience-choices" role="group" aria-label="Participer aux statistiques">'+
    '<button type="button" data-choice="no">Refuser</button><button type="button" data-choice="yes">Accepter</button></div>';
const prompt=doc.createElement('section');
prompt.id='audience-prompt';
prompt.innerHTML='<strong>Participer aux statistiques ?</strong>'+
    '<p>Un code aléatoire permet de compter les installations actives par jour et par version. Facultatif, sans localisation.</p>'+
    '<details><summary>Données et retrait</summary>'+info+'</details>'+controls+'<p role="status" hidden></p>';
home.append(prompt);
settings.innerHTML='<details class="credits74"><summary>Statistiques d’utilisation <span></span></summary>'+
    '<p>Autoriser le comptage des installations actives par jour et par version ? Ce choix est facultatif.</p>'+
    info+controls+'<p role="status"></p></details>';
function render(state,warning){
    const erase=state==='erase';
    prompt.hidden=state!=='ask';
    settings.querySelector('summary span').textContent=state==='on'?'Oui':state==='off'||erase?'Non':'';
    for(const button of settings.querySelectorAll('button')){
        const yes=button.dataset.choice==='yes';
        button.disabled=erase;
        button.setAttribute('aria-pressed',String(yes?state==='on':state==='off'||erase));
        if(!yes)button.textContent=state==='on'?'Retirer et effacer':'Refuser';
    }
    prompt.querySelector('[role=status]').textContent=warning;
    prompt.querySelector('[role=status]').hidden=!warning;
    const status=erase?'Participation arrêtée. Effacement en attente de connexion.':warning;
    settings.querySelector('[role=status]').textContent=status;
    settings.querySelector('[role=status]').hidden=!status;

}
const a=create(root,version,render);
for(const box of [prompt,settings])for(const button of box.querySelectorAll('[data-choice]'))
    button.onclick=()=>a.choose(button.dataset.choice==='yes');
root.MeteoAudience={pause:a.pause,resume:a.resume};
root.addEventListener('online',a.online);
root.addEventListener('storage',e=>{if(!e.key||e.key===key)a.reload();});
root.addEventListener('pagehide',a.pause);
root.addEventListener('pageshow',a.resume);
doc.addEventListener('visibilitychange',()=>doc.hidden?a.pause():a.resume());
a.resume();
})(globalThis);
