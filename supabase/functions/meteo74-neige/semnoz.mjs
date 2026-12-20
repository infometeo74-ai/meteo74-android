// The public displays embedded at /ouverture-pistes/ show downhill pistes
// on page 1973 and lifts + Nordic trails on page 1974. Each table carries
// the entire resort catalogue, including categories not shown in that table.
const sourceUrl = 'https://www.semnoz.fr/ouverture-pistes/';
const feed = 'https://api.skionlive.com/api/v1/external-skolbox/feed-content-preview/';
const paris = new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris', year:'numeric', month:'2-digit', day:'2-digit'});
const colors = new Map([['Vert','green'],['Bleu','blue'],['Rouge','red'],['Noir','black']]);
const categories = new Map([['Pistes Alpines','trails'],['Remontées Mécaniques','lifts'],['Pistes Fond','trails']]);

function rows(page, category, now) {
    const entries = new Map();
    const type = categories.get(category);
    let modified = 0;
    for (const element of page?.feedContentElements || []) {
        const table = element.props;
        if (element.name !== 'VariableTableElt' || !table?.categories?.includes(category)) continue;
        for (const item of table.types || []) {
            if (item.variableGroup?.name !== category || !item.name?.trim() || !item.id) continue;
            const properties = new Map((item.variableToProperties || []).map(p=>[p.variableProperty?.name,p.value]));
            const side = properties.get(table.sectorProperty?.name);
            const sector = table.sectors?.find(s=>s.toLowerCase() === (side || '__no_sector__').toLowerCase());
            if (table.sectors?.length && !sector) continue;
            // statePrevision belongs to the next published plan, not to the current status.
            const status = ({open:'open',close:'closed',stop:'stopped',in_progress:'planned',temporary:'delayed'})[item.state] || 'unknown';
            const route = {type,name:item.name.trim(),status};
            const area = side || properties.get('Secteur');
            if (area) route.sector = area.replace(/^VERSANT (ANNECY|BAUGES)$/,(_,s)=>'Versant '+s[0]+s.slice(1).toLowerCase());
            const difficulty = colors.get(properties.get('Couleurs'));
            if (difficulty && type === 'trails') route.difficulty = difficulty;
            entries.set(item.id,route);
            // Page lastModifiedAt tracks layout changes. Only the displayed
            // variables can date this group of openings.
            if (item.lastModifiedAt != null) {
                const time = Date.parse(item.lastModifiedAt);
                if (!Number.isFinite(time) || time > +now+60000) return null;
                modified = Math.max(modified,time);
            }
        }
    }
    const routeList = [...entries.values()];
    const date = paris.format(modified);
    if (!modified || !routeList.length || Date.parse(paris.format(now))-Date.parse(date)>2*86400000) return null;
    const count = routeList.some(r=>r.status==='unknown') ? null :
        {open:routeList.filter(r=>r.status==='open').length,total:routeList.length,listed:true};
    return {type,date,modified,routes:routeList,count};
}

export async function semnoz(id, documentFor, signal, now=Date.now()) {
    const nordic = id === 'fond-le-semnoz';
    if (!nordic && id !== 'le-semnoz') return null;
    async function read(pageId,category) {
        try {
            const payload = await documentFor.json(feed+pageId,signal);
            const page = payload?.data;
            if (payload?.state !== true || page?.id !== pageId || !page.webEmbedEnabled) return null;
            return rows(page,category,now);
        } catch { return null; }
    }
    const groups = nordic ? [await read(1974,'Pistes Fond')] :
        await Promise.all([read(1973,'Pistes Alpines'), read(1974,'Remontées Mécaniques')]);
    const latest = groups.filter(Boolean).sort((a,b)=>b.modified-a.modified)[0];
    if (!latest) return null;
    const result = {
        date:latest.date, reportedAt:new Date(latest.modified).toISOString(),
        publisher:'Le Semnoz · SkiOnLive', sourceUrl, scope:nordic ? 'Le Semnoz · ski de fond' : 'Le Semnoz · ski alpin',
        snow:[], routes:[], lifts:null, trails:null, km:null
    };
    for (const group of groups) {
        if (group?.date !== latest.date) continue;
        result[group.type] = group.count;
        result.routes.push(...group.routes);
    }
    return result;
}
