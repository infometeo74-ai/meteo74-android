// Turn compact MET Norway intervals into the hourly inputs expected by
// ForecastSnow. This is a separate forecast, never a new ensemble member.
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const hour=3600,maxAge=18*hour*1000;
const bounded=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max;
const fresh=(ms,now)=>Number.isSafeInteger(ms)&&ms>0&&ms<=now&&now-ms<=maxAge;
const key=p=>p.lat+','+p.lon;
const valid=p=>bounded(p?.lat,-90,90)&&bounded(p.lon,-180,180)&&bounded(p.z,0,4999);
const units={time:'unixtime',temperature_2m:'°C',precipitation:'mm',wind_speed_10m:'km/h',
    relative_humidity_2m:'%',wet_bulb_temperature_2m:'°C'};

function convert({slots,z,updated},start,wetBulb){
    if(!Array.isArray(slots)||slots.length<2||slots.length>300)return null;
    let begin=0,end=0;
    for(let i=0;i<slots.length;i++){
        const slot=slots[i];
        if(!Array.isArray(slot)||slot.length!==6)return null;
        const [t,temp,mm,wind,rh,span]=slot;
        if(!Number.isSafeInteger(t)||t%hour||(i&&t<=slots[i-1][0])||!bounded(temp,-65,55)||
           !bounded(wind,0,320)||!bounded(rh,0,100))return null;
        // A terminal pair also marks an explicitly missing interval. Keep
        // just the contiguous segment spanning the requested start hour.
        if(mm===null&&span===null){
            if(t<=start)begin=i+1;
            else if(!end)end=i+1;
        }else if((span!==1&&span!==6)||!bounded(mm,0,400*span)||slots[i+1]?.[0]!==t+span*hour)return null;
    }
    if(end-begin<2||slots[begin][0]>start)return null;
    const h={time:[],temperature_2m:[],precipitation:[],wind_speed_10m:[],
        relative_humidity_2m:[],wet_bulb_temperature_2m:[]};
    let coarseFrom=null;
    function append(t,temp,mm,wind,rh){
        if(t<start-6*hour||t>start+240*hour)return;
        h.time.push(t);
        h.temperature_2m.push(temp);
        h.precipitation.push(mm);
        h.wind_speed_10m.push(wind);
        h.relative_humidity_2m.push(rh);
        h.wet_bulb_temperature_2m.push(wetBulb(temp,rh,z));
    }
    const first=slots[begin];
    append(first[0],first[1],null,first[3],first[4]);
    for(let i=begin;i<end-1;i++){
        const a=slots[i],b=slots[i+1],span=a[5],share=a[2]/span;
        // MET reports the water following a timestamp. Our balance charges
        // each share once at its end, even if the run starts mid-interval.
        for(let j=1;j<=span;j++){
            const t=a[0]+j*hour;
            if(span===6&&t>start&&coarseFrom===null&&t<=start+240*hour)coarseFrom=(t-start)/hour;
            const at=k=>j===span?b[k]:a[k]+(b[k]-a[k])*j/span;
            append(t,at(1),share,at(3),at(4));
        }
    }
    return {elevation:z,hourly:h,hourly_units:{...units},updated,coarseFrom};
}

function profiles(payload,points,now){
    const out=new Map();
    if(!Number.isSafeInteger(now)||payload?.source!=='met.no'||!fresh(payload.fetchedAt,now)||
       !Array.isArray(payload.rows)||!Array.isArray(points))return out;
    const wetBulb=(node?require('./radar-phase.js'):root.RadarPhase)?.wetBulb;
    if(typeof wetBulb!=='function')return out;
    const wanted=new Map(points.filter(valid).map(p=>[key(p),p.z]));
    const start=Math.floor(now/(hour*1000))*hour;
    for(const row of payload.rows){
        if(!valid(row)||wanted.get(key(row))!==row.z||!fresh(row.updated,now)||row.updated>payload.fetchedAt)continue;
        const k=key(row);
        if(out.has(k)&&out.get(k).updated>=row.updated)continue;
        const data=convert(row,start,wetBulb);
        if(data)out.set(k,data);
    }
    return out;
}
const api={profiles};
if(node)module.exports=api;else root.ForecastBackup=api;
})(globalThis);
