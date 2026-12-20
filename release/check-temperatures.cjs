/*
 * Offline diagnostic for one or more snapshots from meteo74-observations?mode=live.
 * Exclude the tested site and every secondary source within 800 m, including
 * their model residuals. Use temperatures from a common 20-minute window.
 * This is a spatial check on recent conditions, not a forecast skill score.
 */
const fs=require('node:fs');
const Field=require('../app/src/main/assets/web/observations-field.js');
const Live=require('../app/src/main/assets/web/live-stations.js');
const bytes=fs.readFileSync(require.resolve('../app/src/main/assets/web/assets/observations-terrain.bin'));
const dem=Field.terrain(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
function evaluate({retrievedAt:now,stations}){
    const rows=stations.filter(s=>now>=s.time&&now-s.time<=20*60000&&Number.isFinite(s.values?.temp));
    const result=[];
    for(const s of rows){
        if(!s.id.startsWith('mf-')||s.outside||!Number.isFinite(s.modelTemp)||s.tempUse!=='reference')continue;
        const others=rows.filter(v=>v.id!==s.id&&Math.hypot((s.lat-v.lat)*111.2,(s.lon-v.lon)*77.25)>.8);
        const point={latitude:s.lat,longitude:s.lon,elevation:s.alt};
        const raw={time:s.time/1000,temperature_2m:s.modelTemp};
        const estimate=Live.resolve(point,raw,others,dem,now);
        const observed=s.values.temp;
        result.push({name:s.name,observed,model:s.modelTemp,adjusted:estimate.temperature,kind:estimate.kind});
    }
    if(!result.length)throw Error('Aucun relevé récent avec modèle comparable.');
    const mae=k=>Number((result.reduce((a,r)=>a+Math.abs(r[k]-r.observed),0)/result.length).toFixed(2));
    return {snapshot:new Date(now).toISOString(),sites:result.length,rawMAE:mae('model'),adjustedMAE:mae('adjusted'),
        adjusted:result.filter(r=>r.kind!=='model').length,
        improved:result.filter(r=>Math.abs(r.adjusted-r.observed)+.01<Math.abs(r.model-r.observed)).length,
        worsened:result.filter(r=>Math.abs(r.adjusted-r.observed)>Math.abs(r.model-r.observed)+.01).length};
}
if(!process.argv[2])throw Error('Indiquez le fichier JSON avec les stations à vérifier.');
for(const file of process.argv.slice(2))console.log(evaluate(JSON.parse(fs.readFileSync(file,'utf8'))));
