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
    ['Infoclimat','https://www.infoclimat.fr/fr/cartes/observations-meteo/temps-reel/temperature/carte-zoomable.html'],
    ['Weather Underground','https://www.wunderground.com/'],
    ['Météo Bonneville','https://meteo-bonneville.github.io/meteo-bonneville/'],
    ['Holfuy','https://holfuy.com/']
];
// Direct navigation only. No private-station values or credentials are imported.
const privateLinks=[
    ['Abondance','IABOND7'],
    ['Annemasse','IANNEM3'],
    ['Domancy','IHAUTESA8'],
    ['Fillière · Aviernoz','IAVIER1'],
    ['Frangy','IFRANG1'],
    ['Les Gets','ILESGETS26'],
    ['Magland','IMAGLA8'],
    ['Megève','IMEGVE45'],
    ['Mieussy','IMIEUS13'],
    ['Mont-Saxonnex','IMONTS40'],
    ['Neuvecelle','INEUVE13'],
    ['Onnion','IONNIO2'],
    ['Saint-Gervais-les-Bains','ISAINTGE537'],
    ['Saint-Jean-de-Sixt','ISAINT6316'],
    ['Sallanches','ISALLA37'],
    ['Sciez','ISCIEZ11'],
    ['Sevrier','ISEVRI5'],
    ['Thyez','ITHYEZ31'],
    ['Vallorcine','IRHNEALP215'],
    ['Verchaix','IVERCH16']
].map(([name,id])=>({name:name+' · '+id,url:'https://www.wunderground.com/dashboard/pws/'+id}));
const coordinates=(lat,lon)=>Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lon)&&Math.abs(lon)<=180;
function distance(point,station){
    if(!coordinates(point?.latitude,point?.longitude))return null;
    const rad=Math.PI/180;
    const d=Math.sin((station.lat-point.latitude)*rad/2)**2+
        Math.cos(point.latitude*rad)*Math.cos(station.lat*rad)*Math.sin((station.lon-point.longitude)*rad/2)**2;
    return 12742*Math.asin(Math.min(1,Math.sqrt(d)));
}
const windFormat=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:2});
const compass=['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSO','SO','OSO','O','ONO','NO','NNO'];
const windOK=v=>Number.isFinite(v)&&v>=0&&v<=350;
function windText({wind,gust,dir}){
    const from=wind>0&&Number.isFinite(dir)&&dir>=0&&dir<=360?compass[Math.round(dir/22.5)%16]:'';
    return {mean:windFormat.format(wind)+' km/h',from,
        peak:Number.isFinite(gust)&&gust>=wind&&gust<=400?'Max. '+windFormat.format(gust)+' km/h':''};
}
function observations(snapshot,point,now,wind=false){
    if(snapshot?.mode==='deferred')return [];
    const unique=new Map();
    for(const s of Array.isArray(snapshot?.stations)?snapshot.stations:[]){
        if(!s?.id||!s.name||!s.source||!coordinates(s.lat,s.lon)||!Number.isFinite(s.time)||
            s.time>now+minute||now-s.time>=90*minute||unique.get(s.id)?.time>=s.time)continue;
        unique.set(s.id,s);
    }
    const rows=[];
    for(const s of unique.values()){
        if(wind?!windOK(s.values?.wind):!Number.isFinite(s.values?.temp)||s.values.temp < -55||s.values.temp>55||s.tempUse==='excluded')continue;
        rows.push({s,name:s.name,network:String(s.source).split(' · ')[0],km:distance(point,s)});
    }
    return rows.sort((a,b)=>a.km-b.km||names.compare(a.name,b.name)||b.s.time-a.s.time);
}
// Historic reports are opt-in and have a dedicated, non-map view.
function delayedRows(snapshot,point,now){
    if(snapshot?.mode!=='deferred'||!Array.isArray(snapshot.stations))return [];
    return snapshot.stations.flatMap(s=>{
        if(!s?.name||!coordinates(s.lat,s.lon)||!Number.isFinite(s.alt)||!Array.isArray(s.readings))return [];
        const series=s.readings.filter(r=>Number.isFinite(r?.time)&&r.time<=now&&now-r.time<8*86400000&&
            Number.isFinite(r.temp)&&Math.abs(r.temp)<=55&&[0,1,9].includes(r.quality)).sort((a,b)=>b.time-a.time);
        if(!series.length)return [];
        return [{s,name:s.name,network:'Météo-France',km:distance(point,s),series}];
    }).sort((a,b)=>a.km-b.km||b.series[0].time-a.series[0].time||names.compare(a.name,b.name));
}
function directory(romma,infoclimat,includePersonal=false){
    const lists=[romma,infoclimat];
    if(includePersonal)lists.push(privateLinks,[{name:'Bonneville · Station personnelle',url:sources[3][1]}],
        [{name:'Les Contamines-Montjoie · Tête de Roselette',url:'https://holfuy.com/fr/weather/1325'}]);
    return sources.flatMap(([network,site],i)=>{
        const list=lists[i];
        return (Array.isArray(list)?list:[]).filter(link=>{
            try{return !!link.name&&new URL(link.url).origin===new URL(site).origin;}catch{return false;}
        }).map(({name,url})=>({name,url,network}));
    });
}
function localFirst(links,place,normalize){
    const town=normalize(place?.name);
    const match=row=>{const name=normalize(row.name);return name===town||name.startsWith(town+' ');};
    if(!town)return links.slice().sort((a,b)=>names.compare(a.name,b.name));
    return links.slice().sort((a,b)=>Number(match(b))-Number(match(a))||names.compare(a.name,b.name));
}
function filter(rows,query,network,normalize){
    const terms=normalize(query).split(' ');
    return rows.filter(r=>{
        if(network==='@74'?r.s?.outside:network&&network!==r.network)return false;
        const text=normalize(r.name+' '+(r.s?.town||'')+' '+(r.s?.source||r.network)+' '+(r.s?.id||''));
        return terms.every(t=>text.includes(t));
    });
}
// A partial regional response does not imply a missing local station.
// Scope messages to the chosen network and avoid naming unrelated sites.
function stationNotice(snapshot,wind,network,query,normalize,windMissing=false){
    const only74=network==='@74',terms=normalize(query||'').trim().split(/\s+/);
    const local=Array.isArray(snapshot?.thermometerGaps)?snapshot.thermometerGaps:null;
    const problems=new Set();
    const accepts=name=>!network||only74||name.split(' · ')[0]===network;
    if(!wind&&local&&accepts('Météo-France')){
        const names=local.filter(name=>terms.every(t=>normalize(name+' Météo-France').includes(t)));
        if(names.length)problems.add('Température indisponible · '+names.slice(0,3).join(', ')+(names.length>3?' et '+(names.length-3)+' autres':''));
    }
    const source=Array.isArray(snapshot?.missing)?snapshot.missing.slice():[];
    if(!wind&&!only74&&Array.isArray(snapshot?.supplementalMissing))source.push(...snapshot.supplementalMissing);
    if(wind&&windMissing)source.push('OpenWindMap');
    for(const name of source){
        const base=String(name).split(' · ')[0];
        if(!accepts(name)||!terms.every(t=>normalize(name).includes(t)))continue;
        if(!wind&&base==='Météo-France'&&local)continue;
        if(only74&&['MétéoSuisse','Vallée d’Aoste','SLF IMIS','Réseaux alpins'].includes(base))continue;
        if(wind?!['FFVL','SLF IMIS','METAR','Météo-France','MétéoSuisse','OpenWindMap'].includes(base):
            ['SLF manuel','MétéoSuisse neige'].includes(base))continue;
        problems.add('Relevés partiels · '+name);
    }
    return [...problems].join(' • ');
}
function create({$,C,escape:esc,icon,liveStations,openDialog,locate}){
    const dialog=document.createElement('dialog');
    dialog.id='stations-dialog';dialog.setAttribute('aria-labelledby','stations-title');
    dialog.innerHTML='<header><h2 id="stations-title">Stations météo</h2>'+
        '<button id="stations-refresh" class="icon-button" aria-label="Actualiser les mesures">'+icon('refresh')+'</button>'+
        '<button id="stations-close" class="icon-button" aria-label="Fermer les stations météo" autofocus>'+icon('close')+'</button></header>'+
        '<div class="stations-mode" role="group" aria-label="Données disponibles">'+
        '<button id="stations-live" aria-pressed="true">Température</button><button id="stations-wind" aria-pressed="false">Vent</button><button id="stations-links" aria-pressed="false">Autres réseaux</button></div>'+
        '<div id="stations-period" role="group" aria-label="Période des températures">'+
        '<button id="stations-current" aria-pressed="true">Récentes</button><button id="stations-deferred" aria-pressed="false">Relevés différés</button></div>'+
        '<div class="search-field">'+icon('search')+'<input id="stations-search" type="search" aria-label="Rechercher une station" placeholder="Station ou commune" autocomplete="off"></div>'+
        '<div class="stations-count"><b id="stations-count" role="status"></b><select id="stations-network" aria-label="Réseau météo"></select></div>'+
        '<div id="stations-list" tabindex="-1"><p id="stations-context"></p><p id="stations-alert" role="status" hidden></p>'+
        '<div id="stations-rows"></div><button id="stations-reset" class="text-button" hidden>Effacer les filtres</button></div>';
    document.body.append(dialog);
    const search=$('stations-search'),network=$('stations-network'),list=$('stations-list'),rows=$('stations-rows');
    const refreshButton=$('stations-refresh'),links=directory(root.MeteoRommaLinks,root.MeteoInfoclimatLinks,true);
    let point=null,external=false,wind=false,snapshot=null,busy=false,failed=false,request=0,all=[],visible=[];
    let extra=null,windFailed=false,deferred=false;
    function historyRow({s,km,series}){
        const first=series[0];
        const stampAt=t=>stamp.format(t).replace(' à ',' · ');
        const dist=km===null?'':' · '+number.format(km)+' km';
        return '<details class="stations-history"><summary class="stations-row"><span><b>'+esc(s.name)+'</b>'+
            '<small>'+number.format(s.alt)+' m'+dist+'</small><small>'+series.length+(series.length>1?' relevés':' relevé')+'</small></span>'+
            '<span class="stations-value"><b>'+number.format(first.temp)+' °C</b><time>'+stampAt(first.time)+'</time></span>'+icon('chevron')+'</summary>'+
            '<div>'+series.map(r=>'<p><time>'+stampAt(r.time)+'</time><b>'+number.format(r.temp)+' °C</b></p>').join('')+'</div></details>';
    }
    function reading({s,km},index){
        const info=[Number.isFinite(s.alt)?number.format(Math.round(s.alt))+' m':'',km===null?'':km<.1?'< 100 m':number.format(km)+' km',s.outside?'Hors 74':''].filter(Boolean).join(' · ');
        const quality=wind?'wind':s.tempUse||root.ObservationField?.tempUse?.(s);
        const age=Math.floor((Date.now()-s.time)/minute);
        const flags=[quality==='indicative'?'Mesure indicative':'',!s.windowEnd&&age>=(wind||quality==='local'?30:60)?'Il y a '+age+' min':''].filter(Boolean);
        const flag=flags.length?'<span class="stations-note">'+flags.join(' · ')+'</span>':'';
        const time=s.windowEnd?hour.format(s.time)+' – '+hour.format(s.windowEnd):stamp.format(s.time).replace(' à ',' · ');
        const w=wind&&windText(s.values);
        const area=s.town&&!s.name.includes(s.town)?'<small>'+esc(s.town)+'</small>':'';
        const source=s.source+(w?.from?' · '+w.from:'');
        return '<button class="stations-row" data-reading="'+index+'"><span><b>'+esc(s.name)+'</b>'+area+'<small>'+esc(source)+'</small>'+
            (info?'<small>'+esc(info)+'</small>':'')+flag+'</span><span class="stations-value"><b>'+(wind?w.mean:number.format(s.values.temp)+' °C')+'</b>'+
            (w?.peak?'<small>'+w.peak+'</small>':'')+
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
        if(deferred)$('stations-context').textContent='Météo-France · Relevés différés sur 8 jours, en heure de Paris. Touche un poste pour voir les mesures publiées.';
        else if(external)$('stations-context').textContent='Ouvre la page du réseau. Vérifie la date du dernier relevé.';
        else {
            const outside=visible.filter(row=>row.s.outside).length;
            const context=$('stations-context');
            context.textContent=point?hint:(count-outside)+' en Haute-Savoie'+(outside?' · '+outside+' hors 74':'');
            if(wind){
                const total=visible.filter(row=>row.s.source==='OpenWindMap').length;
                context.insertAdjacentHTML('beforeend','<br>'+total+' balise'+(total===1?'':'s')+' © <a href="https://openwindmap.org" rel="noreferrer">contributeurs OpenWindMap</a> · 4 min');
            }
        }
        const warning=external?'':busy?'Actualisation…':failed&&!wind?(all.length?'Hors connexion ou service indisponible. Derniers relevés enregistrés.':'Relevés indisponibles.'):
            deferred?(all.length?'':'Aucun relevé différé sur 8 jours.'):
            !all.length?(wind?'Aucun relevé de vent récent.':'Aucune température récente.'):
            wind&&(failed||windFailed)?'Actualisation incomplète · '+[failed?'stations météo':'',windFailed?'OpenWindMap':''].filter(Boolean).join(', ')+'. Vérifier les heures de mesure.':stationNotice(snapshot,wind,network.value,search.value,C.normalizeSearch,extra?.missing?.length);
        $('stations-alert').textContent=warning;$('stations-alert').hidden=!warning;
        const empty=!!all.length&&!count;
        rows.innerHTML=empty?'<p>Aucun résultat pour cette recherche.</p>':visible.map(external?link:deferred?historyRow:reading).join('');
        $('stations-reset').hidden=!empty;
        if(focused)rows.children[visible.findIndex(r=>r.s?.id===focused)]?.focus({preventScroll:true});
        list.scrollTop=top;
    }
    function update(reset){
        const data=wind?{stations:[...(extra?.stations||[]),...(snapshot?.stations||[])]}:snapshot;
        all=external?localFirst(links,point,C.normalizeSearch):deferred?delayedRows(data,point,Date.now()):observations(data,point,Date.now(),wind);
        $('stations-period').hidden=external||wind;
        $('stations-deferred').setAttribute('aria-pressed',String(deferred));
        $('stations-current').setAttribute('aria-pressed',String(!deferred));
        network.hidden=deferred;
        if(!deferred&&!external&&!point)all.sort((a,b)=>Number(!!a.s.outside)-Number(!!b.s.outside));
        const options=new Set(all.map(r=>r.network));
        const selected=reset?'':network.value;
        if(selected&&selected!=='@74')options.add(selected);
        const area=external||deferred?'':'<option value="@74">Haute-Savoie</option>';
        const markup='<option value="">Tous les réseaux</option>'+area+[...options].sort(names.compare).map(n=>'<option>'+esc(n)+'</option>').join('');
        if(network.innerHTML!==markup){network.innerHTML=markup;network.value=selected;}
        $('stations-live').setAttribute('aria-pressed',String(!external&&!wind));
        $('stations-wind').setAttribute('aria-pressed',String(wind));
        $('stations-links').setAttribute('aria-pressed',String(external));
        refreshButton.hidden=external;refreshButton.classList.toggle('busy',busy);refreshButton.disabled=busy;
        render(reset);
    }
    async function refresh(force=false){
        if(!dialog.open||external||busy)return;
        if(deferred&&!force&&snapshot&&Date.now()-snapshot.retrievedAt<60*minute&&all.length)return;
        const token=++request;
        busy=true;
        if(force||!snapshot||wind&&!extra)update(false);
        async function read(isWind){
            try{
                const next=await (deferred?liveStations.getDeferred(force):isWind?liveStations.getWind(force):liveStations.get(force));
                if(token!==request)return;
                if(isWind){extra=next;windFailed=false;}
                else {snapshot=next;failed=false;}
            }catch{
                if(token!==request)return;
                if(isWind)windFailed=true;else failed=true;
            }
            if(wind&&dialog.open)update(false);
        }
        try{await Promise.all(wind?[read(true),read(false)]:[read(false)]);}
        finally{if(token===request){busy=false;if(dialog.open&&!external)update(false);}}
    }
    function open(origin,windMode=false){
        point=coordinates(origin?.latitude,origin?.longitude)?origin:null;
        search.value='';openDialog(dialog.id);return mode(windMode?'wind':'live',true);
    }
    function mode(key,opening=false){
        if(!opening&&deferred===(key==='deferred')&&external===(key==='links')&&wind===(key==='wind'))return;
        request++;external=key==='links';wind=key==='wind';
        deferred=key==='deferred';
        failed=windFailed=busy=false;snapshot=deferred?liveStations.peekDeferred():liveStations.peek();extra=liveStations.peekWind?.();
        update(true);
        if(!external)return refresh();
    }
    $('stations-deferred').onclick=()=>mode('deferred');
    $('stations-current').onclick=()=>mode('live');
    $('stations-live').onclick=()=>mode('live');
    $('stations-wind').onclick=()=>mode('wind');
    $('stations-links').onclick=()=>mode('links');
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
        if(station){dialog.close();locate(station,wind?'wind':'temp');}
    };
    return {open,refresh};
}
const api={create,stationNotice,observations,delayedRows,windText,directory,localFirst,filter,distance};
if(typeof module==='object'&&module.exports)module.exports=api;else root.MeteoStationsPanel=api;
})(globalThis);
