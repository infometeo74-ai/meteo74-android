/* One favourite per place, including the mountain bulletin where available. */
(function(root){
'use strict';
function ordered(rows,keys){
    const remaining=new Map(rows.map(row=>[row.key,row])),result=[];
    if(Array.isArray(keys))for(const key of keys){
        if(!remaining.has(key))continue;
        result.push(remaining.get(key));remaining.delete(key);
    }
    return result.concat([...remaining.values()]);
}
function move(rows,key,direction){
    const keys=rows.map(e=>e.key),index=keys.indexOf(key);
    const target=index+(direction==='up'?-1:direction==='down'?1:0);
    if(index>=0&&target>=0&&target<keys.length)[keys[index],keys[target]]=[keys[target],keys[index]];
    return keys;
}
function sky(current){
    if(!current)return 'pending';
    if(current.precipitation>0||current.weather_code>=51)return 'wet';
    return current.cloud_cover>80||[3,45,48].includes(current.weather_code)?'cloudy':'sunny';
}
// Merge the old ski:* keys and search results before drawing any cards. A paired
// station is stored once, as a place. Its star is derived from that same place.
function reconcile({favorites,stationIds,order,following},C,resorts,byId){
    const records=new Map(),alias=new Map(),paired=new Map(),standalone=[];
    function add(p,s){
        const place=paired.get(s?.id)||(s&&resorts.isCommune(s)?resorts.placeFor(s):p);
        const key=C.placeKey(place);
        if(!records.has(key))records.set(key,place);
        if(s){
            paired.set(s.id,place);
            alias.set('ski:'+s.id,key);
        }
        alias.set(C.placeKey(p),key);
    }
    for(const p of favorites)if(C.validPlace(p))add(p,resorts.stationFor(p));
    for(const id of new Set(stationIds)){
        const station=byId.get(id);
        if(!station)continue;
        const p=resorts.placeFor(station);
        if(p)add(p,station);
        else standalone.push(id);
    }
    const prior=[...(Array.isArray(order)?order:[]),...(following?['location']:[]),
        ...favorites.filter(C.validPlace).map(C.placeKey),...stationIds.map(id=>'ski:'+id)];
    const keys=prior.map(key=>alias.get(key)||key);
    return {favorites:[...records.values()],stationIds:standalone,order:[...new Set(keys)]};
}
// A moving location must stay independent of a saved village. Hide that village
// only while both resolve to the same place, so it reappears after a journey.
function visible(rows,C){
    const gps=rows.find(e=>e.key==='location');
    const remaining=rows.filter(e=>!gps?.place||!e.place||e===gps||!(
        gps.station&&gps.station.id===e.station?.id||
        C.placeKey(e.place)===C.placeKey(gps.place)||
        gps.townCode&&gps.townCode===e.townCode
    ));
    // A named ski village can have two independent sports bulletins. Keep
    // both pins and both detail pages, and show their shared name only once.
    const groups=new Map(),result=[];
    for(const entry of remaining){
        const s=entry.station,key=s&&s.region+'|'+s.name;
        const index=groups.get(key),other=result[index];
        if(other&&other.station.kind!==s.kind){
            const nordic=s.kind==='fond'?entry:other;
            result[index]={...(entry===nordic?other:entry),nordic:nordic.station};
        }else{
            if(key)groups.set(key,result.length);
            result.push(entry);
        }
    }
    return result;
}
function shortName(name){
    return ({'Chamonix-Mont-Blanc':'Chamonix','Les Contamines-Montjoie':'Les Contamines',
        'Saint-Gervais-les-Bains':'Saint-Gervais'})[name]||name;
}
// A hidden favourite is monitored only if the optional, standalone radar
// status tile still needs it. Never substitute a different town for that tile.
function radarEntries(shown,primary,monitorPrimary){
    const list=monitorPrimary&&primary?[primary,...shown.filter(e=>e.key!==primary.key)]:shown;
    return list.map(({key,place,station})=>{
        if(place||!station)return {key,place};
        const base=station.areas?.[0]?.points?.[0];
        if(!base)return {key};
        const [latitude,longitude,elevation]=base;
        return {key,place:{name:station.name,latitude,longitude,elevation,base}};
    });
}
function create({escape:esc,icon}){
    function showAlert(node,info,place,open){
        const button=node?.querySelector('.place-alert');
        if(!button)return;
        button.hidden=!info;
        if(!info){
            button.onclick=null;
            button.removeAttribute('aria-label');
            button.textContent='';
            delete button.dataset.kind;
            delete button.dataset.label;
            return;
        }
        const kind=info.kind||'unknown';
        const symbol=kind==='snow'||kind==='mix'?'snowflake':'drop';
        if(button.dataset.kind!==kind||button.dataset.label!==info.short){
            button.dataset.kind=kind;
            button.dataset.label=info.short;
            const label=esc(info.short).replace(/(\d+ min)$/,'<span class="delay">$1</span>');
            button.innerHTML=icon(symbol)+'<span>'+label+'</span>';
        }
        button.setAttribute('aria-label',[place.name,info.title,info.detail,'Ouvrir le radar'].join(', '));
        button.onclick=()=>open(place);
    }
    function snowLine(snow,expanded=false){
        if(!snow)return '';
        const cells=[];
        if(snow.depth)cells.push('<span>'+icon('snowflake')+
            (expanded?'Au sol ':'')+'<b>'+esc(snow.depth)+'</b>'+
            (snow.where?(/^\d[\d\s]* m$/.test(snow.where)?' à ':' · ')+esc(snow.where):'')+'</span>');
        if(snow.fresh)cells.push('<span class="fresh">'+(expanded?'Neige fraîche ':'')+'<b>'+esc(snow.fresh)+'</b> / 24 h</span>');
        if(snow.opening)cells.push('<span class="runs">'+icon('mountain')+esc(snow.opening)+'</span>');
        return cells.join('');
    }
    function decorate(node,entry,snow,principal=true){
        const field=k=>node.querySelector('[data-field="'+k+'"]');
        const gps=entry.key==='location',ski=entry.station;
        const meta=node.querySelector('.home-meta');
        const alt=node.dataset.altitude;
        const kind=ski?.kind==='fond'?'Ski de fond':'Station';
        meta.innerHTML=[gps?(entry.place?.name&&entry.place.name!=='Ma position'?icon('locate')+'Ma position':''):ski?icon(ski.kind==='fond'?'tracks':'mountain')+kind:
            !principal||node.classList.contains('compact')?'':icon('pin')+'Lieu principal',esc(alt||'')].filter(Boolean).join(' · ');
        meta.hidden=!meta.innerHTML;
        const strip=node.querySelector('.resort-strip');
        strip.innerHTML=snowLine(snow);
        strip.hidden=!strip.innerHTML;
        const hit=node.querySelector('.card-hit');
        const bits=[entry.place?.name||field('town').textContent,meta.textContent,field('temperature').textContent,
            field('condition').textContent,field('bounds').textContent,
            ...Array.from(strip.children,x=>x.textContent)];
        if(node.classList.contains('stale-data'))bits.push(field('date').textContent);
        hit.setAttribute('aria-label',bits.filter(Boolean).join(', '));
    }
    function controls(entry,i,length){
        const label=esc(entry.key==='location'?'Ma position':entry.place?.name||entry.station.name);
        const sub=entry.nordic?'Ski alpin et ski de fond':entry.key==='location'?entry.place?.name||'Position du téléphone':entry.station?(entry.station.kind==='fond'?'Ski de fond':'Station de ski'):entry.place.admin2||entry.place.country||'Commune enregistrée';
        const key=esc(entry.key);
        const arrow=(direction,verb,disabled)=>'<button data-move="'+direction+'" data-id="'+key+'" class="icon-button" aria-label="'+
            verb+' '+label+'"'+(disabled?' disabled':'')+'>'+icon('chevron')+'</button>';
        return '<div class="favorite-row"><button class="favorite-choose" data-open="'+key+'">'+
            '<span><b>'+label+'</b><small>'+(i?'':'Principal · ')+esc(sub)+'</small></span></button>'+
            (length>1?arrow('up','Monter',!i)+arrow('down','Descendre',i===length-1):'')+
            '<button class="icon-button" data-delete="'+key+'" aria-label="Retirer '+label+'">'+icon('trash')+'</button></div>';
    }
    return {decorate,snowLine,controls,showAlert};
}
const api={ordered,move,sky,reconcile,visible,shortName,radarEntries,create};
if(typeof module==='object'&&module.exports)module.exports=api;else root.MeteoHome=api;
})(globalThis);
