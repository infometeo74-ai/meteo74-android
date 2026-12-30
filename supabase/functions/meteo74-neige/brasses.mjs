// The two alpine readings are not the ends of the chairlift. Keep only
// published figures and aggregate counters from the attributed LiftRadar
// bulletin. Do not copy the tourism site's text, plan or route catalogue.
const labels=new Map([['chaine d or',["Chaîne d'Or",1200]],['pointe des brasses',['Pointe des Brasses',1503]]]);
const normalize=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z]+/g,' ').trim();
export function brassesFigures(report){
    const readings=new Map();
    for(const row of report.snow){
        const label=labels.get(normalize(row.name));
        if(!label||row.altitude!==label[1])continue;
        const [name,altitude]=label;
        if(!readings.has(name))readings.set(name,{name,altitude,cm:row.cm});
        else if(readings.get(name)?.cm!==row.cm)readings.set(name,null);
    }
    const snow=[...readings.values()].filter(Boolean).sort((a,b)=>a.altitude-b.altitude);
    const {date,reportedAt,publisher,credits,sourceUrl,lifts,trails}=report;
    if(!snow.length&&!lifts&&!trails)return null;
    return {date,dateKind:'consulted',reportedAt,publisher,sourceUrl,scope:'Les Brasses · ski alpin',
        snow,lifts,trails,routes:[],credits:[...credits,
            {name:'Massif des Brasses',url:'https://lesbrasses.com/'},
            {name:'CC BY 4.0 · données adaptées',url:'https://creativecommons.org/licenses/by/4.0/'}]};
}
