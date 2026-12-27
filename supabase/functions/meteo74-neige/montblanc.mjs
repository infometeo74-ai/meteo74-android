// The same official report can cover several resorts. Select the precise sector
// before counting downhill runs. Trails for other activities are kept separate.
const cmb='https://www.montblancnaturalresort.com/fr/info-live';
const otMegeve='https://www.megeve-tourisme.fr/informations-pratiques/infos-live/enneigement/';
const otPassy='https://www.passy-mont-blanc.com/decouvrir-passy/passy-plaine-joux/domaine-skiable-passy-plaine-joux/ouverture-des-pistes/';
const otGervais='https://www.saintgervais.com/je-minforme/infos-station/ouverture-pistes/';
const otChamonix='https://www.chamonix.com/infos-live';
const contamines='https://www.lescontamines.net/';
const dayFormat=new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'});
const timeFormat=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const txt=node=>(node?.textContent||'').replace(/\s+/g,' ').trim();
const many=(node,selector)=>[...(node?.querySelectorAll(selector)||[])];
const iso=s=>s?.match(/\b(\d{2})\/(\d{2})\/(20\d\d)\b/)?.slice(1).reverse().join('-');
const frenchDay=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',day:'numeric',month:'long',year:'numeric'});
const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
function recentTime(at,clock){
    const stamp=at.match(/\d{2}:\d{2}/)?.[0];
    if(!stamp||!validClock.test(stamp))return false;
    const age=minutes(clock)-minutes(stamp);
    return age>=-5&&age<=90;
}
const colors={v:'green',b:'blue',r:'red',n:'black'};
const validClock=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
function hours(s){
    const m=/(\d\d:\d\d)\s*[-–→]\s*(\d\d:\d\d)/.exec(s);
    return m&&validClock.test(m[1])&&validClock.test(m[2])?m[1]+' – '+m[2]:undefined;
}
function state(s){
    if(/^ouvert/i.test(s))return 'open';
    if(/^(ferm[ée]|hors p[ée]riode)/i.test(s))return 'closed';
    if(/^(pr[ée]vision|en pr[ée]paration)/i.test(s))return 'planned';
    if(/retard/i.test(s))return 'delayed';
    if(/arr[eê]t|interrompu/i.test(s))return 'stopped';
    return 'unknown';
}
function timedState(status,slot,clock){
    if(status==='open'&&slot&&slot.slice(0,5)>clock)return 'planned';
    return status;
}
function report(now,publisher,scope){
    return {date:dayFormat.format(now),dateKind:'consulted',publisher,scope,credits:[],snow:[],routes:[],trails:null,lifts:null,km:null};
}
function finish(r) {
    for(const type of ['trails','lifts']){
        const rows=r.routes.filter(p=>p.type===type);
        if(rows.length&&rows.every(p=>p.status!=='unknown')){
            r[type]={open:rows.filter(p=>p.status==='open').length,total:rows.length,listed:true};
        }
    }
    const last=r.snow.filter(p=>p.lastSnowDate&&p.lastSnowDate<=r.date)
        .sort((a,b)=>b.lastSnowDate.localeCompare(a.lastSnowDate))[0];
    if(last)r.lastSnowDate=last.lastSnowDate;
    if(r.snow.length===1){
        const {quality,lastSnowCm,freshCm}=r.snow[0];
        Object.assign(r,{quality,lastSnowCm,freshCm});
    }
    return r.snow.length||r.routes.length?r:null;
}
// These small ski areas all publish a generic Chamonix snow point at
// 1035 m, with conflicting readings. Use the actual valley stations instead.
const localAreas=['la-vormaine','les-planards','les-chosalets'];
const groups={
    'chamonix-mont-blanc':['brevent','flegere','grands-montets','balme',...localAreas],
    'les-houches':['houches-saint-gervais'],
    'vallorcine':['balme'],
    'megeve':['megeve-rochebrune','megeve-mont-arbois']
};
const labels={OPEN:'open',CLOSED:'closed',OUT_OF_PERIOD:'closed',DELAYED:'delayed',FORECAST:'planned',STOPPED:'stopped'};
const qualities={FRESH:'Fraîche',PACKED_POWDER:'Poudreuse tassée',POWDER:'Poudreuse',WET:'Humide',HARD:'Dure',GROOMED:'Damée',SPRING:'De printemps'};
const cm=p=>p?.unit==='CENTIMETER'&&Number.isFinite(p.value)&&p.value>=0&&p.value<=1000?p.value:undefined;
// Read the JSON embedded in the public page, without executing any page script.
// A record may span several stream fragments and its React slot number can change.
function contentResults(item){
    if(!item||typeof item!=='object')return;
    if(Array.isArray(item.contentResults))return item.contentResults;
    for(const child of Object.values(item)){
        const found=contentResults(child);
        if(found)return found;
    }
}
function sectors(html){
    const chunks=[];
    for(const m of html.matchAll(/<script[^>]*>self\.__next_f\.push\((.*?)\)<\/script>/gs)){
        try{
            const [type,body]=JSON.parse(m[1]);
            if(type===1&&typeof body==='string')chunks.push(body);
        }catch{/* Non-data script. */}
    }
    for(const line of chunks.join('').split('\n')){
        if(!line.includes('"contentResults"'))continue;
        try{
            const found=contentResults(JSON.parse(line.slice(line.indexOf(':')+1)));
            if(found)return found;
        }catch{/* Non-JSON record. */}
    }
    return [];
}
export function naturalReport(id,html,now=Date.now()){
    if(!Object.hasOwn(groups,id))return null;
    const slugs=groups[id];
    const r=report(now,'Mont-Blanc Natural Resort'),names=[],seen=new Set();
    r.credits.push({name:r.publisher,url:cmb});
    const clock=timeFormat.format(now),seasons=[];
    delete r.dateKind;
    for(const zone of sectors(html)){
        if(!slugs.includes(zone.slug))continue;
        const live=zone.content?.find(x=>x.seasonType==='winter'||x.seasonType==='all')?.domaineRequest;
        // The published generation time is UTC without an offset. Do not use
        // a cached live page from yesterday or an old report as today's status.
        const raw=live?.generatedAt;
        const generated=raw&&Date.parse(/(?:Z|[+-]\d\d:\d\d)$/.test(raw)?raw:raw+'Z');
        if(!Number.isFinite(generated)||generated>now+5*60000||now-generated>90*60000||dayFormat.format(generated)!==r.date)continue;
        const publishedAt=new Date(generated).toISOString();
        if(!r.publishedAt||r.publishedAt>publishedAt)r.publishedAt=publishedAt;
        const sector=zone.name;
        names.push(sector);
        const point=localAreas.includes(zone.slug)?null:live.snowZones?.snowZone;
        const depth=cm(point?.snowTotalDepth);
        if(depth!=null&&point.altitude?.unit==='METER'&&Number.isFinite(point.altitude.value)&&
            !r.snow.some(p=>p.altitude===point.altitude.value&&p.name===point.name)){
            const name=point.name==='Balme Tour-Vallorcine'?'Balme Tour · Vallorcine':point.name;
            r.snow.push({name,altitude:point.altitude.value,cm:depth,quality:qualities[point.snowQuality],
                freshCm:cm(point.freshSnowFallDepth24H),lastSnowDate:point.lastSnowFallDate,lastSnowCm:cm(point.lastSnowFallDepth)});
        }
        for(const type of ['lifts','trails']){
            for(const p of live.sectors?.sector?.[type]||[]){
                if(!p.name||p.countInTotals===false||(type==='trails'?p.trailType!=='DOWNHILL_SKIING':p.type!=='SKI_LIFT'))continue;
                const key=type+':'+(p.id??sector+':'+p.name);
                if(seen.has(key))continue;
                seen.add(key);
                const timing=p.openingTimesReal?.[0]||p.openingTimesTh?.[0];
                const slot=timing&&hours(timing.beginTime+'-'+timing.endTime);
                const status=timedState(labels[p.openingStatus]||'unknown',slot,clock);
                r.routes.push({type,sector,name:p.name,status,hours:slot,
                    difficulty:type==='trails'?p.trailLevel?.toLowerCase():undefined});
            }
        }
        seasons.push(live.availability);
    }
    if(seasons.length===slugs.length){
        for(const [key,field] of [['seasonStart','openingDate'],['seasonEnd','closingDate']]){
            const date=seasons[0]?.[field];
            if(date&&seasons.every(s=>s?.[field]===date))r[key]=date;
        }
    }
    r.scope=names.join(', ');
    return finish(r);
}
// The operator embeds this public Lumiplay report on its opening page.
// It groups lifts and runs for Cordon separately, under one combined heading.
const portesUrl='https://public.lumiplay.link/bulletin/v1/bulletin/03b3bf91-f02a-4f8c-8f94-ea65a1f0e5c3?locale=fr_FR';
function portesReport(id,bulletin,now){
    if(bulletin?.timezone!=='Europe/Paris'||!Array.isArray(bulletin.sections))return null;
    const resort=type=>bulletin.sections.find(s=>s.type===type)?.resorts?.find(r=>r.name==='Portes du Mont-Blanc');
    const cordon=id==='cordon';
    const sector=cordon?'Secteur de Cordon':'Combloux · Jaillet · La Giettaz';
    const r=report(now,'Les Portes du Mont-Blanc',sector);
    r.credits.push({name:r.publisher,url:'https://www.lesportesdumontblanc.fr/hiver/infoneige-portes-du-mont-blanc/'});
    const clock=timeFormat.format(now);
    for(const group of resort('POI')?.sectors||[]){
        const title=group.name?.trim().replace(/\s+/g,' ');
        if(cordon?!/^secteur cordon$/i.test(title):!/^portes du mont-blanc (remontées mécaniques|pistes)$/i.test(title))continue;
        for(const list of group.pois||[]){
            const type=list.type==='SKI_LIFT'?'lifts':list.type==='TRAIL'?'trails':null;
            if(!type||!list.total||!Array.isArray(list.items))continue;
            const rows=list.items.filter(p=>p.name&&p.type===list.type&&(type!=='trails'||p.trailType==='DOWNHILL_SKIING'));
            // Never mix in ticket offices, links, tubing or ski touring.
            if(rows.length!==list.total||new Set(rows.map(p=>p.id)).size!==rows.length||
                rows.filter(p=>p.openingStatus==='OPEN').length!==list.open)continue;
            for(const p of rows){
                const time=p.openingTimes?.[0];
                const slot=time&&hours(time.beginTime+'-'+time.endTime);
                const status=timedState(labels[p.openingStatus]||'unknown',slot,clock);
                r.routes.push({type,sector,status,name:p.name,hours:slot,
                    difficulty:type==='trails'?p.trailLevel?.toLowerCase():undefined});
            }
        }
    }
    // Both gauges are on the Portes network, neither at Cordon.
    if(!cordon)for(const zone of resort('WEATHER')?.zones||[]){
        const field=key=>zone.day?.find(p=>p.type===key);
        const snow=field('SNOW_TOTAL_DEPTH');
        if(!zone.name||snow?.unit!=='cm'||!Number.isFinite(snow.value)||snow.value<0||snow.value>1000)continue;
        const date=field('LAST_SNOWFALL_DATE')?.value?.slice(0,10);
        if(date&&(date>r.date||now-Date.parse(date)>120*86400000))continue;
        const last=field('LAST_SNOWFALL_DEPTH');
        const point={name:zone.name,cm:snow.value,quality:qualities[field('SNOW_QUALITY')?.value],lastSnowDate:date};
        if(zone.name==='Sommet du Torraz')point.altitude=1930;
        if(date&&last?.unit==='cm'&&last.value>0&&last.value<=500)point.lastSnowCm=last.value;
        r.snow.push(point);
    }
    return finish(r);
}
const tabs={
    'passy-plaine-joux':['ski-alpin'],
    'combloux':['portes-du-mont-blanc-pistes'],
    'cordon':['secteur-cordon'],
    'megeve':['rochebrune','mont-darbois'],
    'saint-gervais-les-bains':['saint-gervais','saint-nicolas'],
    'fond-megeve-la-livraz':['megeve-nordique']
};
const knownAltitudes={'sommet-du-torraz':1930,'le-bettex':1400,'mont-arbois':1840,'megeve-station':1151};
function tourismOffice(id,doc,now){
    if(!doc)return null;
    const passy=id==='passy-plaine-joux';
    const r=report(now,passy?'Passy Mont-Blanc Tourisme':'Megève Tourisme'),names=[];
    const clock=timeFormat.format(now);
    r.credits.push({name:r.publisher,url:passy?otPassy:otMegeve});
    const ski=id.startsWith('fond-')?'ski-de-fond':'ski-alpin';
    const prefix='.wp-block-info-neige-station__pistes__';
    for(const name of tabs[id]){
        const tab=doc.querySelector(prefix+'tab[id^="'+name+'-"]');
        const block=tab?.closest('.wp-block-info-neige-station');
        const at=txt(block?.querySelector('.wp-block-info-neige-station__heading__date'));
        if(iso(at)!==r.date)continue;
        const recent=recentTime(at,clock);
        const sector=passy?'Passy Plaine-Joux':txt(doc.getElementById(tab.getAttribute('aria-labelledby')))||name;
        names.push(sector);
        if(recent)for(const e of many(tab,prefix+'types--'+ski+' '+prefix+'item')){
            const label=txt(e.querySelector('.name'));
            if(!label||ski==='ski-de-fond'&&!/^LIVRAZ\b/i.test(label))continue;
            const current=txt(e.querySelector('.status'));
            const slot=hours(current);
            r.routes.push({sector,name:label,type:'trails',status:timedState(state(current),slot,clock),hours:slot,
                difficulty:colors[e.className.match(/--color-([vbrn])\b/)?.[1]]});
        }
        // Only Passy uses this list for lifts. The other sites list ticket
        // offices, playgrounds and ski connections under the same heading.
        if(passy&&recent)for(const e of many(block,'.wp-block-info-neige-station__remontees__item')){
            const label=txt(e.querySelector('.name'));
            if(!label)continue;
            const current=txt(e.querySelector('.status'));
            const slot=hours(current);
            r.routes.push({sector,name:label,type:'lifts',status:timedState(state(current),slot,clock),hours:slot});
        }
        // Cordon and La Livraz have no specific snow zone here.
        if(id==='cordon'||ski==='ski-de-fond'||r.snow.length)continue;
        for(const table of many(block,'figure[aria-labelledby^="weather-tab-"]')){
            const field=key=>txt(table.querySelector('.infoneige-table--'+key)?.parentElement?.querySelector('td'));
            const depth=/^(\d{1,3})\s*cm$/.exec(field('snow'));
            const label=txt(doc.getElementById(table.getAttribute('aria-labelledby')));
            if(!label||!depth)continue;
            const quality=field('snowquality');
            r.snow.push({name:label,altitude:knownAltitudes[table.id.replace(/-\d+$/,'')],cm:Number(depth[1]),
                lastSnowDate:iso(field('snowfall')),quality:quality&&quality!=='NC'?quality:undefined});
        }
    }
    r.scope=names.join(', ');delete r.dateKind;
    return finish(r);
}
function saintGervais(doc,now){
    if(!doc)return null;
    const r=report(now,'Saint-Gervais Mont-Blanc','Saint-Gervais et Saint-Nicolas-de-Véroce');
    r.credits.push({name:r.publisher,url:otGervais});
    const at=txt(doc.querySelector('.snowflake-last-modified'));
    const clock=timeFormat.format(now);
    if(!at.includes(frenchDay.format(now)))return null;
    delete r.dateKind;
    if(recentTime(at,clock))for(const box of many(doc,'.snowflake-sector-single')){
        const sector=txt(box.querySelector('.sector-name'));
        for(const list of many(box,'.sector-content')){
            const title=txt(list.previousElementSibling?.querySelector('.title'));
            const type=title==='Pistes'?'trails':title==='Remontées mécaniques'?'lifts':null;
            if(!type)continue;
            for(const item of many(list,'.item')){
                const name=txt(item.querySelector('.title'));
                if(!name||type==='trails'&&!item.hasAttribute('data-color'))continue;
                const slot=hours(txt(item.querySelector('.horaires')));
                const status=timedState(state(txt(item.querySelector('.status'))),slot,clock);
                r.routes.push({name,type,sector,hours:slot,status,difficulty:item.getAttribute('data-color')||undefined});
            }
        }
    }
    for(const [which,name] of [['min','Le Bettex'],['max','Mont Arbois']]){
        const point=doc.querySelector('[data-snowflake-live="snowdepth-summary-'+which+'-snow"]');
        const altitude=parseInt(point?.getAttribute('w-tooltip-'+(which==='max'?'up':'down')),10);
        if(Number.isFinite(altitude)&&/^\d{1,3}\s*cm$/.test(txt(point)))r.snow.push({name,altitude,cm:parseInt(txt(point),10)});
    }
    return finish(r);
}
// The gauges publish a local civil time, not the bulletin's fetch time.
// Round-trip each possible Paris offset. A missing or ambiguous clock
// during the spring/autumn transition cannot date a rolling 24-hour sum.
function gaugeEnd(stamp,day,now){
    if(stamp.slice(0,11)!==day+' '||!validClock.test(stamp.slice(11)))return null;
    const clock=stamp.slice(11);
    const ends=['+01:00','+02:00'].map(offset=>Date.parse(day+'T'+clock+offset))
        .filter(t=>Number.isFinite(t)&&dayFormat.format(t)===day&&timeFormat.format(t)===clock);
    return ends.length===1&&ends[0]<=now?ends[0]:null;
}
function lesContamines(live,meteo,now){
    const r=report(now,'Les Contamines · SECMH','Les Contamines – Hauteluce');
    const clock=timeFormat.format(now);
    if(live)r.credits.push({name:'Les Contamines · Ouvertures',url:contamines+'ouverture.html'});
    if(meteo)r.credits.push({name:'Les Contamines · Enneigement',url:contamines+'meteo.html'});
    for(const item of many(live,'.secteur li.ouverture')){
        const pict=item.querySelector('img.iconList');
        if(!pict)continue;
        const type=pict.classList.contains('iconPiste')?'trails':pict.classList.contains('iconRM')?'lifts':null;
        const name=[...item.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').replace(/\s+/g,' ').trim().replace(/^(Verte|Bleue|Rouge|Noire) /,'');
        if(!name||!type)continue;
        const slot=hours(txt(item.querySelector('.horairesRM')));
        const status=timedState(state(pict.getAttribute('title')||''),slot,clock);
        r.routes.push({name,type,sector:txt(item.closest('.secteur').querySelector('h1')),status,hours:slot,
            difficulty:colors[pict.nextElementSibling?.getAttribute('alt')?.toLowerCase()]});
    }
    for(const row of many(meteo,'.tblNeige tr')){
        const [place,reading]=many(row,'td').map(txt);
        const loc=place?.match(/^(.+?)\s+(\d{3,4})\s*m$/i);
        const depth=reading?.match(/❄\s*(\d{1,3})\s*cm/i);
        if(loc&&depth)r.snow.push({name:loc[1],altitude:+loc[2],cm:+depth[1]});
    }
    // The automatic summary links to individual gauges. In December 2026
    // Signal's heading said 1780 m, but the linked summary and historical
    // observations both specify 1870 m. Check against the day's named row.
    const summaries=new Map();
    for(const box of many(meteo,'[id="mesureAuto"]')){
        const id=box.getAttribute?.('onclick')?.match(/#(snow\w+)/)?.[1];
        const summary=txt(box.querySelector('b')).match(/Mesure auto\.\s*(.+?)\s+(\d{3,4})\s*m$/i);
        if(id&&summary&&id.slice(4).toUpperCase()===summary[1].toUpperCase())summaries.set(id,+summary[2]);
    }
    const latest=new Map();
    for(const gauge of many(meteo,'.baliseMeteo[id^="snow"]')){
        const label=gauge.id.slice(4).toUpperCase();
        const heading=Number(txt(gauge.querySelector('h1')).match(/(\d{3,4})\s*m$/i)?.[1]);
        const summary=summaries.get(gauge.id);
        const entries=r.snow.filter(p=>p.name.toUpperCase()===label);
        const altitude=summary&&entries.some(p=>Math.abs(p.altitude-summary)<=25)?summary:heading;
        const freshEnd=gaugeEnd(txt(gauge.querySelector('h2')),r.date,now);
        if(freshEnd===null||!altitude)continue;
        const measurements=txt(gauge);
        const total=/Neige totale (\d{1,3})\s*cm/i.exec(measurements);
        const fresh=/Neige fra[iî]che \(dernières 24h00\) \+?(\d{1,3}(?:[.,]\d)?)\s*cm/i.exec(measurements);
        if(!total||!fresh)continue;
        const point=entries.find(p=>Math.abs(p.altitude-altitude)<=25);
        if(entries.length&&!point)continue;
        const reading={altitude,cm:Number(total[1]),freshCm:Number(fresh[1].replace(',','.')),freshEnd};
        const previous=latest.get(label);
        if(!previous||previous.freshEnd<freshEnd)latest.set(label,{freshEnd,point,reading});
        else if(previous.freshEnd===freshEnd&&previous.reading&&
            (previous.reading.cm!==reading.cm||previous.reading.freshCm!==reading.freshCm||
             previous.reading.altitude!==altitude))previous.reading=null;
    }
    for(const [label,{point,reading}] of latest){
        if(!reading)continue;
        if(point)Object.assign(point,reading);
        else r.snow.push({name:label,...reading});
    }
    return finish(r);
}
export async function montblanc(id,documentFor,signal,now=Date.now()){
    const doc=url=>documentFor(url,signal).catch(()=>null);
    if(id==='les-contamines-montjoie'){
        const [live,meteo]=await Promise.all([doc(contamines+'ouverture.html'),doc(contamines+'meteo.html')]);
        return lesContamines(live,meteo,now);
    }
    if(!Object.hasOwn(groups,id)&&!Object.hasOwn(tabs,id))return null;
    const [main,office,valley]=await Promise.all([
        groups[id]?documentFor.text(cmb,signal).then(html=>naturalReport(id,html,now)).catch(()=>null):
            (id==='combloux'||id==='cordon')&&documentFor.json?
                documentFor.json(portesUrl,signal).then(data=>portesReport(id,data,now)).catch(()=>null):
            id==='saint-gervais-les-bains'?doc(otGervais).then(d=>saintGervais(d,now)):null,
        tabs[id]?doc(id==='passy-plaine-joux'?otPassy:otMegeve).then(d=>tourismOffice(id,d,now)):null,
        id==='chamonix-mont-blanc'?doc(otChamonix):null
    ]);
    if(!main&&!office&&!valley)return null;
    const result=main||office||report(now,'Chamonix Mont-Blanc','Vallée de Chamonix');
    if(main?.trails&&(id==='cordon'||id==='combloux'&&main.snow.length))return main;
    if(main&&office){
        if(!main.trails&&office.trails){
            main.trails=office.trails;
            main.routes=main.routes.filter(r=>r.type!=='trails').concat(office.routes);
        }
        for(const point of office.snow){
            const same=main.snow.find(p=>p.name===point.name||p.altitude&&p.altitude===point.altitude);
            if(!same)main.snow.push(point);
            else if(point.cm===same.cm)same.quality??=point.quality;
        }
        main.publisher+=' · '+office.publisher;
        main.credits.push(...office.credits);
    }
    for(const station of many(valley,'.row-stations .station')){
        const m=txt(station.querySelector('h5')).match(/^(Chamonix|Le Tour) - (\d{3,4})m$/);
        const depth=txt(station.querySelector('.neige strong')).match(/^(\d{1,3})cm$/);
        if(m&&depth&&/aujourd/i.test(txt(station.querySelector('.maj'))))result.snow.push({name:m[1],altitude:+m[2],cm:+depth[1]});
    }
    if(valley&&result.snow.some(p=>p.name==='Chamonix'||p.name==='Le Tour')){
        if(main)result.publisher+=' · Météo-France';
        result.credits.push({name:'Chamonix Mont-Blanc · Météo-France',url:otChamonix});
    }
    return finish(result);
}
