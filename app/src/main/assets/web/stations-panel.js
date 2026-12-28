/* Local observations and links to the networks that publish their own readings. */
(function(root){
'use strict';
const minute=60000;
const names=new Intl.Collator('fr',{sensitivity:'base',numeric:true});
const number=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:1});
const hour=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'});
const stamp=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const sources=[
    ['ROMMA','https://www.romma.fr/'],
    ['Infoclimat','https://www.infoclimat.fr/fr/cartes/observations-meteo/temps-reel/temperature/carte-zoomable.html']
];
const coordinates=(lat,lon)=>Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lon)&&Math.abs(lon)<=180;
function distance(point,station){
    if(!coordinates(point?.latitude,point?.longitude))return null;
    const rad=Math.PI/180;
    const d=Math.sin((station.lat-point.latitude)*rad/2)**2+
        Math.cos(point.latitude*rad)*Math.cos(station.lat*rad)*Math.sin((station.lon-point.longitude)*rad/2)**2;
    return 12742*Math.asin(Math.min(1,Math.sqrt(d)));
}
function observations(snapshot,point,now){
    const unique=new Map();
    for(const s of Array.isArray(snapshot?.stations)?snapshot.stations:[]){
        if(!s?.id||!s.name||!s.source||!coordinates(s.lat,s.lon)||!Number.isFinite(s.time)||
            s.time>now+minute||now-s.time>=90*minute||unique.get(s.id)?.time>=s.time)continue;
        unique.set(s.id,s);
    }
    const rows=[];
    for(const s of unique.values()){
        if(!Number.isFinite(s.values?.temp)||s.values.temp < -55||s.values.temp>55||s.tempUse==='excluded')continue;
        rows.push({s,name:s.name,network:String(s.source).split(' · ')[0],km:distance(point,s)});
    }
    return rows.sort((a,b)=>a.km-b.km||names.compare(a.name,b.name)||b.s.time-a.s.time);
}
function directory(romma,infoclimat){
    return sources.flatMap(([network,site],i)=>{
        const list=i?infoclimat:romma;
        return (Array.isArray(list)?list:[]).filter(link=>{
            try{return !!link.name&&new URL(link.url).origin===new URL(site).origin;}catch{return false;}
        }).map(({name,url})=>({name,url,network}));
    });
}
function localFirst(links,place,normalize){
    const town=normalize(place?.name);
    const match=row=>{const name=normalize(row.name);return name===town||name.startsWith(town+' ');};
    if(!town)return links;
    return links.slice().sort((a,b)=>Number(match(b))-Number(match(a))||names.compare(a.name,b.name));
}
function filter(rows,query,network,normalize){
    const terms=normalize(query).split(' ');
    return rows.filter(r=>{
        if(network&&network!==r.network)return false;
        const text=normalize(r.name+' '+(r.s?.source||r.network)+' '+(r.s?.id||''));
        return terms.every(t=>text.includes(t));
    });
}
function create({$,C,escape:esc,icon,liveStations,openDialog,locate}){
    const dialog=document.createElement('dialog');
    dialog.id='stations-dialog';dialog.setAttribute('aria-labelledby','stations-title');
    dialog.innerHTML='<header><h2 id="stations-title">Stations météo</h2>'+
        '<button id="stations-refresh" class="icon-button" aria-label="Actualiser les mesures">'+icon('refresh')+'</button>'+
        '<button id="stations-close" class="icon-button" aria-label="Fermer les stations météo" autofocus>'+icon('close')+'</button></header>'+
        '<div class="stations-mode" role="group" aria-label="Données disponibles">'+
        '<button id="stations-live" aria-pressed="true">Mesures</button><button id="stations-links" aria-pressed="false">Autres réseaux</button></div>'+
        '<div class="search-field">'+icon('search')+'<input id="stations-search" type="search" aria-label="Rechercher une station" placeholder="Station ou commune" autocomplete="off"></div>'+
        '<div class="stations-count"><b id="stations-count" role="status"></b><select id="stations-network" aria-label="Réseau météo"></select></div>'+
        '<div id="stations-list" tabindex="-1"><p id="stations-context"></p><p id="stations-alert" role="status" hidden></p>'+
        '<div id="stations-rows"></div><button id="stations-reset" class="text-button" hidden>Effacer les filtres</button></div>';
    document.body.append(dialog);
    const search=$('stations-search'),network=$('stations-network'),list=$('stations-list'),rows=$('stations-rows');
    const refreshButton=$('stations-refresh'),links=directory(root.MeteoRommaLinks,root.MeteoInfoclimatLinks);
    let point=null,external=false,snapshot=null,busy=false,failed=false,request=0,all=[],visible=[];
    function reading({s,km},index){
        const info=[Number.isFinite(s.alt)?number.format(Math.round(s.alt))+' m':'',km===null?'':km<.1?'< 100 m':number.format(km)+' km',s.outside?'Hors 74':''].filter(Boolean).join(' · ');
        const quality=s.tempUse||root.ObservationField?.tempUse?.(s);
        const age=Math.floor((Date.now()-s.time)/minute);
        const flags=[quality==='indicative'?'Mesure indicative':'',!s.windowEnd&&age>=(quality==='local'?30:60)?'Il y a '+age+' min':''].filter(Boolean);
        const flag=flags.length?'<span class="stations-note">'+flags.join(' · ')+'</span>':'';
        const time=s.windowEnd?hour.format(s.time)+' – '+hour.format(s.windowEnd):stamp.format(s.time).replace(' à ',' · ');
        return '<button class="stations-row" data-reading="'+index+'"><span><b>'+esc(s.name)+'</b><small>'+esc(s.source)+'</small>'+
            (info?'<small>'+esc(info)+'</small>':'')+flag+'</span><span class="stations-value"><b>'+number.format(s.values.temp)+' °C</b>'+
            (s.windowEnd?'<time>':'<time datetime="'+new Date(s.time).toISOString()+'">')+time+'</time></span>'+icon('pin')+'</button>';
    }
    function link(row){
        return '<a class="stations-row" href="'+esc(row.url)+'" rel="noreferrer"><span><b>'+esc(row.name)+'</b><small>'+
            esc(row.network)+'</small></span><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 5H5v14h14v-5M13 4h7v7M20 4 9 15"/></svg></a>';
    }
    function render(reset){
        const top=reset?0:list.scrollTop;
        if(reset)dialog.scrollTop=0;
        const focused=visible[document.activeElement?.dataset?.reading]?.s?.id;
        visible=filter(all,search.value,network.value,C.normalizeSearch);
        const count=visible.length;
        $('stations-count').textContent=count+(external?(count>1?' liens':' lien'):(count>1?' stations':' station'));
        const hint=point?
            'Par distance depuis '+(point.name||'le lieu choisi')+'':'Haute-Savoie et environs';
        if(external)$('stations-context').innerHTML='Ouvrir les relevés sur les sites de '+
            sources.map(([label,site])=>'<a href="'+site+'" rel="noreferrer">'+label+'</a>').join(' et d’')+'.';
        else {
            const outside=visible.filter(row=>row.s.outside).length;
            $('stations-context').textContent=(outside?outside+' hors Haute-Savoie · ':'')+hint;
        }
        // Older versions also cached gaps from the manual snowfall feeds here.
        const missing=(Array.isArray(snapshot?.missing)?snapshot.missing:[])
            .filter(name=>name!=='SLF manuel'&&name!=='MétéoSuisse neige');
        if(Array.isArray(snapshot?.supplementalMissing))missing.push(...snapshot.supplementalMissing);
        const warning=external?'':busy?'Actualisation…':failed?(all.length?'Hors connexion ou service indisponible. Derniers relevés enregistrés.':'Relevés indisponibles.'):
            !all.length?'Aucune température récente.':missing.length?'Relevés manquants · '+missing.join(', '):'';
        $('stations-alert').textContent=warning;$('stations-alert').hidden=!warning;
        const empty=!!all.length&&!count;
        rows.innerHTML=empty?'<p>Aucun résultat pour cette recherche.</p>':visible.map(external?link:reading).join('');
        $('stations-reset').hidden=!empty;
        if(focused)rows.children[visible.findIndex(r=>r.s?.id===focused)]?.focus({preventScroll:true});
        list.scrollTop=top;
    }
    function update(reset){
        all=external?localFirst(links,point,C.normalizeSearch):observations(snapshot,point,Date.now());
        const options=new Set(all.map(r=>r.network));
        const selected=reset?'':network.value;
        if(selected)options.add(selected);
        const markup='<option value="">Tous les réseaux</option>'+[...options].sort(names.compare).map(n=>'<option>'+esc(n)+'</option>').join('');
        if(network.innerHTML!==markup){network.innerHTML=markup;network.value=selected;}
        $('stations-live').setAttribute('aria-pressed',String(!external));
        $('stations-links').setAttribute('aria-pressed',String(external));
        refreshButton.hidden=external;refreshButton.classList.toggle('busy',busy);refreshButton.disabled=busy;
        render(reset);
    }
    async function refresh(force=false){
        if(!dialog.open||external||busy)return;
        const token=++request;
        busy=true;
        if(force||!snapshot)update(false);
        try{
            const next=await liveStations.get(force);
            if(token!==request)return;
            snapshot=next;failed=false;
        }catch{if(token===request)failed=true;}
        finally{if(token===request){busy=false;if(dialog.open&&!external)update(false);}}
    }
    function open(origin){
        point=coordinates(origin?.latitude,origin?.longitude)?origin:null;
        request++;external=false;failed=busy=false;search.value='';snapshot=liveStations.peek();
        openDialog(dialog.id);update(true);return refresh();
    }
    function mode(other){
        if(external===other)return;
        external=other;update(true);
        if(!external)refresh();
    }
    $('stations-live').onclick=()=>mode(false);
    $('stations-links').onclick=()=>mode(true);
    $('stations-close').onclick=()=>dialog.close();
    dialog.onclick=e=>{
        if(e.target!==dialog)return;
        const box=dialog.getBoundingClientRect();
        if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)dialog.close();
    };
    search.oninput=network.onchange=()=>render(true);
    $('stations-reset').onclick=()=>{network.value=search.value='';render(true);};
    refreshButton.onclick=()=>refresh(true);
    rows.onclick=e=>{
        const button=e.target.closest('[data-reading]');
        if(!button||external)return;
        const station=visible[button.dataset.reading]?.s;
        if(station){dialog.close();locate(station);}
    };
    return {open,refresh};
}
const api={create,observations,directory,localFirst,filter,distance};
if(typeof module==='object'&&module.exports)module.exports=api;else root.MeteoStationsPanel=api;
})(globalThis);
