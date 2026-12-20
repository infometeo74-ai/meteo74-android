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
    const at=time*1000,latest=new Map(),cells=new Map();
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
    }
    return cells.size?{cells,relief,dem}:null;
}

function assess(line,alt,wet,index,lon,lat,detail=false){
    if(!finite(line)||line< -3000||line>8000||!finite(alt)||alt< -500||alt>9000)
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
