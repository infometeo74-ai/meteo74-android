import {recent,uniqueAirfield} from './normalize.mjs';

const reference=s=>/^(mf|metar|smn|crea|slf)-/.test(s.id);
const distance=(a,b)=>Math.hypot((a.lat-b.lat)*111.2,(a.lon-b.lon)*77.25);
const validAltitude=z=>Number.isFinite(z)&&z>=100&&z<=4900;

// Only screen isolated *warm* peaks. Never extrapolate temperatures from
// the valley floor to a ridge (or assume a fixed lapse rate during inversions).
function isolatedHeat(s,primary){
    if(!validAltitude(s.alt)||!Number.isFinite(s.values.temp)||!/^(crea|ff|ic|wl|vda|unil)-/.test(s.id))return false;
    const peers=primary.filter(a=>Math.abs(a.time-s.time)<=3600000&&Math.abs(a.alt-s.alt)<=370&&distance(a,s)<=45)
        .sort((a,b)=>distance(a,s)-distance(b,s));
    if(peers.length<3||distance(peers[0],s)>20)return false;
    const sites=[];
    for(const a of peers){
        // A nearby confirmation takes precedence over a colder regional median.
        if(distance(a,s)<=15&&s.values.temp-a.values.temp<=3)return false;
        if(!sites.some(b=>distance(a,b)<0.8))sites.push(a);
        if(sites.length===7)break;
    }
    if(sites.length<3)return false;
    const temps=sites.map(a=>a.values.temp).sort((a,b)=>a-b);
    const mid=Math.floor(temps.length/2);
    const median=(temps[mid]+temps[temps.length-1-mid])/2;
    return s.values.temp-median>5&&s.values.temp-temps[temps.length-1]>2.5;
}

// A sensor can still provide wind when its thermometer is unrepresentative.
// Do not discard official readings solely for disagreeing with their neighbours:
// inversions can create large, genuine differences even over short distances.
function quality(s,anchors){
    if(!Number.isFinite(s.values.temp))return s;
    if(reference(s))return {...s,tempUse:'reference'};
    const nearby=anchors.filter(a=>Math.abs(s.time-a.time)<=30*60000&&Math.abs(a.alt-s.alt)<=200&&distance(a,s)<15);
    if(validAltitude(s.alt)&&nearby.length>=2&&(nearby.every(a=>a.values.temp-s.values.temp>7)||nearby.every(a=>s.values.temp-a.values.temp>7))){
        const {temp,...values}=s.values;
        return {...s,values,tempUse:'excluded'};
    }
    const local=validAltitude(s.alt)&&/^(ff|ic|wl|vda|unil)-/.test(s.id);
    return {...s,tempUse:local?'local':'indicative'};
}

// Each payload retains the original acquisition time of every observation.
// Never mix fields from different times in one station card.
export function currentStations(rows,now){
    const unique=new Map();
    for(const s of rows){
        if(!s?.id||!s.values||!recent(s.time,now)||![s.lat,s.lon].every(Number.isFinite))continue;
        if(!unique.has(s.id)||s.time>unique.get(s.id).time)unique.set(s.id,s);
    }
    const all=uniqueAirfield([...unique.values()],now);
    const anchors=all.filter(s=>reference(s)&&validAltitude(s.alt)&&Number.isFinite(s.values.temp)&&now-s.time<60*60000);
    const primary=anchors.filter(s=>!s.id.startsWith('crea-'));
    const indicative=new Set(all.filter(s=>isolatedHeat(s,primary)));
    const trusted=anchors.filter(s=>!indicative.has(s));
    return all.map(s=>{
        const checked=quality(s,trusted);
        return indicative.has(s)&&checked.tempUse!=='excluded'?{...s,tempUse:'indicative'}:checked;
    }).filter(s=>Object.keys(s.values).length);
}

// A Nivôse bulletin can be completed without its observation time changing.
// Prefer the whole richer row only when it confirms every existing measure.
function moreCompleteMountainReport(s,current){
    if(s.time!==current.time||s.source!=='Météo-France · Nivôse via Météo NPDC'||
       s.source!==current.source||s.lat!==current.lat||s.lon!==current.lon||s.alt!==current.alt||
       !Number.isFinite(s.values?.temp)||s.values.temp!==current.values?.temp)return false;
    return Object.entries(current.values).every(([key,v])=>s.values[key]===v)&&
        Object.keys(s.values).some(key=>Number.isFinite(s.values[key])&&!(key in current.values));
}

export function mergeSites(previous,received,now){
    const map=new Map();
    for(const s of [...received,...previous]){
        if(!s?.id||!recent(s.time,now))continue;
        const current=map.get(s.id);
        if(!current||s.time>current.time||moreCompleteMountainReport(s,current))map.set(s.id,s);
    }
    return [...map.values()];
}
