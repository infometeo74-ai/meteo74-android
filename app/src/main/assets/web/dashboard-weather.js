/* Dashboard previews share the detail screen's readings, periods and artwork.
   Requests and gestures belong to the dashboard, never to an individual tile. */
(function(root){
'use strict';
const headings={
    hourly:['thermometer','Par heure'],daily:['calendar','Par jour'],
    sun:['sun','Soleil'],snow:['snowflake','Neige'],alert:['radar','Radar · 30 min']
};
function create(ctx){
    const {C,F,icon,escape:esc,weather,weatherImage}=ctx;
    const rendered=new WeakMap();
    let notice=null,available=false;
    const entryFor=tile=>ctx.allEntries().find(e=>e.key===tile.ref);
    const missing=message=>'<div class="dw-empty">'+message+'</div>';
    const degrees=n=>C.finite(n)?C.fmt(n)+'°':'—';
    const probability=n=>'<span class="dw-prob">'+(C.finite(n)?icon('drop')+C.fmt(n)+' %':'—')+'</span>';
    function hourly(d,size){
        // Use the next full hour, including across daylight saving transitions.
        const rows=C.hours(d,Date.now()/1000+3600).slice(0,size==='s'?3:6);
        if(!rows.length)return missing('Prévisions indisponibles');
        let graph='';
        if(size==='l'&&rows.length>1&&rows.every((h,i)=>C.finite(h.temperature)&&h.time===rows[0].time+i*3600)){
            const scale=C.scale(rows.map(h=>h.temperature));
            const points=rows.map((h,i)=>[(i+.5)*300/rows.length,50-44*scale.ratio(h.temperature)]);
            graph='<svg class="dw-trend" viewBox="0 0 300 56" preserveAspectRatio="none" aria-hidden="true">'+
                '<polyline points="'+points.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="currentColor" stroke-width="2"/>'+
                points.map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="3.5" fill="currentColor"/>').join('')+'</svg>';
        }
        return '<div class="dw-cols">'+rows.map(h=>
            '<div><span class="dw-time">'+C.date(h.time,d.timezone,{hour:'2-digit'})+'</span>'+
            weather(h.code,h.isDay,h.cloud,h.precip,h.details)+'<b>'+degrees(h.temperature)+'</b>'+
            probability(h.probability)+'</div>'
        ).join('')+'</div>'+graph;
    }
    function daily(d,place,size){
        const a=d.daily,di=ctx.todayIndex(d);
        if(di<0)return missing('Prévisions indisponibles');
        const forecast=ctx.regional(place)&&F.card(d)?.values;
        const scale=C.scale([...(a.temperature_2m_min||[]),...(a.temperature_2m_max||[])]);
        const large=size==='l';
        const cells=a.time.slice(di,di+(size==='s'?3:5)).map((time,offset)=>{
            const i=di+offset,lo=a.temperature_2m_min?.[i],hi=a.temperature_2m_max?.[i];
            const sky=forecast?.[F.civil(time).slice(0,10)+'/day'];
            let symbol;
            if(sky?.icon)symbol='<img class="weather-icon" alt="'+esc(sky.label)+'" src="'+esc(weatherImage(sky.icon+'.webp'))+'">';
            else{
                const {code,total,precip,details}=F.daySky(a,i,C.dailyClouds(d,i));
                symbol=weather(code,true,total,precip,details);
            }
            const day=large&&offset<2?(offset?'Demain':'Aujourd’hui'):
                C.date(time,d.timezone,{weekday:'short'}).replace('.','');
            const rain=probability(a.precipitation_probability_max?.[i]);
            const bar=scale&&C.finite(lo)&&C.finite(hi)?'<i style="left:'+(100*scale.ratio(lo))+
                '%;width:'+Math.max(3,100*(hi-lo)/(scale.high-scale.low))+'%"></i>':'';
            return '<div><span class="dw-time">'+day+'</span>'+symbol+(large?rain:'')+
                '<b class="dw-low">'+degrees(lo)+'</b>'+(large?'<span class="dw-track">'+bar+'</span>':'')+
                '<b class="dw-high">'+degrees(hi)+'</b>'+(size==='m'?rain:'')+'</div>';
        });
        return '<div class="'+(large?'dw-rows':'dw-cols')+'">'+cells.join('')+'</div>';
    }
    function sun(d){
        const di=ctx.todayIndex(d),rise=d.daily.sunrise?.[di],set=d.daily.sunset?.[di];
        if(di<0||!C.finite(rise)||!C.finite(set)||set<=rise)return missing('Horaires indisponibles');
        const minutes=Math.round((set-rise)/60),t=(Date.now()/1000-rise)/(set-rise);
        const point=t>0&&t<1?'<span style="left:'+(4+92*t)+'%;bottom:'+(7+332*t*(1-t))+'%"></span>':'';
        const time=(label,epoch)=>'<div>'+label+'<b>'+C.clock(epoch,d.timezone)+'</b></div>';
        return '<div class="dw-path" aria-hidden="true">'+
            '<svg viewBox="0 0 100 100" preserveAspectRatio="none">'+
            '<path d="M4 93Q50 -73 96 93" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>'+
            '</svg>'+point+'</div><div class="dw-times">'+time('Lever',rise)+time('Coucher',set)+'</div>'+
            '<div class="dw-length">'+Math.floor(minutes/60)+' h '+String(minutes%60).padStart(2,'0')+' de jour</div>';
    }
    function snow(station){
        const {depth,where,fresh,opening}=ctx.winter.homeInfo(station,{includeScope:false})||{};
        if(!depth&&!fresh&&!opening)return missing('Bulletin indisponible');
        return '<div class="dw-report">'+
            (depth?'<div class="dw-depth"><b>'+esc(depth)+'</b><span>Au sol'+(where?' · '+esc(where):'')+'</span></div>':'')+
            (fresh?'<div class="dw-fresh">'+icon('snowflake')+'<b>'+esc(fresh)+'</b> / 24 h</div>':'')+
            (opening?'<div class="dw-runs">'+icon(station.kind==='fond'?'tracks':'mountain')+esc(opening)+'</div>':'')+'</div>';
    }
    function alert(info,status){
        notice=info;
        available=status?.available===true;
    }
    function radar(){
        const symbol=notice?.kind==='snow'?'snowflake':notice?'drop':'radar';
        const title=notice?.title||(available?'Aucune alerte en cours':'Radar indisponible');
        return '<div class="dw-signal">'+icon(symbol)+'<div><b>'+esc(title)+'</b>'+
            (notice?.detail?'<span>'+esc(notice.detail)+'</span>':'')+'</div></div>';
    }
    function render(node,tile){
        const {kind,ref}=tile,size=['s','m','l'].includes(tile.size)?tile.size:'m';
        let [glyph,label]=headings[kind];
        let name,body,state='',saved=false;
        if(kind==='snow'){
            const station=ctx.stationsById.get(ref);
            name=station?.name;
            if(station?.reportId)label='Domaine commun';
            body=station?snow(station):missing('Station indisponible');
        }else if(kind==='alert'){
            const primary=ctx.primary();
            name=primary?.name;
            if(primary)state=notice?' dw-warning':available?' dw-clear':'';
            body=primary?radar():missing('Aucun lieu principal');
        }else{
            const place=entryFor(tile)?.place,d=place&&ctx.cached(place)?.data;
            name=place?.name;
            if(!place)body=missing('Lieu indisponible');
            else if(!d)body=missing(ctx.errors.has(C.placeKey(place))?'Météo indisponible':'Chargement…');
            else{
                saved=ctx.errors.has(C.placeKey(place))||Date.now()/1000-d.current?.time>1800;
                if(kind==='hourly')body=hourly(d,size);
                else if(!d.daily?.time?.length)body=missing('Données indisponibles');
                else body=kind==='daily'?daily(d,place,size):sun(d);
            }
        }
        const caption=saved&&size==='s'?({hourly:'Heures',daily:'Jours',sun:'Soleil'}[kind]+' · Enregistré'):
            icon(glyph)+(saved?'Enregistré · ':'')+label;
        const html='<div class="dw-card dw-'+kind+' dw-'+size+state+'">'+
            '<div class="dw-caption">'+caption+'</div>'+
            (name?'<strong class="dw-name'+(name.length>14?' dw-compact':'')+'">'+esc(name)+'</strong>':'')+body+'</div>';
        if(rendered.get(node)!==html||!node.firstElementChild){node.innerHTML=html;rendered.set(node,html);}
    }
    function open(tile){
        if(tile.kind==='alert')return ctx.switchView('radar',null,{radarPlace:ctx.primary()});
        if(tile.kind==='snow')return ctx.switchView('snow',tile.ref);
        if(tile.kind==='daily'){
            const entry=entryFor(tile);
            if(entry?.place)return ctx.openForecast(entry);
            return ctx.toast('Lieu indisponible');
        }
        ctx.openEntry(tile.ref);
    }
    return {render,open,alert};
}
root.DashboardWeather={create};
})(globalThis);
