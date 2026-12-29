// Offline join for replay-learning --episodes. Inputs are the packed history,
// the public Météo-France H_74 CSV.gz and one multi-site ICON Previous Runs
// response, in first-appearance order in sectors. No phone positions.
import {createReadStream,readFileSync} from 'node:fs';
import {createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import {sectors} from './inversions.mjs';

const [history,archive,wind]=process.argv.slice(2);
const json=file=>JSON.parse(readFileSync(file,'utf8'));
const days=json(history),model=json(wind);
const ids=[...new Set(sectors.flatMap(([,a,b])=>[a,b]))];
if(!Array.isArray(model)||model.length!==ids.length)throw Error('Lot ICON incomplet');
const periods=new Set(days.map(d=>d.day.replaceAll('-','')));
const measured=new Map();
const lines=createInterface({input:createReadStream(archive).pipe(createGunzip()),crlfDelay:Infinity});
let cols;
for await(const line of lines){
    if(!cols){
        const header=line.replace(/^\uFEFF/,'').split(';');
        cols=['NUM_POSTE','AAAAMMJJHH','LAT','LON','ALTI','FF','QFF'].map(k=>header.indexOf(k));
        if(cols.includes(-1))throw Error('Colonnes horaires Météo-France absentes');
        continue;
    }
    if(!ids.includes(line.slice(0,8)))continue;
    const r=line.split(';');
    const [id,time,lat,lon,z,ff,q]=cols.map(i=>r[i]);
    if(!periods.has(time.slice(0,8))||Number(time.slice(-2))>6)continue;
    const key=id+'_'+time;
    if(measured.has(key))throw Error('Heure dupliquée '+key);
    const valid=(q==='1'||q==='0')&&ff?.trim()&&Number.isFinite(+ff)&&+ff>=0;
    measured.set(key,{lat:+lat,lon:+lon,z:+z,wind:valid?+ff:null});
}
function fields(f,at){
    const j=f.hourly.time.indexOf(at);
    if(j<0)throw Error('Heure ICON absente');
    return [1,3].flatMap(d=>{
        const w='wind_speed_10m_previous_day'+d,c='cloud_cover_previous_day'+d;
        if(f.hourly_units[w]!=='m/s'||f.hourly_units[c]!=='%')throw Error('Unités ICON inattendues');
        return [f.hourly[w][j]??null,f.hourly[c][j]??null];
    });
}
for(const {day,samples} of days)for(const s of samples){
    const i=ids.indexOf(s.id);
    if(i<0)continue;
    const f=model[i];
    if((f.location_id??0)!==i||f.elevation!==s.z||f.utc_offset_seconds!==0||
        f.hourly_units?.time!=='unixtime'||!Array.isArray(f.hourly?.time)||
        !(Math.hypot((f.latitude-s.lat)*111.2,(f.longitude-s.lon)*77.25)<=8))
        throw Error('Point ICON non apparié '+s.id);
    s.winter=Array.from({length:7},(_,h)=>{
        const at=Date.parse(day)/1000+3600*h;
        const m=measured.get(s.id+'_'+day.replaceAll('-','')+'0'+h);
        if(m&&(m.z!==s.z||m.lat!==s.lat||m.lon!==s.lon))throw Error('Poste déplacé '+s.id);
        return [at,m?.wind??null,...fields(f,at)];
    });
}
process.stdout.write(JSON.stringify(days));
