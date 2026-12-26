import {recent,uniqueAirfield} from './normalize.mjs';

const reference=s=>/^(mf|metar|smn|crea|slf)-/.test(s.id);
const distance=(a,b)=>Math.hypot((a.lat-b.lat)*111.2,(a.lon-b.lon)*77.25);
const validAltitude=z=>Number.isFinite(z)&&z>=100&&z<=4900;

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
    const local=validAltitude(s.alt)&&/^(ff|ic|wl|vda)-/.test(s.id);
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
    const all=uniqueAirfield([...unique.values()]);
    const anchors=all.filter(s=>reference(s)&&validAltitude(s.alt)&&Number.isFinite(s.values.temp)&&now-s.time<60*60000);
    return all.map(s=>quality(s,anchors)).filter(s=>Object.keys(s.values).length);
}

export function mergeSites(previous,received,now){
    const map=new Map();
    for(const s of [...received,...previous]){
        if(!s?.id||!recent(s.time,now))continue;
        if(!map.has(s.id)||s.time>map.get(s.id).time)map.set(s.id,s);
    }
    return [...map.values()];
}
