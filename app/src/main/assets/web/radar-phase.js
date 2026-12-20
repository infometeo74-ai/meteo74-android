// Precipitation phase at the terrain surface, for pixels with an echo only.
(function(root){
'use strict';
const finite=Number.isFinite;
const validPosition=(lon,lat)=>finite(lon)&&finite(lat)&&Math.abs(lon)<=180&&Math.abs(lat)<=90;
const rad=Math.PI/180,earth=6371,minute=60000;
const saturation=t=>6.112*Math.exp(17.67*t/(t+243.5));

// Invert the NWS psychrometric equation over liquid water (hPa, °C).
// Standard pressure at the instrument height is an approximation. Do this
// once per station, never in the render loop. No lapse rate between valleys.
function wetBulb(temp,humidity,alt){
    if(humidity===null)return NaN;
    if(humidity===100)return temp;
    const pressure=1013.25*(1-2.25577e-5*alt)**5.25588;
    const vapour=saturation(temp)*humidity/100;
    let lo=-80,hi=temp;
    for(let i=0;i<16;i++){
        const t=(lo+hi)/2;
        if(saturation(t)-.00066*pressure*(1+.00115*t)*(temp-t)>vapour)hi=t;
        else lo=t;
    }
    return (lo+hi)/2;
}

// Index every 0.05° cell touched by a station's 5 km search area. A pixel
// then needs one numeric lookup, even far outside the observation network.
const cell=angle=>Math.floor(angle*20);
const key=(x,y)=>y*8192+x;
function stationIndex(stations,time,dem){
    if(!Array.isArray(stations)||!finite(time))return null;
    const at=time*1000,latest=new Map(),cells=new Map(),region=new Map();
    const field=root.ObservationField;
    const relief=dem instanceof Uint16Array&&field?.grid&&dem.length===field.grid.width*field.grid.height
        &&typeof field.separated==='function'&&typeof field.indexAt==='function'?field:null;
    // The radar uses Unix seconds, the live feed milliseconds. Check quality
    // after deduplication so a rejection never revives an older thermometer.
    for(const s of stations){
        if(!s?.id||!finite(s.time)||s.time>at||at-s.time>30*minute)continue;
        const prev=latest.get(s.id);
        if(!prev||s.time>prev.time||s.time===prev.time&&s.tempUse!=='reference')latest.set(s.id,s);
    }
    for(const s of latest.values()){
        const {lon,lat,alt,name,source,time}=s,temp=s.values?.temp,rh=s.values?.humidity;
        if(s.tempUse!=='reference'||!validPosition(lon,lat)||!finite(alt)||alt<100||alt>4900||
            !finite(temp)||Math.abs(temp)>55)continue;
        const humidity=finite(rh)&&rh>0&&rh<=100?rh:null;
        const site={lon,lat,z:alt,cos:Math.cos(lat*rad),age:at-time,wet:wetBulb(temp,humidity,alt),
            station:{name,source,time,temp,alt,humidity}};
        if(relief){
            const i=relief.indexAt(lon,lat);
            if(i<0)continue;
            site.x=i%relief.grid.width;
            site.y=Math.floor(i/relief.grid.width);
        }
        const dy=5/(earth*rad),dx=dy/Math.cos(Math.min(89.9,Math.abs(lat)+dy)*rad);
        for(let y=cell(lat-dy);y<=cell(lat+dy);y++)for(let x=cell(lon-dx);x<=cell(lon+dx);x++){
            const k=key(x,y);
            if(!cells.has(k))cells.set(k,[]);
            cells.get(k).push(site);
        }
        // A separate neighbourhood is used for corroboration only. No
        // single distant sensor represents the temperature on another slope.
        const moist=finite(site.wet),value=moist?site.wet:temp;
        site.direction=value<=(moist?.8:.25)?1:moist&&value>=2.2?-1:0;
        site.strength=(1-site.age/(45*minute))*(moist?1:.7);
        if(site.direction&&lat>45&&lat<47&&lon>5&&lon<8){
            // Index overlapping elevation bands as well as coordinates.
            // The final physical cutoffs still use the unrounded heights.
            const low=Math.floor((alt-225)/250),high=Math.floor((alt+225)/250);
            for(let y=cell(lat-.17);y<=cell(lat+.17);y++)for(let x=cell(lon-.24);x<=cell(lon+.24);x++){
                for(let z=low;z<=high;z++){
                    const k=key(x,y)*32+z;
                    if(!region.has(k))region.set(k,[]);
                    region.get(k).push(site);
                }
            }
        }
    }
    return cells.size?{cells,region,relief,dem}:null;
}

// Regional support requires distinct stations in a similar elevation band.
// Wet-bulb observations can support either phase. A dry reading is an upper
// bound only. Never extrapolate it to obtain a warmer valley temperature.
function agreement(index,lon,lat,alt,detail){
    const sites=index?.region?.get(key(cell(lon),cell(lat))*32+Math.floor(alt/250));
    if(!sites||sites.length<2)return null;
    let first=null,second=null,w1=0,w2=0;
    for(let i=0;i<sites.length;i++){
        const s=sites[i],dz=Math.abs(s.z-alt);
        if(dz>225)continue;
        const dx=(s.lon-lon)*77.3,dy=(s.lat-lat)*111.2,d2=dx*dx+dy*dy;
        if(d2>=324||d2<=25)continue;
        const w=(1-d2/324)*(1-(dz/225)**2)*s.strength;
        if(w<.04||w<=w2)continue;
        if(first&&Math.abs(s.lon-first.lon)<.003&&Math.abs(s.lat-first.lat)<.002){
            if(w>w1){first=s;w1=w;}
            continue;
        }
        if(w>w1){second=first;w2=w1;first=s;w1=w;}
        else{second=s;w2=w;}
    }
    if(!second||first.direction!==second.direction||w1+w2<.20)return null;
    // Blend only measured humidities. An uninstrumented dry-bulb reading
    // may support snow, but must never become a synthetic wet-bulb value.
    const a=finite(first.wet)?w1:0,b=finite(second.wet)?w2:0;
    const tw=a+b?((a?a*(first.wet+.005*(first.z-alt)):0)+
        (b?b*(second.wet+.005*(second.z-alt)):0))/(a+b):NaN;
    return {tw,direction:first.direction,stations:detail?[first.station,second.station]:null};
}

// Keep the raw model level for display. A bounded local correction is
// permitted only with a consistent surface signal and independent support.
// These are diagnostic margins, not an observed melting-layer altitude.
function refine(line,alt,model,peer,peerLine,mask,ice,best,close,index,lon,lat,detail){
    const observed=best?.wet,measured=finite(observed);
    const dry=best&&!measured?best.station.temp:NaN;
    let probe=measured?observed:dry<=.25?dry:model;
    let direction=sign(probe);
    const raw=line,near=finite(raw)&&Math.abs(raw-alt)<=425;
    const wet=measured?observed:model;
    let nearby=null,opposed=false;
    if(!best&&index&&(near||!finite(raw))){
        nearby=agreement(index,lon,lat,alt,detail);
        opposed=!!nearby&&!!direction&&nearby.direction!==direction;
        if(nearby&&!opposed){
            if(finite(nearby.tw))probe=finite(model)?.55*nearby.tw+.45*model:nearby.tw;
            direction=sign(probe);
        }
    }
    const conflict=opposed||direction&&(sign(model)===-direction||
        (sign(peer)===-direction&&!close)||dry>=4&&direction>0);
    const consensus=direction&&sign(model)===direction&&sign(peer)===direction;
    const local=!!best&&(measured||dry<=.25);
    const rv=mask===1&&direction===1;
    let width=finite(wet)?100:200;
    if(wet<=-1||wet>=3.5)width=75;
    if(close&&(observed<=0||dry<=-1||observed>=3||dry>=4&&model>=1.8))width=40;
    let kind='unknown';
    if(!finite(raw)){
        // Without a model snow line, never invent a numeric altitude.
        if(!ice&&!conflict&&rv&&(nearby||close&&local))kind='snow';
        else if(!ice&&mask===2&&close&&measured&&observed>=3)kind='rain';
    }else{
        // A second ICON run is corroboration, not another thermometer.
        // In particular, warm layers or opposing thermal evidence preclude
        // a confident inversion of the forecast at ground level.
        if(near&&direction&&!ice&&!conflict&&(local||nearby||consensus||rv&&sign(model)===1)){
            const thermal=alt+((local&&!measured?Math.max(-.5,dry):probe)-1.3)/.006;
            const otherAgrees=direction*(alt-peerLine)>0;
            const supported=local||nearby;
            const maxShift=supported?(close?280:225):consensus?165:110;
            const trust=local?(close?.87:.70):nearby?.69:consensus?.52:.35;
            const weight=Math.min(.92,trust+(rv?.08:0)+(consensus&&otherAgrees?.05:0));
            // Taper the correction where the raw level is already far
            // enough from the ground to give a stable, matching diagnosis.
            const taper=Math.max(0,Math.min(1,(220-direction*(alt-raw))/120));
            const delta=(thermal-raw)*weight*taper;
            // Preserve a stronger, already concordant model diagnosis.
            if(direction*delta<0)line+=Math.max(-maxShift,Math.min(maxShift,delta));
            width=Math.min(width,supported?55:consensus?70:90);
        }
        const snow=alt>line;
        const inconsistent=snow?wet>.8||model>=1.8||dry>=4:wet<1.8||model<=.8||dry<1.8;
        const split=Math.abs(alt-raw)<300&&finite(peerLine)&&(alt-peerLine)*(alt-raw)<0&&
            Math.abs(raw-peerLine)>300&&!local&&!nearby&&!consensus;
        const uncertain=opposed||nearby&&!direction||near&&local&&conflict;
        kind=ice||inconsistent||uncertain||split||Math.abs(alt-line)<=width?'transition':snow?'snow':'rain';
    }
    return detail?{kind,line,raw,wet,station:best?.station??null,nearby:nearby?.stations??null,peerLine,mask,ice}:kind;
}
function sign(t){return t<=.8?1:t>=1.8?-1:0;}

function assess(line,alt,wet,index,lon,lat,detail=false,alpine=false,peer=NaN,peerLine=NaN,mask=0,ice=false){
    if(!finite(alt)||alt< -500||alt>9000||!alpine&&(!finite(line)||line< -3000||line>8000))
        return detail?{kind:'unknown',station:null,wet:NaN}:'unknown';
    const model=finite(wet)&&wet>=-70&&wet<=55?wet:NaN;
    const candidates=index&&validPosition(lon,lat)&&index.cells.get(key(cell(lon),cell(lat)));
    let best=null,score=Infinity,close=false;
    if(candidates){
        const field=index.relief,i=field?field.indexAt(lon,lat):0;
        const cos=Math.cos(lat*rad);
        for(let n=0;i>=0&&n<candidates.length;n++){
            const s=candidates[n],dz=Math.abs(alt-s.z);
            if(dz>150)continue;
            // Squared chord distance (km²), sub-millimetre error at 5 km.
            const d2=4*earth*earth*(Math.sin((lat-s.lat)*rad/2)**2+
                cos*s.cos*Math.sin((lon-s.lon)*rad/2)**2);
            if(d2>25)continue;
            const cost=d2/25+(dz/150)**2+(s.age/(60*minute))**2;
            if(cost>=score)continue;
            if(field&&field.separated(index.dem,s,i%field.grid.width,Math.floor(i/field.grid.width),alt))continue;
            best=s;score=cost;close=d2<=4&&dz<=75&&s.age<=15*minute;
        }
    }
    if(alpine)return refine(finite(line)&&line>=-3000&&line<=8000?line:NaN,alt,model,peer,peerLine,mask,ice,
        best,close,index,lon,lat,detail);
    // ICON's snowfall_height is tied to a 1.3 °C wet bulb. The margins
    // below are display heuristics. Neither a cold pool under a warm layer
    // nor a warm slope alone can move the model snow line across the pixel.
    const observed=best?.wet,tw=finite(observed)?observed:model;
    const dry=best&&!finite(observed)?best.station.temp:NaN;
    const snow=alt>line;
    // A dry thermometer bounds the wet bulb from above only. A warm dry
    // reading can cast doubt on snow but cannot by itself confirm rain.
    const conflict=snow ? tw>.8||model>=1.8||dry>=4 : tw<1.8||model<=.8||dry<1.8;
    const strong=close&&(snow ? observed<=0||dry<=-1 : observed>=3||(dry>=4&&model>=1.8));
    let width=100;
    if(strong)width=40;
    else if(!finite(tw))width=200;
    else if(tw<=-1||tw>=3.5)width=75;
    const kind=conflict||Math.abs(alt-line)<=width?'transition':snow?'snow':'rain';
    return detail?{kind,station:best?.station??null,wet:tw}:kind;
}
const api={stationIndex,assess};
if(typeof module==='object'&&module.exports)module.exports=api;else root.RadarPhase=api;
})(globalThis);
