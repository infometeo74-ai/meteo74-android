// Validation only. Surface stations several kilometres apart are proxies,
// not a vertical sounding. No rule from this tool changes the live weather.
export const sectors=[
    ['Sallanches – Combloux','74256001','74083002'],
    ['Sallanches – Mont Arbois','74256001','74236002'],
    ['Chamonix – Le Tour','74056001','74056005'],
    ['Évian – Évian SA','74119002','74119003'],
    ['Samoëns – Les Carroz','74258002','74014002'],
    ['Les Carroz – Flaine','74014002','74014004']
];
const warm=v=>v>=1-1e-8;
export function compareHeights(rows,lead,results){
    const labels=['reference','adjusted',lead===1?'arome_hd':'arpege_europe','icon','gfs','ch2','ifs'];
    for(const [name,low,high] of sectors){
        for(let hour=0;hour<24;hour++){
            const lower=rows.get(low+'_'+hour),upper=rows.get(high+'_'+hour);
            if(!lower||!upper||upper.z-lower.z<250)continue;
            const values=upper.values.map((v,k)=>v-lower.values[k]);
            if(values.length!==labels.length+1||!values.every(Number.isFinite))continue;
            const seen=warm(values[0]);
            for(const interval of hour<=6?['00-06 UTC','00-23 UTC']:['00-23 UTC']){
                const label=[name,lead*24+' h',interval].join(' / ');
                const row=results[label]??={hours:0,observed:0,models:{}};
                row.hours++;
                if(seen)row.observed++;
                labels.forEach((family,i)=>{
                    const s=row.models[family]??={hits:0,misses:0,falsePositives:0,totalError:0};
                    const v=values[i+1];
                    if(warm(v))s[seen?'hits':'falsePositives']++;
                    else if(seen)s.misses++;
                    s.totalError+=Math.abs(values[0]-v);
                });
            }
        }
    }
}
export function summary(data){
    const output=structuredClone(data);
    for(const x of Object.values(output))for(const model of Object.values(x.models)){
        model.mae=Number((model.totalError/x.hours).toFixed(3));
        delete model.totalError;
    }
    return output;
}
