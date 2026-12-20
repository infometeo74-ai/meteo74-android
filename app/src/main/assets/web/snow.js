/* Météo74 · directory, station observations and altitude-specific forecasts. */
(function(root) {
'use strict';
const zone = 'Europe/Paris';
const dayFormatter = new Intl.DateTimeFormat('fr-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
const stampDay = epoch => dayFormatter.format(epoch);
const number = value => Number.isFinite(value) ? value.toLocaleString('fr-FR',{maximumFractionDigits:1}) : '—';
const normalize = (root.MeteoCore || require('./core.js')).normalizeSearch;
function matches(station, region, query) {
    const terms = normalize(query).split(' ').filter(Boolean);
    const haystack = normalize([station.name,region,station.domain,...station.areas.flatMap(a=>[a.name,a.landmark,a.summit])].join(' '));
    return terms.every(t=>haystack.includes(t) || haystack.replace(/ /g,'').includes(t));
}
function forecastURL(points, daily) {
    const q = new URLSearchParams({timezone:zone,timeformat:'unixtime',forecast_days:daily?'5':'1',
        current:'temperature_2m,weather_code,is_day,snow_depth,cloud_cover,cloud_cover_low,direct_normal_irradiance,precipitation,rain,showers,snowfall,wind_speed_10m,wind_gusts_10m',
        latitude:points.map(p=>p[0]).join(','),longitude:points.map(p=>p[1]).join(','),elevation:points.map(p=>p[2]).join(',')});
    if(daily){
        q.set('daily','weather_code,temperature_2m_min,temperature_2m_max,snowfall_sum,precipitation_sum');
        q.set('hourly','cloud_cover,cloud_cover_low,is_day,sunshine_duration');
    }
    return 'https://api.open-meteo.com/v1/forecast?'+q;
}
const openCount=v=>v.total==null?number(v.open):number(v.open)+' / '+number(v.total);
const pointKey = p => p.join(',');
const minute=60000;
const recent = (entry,ms) => Number.isFinite(entry?.at) && Date.now()-entry.at>=0 && Date.now()-entry.at<ms &&
    stampDay(entry.at)===stampDay(Date.now());
const currentValid = cur => Number.isFinite(cur?.time) && cur.time*1000<=Date.now()+15*minute &&
    Date.now()-cur.time*1000<60*minute;
const recentWeather = entry => recent(entry,20*minute) && currentValid(entry.value?.current);
const delayed = r => r?.stale||!!r?.checked_at&&!(Date.parse(r.checked_at)>Date.now()-90*minute&&Date.parse(r.checked_at)<=Date.now()+minute);
const todayReport = r => r?.date===stampDay(Date.now())&&!delayed(r);
const reportTTL = row => row?.value?.stale?5*minute:15*minute;
function freshBulletin(r) {
    if (!r?.date || r.date>stampDay(Date.now())) return false;
    const age=Date.now()-Date.parse(r.date+'T12:00:00Z');
    return Number.isFinite(age) && age>=-86400000 && age<=3*86400000;
}
function create({$,C,storage,icon,weather,escape:esc,fetchJSON,catalog,service,isPinned,pinStation,goHome,observations}) {
    function checkedLabel(r) {
        const t=Date.parse(r?.checked_at);
        return Number.isFinite(t)?'Dernière vérification le '+C.date(t/1000,zone,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+'.':'';
    }
    const {stations,regions}=catalog;
    const byId=new Map(stations.map(s=>[s.id,s]));
    const expanded={alpin:new Set([0]),fond:new Set([0])};
    const regionOrder=regions.map((_,i)=>i);
    let kind=storage.get('snow.kind','alpin')==='fond'?'fond':'alpin';
    let fromHome=false, homeRequest=null, active=false, selected=null, area=0, level=0, listY=0;
    let lifetime=null, observer=null, timer=0;
    const visible=new Set(), attempted=new Set(), forcePreview=new Set(), pendingReports=new Map();
    const weatherCache=new Map(), reportCache=new Map();
    let detailData=null, loadingWeather=false, loadingReport=false;
    let weatherError=false, reportError=false;
    const formatter=new Intl.DateTimeFormat('fr-FR',{weekday:'short',day:'numeric',month:'short',timeZone:zone});
    const formatDate=d=>C.date(Date.parse(d+'T12:00:00Z')/1000,zone,{day:'numeric',month:'short',year:'numeric'});
    const getCache=(map,prefix,key)=>{
        if (!map.has(key)) map.set(key,storage.get('snow.'+prefix+'.'+key,null));
        return map.get(key);
    };
    function save(map,prefix,key,value) {
        const entry={at:Date.now(),value};
        map.set(key,entry); storage.set('snow.'+prefix+'.'+key,entry);
        return entry;
    }
    const getWeather=point=>getCache(weatherCache,'point',pointKey(point));
    const getReport=s=>getCache(reportCache,'report2',s.id);
    function resetRequests(){
        lifetime?.abort();
        lifetime=new AbortController();
        observer?.disconnect(); observer=null;
        clearTimeout(timer);visible.clear();attempted.clear();forcePreview.clear();
    }
    function rangeLabel(s){
        if(s.kind==='fond')return number(s.areas[0].points[0][2])+' m';
        const low=Math.min(...s.areas.map(a=>a.points[0][2]));
        const highest=s.areas.reduce((best,a)=>a.points[1][2]>best.points[1][2]?a:best);
        return number(low)+' – '+(highest.approx?'≈ ':'')+number(highest.points[1][2])+' m';
    }
    let summary=storage.get('snow.directory.v1',null),summaryRequest=null,summaryError=false;
    // Publication date identifies the edition. checked_at distinguishes changes during the day.
    function newerReport(a,b){
        if(!a || !freshBulletin(a))return false;
        if(!freshBulletin(b))return true;
        if(a.date!==b.date)return a.date>b.date;
        return Date.parse(a.checked_at)>(Date.parse(b.checked_at)||0);
    }
    function bestReport(station){
        const list=summary?.value?.[station.id],entry=getReport(station),local=entry?.value;
        if(!local||newerReport(list,local))return list;
        return local;
    }
    async function loadSummaries(force=false){
        if(summaryRequest||(!force&&recent(summary,15*minute)))return;
        const ctl=new AbortController();summaryRequest=ctl;
        try{
            const data=await fetchJSON(service.base+'meteo74-neige?mode=directory',ctl.signal,15000,service.headers);
            if(ctl.signal.aborted)return;
            const rows=data.reports?.filter(r=>byId.has(r?.station_id));
            if(!rows?.length)throw Error('Bulletins indisponibles');
            summary={at:Date.now(),value:Object.fromEntries(rows.map(r=>[r.station_id,r]))};
            storage.set('snow.directory.v1',summary);
            summaryError=false;
        }catch{if(!ctl.signal.aborted)summaryError=true;}
        finally{if(summaryRequest===ctl){
            summaryRequest=null;
            if(active&&!selected)$('snow-groups').querySelectorAll('details[open] [data-station]').forEach(paintPreview);
            else if(selected)paintReport();
        }}
    }
    function paintPreview(button) {
        const s=byId.get(button.dataset.station),cur=getWeather(s.areas[0].points[0])?.value?.current;
        const fresh=currentValid(cur);
        const temp=button.querySelector('.snow-preview-temp');
        temp.innerHTML=fresh&&Number.isFinite(cur.temperature_2m)?weather(cur.weather_code,!!cur.is_day,cur.cloud_cover,cur.precipitation,cur)+'<b>'+Math.round(cur.temperature_2m)+'°</b>':'';
        const r=bestReport(s),parts=[];
        const chip=(sym,label)=>'<span>'+icon(sym)+esc(label)+'</span>';
        if(freshBulletin(r)){
            const points=(r.snow||[]).filter(x=>Number.isFinite(x.cm)&&Number.isFinite(x.altitude)).sort((a,b)=>a.altitude-b.altitude);
            for(const pt of points.length>1?[points[0],points.at(-1)]:points)
                parts.push(chip('snowflake',number(pt.cm)+' cm à '+number(pt.altitude)+' m'));
            if(parts.length&&!todayReport(r))parts.push(chip('calendar',formatDate(r.date)));
        }
        if(todayReport(r)){
            if(r.km&&Number.isFinite(r.km.open))parts.push(chip('tracks',openCount(r.km)+' km ouverts'));
            else if(r.trails&&Number.isFinite(r.trails.open))parts.push(chip('tracks',openCount(r.trails)+' pistes ouvertes'));
            else if(r.lifts&&Number.isFinite(r.lifts.open))parts.push(chip('tracks',openCount(r.lifts)+' remontées'));
            else if(r.areaStatus)parts.push(chip('mountain',r.areaStatus==='open'?'Domaine ouvert':'Domaine fermé'));
        }
        if(!parts.length&&r?.seasonStart>=stampDay(Date.now()))parts.push(chip('calendar','Ouverture prévue le '+formatDate(r.seasonStart)));
        const extra=button.querySelector('.snow-preview-extra');
        if(delayed(r))parts.push('<small>'+esc(checkedLabel(r)||'Bulletin enregistré')+'</small>');
        else if(summaryError)parts.push('<small>'+(r?.date?'Bulletin enregistré du '+esc(formatDate(r.date)):'Bulletin indisponible')+'</small>');
        extra.innerHTML=parts.join('')||'<small>'+(r?.date&&!todayReport(r)?'Bulletin du '+esc(formatDate(r.date)):s.report?'Enneigement et ouverture non communiqués':'Bulletin non publié')+'</small>';
    }
    async function bulletin(s, signal, force=false) {
        const cache=getReport(s);
        if (!force && recent(cache,reportTTL(cache)) && !newerReport(summary?.value?.[s.id],cache.value)) return cache;
        const pending=pendingReports.get(s.id);
        if (pending && !pending.signal.aborted) return pending.task;
        const task=fetchJSON(service.base+'meteo74-neige?station='+encodeURIComponent(s.id),signal,15000,service.headers)
            .then(data=>{
                if (!Array.isArray(data.snow)) throw Error('Bulletin illisible');
                if (signal.aborted) return cache;
                if (newerReport(cache?.value,data)) throw Error('Bulletin antérieur');
                return save(reportCache,'report2',s.id,data);
            }).finally(()=>{if(pendingReports.get(s.id)?.task===task)pendingReports.delete(s.id);});
        pendingReports.set(s.id,{task,signal});
        return task;
    }
    async function batchWeather(points, daily, signal) {
        const response=await fetchJSON(forecastURL(points,daily),signal,16000);
        const rows=Array.isArray(response)?response:[response];
        if(signal.aborted)return;
        const received=new Set();
        rows.forEach((row,index)=>{
            const i=row?.location_id??index;
            if(!Number.isInteger(i)||!points[i]||received.has(i)||!currentValid(row?.current))return;
            if(row.location_id==null && rows.length!==points.length)return;
            const key=pointKey(points[i]);
            const old=getWeather(points[i]);
            if(currentValid(old?.value?.current)&&old.value.current.time>row.current.time)return;
            if(daily&&(!Array.isArray(row.daily?.time)||!Number.isFinite(row.daily.time[0])||
                stampDay(row.daily.time[0]*1000)!==stampDay(Date.now())))return;
            // A summary refresh must not give an old five-day forecast a new timestamp.
            const dayData=daily?{...row.daily,sky:row.daily.time.map((_,n)=>C.dailyClouds(row,n))}:old?.value?.daily;
            const value={current:row.current,daily:dayData,dailyAt:daily?Date.now():old?.value?.dailyAt};
            save(weatherCache,'point',key,value);
            received.add(i);
        });
        if(received.size!==points.length)throw Error('Météo incomplète ou périmée');
    }
    let listBusy=null;
    async function previews() {
        const owner=lifetime, signal=owner.signal;
        if (listBusy===owner || !active || selected || document.hidden) return;
        listBusy=owner;
        try {
            while (!signal.aborted) {
                const buttons=[...visible].filter(b=>!attempted.has(b.dataset.station)).slice(0,6);
                if (!buttons.length) break;
                buttons.forEach(b=>attempted.add(b.dataset.station));
                const rows=buttons.map(b=>byId.get(b.dataset.station));
                const points=rows.filter(s=>forcePreview.delete(s.id)||!recentWeather(getWeather(s.areas[0].points[0]))).map(s=>s.areas[0].points[0]);
                const update=b=>{if(!signal.aborted&&b.isConnected)paintPreview(b);};
                if(points.length){
                    try{await batchWeather(points,false,signal);}catch{/* Keep the last valid points. */}
                }
                buttons.forEach(update);
            }
        } finally {if(listBusy===owner)listBusy=null;}
    }
    function watchVisible() {
        observer?.disconnect();visible.clear();clearTimeout(timer);
        const nodes=[...$('snow-groups').querySelectorAll('details[open] [data-station]')];
        nodes.forEach(paintPreview);
        if (!('IntersectionObserver' in root)) {
            nodes.forEach(b=>visible.add(b));timer=setTimeout(previews,70);return;
        }
        observer=new IntersectionObserver(entries=>{
            entries.forEach(e=>{if(e.isIntersecting)visible.add(e.target);else visible.delete(e.target);});
            clearTimeout(timer);timer=setTimeout(previews,85);
        },{rootMargin:'90px 0px'});
        nodes.forEach(n=>observer.observe(n));
    }
    function directory() {
        selected=null;
        $('summit-credit').replaceChildren();
        resetRequests();$('snow-detail').hidden=true;$('snow-directory').hidden=false;
        const query=$('snow-search').value.trim();
        const shown=stations.filter(s=>s.kind===kind && matches(s,regions[s.region],query));
        for(const tab of document.querySelectorAll('[data-ski]'))tab.setAttribute('aria-pressed',String(tab.dataset.ski===kind));
        $('snow-empty').hidden=shown.length>0;
        $('snow-groups').innerHTML=regionOrder.map(i=>{
            const rows=shown.filter(s=>s.region===i).sort((a,b)=>a.name.localeCompare(b.name,'fr'));
            if (!rows.length) return '';
            const cards=rows.map(s=>'<button class="snow-row" data-station="'+s.id+'"><span class="snow-row-copy"><b>'+esc(s.name)+'</b><small>'+esc(rangeLabel(s))+'</small></span><span class="snow-preview-temp"></span>'+icon('chevron')+'<span class="snow-preview-extra"></span></button>').join('');
            return '<details class="snow-group" data-region="'+i+'"'+(query||expanded[kind].has(i)?' open':'')+'><summary><span>'+esc(regions[i])+'</span><small>'+rows.length+'</small>'+icon('chevron')+'</summary><div>'+cards+'</div></details>';
        }).join('');
        for (const g of $('snow-groups').querySelectorAll('details'))g.ontoggle=()=>{
            if(!active || selected || !g.isConnected)return;
            if(!query){const id=Number(g.dataset.region);if(g.open)expanded[kind].add(id);else expanded[kind].delete(id);}
            watchVisible();
        };
        observations.resorts(shown,s=>detail(s),query);loadSummaries();watchVisible();
    }
    const metric=(title,value)=>'<div><small>'+esc(title)+'</small><strong>'+esc(value)+'</strong></div>';
    function paintConditions() {
        if (!selected)return;
        const a=selected.areas[area],p=a.points[level];
        const row=getWeather(p)?.value,cur=row?.current;
        const stale=cur && !currentValid(cur);
        const controls=$('snow-levels');
        controls.innerHTML=a.points.map((pt,i)=>'<button data-level="'+i+'" aria-pressed="'+(i===level)+'">'+(a.points.length===1?'Repère météo':i?'Sommet des pistes':'Départ')+' · '+(i&&a.approx?'≈ ':'')+number(pt[2])+' m</button>').join('');
        if (a.points.length===1){controls.firstElementChild.disabled=true;controls.firstElementChild.classList.add('single');}
        const source=catalog.summitSources[a.reference];
        const credit=$('summit-credit');credit.replaceChildren();
        if(source){const link=document.createElement('a');link.href=source;link.textContent='Référence du secteur';credit.append(link,document.createTextNode('. '));}
        const condition=cur?C.condition(cur.weather_code,cur.is_day===1,cur.cloud_cover,cur.precipitation,cur).label:'';
        const value=Number.isFinite(cur?.temperature_2m)?Math.round(cur.temperature_2m)+'°':'—';
        const picture=cur?weather(cur.weather_code,cur.is_day===1,cur.cloud_cover,cur.precipitation,cur):'';
        const status=cur?(stale?'Dernières données · ':'')+C.date(cur.time,zone,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):
            loadingWeather?'Chargement de la météo…':'Météo indisponible';
        $('snow-current').innerHTML='<div class="snow-current"><div><strong>'+value+'</strong><b>'+esc(condition)+'</b></div>'+picture+'</div><div class="snow-context"><span>'+esc(level?a.summit:a.landmark)+'</span><span>'+esc(status)+'</span></div>';
        const daily=row?.daily;
        const ids=(daily?.time||[]).map((t,i)=>({t,i})).filter(({t})=>stampDay(t*1000)>=stampDay(Date.now()));
        const retry='<button class="text-button" data-snow-retry="weather">Réessayer</button>';
        const err=weatherError?'<p class="snow-note">Actualisation météo indisponible. '+retry+'</p>':'';
        $('snow-days').innerHTML=ids.length?'<div class="snow-day-legend"><span>Jour</span><span>Min. / max.</span><span>Neige prévue</span></div>'+ids.map(({t,i})=>{
            const lo=daily.temperature_2m_min?.[i],hi=daily.temperature_2m_max?.[i],cm=daily.snowfall_sum?.[i];
            const sky=daily.sky?.[i],code=daily.weather_code?.[i];
            const lowSky=[0,1,2,3].includes(code)&&C.hasLowCloudLayer(sky?.total,sky?.low);
            const picture=weather(code,true,sky?.total,daily.precipitation_sum?.[i],
                {cloud_cover_low:lowSky?sky.low:null,sunnyBreaks:sky?.sunnyBreaks,snowfall:cm});
            return '<div class="snow-day"><span>'+picture+'<b>'+esc(formatter.format(t*1000))+'</b></span><span>'+number(lo)+'° / '+number(hi)+'°</span><span>'+number(cm)+(Number.isFinite(cm)?' cm':'')+'</span></div>';
        }).join('')+err:'<p class="snow-note">'+(loadingWeather?'Chargement des prévisions…':weatherError?'Prévisions indisponibles. '+retry:'Aucune prévision récente pour ce point.')+'</p>';
        // Estimates always refer to the currently selected forecast point.
        const depth=cur?.snow_depth;
        detailData=Number.isFinite(depth)&&depth>=0&&!stale?{cm:Math.round(depth*100),alt:p[2]}:null;
        paintReport();
    }
    function paintReport() {
        if (!selected)return;
        const r=bestReport(selected);
        const valid=freshBulletin(r),today=todayReport(r);
        const cells=[];
        if (today && r.km) cells.push(metric('Kilomètres ouverts',openCount(r.km)+' km'));
        if (today && r.trails) cells.push(metric(r.trails.listed?'Pistes listées ouvertes':'Pistes ouvertes',openCount(r.trails)));
        if (today && r.lifts) cells.push(metric(r.lifts.listed?'Remontées listées ouvertes':'Remontées ouvertes',openCount(r.lifts)));
        if(today && r.areaStatus)cells.push(metric('Domaine',r.areaStatus==='open'?'Ouvert':'Fermé'));
        const measured=valid?(r.snow||[]):[];
        const depths=measured.map(pt=>metric('Neige · '+pt.name+(pt.altitude?' · '+number(pt.altitude)+' m':''),number(pt.cm)+' cm'));
        if (!depths.length && detailData) depths.push(metric('Neige au sol estimée · '+number(detailData.alt)+' m',number(detailData.cm)+' cm'));
        let message='';
        if (loadingReport && !r) message='Recherche du bulletin…';
        else if (r?.date && !valid) message='Bulletin du '+formatDate(r.date)+'.';
        else if(valid && (cells.length || measured.length)) message=(r.dateKind==='consulted'?'État consulté le ':'Bulletin du ')+formatDate(r.date)+(r.scope?' · '+r.scope:'')+'.';
        else if(selected.report) message='Le domaine n’a pas publié de chiffres récents.';
        if(reportError||delayed(r))message='Actualisation du bulletin indisponible. '+message;
        if(r?.checked_at)message+=' '+checkedLabel(r);
        const status=!cells.length&&!loadingReport?'Ouvertures du jour non communiquées.':'';
        const plan=r?.plan;
        const planned=plan && plan.through>=stampDay(Date.now())?
            '<div class="snow-plan"><strong>Préouverture annoncée</strong><span>'+esc(formatDate(plan.from)+' – '+formatDate(plan.through))+'</span>'+
            (plan.sectors?'<span>'+esc(plan.sectors)+'</span>':'')+(plan.lifts?'<span>'+number(plan.lifts)+' remontées prévues</span>':'')+'</div>':'';
        const routes=today && Array.isArray(r.routes)?r.routes:[];
        const states={open:'Ouverte',closed:'Fermée',planned:'Prévue',unknown:'Non communiqué'};
        const expandedRoutes=$('snow-report').querySelector('.snow-routes')?.open;
        const items=routes.length?'<details class="snow-routes"'+(expandedRoutes?' open':'')+'><summary>Détail des pistes et remontées</summary>'+['trails','lifts'].map(type=>{
            const list=routes.filter(x=>x.type===type);if(!list.length)return '';
            return '<h3>'+(type==='trails'?'Pistes':'Remontées')+'</h3>'+list.map(x=>'<div><span>'+esc(x.name)+'</span><small data-state="'+(x.status==='open'?'open':'other')+'">'+(states[x.status]||states.unknown)+'</small></div>').join('');
        }).join('')+'</details>':'';
        const origin=r?.publisher&&valid?' · '+r.publisher:'';
        $('snow-report').innerHTML=(depths.length||cells.length?'<div class="snow-metrics">'+[...depths,...cells].join('')+'</div>':'')+
            planned+(r?.seasonStart&&r.seasonStart>=stampDay(Date.now())?'<p class="snow-note">Ouverture de saison prévue le '+esc(formatDate(r.seasonStart))+'.</p>':'')+items+(message||status?'<p class="snow-note">'+esc([message,status].filter(Boolean).join(' ')+origin)+(reportError||delayed(r)?' <button class="text-button" data-snow-retry="report">Réessayer</button>':'')+'</p>':'');
    }
    async function loadWeather(s,signal,force) {
        const points=s.areas.flatMap(a=>a.points);
        if (!force && !weatherError && points.every(p=>{
            const entry=getWeather(p),v=entry?.value;
            return recentWeather(entry)&&v.daily?.sky&&v.daily.precipitation_sum&&recent({at:v.dailyAt},20*minute);
        }))return;
        loadingWeather=true;weatherError=false;paintConditions();
        try{await batchWeather(points,true,signal);}
        catch{if(!signal.aborted)weatherError=true;}
        finally{if(!signal.aborted){loadingWeather=false;paintConditions();}}
    }
    async function loadReport(s,signal,force) {
        if (!s.report) return;
        const cache=getReport(s);
        if(!force&&!reportError&&recent(cache,reportTTL(cache))&&bestReport(s)===cache.value)return;
        loadingReport=true;reportError=false;paintReport();
        try{await bulletin(s,signal,true);}
        catch{if(!signal.aborted)reportError=true;}
        finally{if(!signal.aborted){loadingReport=false;paintReport();}}
    }
    function paintPin(){
        const pinned=isPinned(selected.id);
        $('snow-pin').setAttribute('aria-pressed',String(pinned));
        $('snow-pin-label').textContent=pinned?'Sur l’accueil':'Ajouter à l’accueil';
        $('snow-pin').setAttribute('aria-label',pinned?'Retirer de l’accueil':'Ajouter à l’accueil');
    }
    $('snow-pin').onclick=()=>{if(selected){pinStation(selected.id);paintPin();}};
    function detail(s,home=false) {
        if(!home)listY=window.scrollY;
        observations.leave();
        fromHome=home;resetRequests();selected=s;area=0;level=0;
        $('snow-back-label').textContent=home?'Aujourd’hui':'Stations';paintPin();
        $('snow-directory').hidden=true;$('snow-detail').hidden=false;
        $('snow-name').textContent=s.name;$('snow-domain').textContent=s.domain;
        $('snow-area-wrap').hidden=s.areas.length<2;
        $('snow-area').innerHTML=s.areas.map((a,i)=>'<option value="'+i+'">'+esc(a.name)+'</option>').join('');
        loadingReport=false;loadingWeather=false;weatherError=false;reportError=false;
        $('snow-report').replaceChildren();paintConditions();
        loadWeather(s,lifetime.signal,false);loadReport(s,lifetime.signal,false);
        window.scrollTo(0,0);$('snow-name').focus({preventScroll:true});
    }
    function back() {
        if (!selected) return false;
        if(fromHome){goHome();return true;}
        const id=selected.id;
        directory();$('snow-groups').querySelector('[data-station="'+id+'"]')?.focus({preventScroll:true});window.scrollTo(0,listY);return true;
    }
    $('snow-back').onclick=back;
    $('snow-search').oninput=directory;
    for(const tab of document.querySelectorAll('[data-ski]'))tab.onclick=()=>{
        if(kind===tab.dataset.ski)return;
        kind=tab.dataset.ski;storage.set('snow.kind',kind);directory();
    };
    $('snow-groups').onclick=e=>{const b=e.target.closest('[data-station]');if(b)detail(byId.get(b.dataset.station));};
    $('snow-levels').onclick=e=>{const b=e.target.closest('[data-level]');if(b){level=Number(b.dataset.level);paintConditions();$('snow-levels').children[level].focus({preventScroll:true});}};
    $('snow-area').onchange=()=>{area=Number($('snow-area').value);level=0;paintConditions();};
    $('snow-detail').onclick=e=>{
        const b=e.target.closest('[data-snow-retry]');if(!b||!selected)return;
        if(b.dataset.snowRetry==='report'&&!loadingReport)loadReport(selected,lifetime.signal,true);
        if(b.dataset.snowRetry==='weather'&&!loadingWeather)loadWeather(selected,lifetime.signal,true);
    };
    const homeWeatherErrors=new Set(),homeReportErrors=new Set();
    function paintHome(node,s) {
        const field=k=>node.querySelector('[data-field="'+k+'"]');
        const base=s.areas[0].points[0], cur=getWeather(base)?.value?.current;
        const r=bestReport(s),valid=freshBulletin(r),today=todayReport(r);
        const measured=valid?r.snow?.filter(x=>Number.isFinite(x.cm)).sort((a,b)=>Math.abs((a.altitude??base[2])-base[2])-Math.abs((b.altitude??base[2])-base[2]))[0]:null;
        const estimate=Number.isFinite(cur?.snow_depth)&&cur.snow_depth>=0&&currentValid(cur)?Math.round(cur.snow_depth*100):null;
        field('town').textContent=s.name;field('following').hidden=false;
        field('following').textContent=s.kind==='fond'?'Ski de fond':'Ski alpin';
        const cached=homeWeatherErrors.has(s.id)||!currentValid(cur);
        field('date').textContent=cur?(cached?'Données du ':'')+C.date(cur.time,zone,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'';
        field('temperature').innerHTML=number(Number.isFinite(cur?.temperature_2m)?Math.round(cur.temperature_2m):null)+'<sup>°</sup>';
        field('condition').textContent=cur?C.condition(cur.weather_code,cur.is_day===1,cur.cloud_cover,cur.precipitation,cur).label:'Météo indisponible';
        field('feels').textContent=(s.kind==='fond'?'Repère nordique':'Départ')+' · '+number(base[2])+' m';
        field('symbol').innerHTML=cur?weather(cur.weather_code,cur.is_day===1,cur.cloud_cover,cur.precipitation,cur):'';
        node.classList.toggle('is-night',cur?.is_day===0);
        const stat=(key,label,val,symbol)=>{const b=field(key);b.textContent=val;b.nextElementSibling.textContent=label;const i=b.parentElement.previousElementSibling;if(i.dataset.icon!==symbol){i.dataset.icon=symbol;i.innerHTML=icon(symbol);}};
        const depth=measured?.cm??estimate, opened=today&&(r.km||r.trails);
        const depthLabel=!measured?'Neige estimée':today?'Neige relevée':'Neige du '+r.date.slice(5).split('-').reverse().join('/');
        stat('wind',depthLabel,Number.isFinite(depth)?number(depth)+' cm':'—','drop');
        stat('humidity',homeReportErrors.has(s.id)||delayed(r)?'Bulletin ancien':today&&r.km?'Km ouverts':'Pistes ouvertes',opened?openCount(opened):'—','calendar');
        const top=s.kind==='alpin'?s.areas.reduce((b,a)=>a.points[1][2]>b.points[1][2]?a:b):null;
        stat('range',top?'Sommet':'Altitude',top?(top.approx?'≈ ':'')+number(top.points[1][2])+' m':number(base[2])+' m','mountain');
        node.querySelector('.card-hit').setAttribute('aria-label','Ouvrir la fiche de '+s.name+' · '+field('following').textContent);
    }
    function stopHome(){homeRequest?.controller.abort();homeRequest=null;}
    async function loadHome(rows,force,update){
        const key=rows.map(s=>s.id).join(',');
        if(homeRequest?.key===key&&(!force||homeRequest.force)){
            homeRequest.update=update;
            return homeRequest.task;
        }
        stopHome();if(!rows.length)return;
        const request=homeRequest={controller:new AbortController(),key,force,update};
        const signal=request.controller.signal;
        const base=s=>s.areas[0].points[0];
        const points=[...new Map(rows.filter(s=>force||homeWeatherErrors.has(s.id)||!recentWeather(getWeather(base(s))))
            .map(s=>[pointKey(base(s)),base(s)])).values()];
        async function temps(){
            for(let i=0;i<points.length&&!signal.aborted;i+=6){
                const batch=points.slice(i,i+6),before=new Map(batch.map(p=>[pointKey(p),getWeather(p)]));
                try{await batchWeather(batch,false,signal);}catch{/* Only failed points keep their previous timestamp. */}
                if(signal.aborted)return;
                for(const s of rows){
                    const p=base(s),id=pointKey(p);
                    if(!before.has(id))continue;
                    if(before.get(id)===getWeather(p))homeWeatherErrors.add(s.id);
                    else homeWeatherErrors.delete(s.id);
                    request.update(s);
                }
            }
        }
        let at=0;
        async function counts(){
            while(at<rows.length&&!signal.aborted){
                const s=rows[at++];
                try{
                    if(s.report)await bulletin(s,signal,force||homeReportErrors.has(s.id));
                    if(!signal.aborted)homeReportErrors.delete(s.id);
                }catch{if(!signal.aborted)homeReportErrors.add(s.id);}
                if(!signal.aborted)request.update(s);
            }
        }
        request.task=Promise.all([temps(),counts(),counts()]);
        try{await request.task;}finally{if(homeRequest===request)homeRequest=null;}
    }
    function suspend(){
        stopHome();
        summaryRequest?.abort();summaryRequest=null;
        lifetime?.abort();clearTimeout(timer);
        loadingReport=false;loadingWeather=false;
    }
    return {
        enter(id){active=true;if(byId.has(id)){detail(byId.get(id),true);return;}fromHome=false;directory();window.scrollTo(0,listY);},
        paintHome,loadHome,stopHome,
        suspend,
        leave(){active=false;observations.leave();suspend();if(!selected)listY=window.scrollY;resetRequests();selected=null;},
        async refresh(force=false){
            if(!active)return;
            if(lifetime.signal.aborted)lifetime=new AbortController();
            if(!selected){
                // Keep search, expanded groups, scroll position and map state during periodic refresh.
                attempted.clear();
                if(force)visible.forEach(b=>forcePreview.add(b.dataset.station));
                return Promise.all([observations.refresh(force),loadSummaries(force),previews()]);
            }
            return Promise.all([!loadingWeather&&loadWeather(selected,lifetime.signal,force),
                !loadingReport&&loadReport(selected,lifetime.signal,force)]);
        },back
    };
}
const api={create,normalize,matches,forecastURL,freshBulletin};
if(typeof module==='object'&&module.exports)module.exports=api;else root.MeteoSnow=api;
})(globalThis);
