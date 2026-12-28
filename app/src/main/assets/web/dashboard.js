/* The home layout stores references only. Weather, GPS fixes, favourite places
   and ski reports stay in their respective stores. */
(function(root){
'use strict';
const key='dashboard.v1',sizes=['s','m','l'];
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
        if(Number.isFinite(t.height))Object.assign(row,dimensions(row.size==='s',t.height,t.side));
        else if(row.size==='s'&&sideOf(t))row.side=t.side;
        if(!seen.has(row.id))tiles.push(row);
        seen.add(row.id);
    }
    const hidden=Array.isArray(raw.hidden)?[...new Set(raw.hidden.filter(named))]:[];
    const board={tiles,hidden:hidden.filter(ref=>!seen.has('place|'+ref))};
    if(Number.isFinite(raw.split))board.split=clamp(Math.round(raw.split),30,70);
    return board;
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
    return {...layout,tiles,hidden};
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
// Existing sizes select a content template. Height and column are independent.
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const sideOf=t=>t.side==='left'||t.side==='right'?t.side:null;
const heightOf=t=>t.height??({s:150,m:174,l:280})[t.size];
function dimensions(narrow,height,side){
    const value=clamp(Math.round(height),narrow?150:174,440);
    const result={height:value,size:narrow?'s':value<265?'m':'l'};
    if(narrow&&sideOf({side}))result.side=side;
    return result;
}
function resized(tile,dx,dy,right=false){
    // On the right the handle sits in the lower left, so both widths can
    // be reached without ever dragging beyond the edge of the display.
    const short=tile.size==='s',change=right?-dx:dx;
    const narrow=short?change<52:change<=-52;
    const height=heightOf(tile)+(Math.abs(dy)<8?0:Math.round(dy/5)*5);
    return dimensions(narrow,height,narrow&&short?tile.side:null);
}
function columns(width,split=50){
    const gap=width<340?10:12,usable=Math.max(0,width-gap);
    const limit=Math.min(138,Math.floor(usable/2));
    const left=clamp(Math.round(usable*split/100),limit,usable-limit);
    return {left,right:usable-left,gap};
}
// Each column has its own cursor. A wide tile joins the columns again.
// Use actual measured heights so long resort names can extend a tile safely.
function pack(rows,width,split,controlHeight=0){
    const cols=columns(width,split),next={left:0,right:0},slots=[];
    // Editor handles add space to each card, but must never move a tile
    // to the opposite column when the user taps Done.
    const extra={left:0,right:0};
    for(const t of rows){
        const narrow=t.size==='s';
        const side=narrow?sideOf(t)||(next.left-extra.left<=next.right-extra.right?'left':'right'):'full';
        const y=narrow?next[side]:Math.max(next.left,next.right);
        const x=side==='right'?cols.left+cols.gap:0;
        slots.push({side,x,y,width:narrow?cols[side]:width});
        const bottom=y+t.actual+cols.gap;
        if(narrow){next[side]=bottom;extra[side]+=controlHeight;}
        else{next.left=next.right=bottom;extra.left=extra.right=0;}
    }
    return {slots,height:Math.max(0,Math.max(next.left,next.right)-cols.gap)};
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
    let rows=[],layoutFrame=0;
    const history=[];
    function remember(){
        if(!editing||!layout)return;
        history.push(JSON.stringify(layout));
        if(history.length>25)history.shift();
    }
    $('board-undo').onclick=()=>{
        if(!history.length)return;
        const before=restore(JSON.parse(history.pop())),entries=ctx.allEntries();
        // Undo adding a tile without undoing the favourite itself.
        for(const e of entries)if(!before.hidden.includes(e.key)&&!before.tiles.some(t=>t.kind==='place'&&t.ref===e.key))
            before.hidden.push(e.key);
        layout=sync(before,entries);
        commit(true);
    };
    function arrange(){
        layoutFrame=0;
        if(!layout||!grid.clientWidth)return;
        const width=grid.clientWidth;
        const items=rows.map(t=>{
            const u=units.get(t.id),el=u.el;
            const temporary=drag?.el===el&&drag.resize?drag.shape:null;
            const data=temporary||t;
            return {el,size:data.size,side:data.side,height:heightOf(data)};
        });
        // Write widths first, then measure all cards in a single layout pass.
        const cols=columns(width,layout.split);
        for(const it of items){
            const side=sideOf(it)||it.el.dataset.column||'left';
            const w=it.size==='s'?(cols[side]||cols.left):width;
            it.el.style.width=w+'px';
            it.el.style.setProperty('--h',it.height+'px');
        }
        for(const it of items)it.actual=it.el.offsetHeight;
        const controls=editing&&items.length?parseFloat(getComputedStyle(items[0].el).paddingBottom)||0:0;
        const result=pack(items,width,layout.split,controls);
        result.slots.forEach(({x,y,side,width:w},i)=>{
            const el=items[i].el;
            el.dataset.column=side;
            el.style.width=w+'px';el.style.left=x+'px';el.style.top=y+'px';
        });
        grid.style.height=result.height+'px';
    }
    function schedule(){
        if(layout&&!layoutFrame)layoutFrame=requestAnimationFrame(arrange);
    }
    const observer=root.ResizeObserver&&new ResizeObserver(schedule);
    observer?.observe(grid);
    window.addEventListener('resize',schedule);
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
        remember();
        if(t.kind==='place')layout.hidden.push(t.ref);
        layout.tiles=layout.tiles.filter(other=>other!==t);
        commit(t.kind==='place'||t.kind==='snow');
    }
    function changeSize(t,shape,split){
        remember();
        delete t.side;
        Object.assign(t,shape);
        if(split!==undefined)layout.split=split;
        commit(false,t.id);
    }
    function reorder(a,b,side){
        const source=get(a),destination=get(b);
        if(!source||!destination)return;
        remember();
        const from=units.get(a)?.el.dataset.column,to=units.get(b)?.el.dataset.column;
        if(source.size==='s'){
            if(side)source.side=side;
            else delete source.side;
        }
        if(a!==b&&destination.size==='s'&&side&&to===side&&from!=='full'&&from!==side)
            destination.side=from;
        layout.tiles=move(layout.tiles,a,b);commit(false,a);
    }
    function edit(){
        cancelDrag();
        if(editing&&preview){layout=null;preview=false;}
        history.length=0;
        if(!editing){preview=!layout;ensure();}
        editing=!editing;redraw();
    }
    function reset(){
        history.length=0;editing=false;preview=false;layout=null;storage.remove(key);
        redraw(true);window.scrollTo(0,0);
    }
    function add(kind,ref='',size='m'){
        ensure();
        if(has(kind,ref)){toast('Cette tuile est déjà sur l’accueil.');return;}
        remember();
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
        units.set(t.id,unit);observer?.observe(el);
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
        rows=visible.filter(t=>t!==cover);
        live.editing?.(editing);
        if(cover?.height)main.style.setProperty('--board-cover',cover.height+'px');
        else main.style.removeProperty('--board-cover');
        $('board-undo').hidden=!editing||!history.length;
        if(!layout)grid.style.removeProperty('height');
        grid.classList.toggle('board-grid',!!layout);
        main.hidden=!!layout&&!cover;
        body.classList.toggle('board-plain',main.hidden);
        body.classList.toggle('board-editing',editing);
        $('board-credits').hidden=!layout||!layout.tiles.some(t=>t.kind==='map');
        $('board-title').textContent=editing?'Mes tuiles':layout?'Mon accueil':'Mes favoris';
        $('board-more').hidden=!layout;
        $('board-hint').hidden=!editing&&(!layout||!!visible.length);
        $('board-hint').textContent=visible.length?'Glisse une tuile pour la déplacer. Tire la poignée bleue ou touche la tuile pour ajuster ses dimensions.':'Touche + pour ajouter ta première tuile.';
        $('manage-places').innerHTML=editing?'Terminé':icon('edit')+' Modifier';
        $('places-heading').textContent=layout?'Lieux favoris':'Lieux sur l’accueil';
        $('places-dialog').querySelector('.layout-switch').hidden=!!layout;
        $('places-dialog').querySelector('.order-note').textContent=layout?'Chaque lieu affiche ses propres alertes. Le premier pilote le radar local et la tuile Alerte.':'Le premier lieu s’affiche en grand.';
        if(!has('radar')&&radar.parentNode!==$('view-now'))$('view-now').append(radar,attribution);
        const wanted=new Set(rows.map(t=>t.id));
        for(const [id,u] of units)if(!wanted.has(id)){
            provider({kind:u.el.dataset.kind})?.remove?.(u.view);
            observer?.unobserve(u.el);u.el.remove();units.delete(id);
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
        schedule();return targets;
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
        const el=units.get(t.id).el;
        let pos=el.dataset.column,split=layout.split??50;
        const byId=id=>menu.querySelector('#'+id);
        const content=$('tile-actions');
        $('tile-menu-title').textContent=describe(t);
        content.innerHTML='<div class="bd-config">'+
            '<div class="bd-config-title">Emplacement</div>'+
            '<div class="bd-width">'+[['left','Gauche'],['right','Droite'],['full','Toute la largeur']].map(([value,label])=>
                '<button data-pos="'+value+'"><i></i>'+label+'</button>').join('')+'</div>'+
            '<label for="bd-height">Hauteur <output id="bd-value"></output></label>'+
            '<input id="bd-height" type="range" min="150" max="440" step="1">'+
            '<div class="bd-heights">'+[['Courte',150],['Moyenne',225],['Haute',310],['Maxi',440]].map(([label,h])=>
                '<button data-height="'+h+'">'+label+'</button>').join('')+'</div>'+
            '<div id="bd-proportions"><label for="bd-ratio">Colonnes de l’accueil <output id="bd-ratios"></output></label>'+
            '<input type="range" step="1" id="bd-ratio"></div>'+
            '<button id="bd-apply">Appliquer</button></div>'+
            '<div class="bd-sort"><button id="bd-up">'+icon('chevron')+'Monter</button>'+
            '<button id="bd-down">'+icon('chevron')+'Descendre</button></div>'+
            '<button id="bd-delete">'+icon('trash')+'Retirer de l’accueil</button>';
        const slider=byId('bd-height'),ratio=byId('bd-ratio');
        slider.value=heightOf(t);
        const min=Math.max(30,Math.ceil(13800/Math.max(1,grid.clientWidth-columns(grid.clientWidth).gap)));
        ratio.min=Math.min(min,50);ratio.max=100-Number(ratio.min);ratio.value=split;
        function previewSize(){
            slider.min=pos==='full'?174:150;
            byId('bd-value').textContent=slider.value+' px';
            byId('bd-proportions').hidden=pos==='full'||min>=50;
            byId('bd-ratios').textContent=ratio.value+' / '+(100-Number(ratio.value));
            for(const btn of content.querySelectorAll('[data-pos]'))btn.setAttribute('aria-pressed',String(btn.dataset.pos===pos));
            for(const btn of content.querySelectorAll('[data-height]'))
                btn.setAttribute('aria-pressed',String(Math.max(Number(btn.dataset.height),Number(slider.min))===Number(slider.value)));
        }
        for(const btn of content.querySelectorAll('[data-pos]'))btn.onclick=()=>{pos=btn.dataset.pos;previewSize();};
        for(const btn of content.querySelectorAll('[data-height]'))btn.onclick=()=>{slider.value=btn.dataset.height;previewSize();};
        slider.oninput=previewSize;
        ratio.oninput=()=>{split=Number(ratio.value);previewSize();};
        byId('bd-apply').onclick=()=>{
            closeDialog(menu);
            changeSize(t,dimensions(pos!=='full',Number(slider.value),pos),pos==='full'?undefined:split);
        };
        for(const [id,other] of [['bd-up',visible[i-1]],['bd-down',visible[i+1]]]){
            byId(id).disabled=!other;
            byId(id).onclick=()=>{closeDialog(menu);if(other)reorder(t.id,other.id);};
        }
        byId('bd-delete').onclick=()=>{closeDialog(menu);remove(t.id);};
        previewSize();openDialog('tile-menu');content.scrollTop=0;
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
            el,t,resize:handle.hasAttribute('data-resize'),right:el.dataset.column==='right',active:false,badge:el.querySelector('.bd-preview')};
    });
    function motion(d){
        const dx=d.x-d.fromX,dy=d.y-d.fromY;
        if(d.resize){
            d.shape=resized(d.t,dx,dy,d.right);
            d.badge.textContent=(d.shape.size==='s'?'Colonne':'Largeur totale')+' · '+d.shape.height+' px';
            schedule();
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
        const g=grid.getBoundingClientRect();
        const left=columns(g.width,layout.split).left;
        d.side=d.t.size==='s'?(d.x-g.left<left+5?'left':'right'):null;
        d.target=nearest===d.el?null:nearest;
        // A drop in the free half beside the current tile can change only
        // its column, without needing another tile to swap with.
        const y=d.y+window.scrollY-d.start;
        if(d.side&&dist>0&&y>=d.origin.top&&y<=d.origin.bottom)d.target=null;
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
        drag.target?.classList.remove('bd-target');drag.badge.hidden=true;drag=null;schedule();
    }
    home.addEventListener('pointerup',e=>{
        clearHold();
        if(!drag||drag.id!==e.pointerId)return;
        const d=drag;
        cancelDrag();
        if(!d.active)return;
        if(d.resize&&d.shape)changeSize(d.t,d.shape);
        else if(d.target)reorder(d.t.id,d.target.dataset.id,d.side);
        else if(d.side&&d.side!==d.el.dataset.column)reorder(d.t.id,d.t.id,d.side);
    });
    for(const ev of ['pointercancel','lostpointercapture'])home.addEventListener(ev,cancelDrag);
    window.addEventListener('blur',cancelDrag);
    return {
        hiddenPlace:ref=>!!layout?.hidden.includes(ref),
        weatherRefs:()=>visible.filter(t=>local.includes(t.kind)&&t.kind!=='place').map(t=>t.ref),
        prepare,edit,picker,restorePlace,repaint,custom:()=>!!layout,hasRadar:()=>has('radar'),hasAlert:()=>has('alert'),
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
const api={restore,initial,sync,insertTile,move,resized,dimensions,columns,pack,create};
if(typeof module==='object'&&module.exports)module.exports=api;else root.MeteoDashboard=api;
})(globalThis);
