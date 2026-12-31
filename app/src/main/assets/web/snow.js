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
    // Searching one slope must not return its neighbour via the shared domain.
    if(station.reportId&&normalize(station.domain)===terms.join(' '))return true;
    const haystack = normalize([station.name,region,station.locality||station.domain,...station.areas.flatMap(a=>[a.name,a.landmark,a.summit])].join(' '));
    return terms.every(t=>haystack.includes(t) || haystack.replace(/ /g,'').includes(t));
}
function forecastURL(points, daily) {
    const q = new URLSearchParams({timezone:zone,timeformat:'unixtime',forecast_days:daily?'5':'1',
        minutely_15:'sunshine_duration',past_minutely_15:4,forecast_minutely_15:1,
        current:'visibility,cloud_cover_mid,cloud_cover_high,temperature_2m,weather_code,is_day,snow_depth,cloud_cover,cloud_cover_low,direct_normal_irradiance,precipitation,rain,showers,snowfall,wind_speed_10m,wind_gusts_10m,apparent_temperature,relative_humidity_2m',
        latitude:points.map(p=>p[0]).join(','),longitude:points.map(p=>p[1]).join(','),elevation:points.map(p=>p[2]).join(',')});
    if(daily){
        q.set('daily','weather_code,temperature_2m_min,temperature_2m_max,snowfall_sum,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,sunshine_duration');
        q.set('hourly','temperature_2m,wet_bulb_temperature_2m,snowfall_height,freezing_level_height,relative_humidity_2m,weather_code,precipitation,rain,showers,snowfall,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,is_day,sunshine_duration,cape');
    }
    return 'https://api.open-meteo.com/v1/forecast?'+q;
}
const present=n=>Number.isFinite(n)&&n>=0;
// The daily snow amount belongs to the original run. If it contradicts
// the local phases, leave it unknown. A rainy afternoon does not cancel
// snow in the morning. Use accumulation end times, including midnight.
function forecastSnow({daily:d,hourly:h},i){
    const cm=d.snowfall_sum?.[i];
    if(!Number.isFinite(cm)||!h?.localPhase)return cm;
    const start=d.time[i],end=d.time[i+1]??start+86400;
    let rain=false,snow=false,possible=false;
    for(let j=0;j<h.time.length;j++){
        if(!(h.time[j]>start&&h.time[j]<=end))continue;
        const phase=h.localPhase[j];
        if(phase==='rain')rain=true;
        else if(phase==='snow')snow=true;
        else if(phase==='mix'||h.snowfall?.[j]>0)possible=true;
    }
    if(cm===0&&snow||cm>0&&rain&&!snow&&!possible)return null;
    return cm;
}
const openCount=v=>present(v.total)&&v.total>0&&v.total>=v.open?number(v.open)+' / '+number(v.total):number(v.open);
const stateLabels={open:'Ouvert',partial:'Partiellement ouvert',closed:'Fermé',planned:'Ouverture prévue',delayed:'Ouverture retardée',stopped:'À l’arrêt'};
const routeLabels={open:'Ouverte',closed:'Fermée',planned:'Prévue',delayed:'Retardée',stopped:'À l’arrêt',unknown:'Non communiqué'};
const difficulties={green:'Verte',blue:'Bleue',red:'Rouge',black:'Noire'};
const labelFor=(labels,key)=>typeof key==='string'&&Object.hasOwn(labels,key)?labels[key]:'';
const snowDate=r=>r?.snowDate||r?.date;
const snowCheckedAt=r=>r?.snowCheckedAt??r?.checked_at;
const snowKind=r=>r.snowDateKind||(!r.snowDate?r.dateKind:null);
const snowPublishedAt=r=>r.snowPublishedAt||(!r.snowDate?r.publishedAt:null);
function measurements(r){
    if(!freshBulletin({date:snowDate(r)})||!Array.isArray(r?.snow))return [];
    return r.snow.filter(x=>present(x?.cm)).sort((a,b)=>
        Number.isFinite(a.altitude)&&Number.isFinite(b.altitude)?a.altitude-b.altitude:0);
}
function estimate(cur){
    return currentValid(cur)&&present(cur.snow_depth)?Math.round(cur.snow_depth*100):null;
}
function openings(r){
    const labels={km:'Kilomètres ouverts',trails:'Pistes ouvertes',lifts:'Remontées ouvertes'};
    return Object.entries(labels).flatMap(([key,title])=>{
        const item=r?.[key], km=key==='km';
        if(!present(item?.open)&&!present(item?.planned))return [];
        let expected=item.planned;
        if(!km&&item.listed&&!present(expected)&&Array.isArray(r.routes)){
            const rows=r.routes.filter(x=>x.type===key);
            if(rows.length===item.total)expected=rows.filter(x=>x.status==='planned').length;
        }
        const planned=present(expected)&&expected>0?number(expected)+(km?' km prévus':expected===1?' prévue':' prévues'):'';
        const value=present(item.open)?openCount(item)+(km?' km':''):'';
        if(!planned&&!value)return [];
        return [{key,title,value,planned,listed:item.listed,open:item.open,total:item.total}];
    });
}
// Ski pins, cameras and weather stay local. Only the bulletin and its cache
// are shared, under a separate ID for alpine and cross-country skiing.
const reportId = s => s.reportId||s.id;
const commonBulletin = s => 'Bulletin commun · '+s.domain;
const pointKey = p => p.join(',');
const minute=60000;
const recent = (entry,ms) => Number.isFinite(entry?.at) && Date.now()-entry.at>=0 && Date.now()-entry.at<ms &&
    stampDay(entry.at)===stampDay(Date.now());
const currentValid = cur => Number.isFinite(cur?.time) && cur.time*1000<=Date.now()+15*minute &&
    Date.now()-cur.time*1000<60*minute;
const recentWeather = entry => recent(entry,20*minute) && currentValid(entry.value?.current);
const recentCheck = stamp => Date.parse(stamp)>Date.now()-90*minute&&Date.parse(stamp)<=Date.now()+minute;
const delayed = r => r?.stale||!!r?.checked_at&&!recentCheck(r.checked_at)||
    r?.publisher==='LiftRadar (liftradar.eu)'&&!recentCheck(r.publishedAt);
const todayReport = r => r?.date===stampDay(Date.now())&&!delayed(r);
function upperReading(points){
    // Compare snow depths at the highest reported altitude, never by amount.
    // Generic high/low bulletins may have no numeric altitude at all.
    const named=points.find(p=>/^(haut des pistes|haut station|sommet|maximum du domaine|cote 2000)$/i.test(normalize(p.name||'')));
    const highest=points.reduce((best,p)=>Number.isFinite(p.altitude)&&(!best||p.altitude>best.altitude)?p:best,null);
    return named||highest||points.at(-1);
}
function hasOpenTrails(r){
    return todayReport(r)&&!['closed','planned','stopped','delayed'].includes(r.areaStatus)&&
        [r.trails,r.km].some(stat=>present(stat?.open)&&stat.open>0);
}
const reportTTL = row => row?.value?.stale?5*minute:15*minute;
function freshBulletin(r) {
    if (!r?.date || r.date>stampDay(Date.now())) return false;
    const age=Date.now()-Date.parse(r.date+'T12:00:00Z');
    return Number.isFinite(age) && age>=-86400000 && age<=3*86400000;
}
// A named sector can have its own upper measurement (for example Brévent).
// Fall back to the resort's extremes, always showing where the snow was read.
function depthPair(data,sector){
    // A middle post can be dry between two snowy but separate slopes.
    if(data.length<=2||sector.points.length===1&&data.length===3)return data;
    const point=sector.points[1],name=normalize(sector.name||'');
    const top=point&&name&&data.find(p=>normalize(p.name||'')===name&&Number.isFinite(p.altitude)&&Math.abs(point[2]-p.altitude)<=100);
    return [data[0],top&&top!==data[0]?top:data.at(-1)];
}
function create({vigilance,liveStations,skyAt=c=>c,$,C,storage,icon,weather,weatherImage,escape:esc,fetchJSON,catalog,service,isPinned,pinStation,goHome,observations,webcams,openWebcams}) {
    function checkedLabel(r) {
        const t=Date.parse(r?.checked_at);
        return Number.isFinite(t)?'Dernière vérification le '+C.date(t/1000,zone,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+'.':'';
    }
    const {stations,regions}=catalog,depths=observations?.depths;
    const depthAt=(p,cur)=>depths?depths.estimate(p):
        estimate(cur)===null?null:{cm:estimate(cur),time:cur.time,source:'Open-Meteo'};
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
        map.set(key,entry);depths?.changed(); storage.set('snow.'+prefix+'.'+key,entry);
        return entry;
    }
    const getWeather=point=>getCache(weatherCache,'point',pointKey(point));
    const skyAtPoint=point=>skyAt(getWeather(point)?.value?.current,point[0],point[1]);
    function airTemperature(point,cur){
        if(!liveStations||!cur)return {temperature:cur?.temperature_2m,kind:'model'};
        return liveStations.temperature({latitude:point[0],longitude:point[1],elevation:point[2]},cur);
    }
    const temperatureSource=reading=>reading.kind==='reading'?'Relevé':'Température';
    function temperatureInfo(reading){
        if(reading.kind==='reading'){
            const {site}=reading.sites[0];
            return 'Température relevée à '+site.name+' · '+number(site.alt)+' m · '+site.source+' · '+C.clock(site.time/1000,zone);
        }
        return '';
    }
    const getReport=s=>getCache(reportCache,'report2',reportId(s));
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
        return number(low)+' – '+number(highest.points[1][2])+' m';
    }
    let summary=storage.get('snow.directory.v1',null),summaryRequest=null,summaryError=false;
    // A snow-only update must neither hide a current lift bulletin nor give
    // yesterday's opening counts today's date. Each section keeps its own source.
    const liveCounts=r=>todayReport(r)&&!!(openings(r).length||labelFor(stateLabels,r.areaStatus)||r.routes?.length||r.hours);
    function newerReport(a,b){
        if(!a)return false;
        if(!b)return true;
        // A failed check can return the timestamp of the last successful one.
        if(b.stale&&Date.parse(a.checked_at)<=Date.parse(b.checked_at))return false;
        if(liveCounts(a)!==liveCounts(b))return liveCounts(a);
        if(freshBulletin(a)!==freshBulletin(b))return freshBulletin(a);
        if(freshBulletin(a)&&a.date!==b.date)return a.date>b.date;
        return Date.parse(a.checked_at)>(Date.parse(b.checked_at)||0);
    }
    function withSnow(main,other){
        if(!other||!main||!measurements(other).length)return main;
        if(measurements(main).length&&(snowDate(main)>snowDate(other)||snowDate(main)===snowDate(other)&&
            !(Date.parse(snowCheckedAt(other))>Date.parse(snowCheckedAt(main)))))return main;
        const credits=[main.credits,other.credits].filter(Array.isArray).flat();
        return {...main,snow:other.snow,snowDate:snowDate(other),snowDateKind:snowKind(other),snowPublisher:other.snowPublisher??other.publisher??'',
            snowCheckedAt:snowCheckedAt(other),snowStale:other.snowStale??!!other.stale,
            snowPublishedAt:snowPublishedAt(other),freshCm:other.freshCm,quality:other.quality,accumulation:other.accumulation,lastSnowDate:other.lastSnowDate,lastSnowCm:other.lastSnowCm,
            credits:[...new Map(credits.map(c=>[c?.url,c])).values()]};
    }
    function bestReport(station){
        const report=stationReport(station);
        return depths?depths.shared(station,report,id=>byId.has(id)&&stationReport(byId.get(id))):report;
    }
    function stationReport(station){
        const list=summary?.value?.[reportId(station)],local=getReport(station)?.value;
        return newerReport(list,local)?withSnow(list,local):withSnow(local,list);
    }
    function loadSummaries(force=false){
        if(summaryRequest)return summaryRequest.task;
        if(!force&&recent(summary,15*minute))return;
        const ctl=new AbortController();summaryRequest=ctl;
        return ctl.task=readSummaries(ctl);
    }
    async function readSummaries(ctl){
        try{
            const data=await fetchJSON(service.base+'meteo74-neige?mode=directory',ctl.signal,15000,service.headers);
            if(ctl.signal.aborted)return;
            const rows=data.reports?.filter(r=>byId.has(r?.station_id));
            if(!rows?.length)throw Error('Bulletins indisponibles');
            summary={at:Date.now(),value:Object.fromEntries(rows.map(r=>[r.station_id,r]))};
            storage.set('snow.directory.v1',summary);depths?.changed();
            summaryError=false;
        }catch{if(!ctl.signal.aborted)summaryError=true;}
        finally{if(summaryRequest===ctl){
            summaryRequest=null;
            if(active&&!selected)showResults();
            else if(selected)paintReport();
        }}
    }
    function compactStat(stat){
        if(!stat)return '<span class="ski-count ski-empty">—</span>';
        const title=stat.key==='km'?'Kilomètres':stat.key==='trails'?'Pistes':'Remontées';
        const info=[title,stat.value,stat.planned].filter(Boolean).join(' · ');
        const complete=present(stat.open)&&stat.total>0&&stat.open<=stat.total;
        return '<span class="ski-count'+(stat.open>0?' snow-open':'')+'" role="img" aria-label="'+esc(info)+'">'+
            '<strong>'+esc(stat.value.replaceAll(' / ','/')||'—')+'</strong>'+
            (complete?'<progress aria-hidden="true" max="'+Number(stat.total)+'" value="'+stat.open+'"></progress>':'')+
            (stat.planned?'<small>'+esc(stat.planned).replace(' ','\n')+'</small>':'')+'</span>';
    }
    // A domain's unnamed snow depths and fresh totals are not local readings.
    // Present all of them in the shared bulletin, only named sites on the cards.
    function localMeasurements(s,r){
        const points=measurements(r);
        // A Nordic bulletin can cover several remote trails. On the tile
        // only use the reading at the actual starting point, never the
        // nearest altitude on a different mountain.
        if(s.kind==='fond'&&root.MeteoSnowPosts?.[s.id]&&root.MeteoSnowDepths){
            const [lat,lon,z]=s.areas[0].points[0];
            return points.filter(p=>{
                const site=root.MeteoSnowDepths.locate(s,p,root.MeteoSnowPosts);
                return site&&Math.abs(z-p.altitude)<=65&&Math.hypot((site[2]-lat)*111.2,(site[3]-lon)*77.25)<.75;
            });
        }
        if(!s.reportId)return points;
        return points.filter(p=>root.MeteoSnowDepths?.locate(s,p,root.MeteoSnowPosts||{}));
    }
    function readingName(p){
        const owner=selected.reportId&&byId.get(selected.reportId);
        const post=owner&&root.MeteoSnowDepths?.locate(owner,p,root.MeteoSnowPosts||{});
        return post?.[4]?.display||p.name;
    }
    function compactDepth(r,cur,s){
        const points=localMeasurements(s,r);
        const point=upperReading(points);
        const estimated=!point&&depthAt(s.areas[0].points[0],cur);
        if(!point&&!estimated)return '<span class="ski-depth ski-empty">—</span>';
        const label=p=>number(p.cm)+' cm'+(Number.isFinite(p.altitude)?' à '+number(p.altitude)+' m':p.name?' · '+p.name:'');
        const cm=estimated?estimated.cm:point.cm;
        const place=estimated?number(s.areas[0].points[0][2])+' m':
            Number.isFinite(point.altitude)?number(point.altitude)+' m':point.name;
        const info=estimated?'Estimation · '+number(cm)+' cm à '+place:points.map(label).join(', ');
        const old=point&&snowDate(r)!==stampDay(Date.now());
        return '<span class="ski-depth'+(estimated?' ski-estimate':'')+'" role="img" aria-label="'+
            esc(info+(old?' · '+formatDate(snowDate(r)):''))+'"><strong>'+number(cm)+'</strong>'+
            (place?'<small>'+esc(place)+'</small>':'')+
            (old?'<small class="ski-old">'+esc(snowDate(r).slice(5).split('-').reverse().join('/'))+'</small>':'')+'</span>';
    }
    function paintPreview(button) {
        const s=byId.get(button.dataset.station),cur=skyAtPoint(s.areas[0].points[0]);
        const fresh=currentValid(cur);
        const temp=button.querySelector('.snow-preview-temp');
        temp.innerHTML=fresh&&Number.isFinite(cur.temperature_2m)?weather(cur.weather_code,!!cur.is_day,cur.cloud_cover,cur.precipitation,cur)+'<b>'+number(airTemperature(s.areas[0].points[0],cur).temperature)+'°</b>':'';
        const r=bestReport(s),today=todayReport(r),nordic=s.kind==='fond';
        const counts=today?openings(r):[],stat=key=>counts.find(x=>x.key===key);
        const state=today&&labelFor(stateLabels,r.areaStatus);
        const notes=[];
        if(!nordic&&state)notes.push(state);
        if(nordic&&stat('lifts'))notes.push(['Remontées',stat('lifts').value,stat('lifts').planned].filter(Boolean).join(' · '));
        if(stat('km'))notes.push([stat('km').value&&stat('km').value+' ouverts',stat('km').planned].filter(Boolean).join(' · '));
        if(r?.seasonStart>stampDay(Date.now()))notes.push('Ouverture prévue le '+formatDate(r.seasonStart));
        if(delayed(r))notes.push(checkedLabel(r)||'Bulletin enregistré');
        else if(summaryError)notes.push(r?.date?'Bulletin enregistré du '+formatDate(r.date):'Bulletin indisponible');
        else if(!counts.length&&!state&&!notes.length&&!summaryRequest)notes.push(
            r?.date&&!today?'Bulletin du '+formatDate(r.date):s.report?'État non communiqué':'Bulletin non publié');
        if(s.reportId)notes.unshift(commonBulletin(s));
        const nordicLabel=state&&(labelFor({partial:'Partiel',planned:'Prévu',delayed:'Retardé'},r.areaStatus)||state);
        const status=nordic?'<span class="ski-state'+(state?' snow-'+r.areaStatus:'')+'" role="img" aria-label="'+
            esc(state||'État non communiqué')+'">'+esc(nordicLabel||'—')+'</span>':compactStat(stat('lifts'));
        button.querySelector('.snow-preview-extra').innerHTML=compactStat(stat('trails'))+status+compactDepth(r,cur,s)+
            (notes.length?'<small class="ski-notice">'+esc(notes.join(' · '))+'</small>':'');
    }
    async function bulletin(s, signal, force=false) {
        const id=reportId(s),cache=getReport(s);
        if (!force && recent(cache,reportTTL(cache)) && !newerReport(summary?.value?.[id],cache.value)) return cache;
        const pending=pendingReports.get(id);
        if (pending && !pending.signal.aborted) return pending.task;
        const task=fetchJSON(service.base+'meteo74-neige?station='+encodeURIComponent(id),signal,15000,service.headers)
            .then(data=>{
                if (!Array.isArray(data.snow)) throw Error('Bulletin illisible');
                if (signal.aborted) return cache;
                if(newerReport(cache?.value,data)){
                    const combined=withSnow(cache.value,data);
                    if(combined!==cache.value)save(reportCache,'report2',id,combined);
                    throw Error('Bulletin antérieur');
                }
                return save(reportCache,'report2',id,withSnow(data,cache?.value));
            }).finally(()=>{if(pendingReports.get(id)?.task===task)pendingReports.delete(id);});
        pendingReports.set(id,{task,signal});
        return task;
    }
    async function batchWeather(points, daily, signal) {
        // Only the opened five-day forecast needs a comparison, never
        // the list of resorts. Every elevation belongs to its own point.
        const sites=points.map(([lat,lon,ground])=>({lat,lon,ground}));
        const check=daily&&root.ForecastClouds&&root.MeteoForecastModel;
        const [response,peers]=await Promise.all([fetchJSON(forecastURL(points,daily),signal,16000),
            check?root.ForecastClouds.compare(sites,fetchJSON,signal,true,121).catch(()=>new Map()):null]);
        const rows=Array.isArray(response)?response:[response];
        if(signal.aborted)return;
        const received=new Set();
        rows.forEach((row,index)=>{
            const i=row?.location_id??index;
            if(!Number.isInteger(i)||!points[i]||received.has(i)||!currentValid(row?.current))return;
            if(row.location_id==null && rows.length!==points.length)return;
            // Reject a swapped summit/base response before it reaches either view.
            const [lat,lon,z]=points[i];
            if(row.elevation!=null&&(!Number.isFinite(row.elevation)||Math.abs(row.elevation-z)>1))return;
            if((row.latitude!=null||row.longitude!=null)&&(!Number.isFinite(row.latitude)||!Number.isFinite(row.longitude)||
                Math.hypot((lat-row.latitude)*111.2,(lon-row.longitude)*77.25)>8))return;
            if(row.current_units?.snow_depth!=null&&row.current_units.snow_depth!=='m')return;
            const key=pointKey(points[i]);
            const old=getWeather(points[i]);
            if(currentValid(old?.value?.current)&&old.value.current.time>row.current.time)return;
            if(daily&&(!Array.isArray(row.daily?.time)||!Number.isFinite(row.daily.time[0])||
                stampDay(row.daily.time[0]*1000)!==stampDay(Date.now())))return;
            let outlook;
            if(check&&row.hourly?.time?.length&&row.hourly.weather_code){
                const F=root.MeteoForecastModel;
                root.ForecastClouds.check(row,peers.get(lat+','+lon),null,sites[i]);
                if(row.daily.snowfall_sum)row.daily.snowfall_sum=row.daily.time.map((_,n)=>forecastSnow(row,n));
                const periods=F.summarize(row);
                outlook=row.daily.time.map(t=>periods?.[F.civil(t).slice(0,10)+'/day']);
            }
            // A summary refresh must not give an old five-day forecast a new timestamp.
            const dayData=daily?{...row.daily,outlook,forecastReview:3,sky:row.daily.time.map((_,n)=>C.dailyClouds(row,n))}:old?.value?.daily;
            const value={current:C.skyNow(row),daily:dayData,dailyAt:daily?Date.now():old?.value?.dailyAt};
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
    const filters={favorites:false,open:false};
    // A new search expands its matches. Returning from a station keeps the
    // user's collapsed sectors so that restoring the scroll offset is stable.
    const foldedMatches=new Set();
    function changeFilters(){foldedMatches.clear();directory();}
    let mapMode=storage.get('snow.layout','list')==='map',lastResult='';
    $('snow-region').innerHTML='<option value="">Tous les secteurs</option>'+regions.map((name,i)=>
        '<option value="'+i+'">'+esc(name)+'</option>').join('');
    function showResults(force=false){
        const query=$('snow-search').value.trim(),region=$('snow-region').value;
        const filtered=!!query||region!==''||filters.favorites||filters.open;
        const shown=stations.filter(s=>s.kind===kind&&(region===''||s.region===Number(region))&&
            (!filters.favorites||isPinned(s.id))&&(!filters.open||hasOpenTrails(bestReport(s)))&&matches(s,regions[s.region],query));
        const count=shown.length;
        $('snow-count').textContent=count+(kind==='alpin'?(count===1?' station':' stations'):(count===1?' site nordique':' sites nordiques'))+
            (region!==''&&(mapMode||!count)?' · '+regions[Number(region)]:'');
        const latest=Math.max(0,...shown.map(s=>Date.parse(bestReport(s)?.checked_at)||0));
        $('snow-checked').textContent=summaryError?(summary?.at?'Bulletins enregistrés':'Bulletins indisponibles'):latest&&latest<=Date.now()+minute?
            (stampDay(latest)===stampDay(Date.now())?'Vérifié à '+C.date(latest/1000,zone,{hour:'2-digit',minute:'2-digit'}):
            'Vérifié le '+C.date(latest/1000,zone,{day:'numeric',month:'short'})):summaryRequest?'Actualisation…':'';
        $('snow-empty').hidden=!!count;
        if(!count)$('snow-empty-message').textContent=filters.open&&summaryRequest?'Recherche des ouvertures…':
            filters.open?'Aucune piste ouverte confirmée.':
            filters.favorites?'Aucun favori trouvé.':'Aucune station trouvée.';
        const result=shown.map(s=>s.id).join(',');
        if(!force&&result===lastResult){
            if(!mapMode)$('snow-groups').querySelectorAll('details[open] [data-station]').forEach(paintPreview);
            return;
        }
        lastResult=result;
        $('snow-groups').hidden=mapMode||!count;
        $('snow-map-host').hidden=!mapMode||!count;
        if(mapMode){
            if(count)observations.resorts(shown,s=>detail(s),filtered?result:'');
            else observations.leave();
            return;
        }
        $('snow-groups').innerHTML=regionOrder.map(i=>{
            const rows=shown.filter(s=>s.region===i).sort((a,b)=>a.name.localeCompare(b.name,'fr'));
            if (!rows.length) return '';
            const cards=rows.map(s=>'<div class="ski-line">'+
                '<button class="ski-star" data-pin-ski="'+s.id+'" aria-label="Favori sur l’accueil · '+esc(s.name)+'" aria-pressed="'+isPinned(s.id)+'">'+icon('star')+'</button>'+
                '<button class="snow-row" data-station="'+s.id+'"><span class="snow-row-copy"><b>'+esc(s.name)+'</b><small>'+esc(rangeLabel(s))+'</small>'+
                '<span class="snow-preview-temp"></span></span><span class="snow-preview-extra"></span></button></div>').join('');
            const labels='<div class="ski-head" aria-hidden="true"><span>Station</span><span>Pistes</span><span>'+
                (kind==='alpin'?'Remontées':'État')+'</span><span>Neige<br>en cm</span></div>';
            const open=filtered?!foldedMatches.has(i):expanded[kind].has(i);
            return '<details class="snow-group" data-region="'+i+'"'+(open?' open':'')+'><summary><span>'+esc(regions[i])+'</span><small>'+rows.length+'</small>'+icon('chevron')+'</summary>'+labels+cards+'</details>';
        }).join('');
        for(const g of $('snow-groups').querySelectorAll('details'))g.ontoggle=()=>{
            if(!active||mapMode||selected||!g.isConnected)return;
            const id=Number(g.dataset.region);
            if(filtered){
                if(g.open)foldedMatches.delete(id);else foldedMatches.add(id);
            }else if(g.open)expanded[kind].add(id);else expanded[kind].delete(id);
            watchVisible();
        };
        watchVisible();
    }
    function updateDepths(){
        if(active&&selected){
            const station=selected,signal=lifetime.signal;
            observations.loadCardFall?.(signal,()=>{
                if(active&&!signal.aborted&&selected===station)paintReport();
            }).catch(()=>{ /* The bulletin remains available on its own. */ });
        }
        if(!active||!selected&&mapMode||selected&&localMeasurements(selected,bestReport(selected)).length)return;
        observations.cardDepths?.(lifetime.signal,()=>{
            if(selected)paintConditions();
            else visible.forEach(b=>{if(b.isConnected)paintPreview(b);});
        });
    }
    function directory() {
        if(selected)vigilance?.stop();
        if(selected)webcams?.leave();
        selected=null;
        $('summit-credit').replaceChildren();
        resetRequests();$('snow-detail').hidden=true;$('snow-directory').hidden=false;
        for(const tab of document.querySelectorAll('[data-ski]'))tab.setAttribute('aria-pressed',String(tab.dataset.ski===kind));
        $('snow-layout').innerHTML=mapMode?'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>Liste':icon('map')+'Carte';
        $('snow-favorites').setAttribute('aria-pressed',String(filters.favorites));
        $('snow-open').setAttribute('aria-pressed',String(filters.open));
        $('snow-region').setAttribute('data-filtered',String($('snow-region').value!==''));
        loadSummaries();
        showResults(true);updateDepths();
    }
    const metric=(title,value)=>'<div><small>'+esc(title)+'</small><strong>'+esc(value)+'</strong></div>';
    let panel='summary',showWeather=false;
    function showPanel(key,focus=false){
        panel=['summary','runs','depth','days'].includes(key)?key:'summary';
        $('snow-detail').setAttribute('data-panel',panel);
        $('snow-report').hidden=panel==='days';
        $('snow-forecast').hidden=panel!=='days';
        for(const tab of document.querySelectorAll('#snow-pages [data-snow-page]')){
            const on=tab.dataset.snowPage===panel;
            tab.setAttribute('aria-pressed',String(on));
            if(focus&&on)tab.focus({preventScroll:true});
        }
        // A sticky tab bar stays at y=0 even after scrolling far down the piste list.
        // Anchor the new section to the end of the weather panel.
        const pages=$('snow-pages');
        if(focus&&pages.getBoundingClientRect?.().top<=0)
            window.scrollBy(0,pages.previousElementSibling.getBoundingClientRect().bottom);
    }
    function weatherStrip(cur){
        if(!cur)return '';
        const data=[['Ressenti',cur.apparent_temperature,'°'],['Humidité',cur.relative_humidity_2m,' %'],
            ['Vent',cur.wind_speed_10m,' km/h'],['Rafales',cur.wind_gusts_10m,' km/h']];
        const cells=data.filter(([,v])=>Number.isFinite(v)).map(([title,v,u])=>metric(title,number(Math.round(v))+u));
        return cells.length?'<div class="snow-weather-strip">'+cells.join('')+'</div>':'';
    }
    function dailyExtras(daily,i){
        const cells=[];
        const add=(name,value,unit)=>{if(present(value))cells.push(metric(name,number(value)+unit));};
        add('Précipitations',daily.precipitation_sum?.[i],' mm');
        add('Probabilité max.',daily.precipitation_probability_max?.[i],' %');
        add('Vent maximal',daily.wind_speed_10m_max?.[i],' km/h');
        add('Rafales',daily.wind_gusts_10m_max?.[i],' km/h');
        const sunshine=daily.sunshine_duration?.[i];
        if(present(sunshine)){
            const mins=Math.round(sunshine/60);
            cells.push(metric('Ensoleillement',Math.floor(mins/60)+' h '+String(mins%60).padStart(2,'0')));
        }
        return cells.length?'<div class="snow-extra-day">'+cells.join('')+'</div>':'';
    }
    function levelCard(a,pt,i){
        const cur=skyAtPoint(pt);
        const caption=a.points.length===1?'Site nordique':i?(a.reference==='osm'?'Point haut':'Sommet'):'Départ';
        const altitude=number(pt[2])+' m';
        const condition=cur?C.condition(cur.weather_code,cur.is_day===1,cur.cloud_cover,cur.precipitation,cur).label:
            loadingWeather?'Chargement…':'Indisponible';
        const reading=airTemperature(pt,cur);
        const temp=Number.isFinite(reading.temperature)?number(reading.temperature)+'°':'—';
        const image=cur?weather(cur.weather_code,cur.is_day===1,cur.cloud_cover,cur.precipitation,cur):'';
        const stamp=cur&&!currentValid(cur)?'<small class="snow-old">'+esc(C.date(cur.time,zone,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}))+'</small>':'';
        const on=i===level;
        return '<button data-level="'+i+'" aria-pressed="'+on+'" aria-expanded="'+(on&&(showWeather||weatherError))+'" aria-controls="snow-current">'+
            '<span class="snow-place"><b>'+caption+'</b><small>'+altitude+'</small></span>'+
            '<span class="snow-degrees"><strong title="'+esc(temperatureSource(reading))+'">'+temp+'</strong>'+image+'</span>'+
            '<span class="snow-sky">'+esc(condition)+icon('chevron')+'</span>'+stamp+'</button>';
    }
    function paintConditions() {
        if (!selected)return;
        const a=selected.areas[area],p=a.points[level];
        const row=getWeather(p)?.value,cur=row?.current;
        const stale=cur && !currentValid(cur);
        const controls=$('snow-levels');
        controls.innerHTML=a.points.map((pt,i)=>levelCard(a,pt,i)).join('');
        $('snow-time').textContent=cur&&!stale?'À '+C.clock(cur.time,zone):stale?'Météo enregistrée':'';
        const source=catalog.summitSources[a.reference];
        const credit=$('summit-credit');credit.replaceChildren();
        if(source){const link=document.createElement('a');link.href=source;link.textContent='Référence du secteur';credit.append(link,document.createTextNode('. '));}
        const reading=airTemperature(p,cur);
        const value=Number.isFinite(reading.temperature)?number(reading.temperature)+'°':'—';
        const note=cur&&liveStations&&reading.kind==='reading'?'<p class="snow-temperature-note">'+esc(temperatureInfo(reading))+'</p>':'';
        const status=cur?(stale?'Dernières données · ':'')+C.date(cur.time,zone,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):
            loadingWeather?'Chargement de la météo…':'Météo indisponible';
        const pointName=level?a.summit:a.landmark;
        const retry='<button class="text-button" data-snow-retry="weather">Réessayer</button>';
        const err=weatherError?'<p class="snow-note">Actualisation météo indisponible. '+retry+'</p>':'';
        $('snow-current').hidden=!showWeather&&!weatherError;
        $('snow-current').innerHTML='<div class="snow-context"><b>'+esc(pointName)+' · '+value+'</b><span>'+esc(status)+'</span></div>'+weatherStrip(cur)+note+err;
        $('snow-forecast-place').textContent=pointName+' · '+number(p[2])+' m';
        const daily=row?.daily;
        const expandedDays=new Set([...($('snow-days').querySelectorAll?.('details[open]')||[])].map(el=>el.dataset.day));
        const ids=(daily?.time||[]).map((t,i)=>({t,i})).filter(({t})=>stampDay(t*1000)>=stampDay(Date.now()));
        $('snow-days').innerHTML=ids.length?'<div class="snow-day-legend"><span>Jour</span><span>Min. / max.</span><span>Neige prévue</span></div>'+ids.map(({t,i})=>{
            const lo=daily.temperature_2m_min?.[i],hi=daily.temperature_2m_max?.[i],cm=daily.snowfall_sum?.[i];
            const sky=daily.sky?.[i],code=daily.weather_code?.[i];
            const lowSky=[0,1,2,3].includes(code)&&C.hasLowCloudLayer(sky?.total,sky?.low);
            const forecast=daily.outlook?.[i];
            const picture=weatherImage&&/^m74-\d{3}$/.test(forecast?.icon)?
                '<img class="weather-icon" width="384" height="384" src="'+weatherImage(forecast.icon+'.webp')+'" alt="'+esc(forecast.label)+'">':
                weather(code,true,sky?.total,daily.precipitation_sum?.[i],
                {cloud_cover_low:lowSky?sky.low:null,sunnyBreaks:sky?.sunnyBreaks,snowfall:cm});
            const line='<span>'+picture+'<b>'+esc(formatter.format(t*1000))+'</b></span><span>'+number(lo)+'° / '+number(hi)+'°</span><span>'+number(cm)+(Number.isFinite(cm)?' cm':'')+'</span>';
            const extras=dailyExtras(daily,i);
            return extras?'<details data-day="'+t+'"'+(expandedDays.has(String(t))?' open':'')+'><summary class="snow-day">'+line+'</summary>'+extras+'</details>':'<div class="snow-day">'+line+'</div>';
        }).join('')+err:'<p class="snow-note">'+(loadingWeather?'Chargement des prévisions…':weatherError?'Prévisions indisponibles. '+retry:'Aucune prévision récente.')+'</p>';
        // Estimates always refer to the currently selected forecast point.
        const depth=depthAt(p,cur);
        detailData=depth?{...depth,alt:p[2]}:null;
        paintReport();
    }
    const note=text=>text?'<p class="snow-note">'+esc(text)+'</p>':'';
    function caption(date,publisher,scope,consulted,publishedAt){
        const issued=Date.parse(publishedAt);
        const time=issued<=Date.now()&&stampDay(issued)===date?' à '+C.clock(issued/1000,zone):'';
        const label=date?(consulted?'Consulté le ':'Bulletin du ')+formatDate(date)+time:'';
        return note([label,publisher,scope].filter(Boolean).join(' · '));
    }
    function difficultyCounts(r){
        const tracks=r.routes?.filter(x=>x.type==='trails'&&x.status!=='unknown'&&labelFor(difficulties,x.difficulty))||[];
        if(!tracks.length)return '';
        const cells=Object.entries(difficulties).map(([key,title])=>{
            const rows=tracks.filter(x=>x.difficulty===key);
            if(!rows.length)return '';
            const count=rows.filter(x=>x.status==='open').length;
            return '<div class="snow-grade-'+key+'"><span>'+title+'s</span><strong>'+count+' / '+rows.length+'</strong></div>';
        }).join('');
        return '<div class="snow-grades" role="group" aria-label="Pistes ouvertes par difficulté">'+cells+'</div>';
    }
    function liveOpenings(r){
        const label=labelFor(stateLabels,r.areaStatus);
        const counts=openings(r);
        const badge=label?'<span class="snow-state snow-'+r.areaStatus+'">'+esc(label)+'</span>':'';
        const cells=counts.map(x=>{
            const progress=present(x.open)&&x.total>0&&x.total>=x.open?
                '<progress aria-label="'+esc(x.title)+'" value="'+x.open+'" max="'+Number(x.total)+'"></progress>':'';
            return '<div><small>'+esc(x.title)+'</small><strong>'+esc(x.value||'—')+'</strong>'+progress+
                (x.planned?'<small class="snow-future">'+esc(x.planned)+'</small>':'')+'</div>';
        }).join('');
        const listed=counts.filter(x=>x.listed).map(x=>x.key==='lifts'?'remontées':'pistes');
        const published=Date.parse(r.publishedAt);
        const stamp=r.dateKind!=='consulted'&&published<=Date.now()&&stampDay(published)===r.date?C.clock(published/1000,zone):'';
        const sectorCount=new Set(r.routes?.map(x=>x.sector).filter(Boolean)).size;
        const summary=[sectorCount>1?sectorCount+' secteurs':'',stamp?'Bulletin à '+stamp:''].filter(Boolean).join(' · ');
        return '<h3>Ouvertures'+(badge||!summary?badge:'<small>'+esc(summary)+'</small>')+'</h3>'+
            (cells?'<div class="snow-metrics">'+cells+'</div>':'')+
            difficultyCounts(r)+(r.hours?'<p class="snow-hours">Horaires · '+esc(r.hours)+'</p>':'')+
            (selected.kind==='fond'&&r.scope?'<div class="snow-summary-scope">'+note(r.scope)+'</div>':'')+
            '<div class="snow-full-caption">'+
            (listed.length?note('Décompte limité aux '+listed.join(' et ')+' du bulletin.'):'')+
            caption(r.date,r.publisher,r.scope,r.dateKind==='consulted',r.publishedAt)+'</div>';
    }
    function pastOpenings(r){
        const previous=r?.lastOpening;
        const age=(Date.parse(stampDay(Date.now()))-Date.parse(previous?.date))/86400000;
        if(age!==1&&age!==2)return '';
        const status=labelFor(stateLabels,previous.areaStatus);
        const counts=openings(previous).map(x=>[x.title,x.value,x.planned].filter(Boolean).join(' · '));
        if(!counts.length&&!status)return '';
        return '<details class="snow-previous"><summary>Dernier bilan du '+esc(formatDate(previous.date))+
            '</summary>'+note([status,...counts].filter(Boolean).join(' · '))+
            note([previous.publisher,previous.scope].filter(Boolean).join(' · '))+'</details>';
    }
    function schedule(r){
        const plan=r?.plan,now=stampDay(Date.now());
        const planned=plan?.through>=now?
            '<div class="snow-plan"><strong>Préouverture annoncée</strong><span>'+esc(formatDate(plan.from)+' – '+formatDate(plan.through))+'</span>'+
            (plan.sectors?'<span>'+esc(plan.sectors)+'</span>':'')+(plan.lifts?'<span>'+number(plan.lifts)+' remontées prévues</span>':'')+'</div>':'';
        if(!r?.seasonStart&&r?.seasonFrom<=now&&r?.seasonEnd>=now)
            return planned+note('Saison annoncée du '+formatDate(r.seasonFrom)+' au '+formatDate(r.seasonEnd));
        const start=r?.seasonStart>=now?'Ouverture prévue le '+formatDate(r.seasonStart):'';
        const end=r?.seasonEnd>=now?'Fin de saison prévue le '+formatDate(r.seasonEnd):'';
        return planned+note([start,end].filter(Boolean).join(' · '));
    }
    function shortDepths(r,data){
        const label=data.length+' relevé'+(data.length>1?'s':'');
        const date=snowDate(r),day=date===stampDay(Date.now())?'':' · '+formatDate(date);
        const rows=depthPair(data,selected.areas[area]).map(pt=>{
            const alt=Number.isFinite(pt.altitude)?number(pt.altitude)+' m':'';
            return '<div><span>'+icon('snowflake')+esc(readingName(pt)||'Neige au sol')+'</span><small>'+alt+'</small><strong>'+number(pt.cm)+' cm</strong></div>';
        }).join('');
        return '<section class="snow-block snow-depth-preview"><h3>Neige au sol<button class="text-button" data-snow-page="depth">'+
            esc(label+day)+icon('chevron')+'</button></h3><div class="snow-depths">'+rows+'</div>'+localEstimate(r)+'</section>';
    }
    function localEstimate(r){
        if(selected.kind!=='fond'||detailData?.source!=='Carte Météo74'||localMeasurements(selected,r).length)return '';
        return note('Estimation à '+number(detailData.alt)+' m · '+number(detailData.cm)+' cm · '+detailData.source);
    }
    function freshAmounts(r,points){
        if(!observations.cardSnowfall)return '';
        const now=Date.now(),a=selected.areas[area];
        const amount=(cm,estimate=true)=>present(cm)?(estimate?'≈ ':'')+number(cm)+' cm':'—';
        const time=t=>(stampDay(t)===stampDay(now)?'':'Hier ')+C.clock(t/1000,zone);
        const data=points.map(pt=>{
            const site=depths?.readingSite?.(selected,r,pt,now);
            const reported=present(pt.freshCm)&&pt.freshCm<=250&&
                (pt.freshEnd==null?snowDate(r)===stampDay(now):pt.freshEnd<=now&&pt.freshEnd>now-90*minute);
            return {site,reported,pt};
        }).filter(x=>x.site||x.reported);
        if(!data.length)a.points.forEach(([lat,lon,alt],i)=>data.push({
            pt:{altitude:alt,name:i?a.summit:a.landmark},site:{lat,lon,alt}
        }));
        const bulletin=data.some(x=>x.site?.issuedAt),gauge=data.some(x=>x.site?.observedAt);
        const heading=bulletin?(gauge?'Depuis':'Depuis le bulletin'):'Depuis le relevé';
        const rows=data.map(({pt,site,reported})=>{
            const value=site&&observations.cardSnowfall(site);
            if(!value&&!reported)return '';
            const name=readingName(pt)||selected.name;
            const alt=present(pt.altitude)?number(pt.altitude)+' m':'';
            const since=value?.since,from=present(since)?
                (bulletin&&gauge?(site.issuedAt?'Bulletin ':'Relevé '):'')+time(value.start):'';
            const origin=reported?(pt.freshEnd?time(pt.freshEnd):'Bulletin'):time(value.end);
            const line=(main,sub)=>'<span>'+esc(main)+(sub?'<small>'+esc(sub)+'</small>':'')+'</span>';
            return '<div>'+line(name,alt)+line(amount(since),from)+
                line(reported?amount(pt.freshCm,false):amount(value.total),origin)+'</div>';
        }).join('');
        if(!rows)return '';
        return '<section class="snow-block snow-falls"><h3>Neige fraîche</h3>'+
            '<div class="snow-fall-head"><span>Point</span><span>'+heading+'</span><span>Sur 24 h</span></div>'+rows+'</section>';
    }
    function snowConditions(r){
        const depthDate=snowDate(r),recent=freshBulletin({date:depthDate});
        const data=measurements(r);
        function snowfall(item){
            const date=item.lastSnowDate,cm=present(item.lastSnowCm)?number(item.lastSnowCm)+' cm':'';
            if(date&&date>depthDate)return '';
            return [cm,date?formatDate(date):''].filter(Boolean).join(' · ');
        }
        const measurementsHTML=data.map(pt=>{
            const name=[readingName(pt),Number.isFinite(pt.altitude)?number(pt.altitude)+' m':''].filter(Boolean).join(' · ');
            const last=snowfall(pt);
            const details=[pt.quality,present(pt.freshCm)&&(!observations.cardSnowfall||snowDate(r)!==stampDay(Date.now()))?
                number(pt.freshCm)+' cm en 24 h':''].filter(Boolean);
            return '<div><span>'+esc(name||'Neige au sol')+(details.length?'<small>'+esc(details.join(' · '))+'</small>':'')+
                (last?'<small>Dernière chute · '+esc(last)+'</small>':'')+
                '</span><strong>'+number(pt.cm)+' cm</strong></div>';
        }).join('');
        const fall=[];
        if(recent){
            if(present(r.accumulation?.cm))fall.push(metric('Cumul annoncé · '+r.accumulation.name,number(r.accumulation.cm)+' cm'));
            if(r.quality&&!data.some(p=>p.quality===r.quality))fall.push(metric('Qualité de la neige',r.quality));
            if(present(r.freshCm)&&!data.some(p=>p.freshCm===r.freshCm))fall.push(metric('Neige en 24 h',number(r.freshCm)+' cm'));
            const last=snowfall(r);
            if(last&&!data.some(p=>p.lastSnowDate===r.lastSnowDate&&(!present(r.lastSnowCm)||p.lastSnowCm===r.lastSnowCm)))
                fall.push(metric('Dernière chute',last));
        }
        let html='<h3>Neige au sol</h3>';
        if(data.length)html+=localEstimate(r)+'<div class="snow-depths">'+measurementsHTML+'</div>';
        if(fall.length)html+='<div class="snow-metrics snow-quality">'+fall.join('')+'</div>';
        if(data.length||fall.length)html+=caption(depthDate,r.snowPublisher??r.publisher,null,snowKind(r)==='consulted',snowPublishedAt(r));
        if(!data.length&&detailData){
            html+='<div class="snow-depths snow-model"><div><span>Neige à '+number(detailData.alt)+' m</span><strong>'+
                number(detailData.cm)+' cm</strong></div></div>'+
                note('Estimation · '+detailData.source+' · '+C.date(detailData.time,zone,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}));
        }else if(!data.length&&!fall.length)html+=note(loadingWeather||loadingReport?'Recherche de la hauteur…':'Hauteur non communiquée.');
        return html;
    }
    function routeDetails(routes){
        const old=$('snow-report').querySelector('.snow-routes');
        const titles=[];
        const groups=['trails','lifts'].map(type=>{
            const rows=routes.filter(x=>x.type===type&&x.name);
            if(!rows.length)return '';
            const title=type==='trails'?'Pistes':'Remontées';
            titles.push(title.toLowerCase());
            return '<section data-type="'+type+'"><h4>'+title+' · '+rows.length+'</h4>'+rows.map(x=>{
                const key=labelFor(routeLabels,x.status)?x.status:'unknown';
                const info=[x.sector,labelFor(difficulties,x.difficulty)||x.difficulty,present(x.lengthKm)?number(x.lengthKm)+' km':'',x.hours].filter(Boolean);
                return '<div class="snow-line" data-status="'+key+'"><span>'+esc(x.name)+
                    (info.length?'<small>'+esc(info.join(' · '))+'</small>':'')+'</span>'+
                    '<span class="snow-state snow-'+key+'">'+esc(routeLabels[key])+'</span></div>';
            }).join('')+'</section>';
        }).join('');
        if(!groups)return '';
        const states=[['','Tous les états'],['open','Ouvertes'],['planned','Prévues'],['closed','Fermées'],
            ['delayed','Retardées'],['stopped','À l’arrêt'],['unknown','Non communiqué']];
        const search=routes.length>6?'<div class="snow-filter"><input type="search" aria-label="Rechercher une piste ou une remontée" placeholder="Piste, remontée, secteur…" value="'+
            esc(old?.querySelector('input')?.value||'')+'"><select aria-label="Filtrer par état" data-filter="state">'+
            states.filter(([key])=>!key||routes.some(r=>(labelFor(routeLabels,r.status)?r.status:'unknown')===key))
                .map(([key,title])=>'<option value="'+key+'"'+(key===old?.querySelector('[data-filter=state]')?.value?' selected':'')+'>'+title+'</option>').join('')+
            '</select>'+(titles.length>1?'<select aria-label="Filtrer par équipement" data-filter="type">'+
                [['','Tout'],['trails','Pistes'],['lifts','Remontées']].map(([key,title])=>'<option value="'+key+'"'+
                    (key===old?.querySelector('[data-filter=type]')?.value?' selected':'')+'>'+title+'</option>').join('')+'</select>':'')+'</div>':'';
        return '<div class="snow-routes" aria-label="Détail des '+titles.join(' et ')+'">'+search+groups+
            '<p class="snow-note" hidden>Aucun résultat pour ce filtre.</p></div>';
    }
    function filterRoutes(){
        const box=$('snow-report').querySelector('.snow-routes');
        if(!box)return;
        const status=box.querySelector('[data-filter=state]')?.value;
        const type=box.querySelector('[data-filter=type]')?.value;
        const words=normalize(box.querySelector('input')?.value||'').split(' ');
        let count=0;
        for(const group of box.querySelectorAll('section')){
            let shown=0;
            for(const row of group.querySelectorAll('.snow-line')){
                const text=normalize(row.firstElementChild.textContent);
                row.hidden=!!(type&&group.dataset.type!==type)||!!(status&&row.dataset.status!==status)||!words.every(w=>text.includes(w));
                if(!row.hidden)shown++;
            }
            group.hidden=!shown;count+=shown;
            group.querySelector('h4').textContent=(group.dataset.type==='trails'?'Pistes':'Remontées')+' · '+shown;
        }
        box.querySelector('p').hidden=!!count;
    }
    $('snow-report').oninput=filterRoutes;
    $('snow-report').onchange=filterRoutes;
    function reportCredits(credits){
        if(!Array.isArray(credits))return '';
        const links=new Map();
        for(const credit of credits){
            if(!credit?.name||typeof credit.url!=='string')continue;
            try{
                const url=new URL(credit.url);
                if(url.protocol!=='https:'||url.username||url.password)continue;
                links.set(url.href,'<a href="'+esc(url.href)+'" rel="noreferrer noopener">'+esc(credit.name)+'</a>');
            }catch{/* An invalid credit must not break the rest of the bulletin. */}
        }
        return links.size?'<div class="snow-source-links" role="group" aria-label="Sources du bulletin">'+[...links.values()].join('')+'</div>':'';
    }
    function paintReport() {
        if(!selected)return;
        const r=bestReport(selected),today=todayReport(r);
        const routes=today&&Array.isArray(r.routes)?r.routes:[];
        const main=liveCounts(r)?liveOpenings(r):'<h3>Ouvertures</h3>'+note(loadingReport?'Recherche du bulletin…':'Ouvertures du jour non communiquées.')+pastOpenings(r);
        const error=reportError||delayed(r);
        const footer=(error?'Bulletin non actualisé. ':'')+checkedLabel(r);
        const report=$('snow-report');
        const activeInput=report.querySelector('.snow-filter input');
        const focus=activeInput&&activeInput===document.activeElement;
        const oldHistory=report.querySelector('.snow-previous')?.open;
        const oldSources=report.querySelector('.snow-sources')?.open;
        const points=measurements(r);
        const names=[['trails','pistes'],['lifts','remontées']].filter(([type])=>routes.some(x=>x.type===type)).map(v=>v[1]);
        const viewRuns=names.length?'<button class="text-button snow-link" data-snow-page="runs">Voir les '+names.join(' et ')+icon('chevron')+'</button>':'';
        const dates=schedule(r);
        const upcoming=r?.plan?.through>=stampDay(Date.now())||r?.seasonStart>=stampDay(Date.now());
        const credits=reportCredits(r?.credits);
        const sources=credits||footer||selected.domain?'<details class="snow-sources"'+(oldSources?' open':'')+'><summary>'+icon('info')+
            'Sources et mises à jour'+icon('chevron')+'</summary>'+
            (footer&&!error?note(footer):'')+note(selected.domain)+
            (liveCounts(r)?caption(r.date,r.publisher,r.scope,r.dateKind==='consulted',r.publishedAt):'')+
            (points.length?caption(snowDate(r),r.snowPublisher??r.publisher,null,snowKind(r)==='consulted',snowPublishedAt(r)):'')+
            credits+'</details>':'';
        report.innerHTML='<section class="snow-block snow-opening">'+main+
            (dates?'<div class="'+(liveCounts(r)&&!upcoming?'snow-full-caption':'')+'">'+dates+'</div>':'')+
            viewRuns+(routes.length?routeDetails(routes):'')+'</section>'+
            (points.length?shortDepths(r,points):'')+
            '<section class="snow-block snow-depth-full'+(points.length?' has-readings':'')+'">'+snowConditions(r)+'</section>'+
            freshAmounts(r,points)+
            (error?'<p class="snow-note snow-checked">'+esc(footer)+' <button class="text-button" data-snow-retry="report">Réessayer</button></p>':'')+
            sources;
        const history=report.querySelector('.snow-previous');
        if(history&&oldHistory)history.open=true;
        filterRoutes();
        if(focus){
            const search=report.querySelector('.snow-filter input');
            search?.focus({preventScroll:true});search?.setSelectionRange(activeInput.selectionStart,activeInput.selectionEnd);
        }
    }
    async function loadWeather(s,signal,force) {
        const points=s.areas.flatMap(a=>a.points);
        if (!force && !weatherError && points.every(p=>{
            const entry=getWeather(p),v=entry?.value;
            return recentWeather(entry)&&v.daily?.sky&&(!root.ForecastClouds||v.daily.outlook&&v.daily.forecastReview===3)&&v.daily.precipitation_sum&&recent({at:v.dailyAt},20*minute);
        }))return;
        loadingWeather=true;weatherError=false;paintConditions();
        try{await batchWeather(points,true,signal);}
        catch{if(!signal.aborted)weatherError=true;}
        finally{if(!signal.aborted){loadingWeather=false;paintConditions();}}
    }
    async function loadReport(s,signal,force) {
        if (!s.report) return;
        const cache=getReport(s);
        if(!force&&!reportError&&recent(cache,reportTTL(cache))&&!newerReport(summary?.value?.[reportId(s)],cache.value))return;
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
    function warnings(force=false){if(selected)vigilance?.show('snow',[{station:selected,area,level}],force);}
    function detail(s,home=false,saved=null) {
        if(!home)listY=window.scrollY;
        observations.leave();
        fromHome=home;resetRequests();selected=s;
        area=s.areas[saved?.area]?saved.area:0;
        level=s.areas[area].points[saved?.level]?saved.level:0;
        showWeather=!!saved?.showWeather;
        $('snow-back-label').textContent=home?'Accueil':'Stations';paintPin();
        const cameras=root.MeteoWebcamCatalog?.forStation(s);
        $('snow-webcams').hidden=!openWebcams||!cameras?.views.length;
        webcams?.stationPreview(cameras);
        $('snow-directory').hidden=true;$('snow-detail').hidden=false;
        $('snow-name').textContent=s.name;$('snow-domain').textContent=s.reportId?commonBulletin(s):s.domain;
        $('snow-domain').hidden=s.areas.length>1||!s.domain||s.domain===s.name;
        $('snow-area-wrap').hidden=s.areas.length<2;
        $('snow-area').innerHTML=s.areas.map((a,i)=>'<option value="'+i+'">'+esc(a.name)+'</option>').join('');
        $('snow-area').value=String(area);
        loadingReport=false;loadingWeather=false;weatherError=false;reportError=false;
        showPanel(saved?.panel);warnings();
        $('snow-days').replaceChildren();$('snow-report').replaceChildren();paintConditions();
        loadWeather(s,lifetime.signal,false);loadReport(s,lifetime.signal,false);updateDepths();
        if(saved){
            listY=saved.listY;
            const report=$('snow-report');
            for(const [selector,value] of [['.snow-filter input',saved.query],['[data-filter=state]',saved.status],['[data-filter=type]',saved.type]]){
                const control=report.querySelector(selector);
                if(control&&value)control.value=value;
            }
            filterRoutes();
            for(const d of $('snow-days').querySelectorAll?.('details')||[])d.open=saved.days?.includes(d.dataset.day);
            const sources=report.querySelector('.snow-sources');if(sources)sources.open=saved.sources;
            const previous=report.querySelector('.snow-previous');if(previous)previous.open=saved.previous;
        }
        window.scrollTo(0,saved?.scroll||0);$('snow-name').focus({preventScroll:true});
    }
    function back() {
        if (!selected) return false;
        if(fromHome){goHome();return true;}
        const id=selected.id;
        directory();$('snow-groups').querySelector('[data-station="'+id+'"]')?.focus({preventScroll:true});window.scrollTo(0,listY);return true;
    }
    $('snow-back').onclick=back;
    $('snow-search').oninput=changeFilters;
    $('snow-region').onchange=changeFilters;
    $('snow-layout').onclick=()=>{
        mapMode=!mapMode;
        if(!mapMode)observations.leave();
        storage.set('snow.layout',mapMode?'map':'list');
        directory();
    };
    $('snow-favorites').onclick=()=>{filters.favorites=!filters.favorites;changeFilters();};
    $('snow-open').onclick=()=>{filters.open=!filters.open;changeFilters();};
    $('snow-reset').onclick=()=>{
        $('snow-search').value='';$('snow-region').value='';
        filters.favorites=false;filters.open=false;changeFilters();
    };
    for(const tab of document.querySelectorAll('[data-ski]'))tab.onclick=()=>{
        if(kind===tab.dataset.ski)return;
        kind=tab.dataset.ski;storage.set('snow.kind',kind);changeFilters();
    };
    $('snow-groups').onclick=e=>{
        const pin=e.target.closest('[data-pin-ski]');
        if(pin){
            const id=pin.dataset.pinSki;pinStation(id);
            if(filters.favorites)directory();
            else pin.setAttribute('aria-pressed',String(isPinned(id)));
            return;
        }
        const b=e.target.closest('[data-station]');if(b)detail(byId.get(b.dataset.station));
    };
    $('snow-levels').onclick=e=>{
        const b=e.target.closest('[data-level]');if(!b)return;
        const next=Number(b.dataset.level);
        showWeather=next===level?!showWeather:panel!=='days';
        level=next;warnings();paintConditions();$('snow-levels').children[level].focus({preventScroll:true});
    };
    $('snow-webcams').onclick=()=>{if(selected)openWebcams?.(selected);};
    if(webcams)$('snow-camera-map').onclick=$('snow-webcams').onclick;
    $('snow-area').onchange=()=>{area=Number($('snow-area').value);level=0;warnings();paintConditions();};
    $('snow-detail').onclick=e=>{
        const tab=e.target.closest('[data-snow-page]');
        if(tab){showPanel(tab.dataset.snowPage,true);return;}
        const b=e.target.closest('[data-snow-retry]');if(!b||!selected)return;
        if(b.dataset.snowRetry==='report'&&!loadingReport)loadReport(selected,lifetime.signal,true);
        if(b.dataset.snowRetry==='weather'&&!loadingWeather)loadWeather(selected,lifetime.signal,true);
    };
    const homeWeatherErrors=new Set(),homeReportErrors=new Set();
    // A town already has its own forecast. Read the mountain bulletin without
    // substituting a ski lift's temperature, sky, forecast or elevation.
    function homeInfo(s,{includeScope=true}={}){
        const base=s.areas[0].points[0],r=bestReport(s);
        const snowCurrent=snowDate(r)===stampDay(Date.now())&&
            !delayed({stale:r.snowStale??r.stale,checked_at:snowCheckedAt(r)});
        const points=snowCurrent?localMeasurements(s,r):[];
        const distance=p=>Number.isFinite(p.altitude)?Math.abs(p.altitude-base[2]):Infinity;
        const point=points.reduce((best,p)=>!best||distance(p)<distance(best)?p:best,null);
        const estimated=point?null:depthAt(base,getWeather(base)?.value?.current)?.cm??null;
        const depth=point?number(point.cm)+' cm':estimated!==null?'≈ '+number(estimated)+' cm':null;
        const where=point?(Number.isFinite(point.altitude)?number(point.altitude)+' m':point.name||null):
            estimated!==null?number(base[2])+' m':null;
        // freshCm is the actual 24-hour amount. A last snowfall or an amount
        // from another level is not a substitute for this point's reading.
        const end=point?.freshEnd;
        const timely=end==null||Number.isFinite(end)&&end<=Date.now()&&end>Date.now()-90*minute;
        const cm=point?.freshCm??(s.reportId||points.some(p=>present(p.freshCm))?null:r?.freshCm);
        const fresh=snowCurrent&&timely&&present(cm)?number(cm)+' cm':null;
        let opening=null;
        if(todayReport(r)){
            const count=(stat,unit)=>openCount(stat).replace(' / ','/')+' '+unit+
                (unit!=='km'&&Math.max(stat.open,stat.total||0)>1?'s':'');
            if(present(r.trails?.open))opening=count(r.trails,'piste');
            else if(present(r.km?.open))opening=count(r.km,'km');
            else if(present(r.lifts?.open))opening=count(r.lifts,'remontée');
            else opening=labelFor(stateLabels,r.areaStatus)||null;
            if(opening&&s.reportId&&includeScope)opening='Domaine commun · '+opening;
        }
        return {depth,where,fresh,opening};
    }
    function paintHome(node,s) {
        const field=k=>node.querySelector('[data-field="'+k+'"]');
        const base=s.areas[0].points[0], cur=skyAtPoint(base);
        const r=bestReport(s),today=todayReport(r);
        const measured=localMeasurements(s,r).sort((a,b)=>Math.abs((a.altitude??base[2])-base[2])-Math.abs((b.altitude??base[2])-base[2]))[0];
        field('town').textContent=s.name;field('following').hidden=false;
        field('following').textContent=s.kind==='fond'?'Ski de fond':'Ski alpin';
        const cached=homeWeatherErrors.has(s.id)||!currentValid(cur);
        field('date').textContent=cur?(cached?'Données du ':'')+C.date(cur.time,zone,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'';
        const reading=airTemperature(base,cur),tempLabel=number(reading.temperature);
        if(cur&&liveStations){
            const stamp=reading.kind==='reading'?reading.sites[0].site.time/1000:cur.time;
            field('date').textContent=(cached?'Données du ':'')+C.date(stamp,zone,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+(reading.kind==='reading'?' · Relevé':'');
        }
        field('temperature').innerHTML=tempLabel+'<sup>°</sup>';
        node.classList.toggle('long-temp',tempLabel.length>=4);
        field('condition').textContent=cur?C.condition(cur.weather_code,cur.is_day===1,cur.cloud_cover,cur.precipitation,cur).label:'Météo indisponible';
        field('feels').textContent=(s.kind==='fond'?'Repère nordique':'Départ')+' · '+number(base[2])+' m';
        field('symbol').innerHTML=cur?weather(cur.weather_code,cur.is_day===1,cur.cloud_cover,cur.precipitation,cur):'';
        node.classList.toggle('is-night',cur?.is_day===0);
        const stat=(key,label,val,symbol)=>{const b=field(key);b.textContent=val;b.nextElementSibling.textContent=label;const i=b.parentElement.previousElementSibling;if(i.dataset.icon!==symbol){i.dataset.icon=symbol;i.innerHTML=icon(symbol);}};
        const depth=measured?.cm??depthAt(base,cur)?.cm;
        const depthLabel=!measured?'Neige':snowDate(r)===stampDay(Date.now())?'Neige relevée':'Neige du '+snowDate(r).slice(5).split('-').reverse().join('/');
        stat('wind',depthLabel,Number.isFinite(depth)?number(depth)+' cm':'—','drop');
        const current=today&&openings(r).find(x=>x.value);
        const status=today&&labelFor(stateLabels,r.areaStatus);
        const label=current?current.key==='km'?'Km ouverts':current.key==='trails'?'Pistes ouvertes':'Remontées':status?'Domaine':homeReportErrors.has(reportId(s))||delayed(r)?'Bulletin ancien':'Ouverture';
        const sharedLabel=s.reportId&&current&&({km:'Km du domaine',trails:'Pistes du domaine',lifts:'Remontées du domaine'})[current.key];
        stat('humidity',sharedLabel||label,current?openCount(r[current.key]):status||'—','calendar');
        const top=s.kind==='alpin'?s.areas.reduce((b,a)=>a.points[1][2]>b.points[1][2]?a:b):null;
        stat('range',top?(top.reference==='osm'?'Point haut':'Sommet'):'Altitude',top?number(top.points[1][2])+' m':number(base[2])+' m','mountain');
        node.querySelector('.card-hit').setAttribute('aria-label','Ouvrir la fiche de '+s.name+' · '+field('following').textContent);
        node.classList.toggle('stale-data',!!cur&&cached);
        const trail=today&&r.trails;
        const opening=trail&&present(trail.open)?openCount(trail)+' pistes ouvertes':
            current?current.title+' · '+current.value:status||'Ouverture non communiquée';
        const place=measured&&Number.isFinite(measured.altitude)?number(measured.altitude)+' m':measured?.name;
        return {current:cur,opening,depth:present(depth)?number(depth)+' cm':'—',
            where:!present(depth)?'Neige':!measured?'Neige':snowDate(r)===stampDay(Date.now())?(place||depthLabel):depthLabel};
    }
    function stopHome(){homeRequest?.controller.abort();homeRequest=null;}
    function loadHomeReports(rows,force,update){
        return loadHome([],force,update,rows);
    }
    async function loadHome(rows,force,update,reportOnlyRows=[]){
        const reports=[...new Map([...rows,...reportOnlyRows].map(s=>[s.id,s])).values()];
        const key=rows.map(s=>s.id).join(',')+'|'+reports.map(s=>s.id).join(',');
        if(homeRequest?.key===key&&(!force||homeRequest.force)){
            homeRequest.update=update;
            return homeRequest.task;
        }
        stopHome();if(!reports.length)return;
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
                    request.update?.(s);
                }
            }
        }
        const groups=new Map();
        for(const station of reports){
            const id=reportId(station);
            if(!groups.has(id))groups.set(id,[]);
            groups.get(id).push(station);
        }
        const queue=groups.entries();
        async function counts(){
            for(const [id,members] of queue){
                if(signal.aborted)return;
                const s=members[0];
                try{
                    const refresh=force||homeReportErrors.has(id);
                    const listed=summary?.value?.[id];
                    const covered=recent(summary,15*minute)&&todayReport(listed)&&
                        (liveCounts(listed)||snowDate(listed)===stampDay(Date.now())&&measurements(listed).length);
                    if(s.report&&(refresh||!covered))
                        await bulletin(s,signal,refresh);
                    if(!signal.aborted)homeReportErrors.delete(id);
                }catch{if(!signal.aborted)homeReportErrors.add(id);}
                if(!signal.aborted)members.forEach(station=>request.update?.(station));
            }
        }
        if(rows.some(s=>!localMeasurements(s,bestReport(s)).length))
            observations?.cardDepths?.(signal,()=>rows.forEach(s=>request.update?.(s)));
        request.task=Promise.all([temps(),counts(),counts()]);
        try{await request.task;}finally{if(homeRequest===request)homeRequest=null;}
    }
    function snapshot(){
        if(!selected)return {id:null,listY:window.scrollY};
        const report=$('snow-report');
        return {id:selected.id,home:fromHome,area,level,showWeather,panel,listY,scroll:window.scrollY,
            query:report.querySelector('.snow-filter input')?.value,
            status:report.querySelector('[data-filter=state]')?.value,
            type:report.querySelector('[data-filter=type]')?.value,
            days:[...($('snow-days').querySelectorAll?.('details[open]')||[])].map(d=>d.dataset.day),
            sources:report.querySelector('.snow-sources')?.open,
            previous:report.querySelector('.snow-previous')?.open};
    }
    function restore(saved){
        active=true;
        if(saved&&byId.has(saved.id)){detail(byId.get(saved.id),saved.home,saved);return;}
        listY=saved?.listY||0;fromHome=false;directory();window.scrollTo(0,listY);
    }
    function suspend(){
        stopHome();
        summaryRequest?.abort();summaryRequest=null;
        lifetime?.abort();clearTimeout(timer);
        loadingReport=false;loadingWeather=false;
    }
    depths?.connect({getWeather,bestReport,summary:loadSummaries});
    return {
        enter(id){active=true;if(byId.has(id)){detail(byId.get(id),true);return;}fromHome=false;directory();window.scrollTo(0,listY);},
        paintHome,homeInfo,loadHome,loadHomeReports,stopHome,snapshot,restore,
        baseWeather:point=>getWeather(point)?.value,
        repaintTemperatures(){
            if(!active)return;
            if(selected)paintConditions();
            else visible.forEach(b=>{if(b.isConnected)paintPreview(b);});
        },
        suspend,
        leave(){active=false;if(selected)webcams?.leave();observations.leave();suspend();if(!selected)listY=window.scrollY;resetRequests();selected=null;},
        async refresh(force=false){
            if(!active)return;
            if(lifetime.signal.aborted)lifetime=new AbortController();
            warnings(force);updateDepths();
            if(!selected){
                // Keep search, expanded groups, scroll position and map state during periodic refresh.
                attempted.clear();
                if(force)visible.forEach(b=>forcePreview.add(b.dataset.station));
                showResults();
                return Promise.all([mapMode&&observations.refresh(force),loadSummaries(force),!mapMode&&previews()]);
            }
            webcams?.refresh(force);
            return Promise.all([!loadingWeather&&loadWeather(selected,lifetime.signal,force),
                !loadingReport&&loadReport(selected,lifetime.signal,force)]);
        },back
    };
}
const api={create,normalize,matches,forecastURL,forecastSnow,freshBulletin,upperReading,hasOpenTrails};
if(typeof module==='object'&&module.exports)module.exports=api;else root.MeteoSnow=api;
})(globalThis);
