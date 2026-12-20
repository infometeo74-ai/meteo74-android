// The optional detail file is independently refreshed by the publisher.
// A newer summary, or a partial list, must not inherit conflicting routes.
export async function prazDetails(report,doc,signal,now=Date.now()){
    if(!report?.publisher?.startsWith('LiftRadar')||!report.reportedAt)return report;
    const data=await doc.json('https://liftradar.eu/json/fr/praz-sur-arly.details.json',signal).catch(()=>null);
    if(data?.country!=='fr'||data.id!=='praz-sur-arly')return report;
    const snapshot=Date.parse(data.fetched_at),stamp=Date.parse(data.updated_at||data.fetched_at);
    if(!(stamp<=now+60000&&now-stamp<90*60000&&Math.abs(snapshot-Date.parse(report.reportedAt))<3600000))return report;
    const routes=[];
    for(const [key,items] of [['trails',data.slopes],['lifts',data.lifts]]){
        const counter=report[key];
        if(!Array.isArray(items)||!counter||!items.length||items.length>150)continue;
        const known=items.filter(x=>['open','closed','preparation'].includes(x?.status));
        if(known.length!==counter.total||known.filter(x=>x.status==='open').length!==counter.open||
            items.some(x=>typeof x?.name!=='string'||!x.name.trim()||x.name.length>150))continue;
        for(const row of items){
            const status=({open:'open',closed:'closed',preparation:'planned'})[row.status]||'unknown';
            const difficulty=['green','blue','red','black'].includes(row.colour)?row.colour:undefined;
            const lengthKm=row.length_m>0&&row.length_m<=50000?row.length_m/1000:undefined;
            routes.push({name:row.name.trim(),type:key,status,difficulty,lengthKm});
        }
    }
    return {...report,routes};
}
