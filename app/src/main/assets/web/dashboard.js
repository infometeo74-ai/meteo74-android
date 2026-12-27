/* The home layout stores references only. Weather, GPS fixes, favourite places
   and ski reports stay in their respective stores. */
(function(root){
'use strict';
const key='dashboard.v1',sizes=['s','m','l'],labels=['Petite','Large','Grande'];
const kinds=['place','radar','hourly','daily','map','cam','sensor','snow','sun','alert'];
const local=['place','hourly','daily','sun'];
const single=['radar','alert'];
const make=(kind,ref='',size='m')=>({kind,ref,size,id:kind+'|'+ref});
const named=s=>typeof s==='string'&&s.length>0&&s.length<=512;
function restore(raw){
    if(!Array.isArray(raw?.tiles))return null;
    const tiles=[],seen=new Set();
    for(const t of raw.tiles){
        if(!kinds.includes(t?.kind))continue;
        if(!single.includes(t.kind)&&!named(t.ref))continue;
        const row=make(t.kind,single.includes(t.kind)?'':t.ref,sizes.includes(t.size)?t.size:'m');
        if(!seen.has(row.id))tiles.push(row);
        seen.add(row.id);
    }
    const hidden=Array.isArray(raw.hidden)?[...new Set(raw.hidden.filter(named))]:[];
    return {tiles,hidden:hidden.filter(ref=>!seen.has('place|'+ref))};
}
function initial(entries,full){
    const tiles=entries.map((e,i)=>make('place',e.key,!i||full?'l':'s'));
    if(tiles.length)tiles.push(make('radar','','l'));
    return {tiles,hidden:[]};
}
// Keep temporarily merged GPS / Alpine / Nordic favourites in the saved order.
function sync(layout,entries){
    const keys=new Set(entries.map(e=>e.key));
    let tiles=layout.tiles.filter(t=>!local.includes(t.kind)||keys.has(t.ref));
    const hidden=layout.hidden.filter(k=>keys.has(k));
    const used=new Set([...hidden,...tiles.filter(t=>t.kind==='place').map(t=>t.ref)]);
    for(const ref of keys)if(!used.has(ref))tiles=insertTile(tiles,make('place',ref,'s'));
    return {tiles,hidden};
}
// Fill an available half-row when adding a small tile, without changing
// the relative order of any tiles the user has already arranged.
function insertTile(tiles,row){
    if(row.size==='s'){
        let gap=-1;
        for(let i=0;i<tiles.length;i++){
            if(tiles[i].size==='s')gap=gap<0?i:-1;
            else if(gap>=0)return [...tiles.slice(0,gap+1),row,...tiles.slice(gap+1)];
        }
    }
    return [...tiles,row];
}
function move(tiles,from,to){
    const result=tiles.slice(),a=result.findIndex(t=>t.id===from),b=result.findIndex(t=>t.id===to);
    if(a>=0&&b>=0&&a!==b)result.splice(b,0,result.splice(a,1)[0]);
    return result;
}
function resized(size,dx,dy){
    const delta=Math.abs(dy)>Math.abs(dx)?dy:dx;
    if(Math.abs(delta)<26)return size;
    const step=Math.abs(delta)>112?2:1;
    return sizes[Math.max(0,Math.min(2,sizes.indexOf(size)+Math.sign(delta)*step))];
}
const categories=[
 ['gps','Ma position','locate','Météo à l’endroit où tu te trouves'],
 ['place','Commune','pin','Favoris et recherche par nom'],
 ['ski','Station de ski','mountain','Météo et informations du domaine'],
 ['radar','Radar local','radar','Précipitations des 30 dernières minutes'],
 ['map','Carte','map','Température, neige, pluie, vent…'],
 ['cam','Webcam','camera','En direct ou en photo'],
 ['hourly','Prochaines heures','calendar','Prévisions heure par heure'],
 ['daily','Prochains jours','calendar','Minimales, maximales et météo'],
 ['snow','Neige et pistes','snowflake','Enneigement et ouvertures'],
 ['sensor','Station météo','thermometer','Mesures sur le terrain'],
 ['alert','Alerte précipitations','drop','Surveillance du lieu principal par radar'],
 ['sun','Soleil','sunrise','Heures de lever et de coucher']
];
function create(ctx){
    const {$,storage,icon,escape:esc,toast,closeDialog,openDialog,redraw}=ctx;
    const live=root.DashboardLive.create(ctx),maps=root.DashboardMaps.create(ctx);
    const weather=root.DashboardWeather.create(ctx);
    function provider(t){
        if(t.kind==='cam'||t.kind==='sensor')return live;
        if(t.kind==='map')return maps;
        if(t.kind==='place'||t.kind==='radar')return null;
        return weather;
    }
    const grid=$('home-others'),main=$('home-primary'),body=document.body;
    const pickerEl=$('tile-picker'),list=$('picker-list'),input=$('picker-input'),menu=$('tile-menu');
    const radar=$('local-radar'),attribution=$('local-attribution');
    const units=new Map();
    let layout=restore(storage.get(key,null)),editing=false,visible=[],selection=0,preview=false;
    const has=(kind,ref='')=>layout?.tiles.some(t=>t.kind===kind&&t.ref===ref);
    const ensure=()=>layout||=initial(ctx.allEntries(),ctx.full());
    const get=id=>layout?.tiles.find(t=>t.id===id);
    const title=kind=>categories.find(row=>row[0]===kind)?.[1];
    const placeName=e=>e.key==='location'?'Ma position':e.place?.name||e.station?.name||'Lieu';
    function describe(t){
        if(t.kind==='place')return placeName(ctx.allEntries().find(e=>e.key===t.ref)||{});
        const who=local.includes(t.kind)?ctx.allEntries().find(e=>e.key===t.ref)?.place?.name:
            t.kind==='map'?maps.choices().find(m=>m.id===t.ref)?.name:
            t.kind==='snow'?ctx.stationsById.get(t.ref)?.name:t.kind==='cam'?t.ref:'';
        return [title(t.kind),who].filter(Boolean).join(' · ');
    }
    function save(){
        preview=false;
        if(!storage.set(key,layout))toast('Espace insuffisant pour enregistrer l’accueil.');
    }
    function commit(load=false,focus){
        save();redraw(load);
        if(focus)requestAnimationFrame(()=>{
            const node=units.get(focus)?.el||(focus===visible[0]?.id?main:null);
            if(!node)return;
            const r=node.getBoundingClientRect();
            if(r.top<60||r.bottom>innerHeight-88)node.scrollIntoView({block:'center'});
        });
    }
    function restorePlace(ref){
        if(layout?.hidden.includes(ref))layout.hidden=layout.hidden.filter(k=>k!==ref);
    }
    function remove(id){
        const t=get(id);
        if(!t)return;
        if(t.kind==='place')layout.hidden.push(t.ref);
        layout.tiles=layout.tiles.filter(other=>other!==t);
        commit(t.kind==='place'||t.kind==='snow');
    }
    function changeSize(t,size){
        t.size=size;commit(false,t.id);
    }
    function reorder(a,b){
        layout.tiles=move(layout.tiles,a,b);commit(false,a);
    }
    function edit(){
        cancelDrag();
        if(editing&&preview){layout=null;preview=false;}
        if(!editing){preview=!layout;ensure();}
        editing=!editing;redraw();
    }
    function reset(){
        editing=false;preview=false;layout=null;storage.remove(key);
        redraw(true);window.scrollTo(0,0);
    }
    function add(kind,ref='',size='m'){
        ensure();
        if(has(kind,ref)){toast('Cette tuile est déjà sur l’accueil.');return;}
        const t=make(kind,ref,size);
        if(kind==='place')restorePlace(ref);
        layout.tiles=insertTile(layout.tiles,t);commit(true,t.id);
    }
    function createUnit(t){
        const el=document.createElement('article');
        el.className='bd-unit';el.dataset.id=t.id;el.dataset.kind=t.kind;
        el.innerHTML='<div class="bd-view"></div>'+
            (provider(t)?'<button class="bd-open"></button>':'')+
            '<div class="bd-edit" hidden><button class="bd-drag" data-drag></button>'+
            '<button class="bd-remove" aria-label="Retirer de l’accueil"><span>−</span></button>'+
            '<span class="bd-grip" aria-hidden="true"></span>'+
            '<button class="bd-resize" data-resize aria-label="Changer la taille">'+
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 19 19 5m-8 14 8-8m-2 8 2-2"/></svg></button>'+
            '<b class="bd-preview" hidden></b></div>';
        const view=el.firstChild,open=el.querySelector('.bd-open');
        if(open)open.onclick=()=>provider(t).open(get(t.id));
        el.querySelector('.bd-remove').onclick=()=>remove(t.id);
        for(const btn of el.querySelectorAll('[data-drag],[data-resize]'))btn.onclick=()=>tileMenu(get(t.id));
        const unit={el,view,open,controls:el.lastChild};
        units.set(t.id,unit);
        return unit;
    }
    function prepare(shown,all){
        if(layout){
            const next=sync(layout,all);
            if(next.tiles.length!==layout.tiles.length||next.tiles.some((t,i)=>t!==layout.tiles[i])||
               next.hidden.length!==layout.hidden.length){layout=next;save();}
        }
        const keys=new Set(shown.map(e=>e.key));
        visible=(layout?.tiles||[]).filter(t=>t.kind!=='place'||keys.has(t.ref));
        const cover=!editing&&visible[0]?.kind==='place'&&visible[0].size==='l'?visible[0]:null;
        const rows=visible.filter(t=>t!==cover);
        grid.classList.toggle('board-grid',!!layout);
        main.hidden=!!layout&&!cover;
        body.classList.toggle('board-plain',main.hidden);
        body.classList.toggle('board-editing',editing);
        body.classList.toggle('board-has-alert',!!has('alert'));
        $('board-credits').hidden=!layout||!layout.tiles.some(t=>t.kind==='map');
        $('board-title').textContent=editing?'Mes tuiles':layout?'Mon accueil':'Mes favoris';
        $('board-more').hidden=!layout;
        $('board-hint').hidden=!editing&&(!layout||!!visible.length);
        $('board-hint').textContent=visible.length?'Fais glisser une tuile pour la déplacer. Tire son coin inférieur droit pour changer sa taille.':'Touche + pour ajouter ta première tuile.';
        $('manage-places').innerHTML=editing?'Terminé':icon('edit')+' Modifier';
        $('places-heading').textContent=layout?'Lieux favoris':'Lieux sur l’accueil';
        $('places-dialog').querySelector('.layout-switch').hidden=!!layout;
        $('places-dialog').querySelector('.order-note').textContent=layout?'Le premier lieu pilote le radar et les alertes.':'Le premier lieu s’affiche en grand.';
        if(!has('radar')&&radar.parentNode!==$('view-now'))$('view-now').append(radar,attribution);
        const wanted=new Set(rows.map(t=>t.id));
        for(const [id,u] of units)if(!wanted.has(id)){
            provider({kind:u.el.dataset.kind})?.remove?.(u.view);
            u.el.remove();units.delete(id);
        }
        if(!layout)return null;
        const targets=new Map();
        if(cover)targets.set(cover.ref,{node:main,size:'l'});
        rows.forEach((t,i)=>{
            const {el,view,open,controls}=units.get(t.id)||createUnit(t);
            el.dataset.size=t.size;
            view.inert=editing;controls.hidden=!editing;
            const name=describe(t);
            controls.firstChild.setAttribute('aria-label','Modifier · '+name);
            if(open){open.hidden=editing;open.setAttribute('aria-label','Ouvrir · '+name);}
            if(grid.children[i]!==el)grid.insertBefore(el,grid.children[i]||null);
            if(t.kind==='place')targets.set(t.ref,{node:view,size:t.size});
            else if(t.kind==='radar'){
                if(radar.parentNode!==view)view.append(radar,attribution);
            }else provider(t).render(view,t);
        });
        return targets;
    }
    function repaint(ref,only){
        for(const t of visible)if(provider(t)===weather&&(!ref||t.ref===ref)&&(!only||t.kind===only)){
            const node=units.get(t.id)?.view;
            if(node)weather.render(node,t);
        }
    }
    // All searchable choices use stable references, never the translated label or list index.
    function browse(label,options,{back=false,search=false,empty='Aucun résultat'}={}){
        ++selection;
        $('picker-title').textContent=label;
        $('picker-prev').hidden=!back;$('picker-search').hidden=!search;
        input.value='';
        const norm=ctx.C.normalizeSearch;
        const show=()=>{
            const words=norm(input.value).split(' ');
            const rows=options.filter(item=>{
                const text=norm(item.name+' '+(item.sub||''));
                return words.every(w=>text.includes(w));
            });
            list.innerHTML=rows.map(o=>'<button class="bd-choice"'+(o.on?' disabled':'')+
                '><i>'+icon(o.symbol||'plus')+'</i><span><b>'+esc(o.name)+'</b>'+
                (o.sub?'<small>'+esc(o.sub)+'</small>':'')+'</span>'+
                (o.on?'<em>Ajoutée</em>':icon(o.next?'chevron':'plus'))+'</button>').join('')||
                '<p class="empty-text">'+esc(input.value?'Aucun résultat':empty)+'</p>';
            list.scrollTop=0;
            list.onclick=e=>{
                const btn=e.target.closest('button');
                if(!btn||btn.disabled)return;
                const o=rows[Array.prototype.indexOf.call(list.children,btn)];
                if(!o.next)closeDialog(pickerEl);
                o.action();
            };
        };
        input.oninput=show;show();
        if(!pickerEl.open)openDialog('tile-picker');
    }
    function picker(){
        const first=ctx.homeEntries()[0];
        const rows=categories.map(([kind,name,symbol,sub])=>{
            const singleton=single.includes(kind);
            const on=kind==='gps'?ctx.allEntries().some(e=>e.key==='location')&&(!layout||has('place','location')):
                singleton&&(layout?has(kind):kind==='radar'&&!!first);
            if(singleton&&first)sub+=' · '+(first.place?.name||placeName(first));
            return {name,symbol,sub,on,next:!singleton&&kind!=='gps',action(){
                if(kind==='alert'&&!ctx.primary()){
                    if(first){toast('Choisis une commune en premier dans Lieux favoris pour activer les alertes.');return;}
                    ctx.openSearch(()=>add('alert'));return;
                }
                if(kind==='gps'){
                    if(ctx.allEntries().some(e=>e.key==='location'))add('place','location','l');
                    else ctx.startFollowing();
                }else if(singleton)add(kind,'',kind==='radar'?'l':'m');
                else choose(kind);
            }};
        });
        browse('Ajouter une tuile',rows);
    }
    $('picker-prev').onclick=picker;
    async function choose(kind){
        const name=title(kind),symbol=categories.find(r=>r[0]===kind)[2];
        const entries=ctx.allEntries(),known=new Set(entries.map(e=>e.key));
        const installed=(kind,ref)=>layout?has(kind,ref):kind==='place'&&known.has(ref);
        let options=[];
        if(local.includes(kind)){
            const place=kind==='place';
            const insert=e=>{
                // A new forecast place is saved for refresh without adding an
                // extra city tile. Expose it later through the same picker.
                if(!known.has(e.key)){
                    layout||=initial(entries,ctx.full());
                    if(!place)layout.hidden.push(e.key);
                }
                add(kind,e.key,place?'s':'m');
            };
            options.push({name:'Rechercher une commune',symbol:'search',action:()=>ctx.openSearch(insert)});
            for(const e of entries)if(e.place||e.key==='location'){
                options.push({name:placeName(e),symbol:e.key==='location'?'locate':e.station?'mountain':'pin',
                    sub:e.key==='location'?e.place?.name:e.station?'Station de ski':'Favori',
                    on:installed(kind,e.key),action:()=>insert(e)});
            }
        }else if(kind==='ski'||kind==='snow'){
            for(const s of [...ctx.stationsById.values()].sort((a,b)=>a.name.localeCompare(b.name,'fr'))){
                const entry=entries.find(e=>e.station?.id===s.id&&e.key!=='location');
                options.push({name:s.name,symbol:s.kind==='fond'?'tracks':'mountain',
                    sub:[s.kind==='fond'?'Ski de fond':'Ski alpin',s.region].filter(Boolean).join(' · '),
                    on:kind==='snow'?has(kind,s.id):entry&&installed('place',entry.key),
                    action(){
                        if(kind==='snow')add('snow',s.id);
                        else if(entry)add('place',entry.key,'s');
                        else if(!ctx.isPinned(s.id))ctx.pinStation(s.id);
                    }});
            }
        }else{
            const source=kind==='map'?maps:live;
            if(kind==='sensor'&&!source.choices(kind).length){
                browse(name,[],{back:true,empty:'Recherche des relevés…'});
                const current=selection;
                await ctx.liveStations.get(false).catch(()=>{});
                if(!pickerEl.open||current!==selection)return;
            }
            options=source.choices(kind).map(o=>({...o,symbol,on:has(kind,o.id),
                action:()=>add(kind,o.id,kind==='map'?'l':kind==='sensor'?'s':'m')}));
            if(kind==='sensor'&&!options.length)options.push({name:'Réessayer',symbol:'refresh',sub:'Relevés indisponibles',next:true,action:()=>choose(kind)});
        }
        browse(name,options,{back:true,search:!local.includes(kind)&&kind!=='map'});
    }
    function actions(label,rows){
        $('tile-menu-title').textContent=label;
        const el=$('tile-actions');
        el.innerHTML=rows.map(([name,action,symbol,sub])=>'<button class="bd-choice"'+
            (action?'':' disabled')+'><i>'+icon(symbol)+'</i><span><b>'+esc(name)+'</b>'+
            (sub?'<small>'+esc(sub)+'</small>':'')+'</span></button>').join('');
        [...el.children].forEach((btn,i)=>btn.onclick=()=>{closeDialog(menu);rows[i][1]?.();});
        openDialog('tile-menu');
    }
    $('board-more').onclick=()=>actions('Mon accueil',[
        ['Lieux favoris',()=>openDialog('places-dialog'),'star','Gérer la liste et choisir le lieu principal'],
        ['Rétablir l’accueil par défaut',()=>actions('Rétablir l’accueil ?',[
            ['Rétablir',reset,'refresh','Tes favoris seront conservés. Les autres tuiles et leur disposition seront réinitialisées.'],
            ['Annuler',()=>{},'close']
        ]),'refresh','Conserver les favoris']
    ]);
    function tileMenu(t){
        if(!t)return;
        const i=visible.indexOf(t);
        actions(describe(t),[
            ...sizes.map((size,j)=>[labels[j],t.size===size?null:()=>changeSize(t,size),'map',
                ['Demi-largeur','Pleine largeur','Pleine largeur et plus haute'][j]+(t.size===size?' · Actuelle':'')]),
            ['Monter',i>0?()=>reorder(t.id,visible[i-1].id):null,'chevron'],
            ['Descendre',i<visible.length-1?()=>reorder(t.id,visible[i+1].id):null,'chevron'],
            ['Retirer de l’accueil',()=>remove(t.id),'trash',t.kind==='place'?'Ce lieu restera dans les favoris.':'']
        ]);
    }

    // Long press never consumes vertical scrolling outside the editor.
    let hold=null,drag=null,frame=0,ignoreClick=false;
    const home=$('view-now');
    function clearHold(){clearTimeout(hold?.timer);hold=null;}
    home.addEventListener('contextmenu',e=>{
        if(e.target.closest('.bd-unit,.weather-hero,#local-radar'))e.preventDefault();
    });
    home.addEventListener('click',e=>{
        if(ignoreClick&&e.detail){e.preventDefault();e.stopImmediatePropagation();}
    },true);
    home.addEventListener('pointerdown',e=>{
        clearHold();
        if(!e.isPrimary||e.button!==0||drag||e.target.closest('a'))return;
        ignoreClick=false;
        const el=e.target.closest('.bd-unit');
        if(!editing){
            if(!el&&!e.target.closest('.weather-hero,#local-radar'))return;
            const x=e.clientX,y=e.clientY;
            const timer=setTimeout(()=>{
                clearHold();ignoreClick=true;
                const id=el?.dataset.id||(e.target.closest('#local-radar')?'radar|':'place|'+e.target.closest('.weather-hero')?.querySelector('[data-key]')?.dataset.key);
                edit();
                const row=units.get(id)?.el;
                if(row&&row.getBoundingClientRect().bottom>innerHeight-88)row.scrollIntoView({block:'center'});
            },460);
            hold={x,y,timer};return;
        }
        const handle=e.target.closest('[data-drag],[data-resize]');
        if(!handle||!el)return;
        handle.setPointerCapture(e.pointerId);
        const t=get(el.dataset.id);
        drag={id:e.pointerId,x:e.clientX,y:e.clientY,fromX:e.clientX,fromY:e.clientY,start:window.scrollY,
            el,t,resize:handle.hasAttribute('data-resize'),size:t.size,active:false,badge:el.querySelector('.bd-preview')};
    });
    function motion(d){
        const dx=d.x-d.fromX,dy=d.y-d.fromY;
        if(d.resize){
            d.size=resized(d.t.size,dx,dy);
            d.badge.textContent=labels[sizes.indexOf(d.size)];
            d.badge.hidden=false;return;
        }
        d.el.style.transform='translate3d('+dx+'px,'+(dy+window.scrollY-d.start)+'px,0) scale(.96)';
        let nearest=null,dist=Infinity;
        for(const unit of units.values()){
            // Keep the original footprint as the cancellation target.
            const rect=unit.el===d.el?d.origin:unit.el.getBoundingClientRect();
            const px=d.x;
            const py=unit.el===d.el?d.y+window.scrollY-d.start:d.y;
            const gap=Math.hypot(Math.max(0,rect.left-px,px-rect.right),Math.max(0,rect.top-py,py-rect.bottom));
            if(gap<dist){dist=gap;nearest=unit.el;}
        }
        d.target?.classList.remove('bd-target');
        d.target=nearest===d.el?null:nearest;
        d.target?.classList.add('bd-target');
    }
    function scrollEdge(){
        if(!drag?.active||drag.resize)return;
        const y=drag.y;
        const speed=y<95?-Math.min(15,Math.ceil((95-y)/5)):y>innerHeight-113?Math.min(15,Math.ceil((y-innerHeight+113)/5)):0;
        if(speed){window.scrollBy(0,speed);motion(drag);}
        frame=requestAnimationFrame(scrollEdge);
    }
    home.addEventListener('pointermove',e=>{
        if(hold&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>9)clearHold();
        if(!drag||drag.id!==e.pointerId)return;
        const d=drag;d.x=e.clientX;d.y=e.clientY;
        if(!d.active){
            if(Math.hypot(d.x-d.fromX,d.y-d.fromY)<7)return;
            d.active=true;ignoreClick=true;d.origin=d.el.getBoundingClientRect();
            d.el.classList.add('bd-moving');
            if(!d.resize)frame=requestAnimationFrame(scrollEdge);
        }
        motion(d);
    });
    function cancelDrag(){
        clearHold();cancelAnimationFrame(frame);
        if(!drag)return;
        drag.el.style.transform='';drag.el.classList.remove('bd-moving');
        drag.target?.classList.remove('bd-target');drag.badge.hidden=true;drag=null;
    }
    home.addEventListener('pointerup',e=>{
        clearHold();
        if(!drag||drag.id!==e.pointerId)return;
        const d=drag;
        cancelDrag();
        if(!d.active)return;
        if(d.resize)changeSize(d.t,d.size);
        else if(d.target)reorder(d.t.id,d.target.dataset.id);
    });
    for(const ev of ['pointercancel','lostpointercapture'])home.addEventListener(ev,cancelDrag);
    window.addEventListener('blur',cancelDrag);
    return {
        hiddenPlace:ref=>!!layout?.hidden.includes(ref),
        weatherRefs:()=>visible.filter(t=>local.includes(t.kind)&&t.kind!=='place').map(t=>t.ref),
        prepare,edit,picker,restorePlace,repaint,custom:()=>!!layout,hasRadar:()=>has('radar'),
        back(){if(!editing)return false;edit();return true;},
        stations:()=>visible.filter(t=>t.kind==='snow').map(t=>ctx.stationsById.get(t.ref)).filter(Boolean),
        alert(info,status){weather.alert(info,status);repaint(null,'alert');},
        refresh(force){if(layout){live.refresh(force);maps.refresh(force);repaint();}},
        suspend(leave){
            cancelDrag();
            if(leave){
                editing=false;
                if(preview){layout=null;preview=false;}
            }
            live.suspend();maps.suspend();
        }
    };
}
const api={restore,initial,sync,insertTile,move,resized,create};
if(typeof module==='object'&&module.exports)module.exports=api;else root.MeteoDashboard=api;
})(globalThis);
