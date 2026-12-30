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
let clicks=0,first=0,sequence=0;
function nextId(){return sequence=sequence>=2147483647?1:sequence+1;}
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
    add(body,'h3','','Installations estimées');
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
    add(body,'p','note','Mesure depuis le '+label(r.since,true)+'. Ces estimations agrégées ne contiennent aucun identifiant unique. Une réinstallation peut être comptée à nouveau. Les personnes qui désactivent la mesure ne sont plus comptées lors de leurs prochaines ouvertures.');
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
    const bridge=window.Meteo74Owner;
    let idle,deadline=0,pending,timeout,closed=false;
    const validState=r=>['paired','canBio','bio'].every(k=>typeof r[k]==='boolean');
    const fallback='Accès indisponible. Réessayez plus tard.';
    function clear(){
        for(const node of body.querySelectorAll('input[type="password"]'))node.value='';
        body.replaceChildren();
    }
    function cancel(){
        try{bridge?.postMessage(JSON.stringify({id:nextId(),action:'cancel'}));}catch{}
    }
    function lock(){
        if(closed)return;
        closed=true;pending=null;
        clearTimeout(idle);clearTimeout(timeout);
        clear();
        if(bridge){
            if(bridge.onmessage===receive)bridge.onmessage=null;
            cancel();
        }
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
    function error(text){
        clear();title.textContent='Accès privé';
        add(body,'p','muted',text).setAttribute('role','status');
    }
    function send(action,fields){
        if(pending||closed||!dialog.open||document.hidden)return;
        if(Date.now()>=deadline)return lock();
        const id=nextId();
        // Keep only the request ID and kind. Never retain the PIN, activation
        // code, or a token for reopening the private screen in JavaScript.
        pending={id,action};
        clear();
        add(body,'p','muted',action==='bio'?'Confirmez votre identité sur Android.':'Vérification en cours…').setAttribute('role','status');
        timeout=setTimeout(()=>{
            if(pending?.id!==id)return;
            pending=null;cancel();error(fallback);
        },90000);
        try{bridge.postMessage(JSON.stringify({id,action,...fields}));}
        catch{pending=null;clearTimeout(timeout);error(fallback);}
    }
    function receive(event){
        if(closed||!pending)return;
        if(!dialog.open||!settings.open||document.hidden||Date.now()>=deadline)return lock();
        let reply;
        try{reply=JSON.parse(event.data);}catch{return;}
        if(!reply||reply.id!==pending.id)return;
        const {action}=pending;
        pending=null;clearTimeout(timeout);
        if(!validState(reply))return error(fallback);
        if(action==='forget'){
            if(reply.status==='ok'&&!reply.paired)return lock();
            return error('Impossible d’oublier ce téléphone. Réessayez.');
        }
        if(action==='state'){
            if(reply.status==='ok')return form(reply);
            return error(fallback);
        }
        if(reply.status!=='ok'){
            const messages={
                refused:'Accès refusé. Vérifiez vos codes.',
                limited:'Trop de tentatives. Réessayez dans 15 minutes.',
                cancelled:'Authentification annulée.',
                unavailable:'Biométrie indisponible. Utilisez votre code PIN.'
            };
            return form(reply,messages[reply.status]||fallback);
        }
        if(!reply.paired||!validReport(reply.report))return error(fallback);
        title.textContent='Audience';
        report(body,reply.report);
        title.focus();
        const forget=add(body,'button','forget','Oublier ce téléphone');
        forget.onclick=()=>{
            forget.remove();
            const check=add(body,'div','confirm');
            add(check,'p','','Le code privé sera de nouveau nécessaire sur ce téléphone. Les statistiques resteront disponibles.');
            const row=add(check,'div','row');
            const stay=add(row,'button','stay','Annuler');
            stay.onclick=()=>{check.remove();body.append(forget);forget.focus();};
            add(row,'button','erase','Oublier').onclick=()=>send('forget');
            stay.focus();
        };
    }
    function form(state,message=''){
        clear();
        const {paired,canBio,bio}=state;
        const field=(text,cls,hint)=>{
            const label=add(body,'label','field',text);
            const el=add(label,'input',cls);
            el.type='password';el.autocomplete='off';el.spellcheck=false;
            el.autocapitalize='none';el.placeholder=hint;
            return el;
        };
        let code,enable;
        if(!paired){
            add(body,'p','intro','Pour associer ce téléphone, collez une fois votre code privé puis saisissez votre code PIN.');
            code=field('Code privé','code','32 caractères');
        }else if(bio&&canBio){
            add(body,'button','bio','Utiliser la biométrie').onclick=()=>send('bio');
        }
        const pin=field(paired&&bio&&canBio?'Ou code PIN':'Code PIN','pin','6 chiffres');
        pin.inputMode='numeric';pin.maxLength=6;
        if(!bio&&canBio){
            const option=add(body,'label','option');
            enable=add(option,'input','enable');enable.type='checkbox';
            add(option,'span','','Activer le déverrouillage biométrique');
            add(body,'p','muted','Android autorisera les empreintes ou autres données biométriques fortes déjà enregistrées sur ce téléphone.');
        }
        const status=add(body,'p','status',message);status.setAttribute('role','status');
        const submit=add(body,'button','submit',paired?'Afficher les statistiques':'Associer ce téléphone');
        submit.onclick=()=>{
            if(code&&!/^[A-Za-z0-9_-]{32}$/.test(code.value.trim())){
                status.textContent='Collez les 32 caractères du code privé.';code.focus();return;
            }
            if(!/^\d{6}$/.test(pin.value)){
                status.textContent='Le code PIN doit contenir 6 chiffres.';pin.focus();return;
            }
            send('pin',{pin:pin.value,code:code?.value.trim()||'',enable:!!enable?.checked});
        };
        if(code)code.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();pin.focus();}};
        pin.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();submit.onclick();}};
        add(body,'p','muted','Verrouillage à la fermeture, en arrière-plan ou après 5 minutes d’inactivité.');
    }
    close.onclick=lock;
    dialog.addEventListener('close',lock,{once:true});
    dialog.addEventListener('cancel',e=>{e.preventDefault();lock();});
    for(const event of ['pointerdown','keydown','input','scroll'])dialog.addEventListener(event,reset,true);
    settings.addEventListener('close',lock);
    document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',lock);
    dialog.showModal();reset();
    if(typeof bridge?.postMessage!=='function')return error('Ouvrez cet espace dans l’application Android Météo74 à jour.');
    bridge.onmessage=receive;
    send('state');
}
})();
