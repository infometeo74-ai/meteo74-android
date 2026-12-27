import {isRecent, today, displayReport} from './reports.mjs';

const hasCounts=r=>!!(r?.trails||r?.lifts||r?.km);
const hasStatus=r=>hasCounts(r)||!!r?.areaStatus||r?.routes?.some(x=>x.status!=='unknown');
const snowDay=r=>r.snowDate||r.date;
const snowInfo=['quality','lastSnowDate','lastSnowCm','freshCm','accumulation'];
const summary=({date,publisher,scope,trails,lifts,km,areaStatus})=>({date,publisher,scope,trails,lifts,km,areaStatus});

// Retain the closest reading to the map hour across devices. A later
// bulletin still shows its newest reading on the resort's own page.
function mapGauge(current,previous,now){
    if(!Number.isFinite(current.freshEnd)||!Number.isFinite(current.freshCm))return current;
    const hour=3600000,end=Math.floor(now/hour)*hour;
    const same=previous?.find(p=>p.name===current.name&&p.altitude===current.altitude);
    let closest=current;
    for(const p of [same,same?.freshAtHour]){
        if(Number.isFinite(p?.freshEnd)&&p.freshEnd<=now&&Number.isFinite(p.freshCm)&&
           Math.abs(p.freshEnd-end)<Math.min(hour,Math.abs(closest.freshEnd-end)))closest=p;
    }
    const {freshAtHour,...report}=current;
    if(closest!==current)report.freshAtHour={freshCm:closest.freshCm,freshEnd:closest.freshEnd};
    return report;
}

// Opening counters must describe a single sector and edition. Snow has its
// own observation date and attribution, independent of the operating report.
export function combine(input,previous=null,now=Date.now()){
    const current=today(now);
    const candidates=input.filter(Boolean);
    if(!candidates.length)return null;
    const past=previous&&displayReport(previous,now);
    const calendar=[...candidates,previous].filter(Boolean);
    const live=candidates.filter(r=>r.date===current&&hasStatus(r));
    const active=live.find(hasCounts)||live[0]||(hasStatus(past)?past:null);
    const snow=[...candidates,past].filter(r=>r&&snowDay(r)<=current&&isRecent(snowDay(r),now)&&
        (r.snow?.length||snowInfo.some(k=>r[k]!=null)))
        .sort((a,b)=>Number(!!b.snow?.length)-Number(!!a.snow?.length)||snowDay(b).localeCompare(snowDay(a)))[0];
    const plan=calendar.find(r=>r.plan?.through>=current);
    const start=calendar.find(r=>r.seasonStart>=current);
    const end=calendar.find(r=>r.seasonEnd>=current);
    const opening=calendar.find(r=>(r.seasonFrom||r.seasonStart)<=current&&r.seasonEnd===end?.seasonEnd);
    const archive=active?null:[...calendar,previous?.lastOpening].filter(r=>hasStatus(r)&&r.date<current&&
        Date.parse(current)-Date.parse(r.date)<=172800000).sort((a,b)=>b.date.localeCompare(a.date))[0];
    if(!active&&!snow&&!plan&&!start&&!end&&!archive)return null;
    // A cached result alone must never pass for a successful new reading.
    if(!active&&!candidates.some(r=>r===snow||r===start||r===end||r===plan||r===archive))return null;
    const source=active||snow;
    const result={checked_at:active&&active===past?past.checked_at:new Date(now).toISOString(),
        date:active?.date||(snow?snowDay(snow):null),dateKind:source?.dateKind,
        publishedAt:source?.publishedAt||source?.reportedAt,publisher:source?.publisher,scope:source?.scope,
        trails:active?.trails||null,lifts:active?.lifts||null,km:active?.km||null,areaStatus:active?.areaStatus||null,
        routes:active?.routes||[],hours:active?.hours,snow:snow?.snow||[],
        seasonStart:start?.seasonStart,seasonFrom:opening?.seasonFrom||opening?.seasonStart,seasonEnd:end?.seasonEnd,plan:plan?.plan};
    if(archive)result.lastOpening=summary(archive);
    if([active?.trails,active?.lifts,active?.km].some(c=>c?.open>0)||['open','partial'].includes(active?.areaStatus))
        delete result.seasonStart;
    for(const k of ['trails','lifts']){
        const m=result[k];
        if(!m||m.planned!=null)continue;
        const n=result.routes.filter(x=>x.type===k&&x.status==='planned').length;
        if(n&&(!m.total||m.open+n<=m.total))result[k]={...m,planned:n};
    }
    if(snow){
        result.snowDate=snowDay(snow);
        if(snow!==past&&past&&snowDay(past)===result.snowDate)
            result.snow=result.snow.map(p=>mapGauge(p,past.snow,now));
        result.snowPublisher=snow.snowPublisher||snow.publisher;
        result.snowDateKind=snow.snowDateKind||(snow.snowDate?undefined:snow.dateKind);
        result.snowPublishedAt=snow.snowPublishedAt||(snow.snowDate?undefined:snow.publishedAt||snow.reportedAt);
        for(const k of snowInfo)if(snow[k]!=null)result[k]=snow[k];
    }
    const credits=new Map();
    for(const r of [active,snow,plan,start,end,archive].filter(Boolean)){
        if(r.sourceUrl&&r.publisher)credits.set(r.sourceUrl,{name:r.publisher,url:r.sourceUrl});
        for(const c of r.credits||[])if(c?.name&&c.url)credits.set(c.url,c);
    }
    result.credits=[...credits.values()].slice(0,12);
    return result;
}
