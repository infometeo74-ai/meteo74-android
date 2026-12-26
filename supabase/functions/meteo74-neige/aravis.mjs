// Public operator feeds linked from the official ski area pages.
// https://www.grand-massif.com/infos-ouverture-pistes/ and /meteo-station/
// https://www.laclusaz.com/ski/plan-des-pistes/
const gmEndpoint='https://www.grand-massif.com/cms/wp-admin/admin-ajax.php?action=altimax-infos-live-';
const gmSites={
    flaine:['flaine','Flaine',[['forum','Forum',1600],['grandes-platieres','Grandes Platières',2500]]],
    'les-carroz-daraches':['les-carroz','Les Carroz',[['village','Les Carroz · Village',1200],['la-kedeuze','Les Carroz · La Kédeuze',1800],['tete-des-saix','Tête des Saix',2120]]],
    morillon:['morillon','Morillon',[['morillon-les-esserts','Les Esserts',1077],['sairon','Sairon',1714]]],
    samoens:['samoens','Samoëns',[['plateau-des-saix','Plateau des Saix',1600],['tete-des-saix','Tête des Saix',2120]]],
    'sixt-fer-a-cheval':['sixt','Sixt-Fer-à-Cheval',[['salvagny','Salvagny',760]]]
};
const bornandUrl='https://www.legrandbornand.com/ouvertures-des-pistes-et-remontees-mecaniques/';
const clusazUrl='https://www.laclusaz.com/app/uploads/lumiplan/widgets-fr.json';
const clusazSites={
    'la-clusaz':['La Clusaz','Ski alpin'],
    manigod:['Manigod','Ski alpin'],
    'fond-les-confins':['La Clusaz','Ski de fond','Les Confins Nordique'],
    'fond-plateau-de-beauregard':['La Clusaz','Ski de fond','Beauregard Nordique']
};
const text=n=>(n?.textContent||'').replace(/\s+/gu,' ').trim();
const get=(n,s)=>text(n?.querySelector(s));
const all=(n,s)=>Array.from(n.querySelectorAll(s));
const plain=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const paris=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const day=now=>paris.format(now).slice(0,10);
const two=v=>String(v).padStart(2,'0');
function recent(date,now){
    const t=Date.parse(date+'T00:00:00Z');
    return Number.isFinite(t)&&date<=day(now)&&Date.parse(day(now))-t<=86400000&&new Date(t).toISOString().slice(0,10)===date;
}
function timestamp(date,clock,now){
    if(!clock)return;
    const local=date+' '+clock.slice(0,5);
    const candidates=['+01:00','+02:00'].map(offset=>Date.parse(date+'T'+clock+(clock.length===5?':00':'')+offset))
        .filter(t=>Number.isFinite(t)&&paris.format(t)===local&&t<=Number(now)+120000);
    if(candidates.length===1)return new Date(candidates[0]).toISOString();
}
function frenchDate(s,now){
    const m=/\b(\d{1,2})\s+([a-z]+)\.?(?:\s+(20\d\d))?\b/.exec(plain(s));
    if(!m)return;
    const month=['jan','fev','mar','avr','mai','juin','juil','aou','sep','oct','nov','dec'].findIndex(v=>m[2].startsWith(v))+1;
    const today=day(now),ymd=y=>y+'-'+two(month)+'-'+two(m[1]);
    let date=ymd(m[3]||today.slice(0,4));
    if(!m[3]&&date>today)date=ymd(Number(today.slice(0,4))-1);
    const t=Date.parse(date+'T00:00:00Z');
    if(Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===date&&date<=today)return date;
}
function status(s){
    const label=plain(s);
    if(/^ouverte?$/.test(label))return 'open';
    if(/^(fermee?|hors saison|hors periode)$/.test(label))return 'closed';
    if(/prevision|preparation|programmee?|ouverture prevue|demain/.test(label))return 'planned';
    if(/retard|differe/.test(label))return 'delayed';
    if(/arret|interrompu|suspendu/.test(label))return 'stopped';
    return 'unknown';
}
function route(type,name,sector,state,time,color){
    const row={type,name,sector,status:status(state)};
    const hours=time.match(/(?:[01]\d|2[0-3]):[0-5]\d/g);
    if(hours?.length===2)row.hours=hours.join(' – ');
    const level=color?.match(/\b(green|blue|red|black)\b/)?.[1];
    if(type==='trails'&&level)row.difficulty=level;
    return row;
}
function counts(routes,type){
    const rows=routes.filter(r=>r.type===type);
    if(!rows.length||rows.some(r=>r.status==='unknown'))return null;
    const open=rows.filter(r=>r.status==='open').length,planned=rows.filter(r=>r.status==='planned').length;
    return {open,total:rows.length,...(planned?{planned}:{}),listed:true};
}
function pair(label){
    const m=/^(\d+(?:[,.]\d+)?)\s*[|/]\s*(\d+(?:[,.]\d+)?)\s*(?:km)?$/i.exec(label);
    if(!m)return null;
    const [open,total]=m.slice(1).map(v=>Number(v.replace(',','.')));
    return total>=open&&total<2000?{open,total}:null;
}
function depth(s){
    const m=/^(\d{1,3})\s*cm$/i.exec(s);
    return m?Number(m[1]):null;
}
function gmOpenings(doc){
    if(!/aujourd.hui/i.test(get(doc,'.TracksInfos-today')))return null;
    const routes=[];
    for(const group of all(doc,'.TracksInfos-sector')){
        const sector=get(group,'.TracksInfos-sector--name');
        for(const type of ['trails','lifts']){
            for(const item of all(group,'.TracksInfos-list.'+type+' .TracksInfos-item')){
                const title=item.querySelector('.TracksInfos-item--name');
                if(text(title))routes.push(route(type,text(title),sector,get(item,'.TracksInfos-item--status'),
                    get(item,'.TracksInfos-item--time'),title.className));
            }
        }
    }
    const result={routes};
    for(const type of ['trails','lifts']){
        const rows=all(doc,'.TracksInfos-total.'+type+' .TracksInfos-total--row').map(n=>pair(text(n)));
        const listed=counts(routes,type);
        const summary=rows.length&&rows.every(Boolean)?rows.reduce((a,b)=>({open:a.open+b.open,total:a.total+b.total})):null;
        // Les Carroz lists a rope tow that is absent from the category totals.
        // Prefer a complete named inventory if the totals omit an item or
        // include planned openings among the confirmed ones.
        if(!summary?.total||listed&&(listed.total>summary.total||
            listed.total===summary.total&&listed.open!==summary.open)){
            result[type]=listed;
        }else{
            result[type]=summary;
            if(listed?.planned&&summary.open+listed.planned<=summary.total)summary.planned=listed.planned;
        }
    }
    return result;
}
function gmSnow(doc,[,name,altitude],now){
    if(frenchDate(get(doc,'.WeatherNow-date'),now)!==day(now))return null;
    const value=kind=>get(doc,'.WeatherNow-snow.'+kind+' .WeatherNow-snow--data');
    const cm=depth(value('height')),quality=value('quality'),last=frenchDate(value('date'),now);
    // Seasonal templates sometimes carry the previous winter's snow into December.
    if(cm===null||last&&Date.parse(day(now))-Date.parse(last)>120*86400000)return null;
    if(cm===0&&!last&&(!quality||/non d[eé]fini/i.test(quality)))return null;
    const point={name,altitude,cm};
    if(quality&&!/non d[eé]fini|^[-–]$/i.test(quality))point.quality=quality;
    if(last){
        point.lastSnowDate=last;
        const amount=depth(value('last'));
        if(amount>0)point.lastSnowCm=amount;
    }
    return point;
}
async function grandMassif(site,documentFor,signal,now){
    const [station,scope,locations]=site;
    const url=action=>gmEndpoint+action+'&lang=fr&wp_lang=fr&station='+station;
    const [tracks,...points]=await Promise.allSettled([
        documentFor(url('tracks-infos')+'&display=slider',signal).then(gmOpenings),
        ...locations.map(loc=>documentFor(url('weather')+'&ref='+loc[0],signal).then(d=>gmSnow(d,loc,now)))
    ]);
    const snow=points.filter(p=>p.status==='fulfilled'&&p.value).map(p=>p.value);
    const opening=tracks.status==='fulfilled'?tracks.value:null;
    if(!snow.length&&!opening?.trails&&!opening?.lifts&&!opening?.routes.length)return null;
    const report={publisher:'Grand Massif',sourceUrl:'https://www.grand-massif.com/infos-ouverture-pistes/',scope,date:day(now),dateKind:'consulted',snow,routes:[],...opening};
    const latest=snow.map(p=>p.lastSnowDate).filter(Boolean).sort().at(-1);
    if(latest)report.lastSnowDate=latest;
    return report;
}
function bornand(doc,nordic,now){
    const sport=nordic?'Ski nordique':'Ski alpin';
    const tab=all(doc,'a[href^="#"]').find(a=>text(a)===sport&&a.getAttribute('href').length>1);
    const panel=tab&&doc.getElementById(tab.getAttribute('href').slice(1));
    const block=panel?.querySelector('.woody-component-snowflake');
    if(!block)return null;
    const updated=get(block,'.snowflake-last-modified'),date=frenchDate(updated,now);
    if(!date||!recent(date,now))return null;
    const clock=updated.match(/\b(\d{2}:\d{2})\b/)?.[1];
    const publishedAt=timestamp(date,clock,now);
    if(clock&&!publishedAt)return null;
    const report={date,publishedAt,publisher:'Le Grand-Bornand',sourceUrl:bornandUrl,scope:sport,snow:[],routes:[]};
    for(const sector of all(block,'.snowflake-sector-single')){
        const name=get(sector,'.sector-name');
        for(const group of all(sector,'.info-content')){
            const label=plain(get(group,'.sector-sub-header .title'));
            const type=label==='pistes'?'trails':label==='remontees mecaniques'?'lifts':null;
            if(!type)continue;
            for(const item of all(group,'.sector-content .item')){
                const title=get(item,'.title');
                if(title)report.routes.push(route(type,title,name,get(item,'.status'),get(item,'.horaires'),item.getAttribute('data-color')));
            }
        }
    }
    // The global counter includes pistes still marked "En préparation".
    // The individual statuses distinguish them, even on a split upper/lower run.
    report.trails=counts(report.routes,'trails');
    report.lifts=counts(report.routes,'lifts');
    const km=pair(get(block,'.slopes-global .length'));
    if(nordic&&km&&report.trails&&!report.trails.planned&&report.trails.total>0)report.km=km;
    for(const value of all(block,'.snowdepth-levels .value')){
        const altitude=Number((value.getAttribute('w-tooltip-up')||value.getAttribute('w-tooltip-down')||'').match(/^(\d{3,4})m$/)?.[1]);
        const cm=depth(text(value));
        if(!Number.isFinite(altitude)||cm===null)continue;
        const name=({2100:'Mont-Lachat',1300:'Chinaillon',1150:'Vallée du Bouchet'})[altitude]||'Le Grand-Bornand';
        report.snow.push({name,altitude,cm});
    }
    const quality=get(block,'.snow-quality-value .val');
    if(quality&&!/non d[eé]fini|^[-–]$/i.test(quality))report.quality=quality;
    const last=frenchDate(get(block,'.snow-quality-data-zone-content > small'),now);
    if(last&&last<=date&&Date.parse(date)-Date.parse(last)<=120*86400000){
        report.lastSnowDate=last;
        const altitude=Number(get(block,'.snow-quality-data-zone-content .altitude').match(/^(\d{3,4})m$/)?.[1]);
        const point=report.snow.find(p=>p.altitude===altitude);
        const amount=depth(get(block,'.snow-quality-data-zone-content .val-container'));
        if(point&&amount>0)Object.assign(point,{lastSnowCm:amount,lastSnowDate:last});
    }
    return report.routes.length||report.snow.length?report:null;
}

const clusazNames={2500:'Col Balme',1800:'La Clusaz',1040:'La Clusaz',1650:'Tête de Cabeau',1500:'Col de Merdassier'};
function clusaz(data,site,parseHTML,now){
    const [town,sport,only]=site;
    const m=/^(20\d\d-\d\d-\d\d) (\d\d:\d\d(?::\d\d)?)$/.exec(data?.generated_at);
    if(!m||!recent(m[1],now))return null;
    const publishedAt=timestamp(m[1],m[2],now);
    if(!publishedAt)return null;
    const report={date:m[1],publishedAt,publisher:'La Clusaz – Manigod',sourceUrl:'https://www.laclusaz.com/ski/plan-des-pistes/',scope:only||town,snow:[],routes:[]};
    for(const type of only?['trails']:['trails','lifts','snow']){
        const markup=data.widgets?.['full_'+type];
        if(typeof markup!=='string')continue;
        const {document}=parseHTML(markup);
        const root=document.querySelector('.lumiplan-data');
        if(!root)continue;
        let area='',discipline='';
        for(const element of root.children){
            if(element.tagName==='H4'){area=text(element);discipline='Ski alpin';continue;}
            if(element.tagName==='H5'){discipline=text(element);continue;}
            if(area!==town||sport!==discipline||!element.classList.contains('data__sector'))continue;
            const sector=get(element,'.data__sector--title');
            if(only&&only!==sector)continue;
            if(type==='snow'){
                const altitude=Number(sector.match(/^(\d{3,4})\s*m$/)?.[1]);
                const cm=depth(get(element,'.snow-data__snow .snow-data__value'));
                if(Number.isFinite(altitude)&&cm!==null){
                    const point={name:clusazNames[altitude]||town,altitude,cm};
                    // Dernière chute is not a rolling 24-hour total.
                    const last=depth(get(element,'.snow-data__last .snow-data__value'));
                    if(last>0)point.lastSnowCm=last;
                    report.snow.push(point);
                }
                continue;
            }
            for(const item of all(element,'.data__item')){
                const name=get(item,'.data__name');
                if(name)report.routes.push(route(type,name,sector,get(item,'.data__status'),get(item,'.lift-data__opening'),
                    item.querySelector('.trail-data__level')?.className));
            }
        }
    }
    report.trails=counts(report.routes,'trails');
    report.lifts=counts(report.routes,'lifts');
    return report.snow.length||report.routes.length?report:null;
}

// The public map linked by Espace des Lys has separate geometry and live state
// feeds. Join by id, never by position, "operating" or planned hours.
const mapUrl='https://public.lumiplay.link/interactive-map/v1/map/';
const mapStates=new Map([
    ['OPEN','open'],['CLOSED','closed'],['OUT_OF_PERIOD','closed'],
    ['FORECAST','planned'],['DELAYED','delayed'],['STOPPED','stopped']
]);
async function praz(nordic,documentFor,signal,now){
    const name='praz-de-lys-sommand';
    const map=await documentFor.json(mapUrl+'name/'+name,signal);
    if(map?.name!==name||map.season!=='WINTER'||!/^[a-f0-9-]{36}$/i.test(map.id))return null;
    const [catalog,live]=await Promise.all(['static','dynamic'].map(kind=>
        documentFor.json(mapUrl+map.id+'/'+kind+'PoiData?lang=fr',signal)));
    if(!Array.isArray(catalog?.items)||!live?.items?.length)return null;
    const sectors=new Map();
    for(const resort of catalog.resorts||[])for(const sector of resort.sectors||[]){
        for(const id of sector.itemIds||[])sectors.set(String(id),sector.name);
    }
    const states=new Map(live.items.map(item=>[String(item.id),mapStates.get(item.openingStatus)]));
    const trailType=nordic?'CROSS_COUNTRY_SKIING':'DOWNHILL_SKIING';
    const routes=[];
    for(const {data} of catalog.items){
        if(!data?.name||data.id==null)continue;
        const type=data.type==='TRAIL'&&data.trailType===trailType?'trails':!nordic&&data.type==='LIFT'?'lifts':null;
        if(!type)continue;
        const id=String(data.id);
        const times=data.openingTimesTheoretic?.map(t=>[t.beginTime,t.endTime].join(' ')).join(' ')||'';
        const row=route(type,data.name,sectors.get(id)||'','',times,data.trailLevel?.toLowerCase());
        row.status=states.get(id)||'unknown';
        routes.push(row);
    }
    if(!routes.some(r=>r.status!=='unknown'))return null;
    return {publisher:'Praz de Lys – Sommand',scope:nordic?'Ski de fond':'Ski alpin',
        sourceUrl:'https://espacedeslys.com/fr/plan-des-pistes',date:day(now),dateKind:'consulted',
        snow:[],routes,trails:counts(routes,'trails'),lifts:counts(routes,'lifts')};
}

export async function aravis(id,documentFor,signal,parseHTML,now=Date.now()){
    if(id==='praz-de-lyssommand'||id==='fond-praz-de-lyssommand')return praz(id.startsWith('fond-'),documentFor,signal,now);
    if(Object.hasOwn(gmSites,id))return grandMassif(gmSites[id],documentFor,signal,now);
    if(Object.hasOwn(clusazSites,id))return clusaz(await documentFor.json(clusazUrl,signal),clusazSites[id],parseHTML,now);
    if(id==='le-grand-bornand'||id==='fond-le-grand-bornand'){
        const nordic=id.startsWith('fond-');
        const [main,weather]=await Promise.all([
            documentFor(bornandUrl,signal),
            nordic?null:documentFor('https://www.legrandbornand.com/meteo-neige/',signal).catch(()=>null)
        ]);
        const report=bornand(main,nordic,now);
        // The opening report omits the village. Never import fresh snowfall
        // or assign yesterday's depth to a more recent opening bulletin.
        if(report&&weather&&!report.snow.some(s=>s.altitude===1000)){
            const dates=all(weather,'[data-snowflake-live="last-modified"]').map(el=>frenchDate(text(el),now));
            const village=all(weather,'.snowdepth-levels .value').find(el=>
                (el.getAttribute('w-tooltip-down')||el.getAttribute('w-tooltip-up'))==='1000m');
            const cm=depth(text(village));
            if(cm!==null&&dates.length&&dates.every(d=>d===report.date))
                report.snow.push({name:'Village',altitude:1000,cm});
        }
        return report;
    }
    return null;
}
