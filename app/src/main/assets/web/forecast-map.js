(function (root) {
    'use strict';
    const F = root.MeteoForecastModel;
    const T = root.ForecastTemperature, area = T.bounds, home = T.home||area;
    const freshFor = 3600000, keepFor = 24*3600000;
    const summaryVersion = 27;
    const keyOf = town => town.lat+','+town.lon;
    const overlap = (a,b) => a[0]<b[2] && b[0]<a[2] && a[1]<b[3] && b[1]<a[3];
    function create({$,fetchJSON,storage,C,cardRecords=()=>new Map(),onPeriod,onMode}) {
        let map,relief,reading,layer,overviewZoom=0,assets,loadingAssets,active=false;
        let revision=0,timer,clock,request,trend=false,period,periodSignature='',openKey;
        let shown=new Map(),art={},periods=[],cards=new Map();
        const S=root.ForecastSnow,snowMetric='forecastSnow';
        let temperature=false,snow=false,duration=24,snowField,snowStamp,snowPlan,snowRows=[];
        const regional=S&&root.ObservationField.regional();
        const paris={timeZone:'Europe/Paris',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
        const clockLabel=new Intl.DateTimeFormat('fr-FR',paris);
        const endLabel=new Intl.DateTimeFormat('fr-FR',{...paris,weekday:'short',year:'numeric'});
        const dateHour=t=>clockLabel.format(t*1000);
        let playing=false,playTimer,sliderFrame,pendingSince=0;
        let selection,limit=S?.maxHours,rescueTimer;
        const origin=()=>selection?.start??snowStamp;
        const snowSpan=()=>dateHour(origin())+' → '+dateHour(origin()+duration*3600);
        const snowDepth=cm=>Number.isFinite(cm)?Number(cm.toFixed(cm<10?1:0)).toLocaleString('fr-FR'):'–';
        let colour=storage.get('forecast-temperature-fill','high')==='low'?'low':'high';
        let fieldLayer,fieldKey='',fieldFrame;
        const usable=(record,keep,now=Date.now())=>record?.values&&Number.isFinite(record.time)&&record.time<=now&&now-record.time<keep;
        function source(key,fresh,keep,version){
            const saved=storage.get(key,[]);
            const cache=new Map((Array.isArray(saved)?saved:[]).filter(row=>Array.isArray(row)&&usable(row[1],keep)));
            return {key,fresh,keep,version,cache,failed:new Map(),invalidated:new Set()};
        }
        const local=source('forecast-map-v1',freshFor,keepFor,summaryVersion);
        const ensemble=source('forecast-ec46-v1',12*3600000,2*keepFor,2);
        const reserve=S&&root.ForecastReserve?.create({S,C,cache:local.cache,fetchJSON,service:root.MeteoService,
            notify(){if(active&&snow&&assets?.plan)paint();}});
        const currentSource=()=>!snow&&period?.extended?ensemble:local;
        const measure=document.createElement('canvas').getContext('2d');
        const $periods=$('fm-periods'), $status=$('fm-status');
        function message(value) {$status.textContent=value;$status.hidden=!value;}
        function save(store) {
            const cache=store.cache;
            const recent=[...cache].filter(([,r])=>usable(r,store.keep)).sort((a,b)=>b[1].time-a[1].time).slice(0,150);
            if(store===local&&reserve){
                reserve.save();
                root.ForecastReserve.persist(storage,store.key,recent);
            }else storage.set(store.key,recent);
            if(cache.size>200) {
                const keep=new Set(recent.map(([key])=>key));
                for(const key of cache.keys()) if(!keep.has(key)&&!shown.has(key)) cache.delete(key);
            }
        }
        // A recent forecast for the very same location already contains
        // the regional corrections and any local station adjustment. Keep
        // it independent of the 14-day map cache and of the EC46 series.
        function shared(key){
            if(snow||period.trend)return null;
            const r=cards.get(key);
            // A card can follow a GPS fix rounded to four decimals.
            // Never reuse it at a different surveyed ground height.
            const town=shown.get(key)?.town??assets?.fieldByKey?.get(key);
            if(town&&r&&wrongHeight(r,town))return null;
            return usable(r,15*60000)&&r.date===periods[0].date&&available(r.values[period.key])?r:null;
        }
        function wrongHeight(row,town){
            const z=C.forecastAltitude(town);
            return C.finite(z)&&C.finite(row?.elevation)&&Math.abs(row.elevation-z)>2;
        }
        function entry(key) {
            if(snow&&selection)return selection.rows.get(key);
            const card=shared(key);
            if(card)return card;
            const store=currentSource(),record=store.cache.get(key);
            const town=shown.get(key)?.town??assets?.fieldByKey?.get(key);
            if(store===local&&town&&wrongHeight(record,town))return snow?null:request?.preview.get(key);
            if(snow)return usable(record,store.keep)&&record.version===store.version&&record.snow?.start===snowStamp?record:null;
            if(!usable(record,store.keep)||record.version!==store.version||!available(record.values[period.key])){
                const preview=request?.preview.get(key);
                if(preview)return preview;
                if(!usable(record,store.keep))return null;
            }
            return record.version===store.version||store.failed.has(key)||!navigator.onLine ? record : null;
        }
        const valueAt=key=>entry(key)?.values[period.key];
        const available=v=>temperature?(C.finite(v?.low)||C.finite(v?.high)):!!v?.icon;
        const completeRecord=r=>snow?r?.snow?.start===snowStamp&&!!S.atHour(r.snow,duration):
            available(r?.values?.[period.key]);
        function targets(){
            if(snow&&assets?.plan)return assets.fieldByKey;
            const wanted=new Map([...shown.values()].map(item=>[item.key,item.town]));
            if(temperature&&assets?.plan&&shown.size)for(const t of assets.fieldSites)wanted.set(keyOf(t),t);
            return wanted;
        }
        function status() {
            if(!active||!period) return;
            if(snow&&assets?.terrainError){message('Relief indisponible.');return;}
            if(!shown.size&&!snow){message('');return;}
            const store=currentSource();
            const keys=[...targets().keys()],records=keys.map(entry);
            const valid=snow?records.filter(r=>r?.snow?.start===origin()&&S.atHour(r.snow,duration)):
                records.filter(completeRecord);
            const ready=valid.length;
            if(snow){
                const supported=valid.map(r=>r.snow.support?.[duration]??0);
                const met=valid.filter(r=>r.met);
                const saved=origin()!==snowStamp||valid.some(r=>r.version&&!r.met&&r.version!==store.version);
                const sources=met.length===ready?'Secours MET Norway':
                    met.length?'Comparaison partielle · secours MET Norway':
                    supported.length&&Math.max(...supported)===0?'Source unique':
                    supported.some(n=>n<duration)?'Comparaison partielle des modèles':'';
                const resolution=met.some(r=>r.coarseFrom&&r.coarseFrom<=duration)?'Données par tranches de 6 h':'';
                $('fm-snow-info').textContent=ready?
                    ['Neige nouvelle après fonte et tassement',sources,resolution,duration>72?'Incertitude accrue':''].filter(Boolean).join(' · '):'';
                $('fm-snow-play').disabled=!ready;
                if(!ready&&playing)stopSnow();
                if(!ready&&reserve?.loading)message('Chargement des données de secours…');
                else if(!assets?.plan||request&&ready<records.length)message('Calcul du cumul…');
                else if(!ready)message(navigator.onLine?'Cumul indisponible pour cette durée.':
                    'Hors connexion · aucun cumul enregistré pour cette durée.');
                else if(saved)message('Prévision enregistrée · départ le '+dateHour(origin())+(ready<records.length?' · couverture partielle':''));
                else if(ready<records.length)message('Zones hachurées sans données.');
                else if(!navigator.onLine||records.some((r,i)=>!r.met&&(store.invalidated.has(keys[i])||store.failed.has(keys[i]))))message('Dernières prévisions enregistrées.');
                else message('');
                return;
            }
            if(request&&ready<records.length){
                const visibleReady=[...shown.keys()].every(k=>available(valueAt(k)));
                message(visibleReady&&temperature?'Chargement des températures…':'Chargement des prévisions…');
            }
            else if(ready<records.length) message(ready?'Prévisions partielles.':'Prévisions indisponibles.');
            else if(records.some((r,i)=>!shared(keys[i])&&r.version!==store.version)) message('Prévisions à actualiser.');
            else if(!navigator.onLine||records.some((r,i)=>!shared(keys[i])&&(r.date!==periods[0].date||!fresh(r,store,Date.now())||store.invalidated.has(keys[i]))))
                message(request?'Actualisation des prévisions…':'Dernières prévisions enregistrées.');
            else if(temperature&&assets?.terrainError)message('Carte des températures indisponible.');
            else message('');
        }
        function snowAt(town){
            const {lat,lon}=town;
            const z=C.forecastAltitude(town)??root.MeteoTerrain?.sample?.(lat,lon,9)?.z??assets?.plan?.dem[regional.indexAt(lon,lat)];
            const cm=snowField?.at(lon,lat,z);
            return {z,cm,label:Number.isFinite(cm)?snowDepth(cm)+' cm':request?'Calcul en cours…':'Cumul indisponible'};
        }
        function snowTip(box,point,name){
            const {z,label}=snowAt(point),heading=document.createElement('strong'),date=document.createElement('div'),amount=document.createElement('div');
            heading.textContent=(name||'Neige restante')+(C.finite(z)?' · '+Math.round(z).toLocaleString('fr-FR')+' m':'');
            date.className='fm-tip-period';date.textContent=snowSpan();
            amount.className='fm-snow-amount';amount.textContent=label;
            box.replaceChildren(heading,amount,date);
            return box;
        }
        function tip(town,expanded=false) {
            const box=document.createElement('div'),name=document.createElement('strong'),line=document.createElement('div'),details=document.createElement('div');
            if(snow&&pendingSince){box.textContent='Calcul en cours…';return box;}
            if(snow)return snowTip(box,town,town.name);
            const z=C.forecastAltitude(town);
            name.textContent=town.name+(C.finite(z)?' · '+z.toLocaleString('fr-FR')+' m':'');
            line.className='fm-tip-period';line.textContent=(period.trend?'Tendance · ':'')+period.label+' · '+period.dateLabel+(period.span?' · '+period.span:'');
            const value=entry(keyOf(town))?.values[period.key];
            if(value) {
                details.textContent=value.label||'État du ciel indisponible';
                if(C.finite(value.low)||C.finite(value.high)) {
                    const range=document.createElement('div');range.className='fm-tip-temps';
                    for(const [type,label] of [['low','Min.'],['high','Max.']]){
                        const part=document.createElement('b');part.className='fm-'+type;
                        part.textContent=label+' '+C.fmt(value[type])+(C.finite(value[type])?' °C':'');range.append(part);
                    }
                    details.append(range);
                }
                if(period.extended){
                    const note=document.createElement('div');note.className='fm-tip-cloud';
                    if(value.lowBand&&value.highBand)note.append('Moitié centrale des '+value.members+' scénarios',document.createElement('br'),
                        'Min. '+C.fmt(value.lowBand[0])+' à '+C.fmt(value.lowBand[1])+' °C · Max. '+C.fmt(value.highBand[0])+' à '+C.fmt(value.highBand[1])+' °C');
                    if(C.finite(value.wet))note.append(document.createElement('br'),'Au moins 1 mm dans '+value.wet+' % des scénarios');
                    details.append(note);
                }
                if(C.finite(value.cloud)){
                    const clouds=document.createElement('div');
                    clouds.className='fm-tip-cloud';
                    clouds.textContent='Couverture nuageuse · '+C.fmt(value.cloud)+' %';
                    if(C.finite(value.lowCloud))clouds.append(document.createElement('br'),'Nuages bas · '+C.fmt(value.lowCloud)+' %');
                    details.append(clouds);
                }
                if(value.stratus){
                    const info=document.createElement('div');info.className='fm-tip-cloud';
                    info.textContent='Stratus persistant possible.';details.append(info);
                }
                if(value.modelMask){
                    const models=document.createElement('details'),caption=document.createElement('summary');
                    models.className='fm-tip-cloud';caption.textContent='Nuages bas par modèle';
                    models.append(caption,root.ForecastClouds.names.flatMap((name,i)=>
                        value.modelMask&(1<<i)?[name+(C.finite(value.modelLow?.[i])?' '+value.modelLow[i]+' %':'')]:[]).join(' · '));
                    models.open=expanded;
                    models.ontoggle=()=>{
                        const marker=shown.get(keyOf(town))?.marker;
                        if(models.isConnected&&marker?.isPopupOpen())keepVisible(marker.getPopup());
                    };
                    details.append(models);
                }
            } else details.textContent=request?'Chargement…':'Prévision indisponible';
            box.append(name,line,details);return box;
        }
        function paint() {
            if(!period) return;
            if(snow&&active&&map){
                if(reserve&&assets?.plan){
                    const before=origin(),oldLimit=limit,oldLead=duration;
                    selection=reserve.select(assets.snowSites,snowStamp,duration);
                    // A shorter fallback may arrive with the thumb at +240 h.
                    // Move the thumb and clock together to the last real hour.
                    if(!selection.rows.size&&duration>1&&!request&&(!navigator.onLine||local.failed.size&&!reserve.loading)){
                        const first=reserve.select(assets.snowSites,snowStamp,1);
                        const end=Math.max(0,...[...first.rows.values()].map(r=>r.snow.hours));
                        if(end&&end<duration){
                            duration=end;stopSnow();
                            selection=reserve.select(assets.snowSites,snowStamp,duration);
                        }
                    }
                    if(before!==origin()&&playing)stopSnow();
                    if(selection.rows.size){
                        const rows=[...selection.rows.values()];
                        limit=rows.every(r=>r.met)||!navigator.onLine||!request&&local.failed.size?
                            Math.max(...rows.map(r=>r.snow.hours)):S.maxHours;
                    }
                    if(before!==origin()||oldLimit!==limit||oldLead!==duration)snowClock();
                }
                drawSnow();
                // Commit the clock and labels with the painted raster. While
                // scrubbing, only the thumb and requested lead move ahead.
                if(pendingSince){status();return;}
                $('fm-snow-end').textContent=endLabel.format((origin()+duration*3600)*1000);
            }
            let geometryChanged=false;
            for(const [key,item] of shown) {
                const value=valueAt(key);
                const id=art[value?.icon]?value.icon:'';
                item.temps=temperature&&available(value)?[C.fmt(value.low)+(C.finite(value.low)?'°':''),C.fmt(value.high)+(C.finite(value.high)?'°':'')]:null;
                const snowfall=snow?snowAt(item.town):null;
                if(snow)item.temps=[snowDepth(snowfall.cm)];
                const visual=snow?'s/'+item.temps[0]:temperature?'t/'+(item.temps||[]).join('/'):'w/'+id;
                if(item.visual!==visual){item.visual=visual;geometryChanged=true;}
                item.icon=temperature||snow?'':id;
                const title=item.town.name+' · '+(snow?snowfall.label:temperature&&item.temps?'Minimale '+item.temps[0]+' · Maximale '+item.temps[1]:(value?.label||'Prévision indisponible'));
                const el=item.marker.getElement();el.setAttribute('aria-label',title);el.title=title;
            }
            if(geometryChanged)layoutSymbols([...shown.values()]);
            if(snow&&reading?.point){
                snowTip(reading.box,reading.point);reading.popup.update();keepVisible(reading.popup);
            }
            if(active&&map&&!snow){cancelAnimationFrame(fieldFrame);fieldFrame=requestAnimationFrame(drawField);}
            if(openKey && shown.has(openKey)) {
                const item=shown.get(openKey);
                if(item.marker.isPopupOpen()){
                    const popup=item.marker.getPopup(),expanded=!!popup.getElement?.()?.querySelector('details[open]');
                    keepVisible(popup.setContent(tip(item.town,expanded)));
                }
            }
            status();
        }
        function markPending(busy){
            pendingSince=busy?Date.now():0;
            $('forecast-map').setAttribute('aria-busy',String(busy));
        }
        // The neighbourhood depends only on the bundled relief. Build it
        // once on demand and discard late results from the coarser grid.
        async function prepareSnow(plan){
            assets.preparing=plan;
            let grid;
            try{
                grid=await T.inSlices(S.terrainRows(plan,assets.valleys,regional));
            }catch{
                // Retain the original six neighbours if refinement fails.
                grid=plan;
            }
            if(assets.plan!==plan)return;
            assets.snowGrid=grid;
            assets.gridSource=plan;
            if(snow&&active)paint();
        }
        function drawSnow(){
            if(!assets?.plan)return;
            if(assets.valleys.length&&assets.gridSource!==assets.plan){
                markPending(true);
                if(assets.preparing!==assets.plan)prepareSnow(assets.plan);
                return;
            }
            const grid=assets.snowGrid??assets.plan;
            const rows=assets.snowSites.map(t=>S.atHour(entry(keyOf(t))?.snow,duration));
            const samePlan=grid===snowPlan;
            if(samePlan&&rows.every((r,i)=>r===snowRows[i]))return;
            snowRows=rows;snowPlan=grid;
            snowField=S.field(grid,rows,regional);
            markPending(!!snowField);
            if(snowField&&samePlan&&fieldLayer?.setField){
                fieldLayer.setField(snowField);
                return;
            }
            fieldLayer?.remove();fieldLayer=null;
            if(snowField)fieldLayer=root.MeteoSnowLayer.attach(map,{
                pane:'forecastThermal',field:snowField,dem:snowField.dem,fresh:true,animation:true,metric:snowMetric,
                onDraw(field){
                    if(!active||!snow||!pendingSince||field!==snowField)return;
                    markPending(false);
                    paint();
                },
                onError(){
                    if(!active||!snow)return;
                    markPending(false);stopSnow();
                    fieldLayer?.remove();fieldLayer=null;snowField=snowPlan=null;
                    message('Affichage indisponible.');
                }
            });
        }
        function drawField(){
            if(!active||!map||snow)return;
            const points=assets?.fieldSites||[];
            const records=temperature&&assets?.plan?points.map(t=>entry(keyOf(t))):[];
            const values=records.map(r=>r?.values[period.key]?.[colour]);
            const elevations=period.extended?[]:records.map(r=>r?.elevation);
            const key=period.key+'|'+colour+'|'+values.join(',')+'|'+elevations.join(',');
            if(key===fieldKey)return;
            fieldKey=key;fieldLayer?.remove();fieldLayer=null;
            if(!values.length)return;
            const surface=T.surface(assets.plan,values,period.extended,elevations);
            if(surface)fieldLayer=L.imageOverlay(T.image(surface),area,{pane:'forecastThermal',interactive:false,opacity:.77,
                alt:colour==='low'?'Températures minimales prévues':'Températures maximales prévues'}).addTo(map);
        }
        async function refineField(){
            if(!assets.plan||!root.MeteoTerrain)return;
            try{
                if(!await root.MeteoTerrain.load())return;
                assets.plan=await (T.withTerrainAsync??T.withTerrain)(assets.plan,root.MeteoTerrain.sample);
            }catch{return;} // The original embedded grid remains usable.
            fieldKey='';
            if(active&&snow)paint();
            if(active&&temperature&&!period.extended){
                cancelAnimationFrame(fieldFrame);
                fieldFrame=requestAnimationFrame(drawField);
            }
        }
        // Auto-panning would rebuild the markers and close the popup.
        // Shift the bubble instead, keeping the map and its scale stationary.
        function keepVisible(popup){
            const node=popup.getElement?.();
            if(!node)return;
            node.style.marginLeft='0px';node.style.marginBottom='20px';
            const view=map.getContainer().getBoundingClientRect(),box=node.getBoundingClientRect();
            const dx=Math.max(view.left+5-box.left,Math.min(0,view.right-5-box.right));
            const dy=Math.max(view.top+5-box.top,Math.min(0,view.bottom-5-box.bottom));
            node.style.marginLeft=dx+'px';node.style.marginBottom=(20-dy)+'px';
            const arrow=node.querySelector('.leaflet-popup-tip-container');
            if(arrow){
                arrow.style.left=(box.width/2-dx)+'px';
                arrow.hidden=!!dy||Math.abs(dx)>box.width/2-13;
            }
        }
        async function readTerrain({latlng}){
            const {lat,lng}=latlng;
            if(!active||snow&&pendingSince||!root.MeteoTerrain.inArea(lat,lng))return;
            const box=document.createElement('div'),ctl=new AbortController();
            box.className='terrain-reading';
            box.setAttribute('role','status');
            box.textContent='Lecture de l’altitude…';
            const popup=L.popup({maxWidth:210,autoPan:false}).setLatLng(latlng).setContent(box).openOn(map);
            reading={popup,ctl,box};
            if(snow){
                const z=fieldLayer?.heightAt?.(lng,lat);
                reading.point={lat,lon:lng,ground:C.finite(z)?z:null};
                snowTip(box,reading.point);popup.update();
            }
            keepVisible(popup);
            const result=await root.MeteoTerrain.read(lat,lng,ctl.signal).catch(()=>null);
            if(!active||ctl.signal.aborted||reading?.popup!==popup)return;
            if(snow){
                if(C.finite(result?.z))reading.point.ground=result.z;
                if(pendingSince)return;
                snowTip(box,reading.point);
            }else if(Number.isFinite(result?.z)){
                const heading=document.createElement('b'),source=document.createElement('small');
                heading.textContent='Altitude '+Math.round(result.z).toLocaleString('fr-FR')+' m';
                source.textContent=result.source+(result.step?' · maille '+result.step.toLocaleString('fr-FR')+' m':'');
                box.replaceChildren(heading,source);
            }else box.textContent='Altitude indisponible ici';
            popup.update();keepVisible(popup);
        }
        function viewControls(){
            $('fm-weather').setAttribute('aria-pressed',String(!temperature&&!snow));
            $('fm-snow').setAttribute('aria-pressed',String(snow));
            $('fm-snow-key').hidden=!snow;
            $('fm-bands').hidden=snow;$periods.hidden=snow;
            $('fm-temperature').setAttribute('aria-pressed',String(temperature));
            $('fm-thermal-key').hidden=!temperature;
            $('fm-low').setAttribute('aria-pressed',String(colour==='low'));
            $('fm-high').setAttribute('aria-pressed',String(colour==='high'));
        }
        function setView(mode){
            if((mode==='snow')===snow&&(mode==='temperature')===temperature)return;
            const wasSnow=snow;
            clearTimeout(rescueTimer);rescueTimer=null;
            temperature=mode==='temperature';snow=mode==='snow';
            if(wasSnow||snow){
                stopSnow();cancelAnimationFrame(sliderFrame);markPending(false);
                map?.closePopup();cancelAnimationFrame(fieldFrame);
                fieldLayer?.remove();fieldLayer=null;fieldKey='';snowField=snowPlan=null;snowRows=[];
                periodSignature='';
            }
            viewControls();onMode?.();
            if(active)refresh();
        }
        for(const mode of ['weather','temperature','snow'])$('fm-'+mode).onclick=()=>setView(mode);
        function snowClock(){
            const slider=$('fm-snow-slider');
            const date=endLabel.format((origin()+duration*3600)*1000);
            if(!snowField)$('fm-snow-end').textContent=date;
            $('fm-snow-lead').textContent='+'+duration+' h';
            $('fm-snow-from').textContent='Depuis le '+dateHour(origin());
            slider.max=String(limit);slider.value=String(duration);
            slider.style.setProperty('--progress',100*(duration-1)/Math.max(1,limit-1)+'%');
            slider.setAttribute('aria-valuetext',date+' · heure de Paris');
            $('fm-snow-prev').disabled=duration<=1;
            $('fm-snow-next').disabled=duration>=limit;
        }
        function playback(value){
            playing=value;
            const button=$('fm-snow-play');
            button.setAttribute('aria-pressed',String(value));
            button.setAttribute('aria-label',value?'Mettre en pause':'Lire les prévisions');
        }
        function stopSnow(){
            clearTimeout(playTimer);
            if(playing)playback(false);
        }
        function showHour(h){
            duration=Math.max(1,Math.min(limit,h));
            snowClock();
            // The whole timeline is local. Coalesce successive touch events
            // without restarting the network queue or reloading the terrain.
            cancelAnimationFrame(sliderFrame);
            sliderFrame=requestAnimationFrame(()=>{if(active&&snow)paint();});
        }
        function advance(){
            if(!playing||!active||!snow||document.hidden)return stopSnow();
            if(snowStamp!==S.hour(Date.now())){stopSnow();refresh();return;}
            if(pendingSince){
                if(Date.now()-pendingSince>8000)return stopSnow();
                playTimer=setTimeout(advance,100);
                return;
            }
            // Keep the last available map visible if every series stops early.
            if(!assets?.snowSites?.some(t=>entry(keyOf(t))?.snow?.hours>duration))return stopSnow();
            showHour(duration+1);
            if(duration===limit)return stopSnow();
            playTimer=setTimeout(advance,800);
        }
        if(S){
            const slider=$('fm-snow-slider');
            slider.onpointerdown=stopSnow;
            slider.oninput=slider.onchange=()=>{stopSnow();showHour(Number(slider.value));};
            $('fm-snow-prev').onclick=()=>{stopSnow();showHour(duration-1);};
            $('fm-snow-next').onclick=()=>{stopSnow();showHour(duration+1);};
            $('fm-snow-play').onclick=()=>{
                if(playing)return stopSnow();
                if(!active||!snow||document.hidden)return;
                playback(true);
                if(duration===limit)showHour(1);
                playTimer=setTimeout(advance,800);
            };
            document.addEventListener('visibilitychange',()=>{if(document.hidden)stopSnow();});
            const {colors,stops,ticks,label}=root.ObservationField.metrics[snowMetric];
            $('fm-snow-scale').setAttribute('aria-label',label+' de 0 à '+ticks.at(-1)+' centimètres et plus');
            $('fm-snow-ticks').replaceChildren(...ticks.map(cm=>{
                const tick=document.createElement('span');
                tick.textContent=cm+(cm===ticks.at(-1)?'+':'');
                return tick;
            }));
            const ramp=colors.map((c,i)=>{
                const k=Math.max(0,ticks.findIndex(t=>t>=stops[i])-1);
                const x=k+(stops[i]-ticks[k])/(ticks[k+1]-ticks[k]);
                // Each value is centred in an equal-width cell, including 150+.
                return c+' '+(x+.5)*100/ticks.length+'%';
            });
            $('fm-snow-ramp').style.background='linear-gradient(to right,'+ramp.join(',')+')';
        }
        for(const key of ['low','high'])$('fm-'+key).onclick=()=>{
            colour=key;storage.set('forecast-temperature-fill',colour);viewControls();paint();
        };
        const scale=root.ObservationField.metrics.temp;
        $('fm-ramp').style.background='linear-gradient(to right,'+scale.colors.map((c,i)=>c+' '+(100*(scale.stops[i]-scale.stops[0])/(scale.stops.at(-1)-scale.stops[0]))+'%').join(',')+')';
        viewControls();
        function cancelRequest() {
            const old=request;request=null;
            old?.ctl.abort();
            if(old?.dirty)save(old.store);
        }
        function controls(now=new Date()) {
            const next=F.periods(now);
            const selected=next.find(p=>p.key===period?.key && p.trend===trend) || next.find(p=>p.trend===trend);
            const signature=next[0].key+'|'+next[0].span+'|'+selected.key+'|'+trend;
            if(periods[0]?.date!==next[0].date){local.failed.clear();ensemble.failed.clear();}
            periods=next; period=selected;
            if(request&&(request.store!==currentSource()||request.today!==next[0].date))cancelRequest();
            if(snow){
                const start=S.hour(now.getTime());
                if(snowStamp!==start){stopSnow();if(snowStamp!=null)local.failed.clear();snowStamp=start;selection=null;limit=S.maxHours;}
                snowClock();
                $('fm-uncertainty').hidden=true;
                return;
            }
            if(signature===periodSignature) return;
            periodSignature=signature;
            $('fm-short').setAttribute('aria-pressed',String(!trend));
            $('fm-trend').setAttribute('aria-pressed',String(trend));
            const fragment=document.createDocumentFragment();
            for(const p of periods.filter(p=>p.trend===trend)) {
                const b=document.createElement('button');b.type='button';b.dataset.key=p.key;
                b.setAttribute('aria-pressed',String(p.key===period.key));
                b.setAttribute('aria-label',(p.trend?'J'+p.dayNumber+' · ':'')+p.label+' · '+p.dateLabel);b.textContent=p.label;
                const small=document.createElement('small');small.textContent=p.span||(p.trend?'J'+p.dayNumber+' · ':'')+p.dateLabel;b.append(small);
                fragment.append(b);
            }
            $periods.replaceChildren(fragment);
            const chosen=$periods.querySelector('[aria-pressed="true"]');
            if(chosen) $periods.scrollLeft=Math.max(0,chosen.offsetLeft-($periods.clientWidth-chosen.offsetWidth)/2);
            $('fm-uncertainty').hidden=!period.trend;
            $('fm-uncertainty').textContent=period.extended?'J'+period.dayNumber+' · Tendance ECMWF · forte incertitude':'J'+period.dayNumber+' · Tendance';
        }
        function refresh(){
            controls();cards=cardRecords();
            if(snow)$('fm-place').hidden=true;else onPeriod?.(period);
            paint();pump();
        }
        function select(key){
            const next=F.periods().find(p=>p.key===key);
            if(!next)return;
            trend=next.trend;period=next;
            if(snow)setView('weather');else if(active)refresh();
        }
        function sync(){if(active)refresh();}
        function setBand(toTrend) {if(trend!==toTrend){trend=toTrend;refresh();}}
        $('fm-short').onclick=()=>setBand(false);$('fm-trend').onclick=()=>setBand(true);
        $periods.onclick=e=>{const b=e.target.closest('button');if(!b)return;period=periods.find(p=>p.key===b.dataset.key);refresh();};
        function data() {
            if(loadingAssets) return loadingAssets;
            loadingAssets=Promise.all(['forecast/towns.json','forecast/icon-bounds.json','haute-savoie.geojson'].map(name=>fetchJSON('assets/'+name))).then(async ([towns,icons,shape])=>{
                art=icons;const result={towns,shape,fieldSites:towns};
                // Start Leaflet and the visible towns without waiting for
                // the 90,000-cell interpolation plan.
                async function prepareField(){
                    try {
                        const [extra,bytes,outer,valleys]=await Promise.all([fetchJSON('assets/forecast/thermal-points.json'),
                            fetch('assets/forecast/altitudes.bin').then(r=>{if(!r.ok)throw Error('Relief indisponible');return r.arrayBuffer();}),
                            Promise.resolve(fetchJSON('assets/forecast/region.json')).catch(()=>[]),
                            Promise.resolve(fetchJSON('assets/forecast/snow-valleys.json')).catch(()=>[])]);
                        result.fieldSites=towns.concat(extra,outer);
                        result.valleys=valleys.map(t=>({...t,z:C.forecastAltitude(t)})).filter(t=>C.finite(t.z));
                        result.snowSites=result.fieldSites.concat(result.valleys);
                        // Fetch the internal valley profiles before the outer
                        // margin, only in snow mode. Keep grid indices stable.
                        result.fieldByKey=new Map(towns.concat(result.valleys,extra,outer).map(t=>[keyOf(t),t]));
                        result.plan=await (T.prepareAsync??T.prepare)(bytes,result.fieldSites);
                    }catch{result.terrainError=true;}
                }
                assets=result;
                if(T.prepareAsync){
                    prepareField().then(()=>{
                        if(map){
                            refineField();
                            if(active){if(shown.size)schedule();paint();pump();}
                        }
                    });
                }else await prepareField();
                return result;
            }).catch(error=>{loadingAssets=null;throw error;});
            return loadingAssets;
        }
        function fit() {
            if(!map) return;
            map.invalidateSize({pan:false});
            overviewZoom=map.getBoundsZoom(L.latLngBounds(home));
            map.fitBounds(home,{animate:false});schedule();
        }
        $('fm-center').onclick=fit;
        function init() {
            if(map)return;
            map=L.map('forecast-map',{zoomControl:false,zoomSnap:.05,zoomDelta:1,minZoom:7,maxZoom:17,
                maxBounds:L.latLngBounds(area).pad(.25),maxBoundsViscosity:.9,scrollWheelZoom:false});
            map.attributionControl.setPrefix(false);
            L.control.zoom({position:'bottomright',zoomInTitle:'Zoomer',zoomOutTitle:'Dézoomer'}).addTo(map);
            root.MeteoMapPlaces.basemap(map,'tilePane');
            map.createPane('forecastThermal').style.zIndex=313;
            const hd=map.createPane('forecastHD');
            hd.style.zIndex=314;hd.style.pointerEvents='none';
            map.createPane('forecastOutline').style.zIndex=315;
            L.geoJSON(assets.shape,{pane:'forecastOutline',interactive:false,style:{color:'#466659',weight:1.5,fill:false,opacity:.85}}).addTo(map);
            layer=L.layerGroup().addTo(map);
            map.on('moveend zoomend',schedule);
            map.on('resize',()=>{
                const atHome=Math.abs(map.getZoom()-overviewZoom)<.12;
                if(atHome) fit(); else {overviewZoom=map.getBoundsZoom(L.latLngBounds(home));schedule();}
            });
            map.on('popupclose',({popup})=>{
                openKey=null;
                if(reading&&reading.popup===popup){reading.ctl.abort();reading=null;}
            });
            fit();
            if(root.MeteoTerrain){
                relief=root.MeteoTerrain.attach(map,{pane:'forecastHD'});
                map.on('click',readTerrain);
                refineField();
            }
        }
        function schedule() {
            clearTimeout(timer);const token=++revision;
            if(active) timer=setTimeout(()=>layout(token).catch(()=>{if(active&&token===revision)message('Carte indisponible.');}),65);
        }
        async function layout(token) {
            if(!active||!map||token!==revision)return;
            const bounds=map.getBounds(),size=map.getSize(),delta=map.getZoom()-overviewZoom;
            const center=map.getCenter?.();
            const away=center&&(center.lat<home[0][0]||center.lat>home[1][0]||center.lng<home[0][1]||center.lng>home[1][1]);
            const detailed=delta>=.48||away||!assets.towns.some(t=>bounds.contains([t.lat,t.lon]));
            const rows=detailed?await root.MeteoMapPlaces.placesIn(bounds,true).catch(()=>[]):[];
            if(!active||token!==revision)return;
            const sites=[],keys=new Set(),unit=Math.min(size.x/860,size.y/803);
            const baseWidth=1.56*Math.max(19,Math.min(45,57*unit));
            function add(town,isDetail) {
                if(assets.plan?.mask){
                    const col=Math.floor((town.lon-area[0][1])*T.width/(area[1][1]-area[0][1]));
                    const merc=v=>Math.asinh(Math.tan(v*Math.PI/180));
                    const row=Math.floor(T.height*(merc(area[1][0])-merc(town.lat))/(merc(area[1][0])-merc(area[0][0])));
                    if(!(assets.plan.mask[row*T.width+col]>.2))return;
                }
                const key=keyOf(town);if(keys.has(key)||!bounds.contains([town.lat,town.lon]))return;
                const p=map.latLngToContainerPoint([town.lat,town.lon]);
                const width=town.major?baseWidth:Math.max(27.3,baseWidth*52/57);
                if(p.x<width/2||p.x>size.x-width/2||p.y<width/2||p.y>size.y-width/2)return;
                if(isDetail && sites.some(s=>p.distanceTo(s.p)<Math.max(49,baseWidth*1.25)))return;
                keys.add(key);sites.push({town,key,p,width});
            }
            assets.towns.forEach(t=>add(t,false));
            const limitLevel=Math.min(12,Math.floor(8+delta*2.8));
            const detailRows=rows.filter(r=>r[3]<=limitLevel && r[1]/10000>=area[0][0] && r[1]/10000<=area[1][0] &&
                r[2]/10000>=area[0][1] && r[2]/10000<=area[1][1] && bounds.contains([r[1]/10000,r[2]/10000]));
            detailRows.sort((a,b)=>a[3]-b[3] || b[4]-a[4] || a[1]-b[1]);
            const cap=Math.max(24,Math.min(90,Math.floor(size.x*size.y/3500)));
            for(const [name,y,x,level] of detailRows) {
                if(sites.length>=cap)break;
                add({name,lat:y/10000,lon:x/10000,caption:name,level},true);
            }
            layer.clearLayers();shown=new Map();
            for(const site of sites) {
                const {town,key,width}=site,symbol=document.createElement('span'),wrap=document.createElement('span');
                wrap.className='fm-pin';symbol.className='fm-glyph';wrap.append(symbol);
                const hit=Math.round(Math.max(32,width+3));
                const marker=L.marker([town.lat,town.lon],{title:town.name,alt:town.name,keyboard:true,
                    icon:L.divIcon({className:'fm-marker',html:wrap,iconSize:[hit,hit],iconAnchor:[hit/2,hit/2]})}).addTo(layer);
                marker.bindPopup(()=>tip(town),{closeButton:true,autoPan:false,maxWidth:Math.min(220,size.x-60),maxHeight:size.y-84,offset:[0,-width/2]});
                marker.on('popupopen',({popup})=>{openKey=key;keepVisible(popup);});
                shown.set(key,{...site,marker,symbol,wrap});
            }
            paint();pump();
        }
        function layoutSymbols(sites) {
            const size=map.getSize(),detailed=map.getZoom()-overviewZoom>=.48;
            const stacked=!snow&&size.x<520, numberSize=size.x<350?12:size.x<520?13:15;
            for(const site of sites){
                const bounds=art[site.icon];
                site.factor=bounds?site.width/Math.max(bounds[2],bounds[3]):1;
                site.drawWidth=bounds?bounds[2]*site.factor:8;
                site.drawHeight=bounds?bounds[3]*site.factor:8;
                if(site.temps){
                    measure.font='750 '+numberSize+'px system-ui,sans-serif';
                    const widths=site.temps.map(t=>Math.ceil(measure.measureText(t).width));
                    site.drawWidth=(stacked?Math.max(...widths):widths[0]+(snow?0:widths[1]+5))+6;
                    site.drawHeight=(stacked?2:1)*(numberSize+1)+2;
                }
                site.scale=1;
            }
            // Clouds are wide and shallow. Only limit artwork whose actual bounds meet a neighbour.
            for(let i=0;i<sites.length;i++){
                const a=sites[i];
                for(let j=i+1;j<sites.length;j++){
                    const b=sites[j];
                    const across=2*(Math.abs(a.p.x-b.p.x)-1.5)/(a.drawWidth+b.drawWidth);
                    const down=2*(Math.abs(a.p.y-b.p.y)-1.5)/(a.drawHeight+b.drawHeight);
                    const available=Math.max(0,across,down);
                    a.scale=Math.min(a.scale,available);b.scale=Math.min(b.scale,available);
                }
            }
            for(const site of sites){
                const {symbol,icon}=site,bounds=art[icon];
                symbol.classList.toggle('fm-digits',!!site.temps);
                symbol.classList.toggle('fm-snow-cm',snow);
                symbol.classList.toggle('fm-zero',snow&&site.temps[0]==='0');
                if(symbol.dataset.visual!==site.visual){
                    symbol.dataset.visual=site.visual;symbol.dataset.icon=icon;symbol.replaceChildren();
                    if(snow)symbol.textContent=site.temps[0];
                    else if(site.temps){
                        for(const [i,type] of ['low','high'].entries()){
                            const text=document.createElement('span');text.className='fm-'+type;text.textContent=site.temps[i];symbol.append(text);
                        }
                    }else if(bounds){
                        const img=new Image();img.src='assets/weather/hd/'+icon+'.webp';img.alt='';img.draggable=false;symbol.append(img);
                    }else{
                        const dot=document.createElement('span');dot.className='fm-missing';symbol.append(dot);
                    }
                }
                site.drawWidth*=site.scale;site.drawHeight*=site.scale;
                symbol.style.width=site.drawWidth+'px';symbol.style.height=site.drawHeight+'px';
                if(site.temps){
                    symbol.style.flexDirection=stacked?'column':'row';
                    symbol.style.gap=stacked?'0':(5*site.scale)+'px';
                    symbol.style.fontSize=(numberSize*site.scale)+'px';symbol.style.lineHeight=((numberSize+1)*site.scale)+'px';
                }
                if(bounds){
                    const factor=site.factor*site.scale;
                    Object.assign(symbol.firstChild.style,{left:-bounds[0]*factor+'px',top:-bounds[1]*factor+'px',width:384*factor+'px',height:384*factor+'px'});
                }
            }
            const origin=map.getContainer().getBoundingClientRect();
            const boxes=Array.from(map.getContainer().querySelectorAll('.leaflet-control')).map(node=>{
                const r=node.getBoundingClientRect();return [r.left-origin.left-2,r.top-origin.top-2,r.right-origin.left+2,r.bottom-origin.top+2];
            });
            const controls=boxes.slice();
            for(const {marker,p,drawWidth:w,drawHeight:h} of sites){
                const rect=[p.x-w/2,p.y-h/2,p.x+w/2,p.y+h/2];
                const hidden=snow&&controls.some(box=>overlap(box,rect));
                marker.getElement().hidden=hidden;
                if(!hidden)boxes.push(rect);
            }
            const labels=[];
            for(const site of sites){
                const {town,p,wrap}=site;
                if(site.marker.getElement().hidden)continue;
                wrap.querySelector('.fm-name')?.remove();
                const label=town.caption || (detailed?town.name:'');
                if(label) {
                    const {size:font,weight}=root.MeteoMapPlaces.lettering(town.level,size.x),height=font+3;
                    measure.font=weight+' '+font+'px system-ui,sans-serif';
                    const w=Math.ceil(measure.measureText(label).width);
                    const gapX=site.drawWidth/2+2,gapY=site.drawHeight/2+2;
                    const offsets=[];
                    for(const dy of [gapY,-gapY-height]) {
                        for(const ratio of [-.5,-.7,-.3,-.9,-.1]) offsets.push([w*ratio,dy]);
                    }
                    for(const dx of [-gapX-w,gapX]) {
                        for(const dy of [-height/2,-height,0]) offsets.push([dx,dy]);
                    }
                    for(const dy of [gapY+4,-gapY-height-4]) {
                        for(const ratio of [-.5,-.8,-.2]) offsets.push([w*ratio,dy]);
                    }
                    if(!detailed) {
                        for(const vertical of [0,2,5,8,12,16,20]) {
                            for(let shift=2;shift<=w/2+gapX;shift+=2) {
                                for(const dx of [-w/2+shift,-w/2-shift]) offsets.push([dx,gapY+vertical],[dx,-gapY-height-vertical]);
                            }
                        }
                        for(const extra of [0,-2,2,-4,4,6]) {
                            for(const dx of [-gapX-w-extra,gapX+extra]) {
                                for(let dy=-height-gapY;dy<=gapY;dy+=2)offsets.push([dx,dy]);
                            }
                        }
                    }
                    const positions=[];
                    for(const [dx,dy] of offsets){
                        const rect=[p.x+dx-2,p.y+dy-1,p.x+dx+w+2,p.y+dy+height+1];
                        if(rect[0]>=1&&rect[1]>=1&&rect[2]<=size.x-1&&rect[3]<=size.y-1&&!boxes.some(box=>overlap(box,rect)))
                            positions.push({dx,dy,rect});
                    }
                    if(positions.length||!detailed)labels.push({wrap,label,font,weight,height,positions,p,w,level:town.level});
                }
            }
            // Thin the captions independently of the weather symbols. Every
            // forecast station stays visible and can still open its popup.
            labels.sort((a,b)=>a.level-b.level || a.positions.length-b.positions.length);
            const {minDistance,maxLabels}=root.MeteoMapPlaces.labelLimits(size,map.getZoom());
            const occupied=[],anchors=[];
            for(const {wrap,label,font,weight,height,positions,p,w} of labels){
                if(anchors.length>=maxLabels)break;
                if(anchors.some(anchor=>p.distanceTo(anchor)<minDistance))continue;
                let best=positions.find(pos=>!occupied.some(box=>overlap(box,pos.rect)));
                if(!best&&!detailed){
                    // Tight phone layouts can leave exactly one text-width between two markers.
                    const obstacles=boxes.concat(occupied),pad=.6;
                    const xs=[p.x-w/2],ys=[p.y-height/2];
                    for(const b of obstacles){
                        xs.push(b[2]+pad,b[0]-w-pad);ys.push(b[3]+pad,b[1]-height-pad);
                    }
                    let nearest=42;
                    for(const x of xs)for(const y of ys){
                        const distance=Math.hypot(x+w/2-p.x,y+height/2-p.y);
                        if(distance>=nearest)continue;
                        const rect=[x-pad,y-pad,x+w+pad,y+height+pad];
                        if(rect[0]<1||rect[1]<1||rect[2]>size.x-1||rect[3]>size.y-1||obstacles.some(b=>overlap(b,rect)))continue;
                        best={dx:x-p.x,dy:y-p.y,rect};nearest=distance;
                    }
                }
                if(!best)continue;
                const caption=document.createElement('span');caption.className='fm-name';caption.textContent=label;
                Object.assign(caption.style,{left:best.dx+'px',top:best.dy+'px',fontSize:font+'px',fontWeight:String(weight),lineHeight:height+'px'});
                wrap.append(caption);occupied.push(best.rect);anchors.push(p);
            }
        }
        function fresh(row,store,now){
            return usable(row,row?.retrySky?10*60000:store.fresh,now)&&(store===ensemble||
                Math.floor(row.time/freshFor)===Math.floor(now/freshFor));
        }
        // Two bounded batches. Recompute the priorities after each response
        // so a pan needn't wait for all the background sites to finish.
        // Load the primary profiles first. Only the optional, much heavier
        // comparisons wait for the next window. Reuse the untouched inputs
        // for the final balance, never calculate the same correction twice.
        const delayed=new Set();
        let refining=false,refineCtl;
        function clearChecks(){
            delayed.clear();refineCtl?.abort();
        }
        async function refine(){
            if(refining||!active||!navigator.onLine||!delayed.size)return;
            refining=true;
            try{
                for(const item of delayed){
                    if(!active||!navigator.onLine||request)break;
                    if(item.start!==S.hour(Date.now())||!item.valid()){delayed.delete(item);continue;}
                    if(!fetchJSON.canCompare(item.url,snow?0:temperature?75:235))break;
                    delayed.delete(item);
                    const ctl=refineCtl=new AbortController();
                    try{await item.run(ctl.signal);}catch{/* The primary profile remains visible. */}
                }
            }finally{refineCtl=null;refining=false;}
        }
        function pump(){
            if(!active||!assets||!period||!map)return;
            const today=F.localNow().date,now=Date.now();
            if(today!==periods[0].date||snow&&snowStamp!==S.hour(now)){refresh();return;}
            const store=currentSource(),{cache,failed}=store;
            if(request&&(request.store!==store||request.today!==today||snow&&request.start!==snowStamp))cancelRequest();
            const wanted=targets();
            if(request&&(!navigator.onLine||(request.busy.size&&![...request.busy].some(key=>wanted.has(key)))))cancelRequest();
            const queue=!navigator.onLine?[]:[...wanted.values()].filter(t=>{
                const key=keyOf(t),r=cache.get(key);
                return !request?.busy.has(key)&&!shared(key)&&(failed.get(key)||0)<=now&&
                    (!fresh(r,store,now)||r.version!==store.version||store.invalidated.has(key)||
                     r.date!==today||store===local&&wrongHeight(r,t)||!completeRecord(r));
            });
            if(queue.length&&!request)request={store,ctl:new AbortController(),today,start:S?.hour(now),busy:new Set(),preview:new Map(),running:0};
            while(queue.length&&request.running<2){
                // The elevation parameter is positional and all-or-nothing.
                // Keep extra labels without a known height on the provider's
                // DEM without disabling the measured heights in nearby towns.
                const batch=[],known=C.finite(C.forecastAltitude(queue[0]));
                for(let i=0;i<queue.length&&batch.length<12;){
                    if(store===ensemble||C.finite(C.forecastAltitude(queue[i]))===known)batch.push(queue.splice(i,1)[0]);
                    else i++;
                }
                batch.forEach(t=>request.busy.add(keyOf(t)));
                request.running++;
                loadBatch(request,batch);
            }
            if(request&&!request.running){
                if(request.dirty)save(store);
                request=null;
            }
            if(!request)refine();
            if(snow&&assets.plan&&selection?.missing){
                if(!request&&(selection.rows.size<assets.snowSites.length||origin()===snowStamp||snowStamp-origin()>=10800)){
                    reserve.recover();
                }else if(request&&!selection.rows.size&&!rescueTimer){
                    // Two timeouts in every batch must not cost several minutes
                    // with a blank map. Keep the primary request in progress.
                    rescueTimer=setTimeout(()=>{
                        rescueTimer=null;
                        if(active&&snow&&request&&!selection?.rows?.size){reserve.recover();status();}
                    },6000);
                }
            }
            status();
        }
        async function loadBatch(job,next){
            const {store,ctl,today}=job,{cache,failed}=store,extended=store===ensemble;
            const current=()=>request===job&&!ctl.signal.aborted&&today===F.localNow().date&&(!snow||S.hour(Date.now())===job.start);
            const first=extended?periods.find(p=>p.extended).date:today;
            const stamp=new Date(),stale=new Set();
            const read=async points=>{
                if(extended)return fetchJSON(F.ensembleUrl(points,today),ctl.signal,18000);
                if(job.noSurface)return fetchJSON(F.url(points,false),ctl.signal,18000);
                try{return await fetchJSON(F.url(points),ctl.signal,18000);}
                catch(error){
                    // An unsupported optional column must not hide Temps or
                    // Températures. Never retry a quota response here.
                    if(!current()||![400,422].includes(error?.status)||!navigator.onLine)throw error;
                    job.noSurface=true;
                    return fetchJSON(F.url(points,false),ctl.signal,18000);
                }
            };
            function recordsFor(response,points,comparisons){
                // Resolve location_id in THIS request, including a partial
                // retry. A bad row must not discard the other eleven towns.
                return F.batch(response,points,(row,id)=>{
                    const town=points[id];
                    try{
                        if(!extended&&wrongHeight(row,town))return null;
                        const date=F.firstDate(row);
                        if(date!==first){
                            // At midnight the provider may still return
                            // yesterday's run. Give it time to catch up.
                            if(date)stale.add(keyOf(town));
                            return null;
                        }
                        if(!extended){
                            // Never flash a raw storm code while the other
                            // models load. Keep the final input untouched.
                            if(!comparisons)row=typeof root.structuredClone==='function'?
                                root.structuredClone(row):JSON.parse(JSON.stringify(row));
                            root.ForecastClouds.check(row,comparisons?.get(keyOf(town)),null,town,cache.get(keyOf(town))?.valleyHistory);
                        }
                        const values=extended?F.ensembleSummary(row):F.summarize(row,stamp);
                        if(!values)return null;
                        const record={values,elevation:row.elevation,retrySky:!extended&&row.skyCompared===false};
                        if(!extended&&row.valleyHistory)record.valleyHistory=row.valleyHistory;
                        // A broken optional snowfall column must not discard
                        // weather icons and temperatures for this location.
                        if(!extended&&comparisons&&S){
                            try{record.snow=S.series(row,comparisons.get(keyOf(town)),stamp.getTime(),town);}
                            catch{record.snow=null;}
                        }
                        return record;
                    }catch{return null;}
                });
            }
            function accept(points,records){
                const missing=[];
                points.forEach((t,i)=>{
                    const key=keyOf(t),record=records.get(i),values=record?.values;
                    const complete=completeRecord(record);
                    if(values&&(complete||!completeRecord(cache.get(key)))){
                        const item={time:stamp.getTime(),date:today,version:store.version,...record};
                        if(!extended){
                            const prior=cache.get(key);
                            if(prior?.snow&&prior.snow.start===job.start&&prior.version===store.version&&!wrongHeight(prior,t)&&
                                prior.snow.hours>(item.snow?.hours??0))item.snow=prior.snow;
                            reserve?.remember(key,item);
                        }
                        cache.set(key,item);
                        store.invalidated.delete(key);job.dirty=true;
                    }
                    if(complete)failed.delete(key);
                    else{
                        failed.set(key,Date.now()+120000);
                        if(!stale.has(key)&&(!values||!snow&&period.kind==='day'&&!values[period.key]))missing.push(t);
                    }
                });
                return missing;
            }
            try{
                const primary=read(next);
                const modelUrl=!extended&&S&&fetchJSON.canCompare&&root.ForecastClouds.url?.(next,true);
                const later=modelUrl&&!fetchJSON.canCompare(modelUrl,275);
                let pending=!extended&&!later;
                const checks=extended?null:later?new Map():Promise.resolve(root.ForecastClouds.compare(next,fetchJSON,ctl.signal,true))
                    .catch(()=>new Map()).finally(()=>{pending=false;});
                let response;
                try{response=await primary;}
                catch(error){
                    // Retry a transient transport/server failure only. A
                    // rate limit or another 4xx needs a real cooling period.
                    if(error?.status<500||!current()||!navigator.onLine)throw error;
                    if(snow&&!selection?.rows?.size)reserve?.recover();
                }
                if(!current())return;
                // A slow optional comparison must not leave the map blank.
                // These provisional values are never written to storage.
                if(response&&pending&&!extended&&!snow&&next.some(t=>!available(valueAt(keyOf(t))))){
                    const initial=recordsFor(response,next);
                    for(const [i,row] of initial)job.preview.set(keyOf(next[i]),{...row,time:Date.now(),date:today,version:store.version});
                    if(initial.size)paint();
                }
                const comparisons=await checks;
                if(!current())return;
                const initial=later&&response?(typeof root.structuredClone==='function'?
                    root.structuredClone(response):JSON.parse(JSON.stringify(response))):response;
                const missing=accept(next,initial?recordsFor(initial,next,comparisons):new Map());
                if(later&&response){
                    const same=t=>cache.get(keyOf(t))?.time===stamp.getTime();
                    const item={start:job.start,url:modelUrl,valid:()=>next.some(same),async run(signal){
                        const models=await root.ForecastClouds.compare(next,fetchJSON,signal,true);
                        if(!active||signal.aborted||S.hour(Date.now())!==job.start||!models.size)return;
                        const rows=recordsFor(response,next,models);
                        let changed=false;
                        for(const [i,r] of rows){
                            const t=next[i],key=keyOf(t),current=cache.get(key);
                            if(!same(t)||!models.has(key)||!r?.values)continue;
                            if((r.snow?.hours??0)<(current.snow?.hours??0))r.snow=current.snow;
                            const updated={...current,...r};
                            cache.set(key,updated);reserve?.remember(key,updated);changed=true;
                        }
                        if(changed){save(store);paint();}
                    }};
                    if(item.valid())delayed.add(item);
                }
                if(missing.length&&navigator.onLine){
                    // One recovery for the absent points only, reusing the
                    // same model comparison and the same concurrency slot.
                    const wanted=targets(),retry=missing.filter(t=>wanted.has(keyOf(t)));
                    if(retry.length){
                        if(missing.length<next.length)paint();
                        const fresh=await read(retry).catch(()=>null);
                        if(fresh&&current())accept(retry,recordsFor(fresh,retry,comparisons));
                    }
                }
            }catch{
                if(current()){
                    next.forEach(t=>failed.set(keyOf(t),Date.now()+120000));
                    if(snow&&!selection?.rows?.size)reserve?.recover();
                }
            }finally{
                if(request===job){
                    job.running--;
                    for(const t of next){job.busy.delete(keyOf(t));job.preview.delete(keyOf(t));}
                    if(active){
                        if(today!==F.localNow().date)refresh();
                        else {paint();pump();}
                    }
                }
            }
        }
        async function enter(force=false,fromTab=false) {
            if(fromTab)setView('weather');
            const alreadyOpen=active&&map;
            active=true;
            if(force){
                stopSnow();cancelRequest();clearChecks();
                for(const store of [local,ensemble]){
                    store.failed.clear();store.invalidated=new Set(store.cache.keys());
                }
            }
            refresh();
            if(alreadyOpen){if(force)relief?.refresh();return;}
            clearInterval(clock);clock=setInterval(()=>{if(active)refresh();},60000);
            try {
                await data();if(!active)return;
                if(!map) init(); else {map.invalidateSize({pan:false});relief?.resume();fieldLayer?.resume?.();schedule();}
            } catch {if(active)message('Carte indisponible.');}
        }
        function leave() {clearTimeout(rescueTimer);rescueTimer=null;refineCtl?.abort();stopSnow();cancelAnimationFrame(sliderFrame);active=false;++revision;clearTimeout(timer);clearInterval(clock);cancelAnimationFrame(fieldFrame);cancelRequest();map?.closePopup();relief?.suspend();fieldLayer?.suspend?.();}
        return {enter,leave,select,sync};
    }
    root.MeteoForecastMap={create};
})(globalThis);
