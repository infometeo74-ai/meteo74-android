// Météo-France, base horaire départementale, Licence Ouverte 2.0.
// https://www.data.gouv.fr/datasets/6569b4473bedf2e7abad3b72
// These are intermittent or delayed reports. Never merge with live sites.
import {meteoFrance} from './normalize.mjs';

const names=new Map([
    [74014400,'Flaine'],[74014402,'Les Carroz · Kédeuze'],[74033400,'Bernex'],
    [74056416,'Lognan'],[74056417,'La Flégère'],[74056418,'Le Tour · Balme'],
    [74063405,'Châtel'],[74080404,'La Clusaz'],[74085406,'Les Contamines-Montjoie'],
    [74134400,'Les Gets'],[74136403,'Le Grand-Bornand'],[74191406,'Avoriaz'],
    [74281001,'Thonon-les-Bains · INRAE'],[74310400,'Le Semnoz']
]);
const columns='NUM_POSTE,NOM_USUEL,LAT,LON,ALTI,AAAAMMJJHH,T,QT';
export const reportQuery='AAAAMMJJHH__sort=desc&T__greater=-56&page_size=200&columns='+columns+
    '&NUM_POSTE__in='+[...names.keys()].join(',');

export function deferredReports(rows,area,now){
    if(!Array.isArray(rows))throw Error('Table horaire absente');
    const sites=new Map();
    for(const row of rows){
        const name=names.get(Number(row?.NUM_POSTE));
        if(!name||!Number.isFinite(row.T)||!Number.isInteger(row.QT)||![0,1,9].includes(row.QT)||
           ![row.LAT,row.LON,row.ALTI].every(Number.isFinite)||row.ALTI<100||row.ALTI>4900)continue;
        const [s]=meteoFrance([row],area);
        if(!s||!Number.isFinite(s.values.temp)||s.time>now||now-s.time>=8*86400000||
            new Date(s.time).toISOString().slice(0,13).replace(/[-T]/g,'')!==String(row.AAAAMMJJHH))continue;
        let record=sites.get(s.id);
        if(!record){
            record={...s,name,source:'Météo-France',readings:[]};
            sites.set(s.id,record);
        }
        // Never attach a historic reading to a different position or height.
        if(record.alt!==s.alt||record.lat!==s.lat||record.lon!==s.lon||record.readings.some(r=>r.time===s.time))continue;
        const point={time:s.time,temp:s.values.temp,quality:row.QT};
        record.readings.push(point);
        if(s.time>record.time){record.time=s.time;record.values=s.values;}
    }
    for(const s of sites.values())s.readings.sort((a,b)=>b.time-a.time);
    return [...sites.values()];
}
