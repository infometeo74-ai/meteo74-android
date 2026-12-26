/* One order for towns, the mobile position and pinned ski resorts.
   Keep the existing stores independent so no location or forecast is lost. */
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
function create({$,C,escape:esc,icon,weather}){
    function renderHourly(entry,d){
        const hours=d?C.hours(d,Date.now()/1000+3600).slice(0,6):[];
        $('home-outlook').hidden=!hours.length;
        const el=$('home-hourly');
        el.innerHTML=hours.map(h=>'<span class="home-hour"><span>'+
            esc(C.date(h.time,d.timezone,{hour:'numeric'}))+'</span>'+
            weather(h.code,h.isDay,h.cloud,h.precip,h.details)+'<b>'+C.fmt(h.temperature)+'°</b><small class="hour-risk">'+icon('drop')+C.fmt(h.probability)+' %</small></span>').join('');
        el.dataset.key=entry.key;
        $('home-forecast').dataset.place=entry.key;
    }
    function compact(node,entry,snow){
        const f=k=>node.querySelector('[data-field="'+k+'"]');
        const text=k=>esc(f(k).textContent);
        const ski=entry.station;
        const stale=node.classList.contains('stale-data');
        const type=ski?.kind==='fond'?'tracks':'mountain';
        const mark=ski?icon(type):f('symbol').innerHTML||icon('pin');
        const temp=text('temperature'),actual=temp!=='—°'&&temp!=='—';
        const title=text('town');
        let desc,metric,sub;
        if(ski){
            desc=esc(snow.opening);
            if(actual&&!stale)desc+=' · '+temp;
            metric=esc(snow.depth);
            sub=esc(snow.where);
        }else{
            desc=[entry.key==='location'?'Ma position':'',esc(node.dataset.altitude||''),text('condition')].filter(Boolean).join(' · ');
            metric=actual?temp:'—';
            sub=f('bounds').hidden?'':text('bounds');
        }
        const label=stale?'<small class="saved-reading">'+text('date')+'</small>':'';
        const panel=node.querySelector('.compact-panel');
        panel.innerHTML='<span class="compact-symbol '+(ski?type:'')+'">'+mark+'</span>'+
            '<span class="compact-copy"><b>'+title+'</b><small>'+desc+'</small>'+label+'</span>'+
            '<span class="compact-measure"><b>'+metric+'</b><small>'+sub+'</small></span>'+icon('chevron');
        const hit=node.querySelector('.card-hit');
        const summary=[...panel.querySelectorAll('b,small')].map(e=>e.textContent).filter(Boolean).join(', ');
        hit.setAttribute('aria-label',summary||f('town').textContent);
    }
    function controls(entry,i,length){
        const label=esc(entry.key==='location'?'Ma position':entry.station?.name||entry.place.name);
        const sub=entry.station?(entry.station.kind==='fond'?'Ski de fond':'Ski alpin'):entry.key==='location'?entry.place?.name||'Position du téléphone':entry.place.admin2||entry.place.country||'Commune enregistrée';
        const key=esc(entry.key);
        const arrow=(direction,verb,disabled)=>'<button data-move="'+direction+'" data-id="'+key+'" class="icon-button" aria-label="'+
            verb+' '+label+'"'+(disabled?' disabled':'')+'>'+icon('chevron')+'</button>';
        return '<div class="favorite-row"><button class="favorite-choose" data-open="'+key+'">'+
            '<span><b>'+label+'</b><small>'+(i?'':'Principal · ')+esc(sub)+'</small></span></button>'+
            (length>1?arrow('up','Monter',!i)+arrow('down','Descendre',i===length-1):'')+
            '<button class="icon-button" data-delete="'+key+'" aria-label="Retirer '+label+'">'+icon('trash')+'</button></div>';
    }
    return {renderHourly,compact,controls};
}
const api={ordered,move,sky,create};
if(typeof module==='object'&&module.exports)module.exports=api;else root.MeteoHome=api;
})(globalThis);
