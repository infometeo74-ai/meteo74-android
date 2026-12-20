// When the official Brasses page still shows the previous season, use the
// dated resort report. Forecast dates, webcam timestamps and modeled snowfall
// appear on the same page but are not measurements or opening information.
const mainUrl = 'https://fr.snow-forecast.com/resorts/LeBrasses/snow-report';
const paris = new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris', year:'numeric', month:'2-digit', day:'2-digit'});
const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const text = (node,key) => (node.querySelector(key)?.textContent || '').replace(/\s+/g,' ').trim();
function dateIn(s) {
    const m = /\b(\d{1,2}) ([A-Za-z]+) (20\d\d)\b/.exec(s);
    if (!m) return null;
    const month = months.indexOf(m[2].slice(0,3).toLowerCase())+1;
    const iso = m[3]+'-'+String(month).padStart(2,'0')+'-'+m[1].padStart(2,'0');
    return Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString().startsWith(iso) ? iso : null;
}
export async function brasses(id, documentFor, signal, now=Date.now()) {
    if (id !== 'les-brasses') return null;
    for(const url of [mainUrl,mainUrl.replace('fr.snow-forecast','www.snow-forecast')]){
        try{
            const r=parse(await documentFor(url,signal),url,now);
            if(r)return r;
        }catch{ /* The localized page may be unavailable. */ }
    }
    return null;
}
function parse(doc,sourceUrl,now){
    if (!doc) return null;
    const intro = text(doc,'#snow_report_intro_1');
    const stamp = /dernier bulletin d['’]enneigement Les Brasses[^.]{0,80}mis à jour le (\d{1,2} [A-Za-z]+ 20\d\d)/i.exec(intro);
    const fallback = /latest Les Brasses snow report[^.]{0,80}updated on (\d{1,2} [A-Za-z]+ 20\d\d)/i.exec(intro);
    const date = dateIn((stamp||fallback)?.[1]||'');
    const today = paris.format(now);
    if (!date || date > today || Date.parse(today)-Date.parse(date)>2*86400000) return null;
    const result = {
        date, publisher:'Snow-Forecast', sourceUrl, scope:'Les Brasses · ski alpin',
        credits:[{name:'Skiresort Service International',url:'https://www.skiresort-service.com/'}],
        snow:[], routes:[], lifts:null, trails:null, km:null
    };
    const status = text(doc,'.resort-condition__status');
    if (/^((complexe|station|domaine) fermée?|resort closed)$/i.test(status)) result.areaStatus='closed';
    if (/^((complexe|station|domaine) ouverte?|resort open)$/i.test(status)) result.areaStatus='open';
    for (const tr of doc.querySelectorAll('.resort-condition__table tr')) {
        const name = text(tr,'th'), value = text(tr,'td');
        if (/^(Remontées ouvertes|Lifts open)/i.test(name)) {
            const m = /^(\d{1,2}) (?:sur|out of) (\d{1,2})$/.exec(value);
            if (m && +m[2]>0 && +m[1]<=+m[2]) {
                if (+m[1]>0 && result.areaStatus==='closed') return null;
                if (+m[1]>0 || result.areaStatus==='closed') result.lifts={open:+m[1],total:+m[2]};
            }
        }
        if (/^(Ouverture de la saison|Season opens)/i.test(name)) {
            const start = dateIn(value);
            if (start && start>=today && Date.parse(start)-Date.parse(today)<155*86400000) result.seasonStart=start;
        }
    }
    const depthDate = dateIn(text(doc,'.resort-snow-depths-snippet h2'));
    if (depthDate === date) {
        for (const tr of doc.querySelectorAll('.resort-snow-depths-snippet__table tr')) {
            const altitude = /neige en (haut|bas)/i.exec(text(tr,'th'))?.[1].toLowerCase();
            const cm = /^(\d{1,3})\s*cm$/.exec(text(tr,'.resort-snow-depths-snippet__value'))?.[1];
            if (altitude && cm != null) result.snow.push({name:altitude==='haut'?'Haut des pistes':'Bas des pistes',cm:Number(cm)});
        }
        // The pre-opening template contains two zeroes even after snowfall.
        if (!result.snow.some(s=>s.cm>0)) result.snow=[];
    }
    if (result.lifts?.open || result.areaStatus==='open') delete result.seasonStart;
    return result.areaStatus || result.lifts || result.snow.length || result.seasonStart ? result : null;
}
