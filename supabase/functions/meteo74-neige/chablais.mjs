// Public ski area bulletins. Only distinct ski runs and lifts count towards the totals.
// A number on these sites may include runs "en préparation", rink or sledding activities.
const pds='https://www.portesdusoleil.com/en-hiver/pistes-et-remontees-mecaniques/';
const leman='https://www.leman-mountains-explore.com/infos-live/infos-live-';
const gets='https://www.lesgets.com/';
const feeds=new Map([
    ['abondance',[pds+'abondance/','Abondance']],
    ['la-chapelle-dabondance',[pds+'la-chapelle-dabondance/','Braitaz et Crêt-Béni',/^(braitaz|cret[- ]beni)$/]],
    ['chatel',[pds+'chatel/','Châtel']],
    ['morzine',[pds+'morzine/','Morzine']],
    ['les-gets',[gets+'live/','Les Gets']],
    ['saint-jean-daulps',[pds+'saint-jean-daulps/','Roc d’Enfer · Saint-Jean-d’Aulps',/saint jean/]],
    ['bellevaux-la-chevrerie',[pds+'saint-jean-daulps/','Roc d’Enfer · La Chèvrerie',/chevrerie/]],
    ['bernex',[leman+'bernex/','Bernex']],
    ['thollon-les-memises',[leman+'thollon-les-memises/','Thollon-les-Mémises']]
]);
const mapPage='https://winter.intermaps.com/portes_du_soleil';
const mapUrl=mapPage+'/data?lang=fr';
// Intermaps is the public map embedded in the official Avoriaz opening bulletin.
// Use verified asset IDs instead of title matching (a trail name may occur in multiple resorts).
const avoriaz={
    lifts:new Set([58662,58663,58664,58665,58666,58686,58687,58688,58689,58690,58691,58703,
        58712,58713,58714,58715,58716,58726,58727,58728,58729,58730,58731,58732,58733,58734,
        58770,58771,58772,58773,58774,58775]),
    slopes:new Set([58669,58670,58671,58672,58673,58674,58675,58677,58678,58679,58680,58681,
        58685,58693,58694,58695,58696,58697,58698,58699,58700,58701,58710,58719,58720,58721,
        58742,58743,58744,58745,58746,58747,58748,58749,58750,58751,58752,58753,58754,58755,
        58756,58757,58769,58777,58778,58779,58780,58781])
};
const mapFeeds=new Map([
    ['avoriaz',[avoriaz,'Domaine d’Avoriaz']],
    ['montriond-ardent',[avoriaz,'Domaine d’Avoriaz · accès Ardent']],
    ['fond-morzineavoriaz',[{routes:new Set([58759,58760,58761,58762,58763,58764,58765])},'Secteur nordique d’Avoriaz']],
    ['fond-les-gets',[{routes:new Set([59064,59127])},'Les Gets · Chavannes et Mont-Chéry']]
]);
// Some station pages stay in cache during opening time. Match verified map sectors,
// type, name and difficulty. A map entry must never add a route to another resort.
const sectors={
 'morzine':[[59032,59033],[59035,59039],[59075,59085],[59100,59100],[59327,59423],[59642,59646]],
 'chatel':[[58784,58820],[58876,58993]],
 'les-gets':[[59019,59031],[59034,59034],[59041,59074],[59086,59093],[59109,59174],[59440,59446]],
 'la-chapelle-dabondance':[[59533,59566]],
 'saint-jean-daulps':[[59469,59495],[67386,67392],[67397,67399],[67411,67430]],
 'bellevaux-la-chevrerie':[[59496,59513],[67353,67353],[67393,67396],[67400,67404],[67431,67439],[74543,74543]],
 'abondance':[[66267,66305],[67241,67241]]
};

const colors=new Map([['very-easy','green'],['easy','blue'],['medium','red'],['difficult','black']]);
const qualityNames=new Map([['fresh','Fraîche'],['hard','Dure'],['packed','Tassée'],['wet','Humide'],
    ['powder','Poudreuse'],['spring','De printemps'],['icy','Gelée'],['soft','Souple']]);
const clean=node=>(node?.textContent||'').replace(/\s+/g,' ').trim();
// The HTML lowercases only unaccented letters (e.g. “PrÉ la joux”).
const label=node=>clean(node).replace(/[À-ÖØ-Þ]/g,(letter,index)=>index?letter.toLowerCase():letter);
const fold=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const paris=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',
    day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const months='janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre'.split(' ');
const pad=n=>String(n).padStart(2,'0');
function publication(stamp,now,maxAge=90*60000){
    // Both feeds use local time. Discard invalid, ambiguous and stale timestamps.
    if(typeof stamp!=='string'||!/^20\d\d-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(stamp)||(maxAge<86400000&&stamp.slice(0,10)!==paris.format(now).slice(0,10)))return;
    const valid=['+01:00','+02:00'].map(offset=>Date.parse(stamp+offset))
        .filter(time=>Number.isFinite(time)&&paris.format(time).replace(' ','T')===stamp.slice(0,16));
    if(valid.length===1&&valid[0]<=now+120000&&now-valid[0]<maxAge)return new Date(valid[0]).toISOString();
}
function status(s){
    if(/^(ouvert[e]?|open)$/.test(s))return 'open';
    if(/^(ferme[e]?|closed|closed_outoforder|out_of_period)$/.test(s))return 'closed';
    if(/^(en preparation|prevue?|in_preparation|scheduled)$/.test(s))return 'planned';
    if(/retard|delayed/.test(s))return 'delayed';
    if(/arrete|interrompu|stopped/.test(s))return 'stopped';
    return 'unknown';
}
function bulletin(scope,publisher,sourceUrl,routes,snow,publishedAt,now){
    if(!routes.length&&!snow.length)return null;
    const count=type=>{
        const items=routes.filter(r=>r.type===type);
        if(!items.length||items.some(r=>r.status==='unknown'))return null;
        return {open:items.filter(r=>r.status==='open').length,total:items.length,listed:true};
    };
    return {date:paris.format(now).slice(0,10),...(publishedAt?{publishedAt}:{dateKind:'consulted'}),
        scope,publisher,sourceUrl,snow,routes,trails:count('trails'),lifts:count('lifts'),km:null};
}
export function fromIntermaps(id,data,now=Date.now()){
    const feed=mapFeeds.get(id);
    const publishedAt=publication(data?.lastUpdate,now);
    if(!feed||!publishedAt)return null;
    const [groups,scope]=feed,routes=[],seen=new Set();
    for(const [key,allowed] of Object.entries(groups)){
        if(!Array.isArray(data[key]))continue;
        for(const row of data[key]){
            const item=row?.popup,oid=Number(item?.oid);
            if(!allowed.has(oid)||seen.has(oid)||typeof item.title!=='string'||!item.title.trim())continue;
            if(key==='routes'&&!/ski de fond/i.test(item.subtitle))continue;
            const difficulty=colors.get(item.difficulty);
            seen.add(oid);
            routes.push({name:item.title.trim(),type:key==='lifts'?'lifts':'trails',status:status(item.status||row.status||''),
                ...(difficulty?{difficulty}:{})});
        }
    }
    return bulletin(scope,'Portes du Soleil · Intermaps',mapPage,routes,[],publishedAt,now);
}
function getSnow(doc){
    const heights=new Map();
    for(const el of doc.querySelectorAll('.snowflake-zone')){
        const pair=/^(.*?)\s*-\s*(\d{3,4})\s*m$/i.exec(clean(el));
        if(pair)heights.set(fold(pair[1]),Number(pair[2]));
    }
    const snow=[];
    for(const board of doc.querySelectorAll('[data-snowflake-live-weather]')){
        const name=board.getAttribute('data-snowflake-live-weather')?.trim();
        if(!name)continue;
        const altitude=heights.get(fold(name));
        const metric=k=>clean(board.querySelector('[data-snowflake-live="zone-snow-'+k+'"]'));
        const value=/^(\d{1,3})\s*cm$/i.exec(metric('accumulation'));
        if(!value||!altitude||snow.some(p=>p.altitude===altitude))continue;
        const quality=qualityNames.get(fold(metric('quality')));
        snow.push({name,altitude,cm:Number(value[1]),...(quality?{quality}:{})});
    }
    return snow;
}
export function fromStationPage(id,doc,snowDoc=null,now=Date.now()){
    const feed=feeds.get(id);
    if(!feed||!doc)return null;
    const [url,scope,filter]=feed;
    const publisher=url.startsWith(leman)?'Léman Mountains Explore':url.startsWith(gets)?'Les Gets':'Portes du Soleil';
    const modified=doc.querySelector('[data-snowflake-live="last-modified"]');
    let publishedAt;
    if(modified){
        const m=/(\d{1,2})\s+([a-z]+)\s+(20\d\d)\s*-\s*(\d{2}:\d{2})/.exec(fold(clean(modified)));
        if(!m)return null;
        const stamp=m[3]+'-'+pad(months.indexOf(m[2])+1)+'-'+pad(m[1])+'T'+m[4];
        publishedAt=publication(stamp,now);
        if(!publishedAt)return null;
    }
    const routes=[],seen=new Set();
    for(const card of doc.querySelectorAll('.woody-component-snowflake .snowflake-sector-single')){
        const sector=label(card.querySelector('.sector-name'));
        if(filter&&!filter.test(fold(sector))||/^activites annexes/.test(fold(sector)))continue;
        for(const group of card.querySelectorAll('.piste-wrapper')){
            const title=fold(clean(group.querySelector('.sector-sub-header .title')));
            const type=title==='pistes'?'trails':title==='remontees mecaniques'?'lifts':null;
            if(!type)continue;
            for(const row of group.querySelectorAll('.sector-content .item')){
                const name=label(row.querySelector('.title')),difficulty=row.getAttribute('data-color');
                if(!name||type==='trails'&&(!difficulty||/\bluge\b/i.test(name)))continue;
                const routeId=[sector,type,difficulty,name].join('/');
                if(seen.has(routeId))continue;
                seen.add(routeId);
                const times=clean(row.querySelector('.horaires')).match(/(?:[01]\d|2[0-3]):[0-5]\d/g);
                const hours=times?.length===2?times.join(' – '):null;
                routes.push({type,name,sector,status:status(fold(clean(row.querySelector('.status')))),
                    ...(hours?{hours}:{}),...(/^(green|blue|red|black)$/.test(difficulty)?{difficulty}:{})});
            }
        }
    }
    return bulletin(scope,publisher,url,routes,getSnow(snowDoc||doc),publishedAt,now);
}
function confirmOpenings(id,report,map,now){
    if(!report.routes.length||!map?.lastUpdate||!sectors[id])return;
    const time=publication(map.lastUpdate,now);
    if(!time||now-Date.parse(time)>600000||Date.parse(report.publishedAt)>=Date.parse(time))return;
    const key=(name,type,difficulty)=>[fold(name),type,difficulty].join('/');
    const rows=new Map();
    for(const route of report.routes){
        const k=key(route.name,route.type,route.difficulty);
        rows.set(k,rows.has(k)?null:route);
    }
    const matches=new Map();
    for(const [group,type] of [['slopes','trails'],['lifts','lifts']]){
        if(!Array.isArray(map[group]))continue;
        for(const row of map[group]){
            const item=row?.popup;
            if(typeof item?.title!=='string'||!sectors[id].some(([lo,hi])=>item.oid>=lo&&item.oid<=hi))continue;
            const route=rows.get(key(item.title.trim(),type,colors.get(item.difficulty)));
            if(route?.status!=='planned')continue;
            const opened=status(item.status||row.status||'')==='open';
            matches.set(route,opened&&matches.get(route)!==false);
        }
    }
    let changed=false;
    for(const [route,confirmed] of matches){
        if(!confirmed)continue;
        route.status='open';
        if(report[route.type])report[route.type].open++;
        changed=true;
    }
    if(changed){
        report.credits=[{name:report.publisher,url:report.sourceUrl},{name:'Intermaps',url:mapPage}];
        if(report.snow.length)report.snowPublisher=report.publisher;
        report.publisher+=' · Intermaps';
    }
}
async function areaReport(id,documentFor,signal,now){
    if(mapFeeds.has(id))return fromIntermaps(id,await documentFor.json(mapUrl,signal),now);
    const feed=feeds.get(id);
    if(!feed)return null;
    const [live,weather,map]=await Promise.allSettled([
        documentFor(feed[0],signal),
        id==='les-gets'?documentFor(gets+'meteo/',signal):null,
        sectors[id]?documentFor.json?.(mapUrl,signal):null
    ]);
    const result=fromStationPage(id,live.value||weather.value,weather.value,now);
    if(!result)return null;
    if(!live.value)result.sourceUrl=gets+'meteo/';
    confirmOpenings(id,result,map.value,now);
    if(live.value&&weather.value&&result.snow.length){
        result.credits??=[];
        result.credits.push({name:'Les Gets · Météo',url:gets+'meteo/'});
    }
    return result;
}
const skipass=new Map([
    ['avoriaz',['avoriaz','avoriaz']],
    ['montriond-ardent',['avoriaz','avoriaz']],
    ['bernex',['bernex','bernex']],
    ['la-chapelle-dabondance',['la-chapelle-d-abondance',"la chapelle d'abondance"]]
]);
function calendarDay(day,month,year){
    const date=year+'-'+pad(month)+'-'+pad(day);
    const ms=Date.parse(date);
    return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===date?date:null;
}
export function fromSkipass(id,doc,now=Date.now()){
    const feed=skipass.get(id);
    if(!feed||!doc||fold(clean(doc.querySelector('h1'))).replaceAll('’',"'")!=='enneigement a '+feed[1])return null;
    const updated=fold(clean(doc.querySelector('.information-block .dateline')));
    const when=/mise a jour le (\d{1,2}) ([a-z]+) (20\d\d) a (\d\d:\d\d)$/.exec(updated);
    if(!when)return null;
    const date=calendarDay(when[1],months.indexOf(when[2])+1,when[3]);
    const publishedAt=date&&publication(date+'T'+when[4],now,48*3600000);
    if(!publishedAt)return null;
    const agency=clean(doc.querySelector('.dateline small a'));
    if(!['ANMSM','DigiSnow','Domaines Skiables de France'].includes(agency))return null;
    const sourceUrl='https://www.skipass.com/neige/'+feed[0]+'.html',publisher=agency+' · Skipass';
    const snow=[];
    let accumulation;
    for(const [zone,name] of [['bottom','Bas des pistes'],['top','Haut des pistes']]){
        const value=/^(\d{1,3})\s*cm$/.exec(clean(doc.querySelector('.snow-height.'+zone+' .snow-height-value')));
        if(value)snow.push({name,cm:Number(value[1])});
    }
    // A blank resort template shows 0 cm at both levels, even during snowy periods.
    if(!snow.some(p=>p.cm>0)){
        snow.length=0;
        const comment=fold(clean(doc.querySelector('.snow-report-comment')));
        const point=/neige cumm?ulee a pre richard\s*:\s*(\d{1,3}) cm mis a jour le (\d\d)\/(\d\d)\/(20\d\d)$/.exec(comment);
        if(id==='bernex'&&agency==='ANMSM'&&point&&calendarDay(point[2],point[3],point[4])===date)
            accumulation={name:'Pré Richard',cm:Number(point[1])};
    }
    const fall=/derniere chute de neige remonte au (\d\d)\/(\d\d)\/(20\d\d)/.exec(fold(clean(doc.querySelector('.information-block'))));
    const last=fall&&calendarDay(fall[1],fall[2],fall[3]);
    const lastSnowDate=last&&last<=date&&Date.parse(date)-Date.parse(last)<=30*86400000?last:null;
    if(!snow.length&&!lastSnowDate&&!accumulation)return null;
    return {sourceUrl,publisher,date,publishedAt,snow,lastSnowDate,accumulation,routes:[],trails:null,lifts:null,km:null};
}
export async function chablais(id,documentFor,signal,now=Date.now()){
    const depth=skipass.get(id);
    if(!depth)return areaReport(id,documentFor,signal,now);
    const [area,observation]=await Promise.allSettled([
        areaReport(id,documentFor,signal,now),
        Promise.resolve().then(()=>documentFor('https://www.skipass.com/neige/'+depth[0]+'.html',signal))
            .then(doc=>fromSkipass(id,doc,now))
    ]);
    const result=area.value,point=observation.value;
    if(!result)return point||null;
    if(!point||result.snow.length)return result;
    return {...result,snow:point.snow,snowDate:point.date,snowPublishedAt:point.publishedAt,
        snowPublisher:point.publisher,lastSnowDate:point.lastSnowDate,accumulation:point.accumulation,
        credits:[...(result.credits||[]),{name:point.publisher,url:point.sourceUrl}]};
}
