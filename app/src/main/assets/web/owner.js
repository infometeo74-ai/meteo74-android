// Access to the report is enforced by the service. This gesture only keeps
// the entry out of the regular settings UI. No session survives the dialog.
(()=>{
'use strict';
const validDay=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&
    Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const count=n=>Number.isSafeInteger(n)&&n>=0;
function validReport(r){
    return !!r&&validDay(r.date)&&validDay(r.since)&&r.since<=r.date&&
        [r.today,r.week,r.month,r.total].every(count)&&
        Array.isArray(r.days)&&r.days.length===30&&r.days.every((d,i)=>d&&validDay(d.day)&&
            Date.parse(d.day)===Date.parse(r.date)-(29-i)*86400000&&count(d.active)&&count(d.new))&&
        Array.isArray(r.versions)&&r.versions.every(v=>v&&typeof v.version==='string'&&/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(v.version)&&count(v.count));
}
if(typeof module==='object'&&module.exports){module.exports={validReport};return;}

const entry=document.getElementById('owner-entry'),settings=document.getElementById('about-dialog');
if(!entry||!settings)return;
let clicks=0,first=0;
settings.addEventListener('close',()=>{clicks=0;});
entry.addEventListener('click',()=>{
    if(!settings.open||document.hidden||document.getElementById('owner-dialog'))return;
    const now=performance.now();
    if(!clicks||now-first>3000){clicks=0;first=now;}
    if(++clicks===5){clicks=0;open();}
});

function add(parent,tag,cls,text){
    const node=document.createElement(tag);
    if(cls)node.className='owner-'+cls;
    if(text!==undefined)node.textContent=text;
    parent.append(node);return node;
}
const fmt=new Intl.NumberFormat('fr-FR');
const number=n=>fmt.format(n);
// Dates are already Paris calendar days. Never shift them to the phone zone.
const label=(s,long=false)=>new Date(s).toLocaleDateString('fr-FR',
    {timeZone:'UTC',day:'numeric',month:long?'long':'short',year:long?'numeric':undefined});

function report(body,r){
    body.replaceChildren();
    add(body,'p','stamp',label(r.date,true)+' · Heure de Paris');
    add(body,'h3','','Installations participantes');
    const cards=add(body,'dl','cards');
    for(const [title,n] of [['Total',r.total],['Actives ce jour',r.today],['Actives sur 7 j',r.week],['Actives sur 30 j',r.month]]){
        const item=add(cards,'div');
        add(item,'dt','',title);
        add(item,'dd','',number(n));
    }
    const rows=r.days.filter(d=>d.day>=r.since);
    const heading=add(body,'div','row');
    add(heading,'h3','','Évolution');
    add(heading,'span','muted',rows.length===1?'Aujourd’hui':rows.length+' derniers jours');
    const box=add(body,'div','chart');
    const date=add(box,'b','date'),legend=add(box,'div','row');
    const active=add(legend,'span','active'),fresh=add(legend,'span','new');
    const plot=add(box,'div','plot'),axis=add(box,'div','row');
    const high=Math.max(1,...rows.map(d=>d.active));
    const bars=rows.map(d=>{
        const bar=add(plot,'span','bar');
        bar.style.height=(d.active/high*100)+'%';
        if(d.new)add(bar,'i').style.height=(d.new/Math.max(1,d.active)*100)+'%';
        return bar;
    });
    function select(i){
        const d=rows[i];
        date.textContent=label(d.day,true);
        active.textContent=number(d.active)+(d.active>1?' actives':' active');
        fresh.textContent=number(d.new)+(d.new>1?' nouvelles':' nouvelle');
        bars.forEach((b,k)=>b.classList.toggle('picked',i===k));
        return [date.textContent,active.textContent,fresh.textContent].join(', ');
    }
    const last=rows.length-1,description=select(last);
    if(last){
        const slider=add(plot,'input');
        slider.type='range';slider.min=0;slider.max=last;slider.value=last;
        slider.setAttribute('aria-label','Jour du relevé');
        slider.setAttribute('aria-valuetext',description);
        slider.oninput=()=>slider.setAttribute('aria-valuetext',select(slider.valueAsNumber));
        add(axis,'span','',label(rows[0].day));add(axis,'span','','Glisser');add(axis,'span','',label(r.date));
    }else{
        axis.remove();
        if(!r.today){
            plot.remove();
            add(box,'p','empty','Aucune activité enregistrée pour le moment.');
        }
    }
    add(body,'h3','','Versions actives sur 30 jours');
    if(!r.versions.length)add(body,'p','muted','Aucune installation active.');
    for(const v of r.versions){
        const line=add(body,'div','version');
        add(line,'span','','v'+v.version);
        const track=add(line,'span','track');
        add(track,'i').style.width=(100*v.count/Math.max(1,r.month))+'%';
        add(line,'b','',number(v.count));
    }
    add(body,'p','note','Depuis le '+label(r.since,true)+', seules les installations ayant accepté la mesure sont comptées. Une même personne peut avoir plusieurs installations. Chaque version correspond à la dernière signalée par l’installation.');
}

function open(){
    const dialog=document.createElement('dialog');
    dialog.id='owner-dialog';dialog.setAttribute('aria-labelledby','owner-title');
    // Android back closes the first open dialog in document order.
    settings.before(dialog);
    const head=add(dialog,'div','head');
    const title=add(head,'h2','','Accès privé');title.id='owner-title';title.tabIndex=-1;
    const close=add(head,'button','close','×');close.setAttribute('aria-label','Fermer et verrouiller');
    const body=add(dialog,'div','body');
    const field=add(body,'label','','Code propriétaire');
    const input=add(field,'input','code');
    input.type='password';input.autocomplete='off';input.spellcheck=false;
    input.autocapitalize='none';input.placeholder='Collez votre code privé';
    const status=add(body,'p','status');status.setAttribute('role','status');
    const submit=add(body,'button','submit','Afficher les statistiques');
    add(body,'p','muted','L’accès se verrouille à la fermeture, en arrière-plan ou après 5 minutes d’inactivité.');
    let idle,deadline=0,request;
    function lock(){
        clearTimeout(idle);
        request?.abort();request=null;
        input.value='';body.replaceChildren();
        document.removeEventListener('visibilitychange',hide);
        window.removeEventListener('pagehide',lock);
        settings.removeEventListener('close',lock);
        if(dialog.open)dialog.close();
        dialog.remove();
    }
    function hide(){if(document.hidden)lock();}
    function reset(){
        const now=Date.now();
        if(deadline&&now>=deadline)return lock();
        deadline=now+300000;clearTimeout(idle);idle=setTimeout(lock,300000);
    }
    async function read(){
        if(request||!dialog.open||document.hidden)return;
        let code=input.value.trim();input.value='';
        if(!/^[A-Za-z0-9_-]{32}$/.test(code)){
            status.textContent='Collez les 32 caractères du code.';input.focus();return;
        }
        const ctrl=new AbortController();request=ctrl;
        const timer=setTimeout(()=>ctrl.abort(),15000);
        status.textContent='Vérification en cours…';submit.disabled=input.disabled=true;
        try{
            const service=window.MeteoService;
            const pending=fetch(service.base+'meteo74-audience',{
                method:'POST',headers:{...service.headers,'Content-Type':'application/json'},
                cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
                signal:ctrl.signal,body:JSON.stringify({action:'report',code})
            });
            code='';
            const response=await pending;
            if(response.status===401||response.status===403){status.textContent='Accès refusé. Vérifiez votre code.';return;}
            if(!response.ok)throw Error();
            const r=await response.json();
            if(!validReport(r))throw Error();
            if(!dialog.open||document.hidden||request!==ctrl||Date.now()>=deadline)return lock();
            title.textContent='Audience';report(body,r);
            title.focus();
        }catch{
            if(request===ctrl)status.textContent='Statistiques indisponibles. Réessayez plus tard.';
        }finally{
            clearTimeout(timer);
            if(request===ctrl){request=null;submit.disabled=input.disabled=false;}
        }
    }
    close.onclick=lock;submit.onclick=read;
    input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();read();}};
    dialog.addEventListener('close',lock,{once:true});
    dialog.addEventListener('cancel',e=>{e.preventDefault();lock();});
    for(const event of ['pointerdown','keydown','input','scroll'])dialog.addEventListener(event,reset,true);
    settings.addEventListener('close',lock);
    document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',lock);
    dialog.showModal();reset();
}
})();
