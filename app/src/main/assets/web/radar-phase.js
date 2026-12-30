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
const sector=angle=>Math.floor(angle*8);
const key=(x,y)=>y*8192+x;
function stationIndex(stations,time,dem){
    if(!Array.isArray(stations)||!finite(time))return null;
    const at=time*1000,latest=new Map(),cells=new Map(),region=new Map(),columns=new Map();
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
        // Keep even ambiguous and warm readings for the model-outage veto.
        // Use coarse buckets, then check the actual distance and elevation.
        if(lat>43&&lat<50&&lon>2&&lon<13){
            for(let y=sector(lat-.17);y<=sector(lat+.17);y++)for(let x=sector(lon-.26);x<=sector(lon+.26);x++){
                const k=key(x,y);
                if(!columns.has(k))columns.set(k,[]);
                columns.get(k).push(site);
            }
        }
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
    return cells.size?{cells,region,relief,dem,columns}:null;
}

// Last resort for an existing echo when weather grids and phase mask fail.
// No lapse-rate extrapolation or synthetic snow line. A second thermometer
// can corroborate an observation but cannot establish rain without humidity.
function stationPhase(index,lon,lat,alt,detail=false){
    const unknown=detail?null:NaN;
    if(!index||!validPosition(lon,lat)||!finite(alt)||alt<0||alt>4900)return unknown;
    const sites=index.columns?.get(key(sector(lon),sector(lat)));
    if(!sites||sites.length<2)return unknown;
    const terrain=index.relief,i=terrain?.indexAt(lon,lat);
    if(terrain&&i<0)return unknown;
    const scale=111.2*Math.cos(lat*rad);
    let warm=false,cold=false,best=Infinity,a,b,mix;
    for(const s of sites){
        const dz=s.z-alt;
        if(dz< -650||dz>1000)continue;
        const d2=((s.lon-lon)*scale)**2+((s.lat-lat)*111.2)**2;
        if(d2>324)continue;
        const moist=finite(s.wet),t=s.station.temp;
        // A warm layer above a cold pocket can melt falling flakes.
        if(dz>=-120&&d2<=144&&(moist?s.wet>=1.5:t>=3))warm=true;
        if(Math.abs(dz)<=150&&d2<=36&&s.direction===1)cold=true;
        if(d2>100||dz>130||!s.direction)continue;
        const snow=s.direction===1;
        if(!snow&&dz< -150||snow&&!moist&&t>0)continue;
        if(terrain&&terrain.separated(index.dem,s,i%terrain.grid.width,Math.floor(i/terrain.grid.width),alt))continue;
        for(const p of sites){
            if(p===s||((p.lon-s.lon)*scale)**2+((p.lat-s.lat)*111.2)**2<.25)continue;
            const gap=p.z-alt;
            const same=Math.abs(dz)<=150&&Math.abs(gap)<=250;
            // Mountains lacking a co-level site need cold measurements
            // both below and above, never two cold stations far overhead.
            if(!same&&!(snow&&dz<=0&&gap>=0&&gap<=650))continue;
            const dist=((p.lon-lon)*scale)**2+((p.lat-lat)*111.2)**2;
            if(dist>324||!moist&&!finite(p.wet))continue;
            if(snow?p.direction!==1:finite(p.wet)?p.direction!==-1:p.station.temp<3.5)continue;
            const score=d2+dist*.2+(dz/40)**2+(gap/90)**2;
            if(score<best){best=score;a=s;b=p;mix=snow?1:0;}
        }
    }
    if(!a||(mix?warm:cold))return unknown;
    return detail?{kind:mix?'snow':'rain',mix,alt,name:'Stations proches',
        station:a.station,nearby:[b.station]}:mix;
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
        const w=(1-d2/324)*(1-(dz/225)**2)*s.strength*ramp((d2-25)/24);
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
    const strength=ramp((w1+w2-.20)/.38)*ramp((w2-.04)/.065);
    return {tw,strength,direction:first.direction,stations:detail?[first.station,second.station]:null};
}

// The colour describes the position in a melting layer, not a measured
// fraction of flakes. Its width never changes when a thermometer drops out.
function ramp(x){
    return x<=0?0:x>=1?1:x*x*(3-2*x);
}
function snowMix(offset){return ramp((offset+140)/280);}

// Estimate the signed difference between the model snow line and the
// local wet-bulb level. Compute at weather nodes, BEFORE interpolation:
// the height of a fine terrain pixel must not switch a model on or off.
function modelShift(line,z,wet,peer,peerLine){
    if(!finite(line)||!finite(z)||!finite(wet))return 0;
    const dz=z-line,confidence=ramp((550-Math.abs(dz))/300);
    if(!confidence)return 0;
    const delta=dz+(wet-1.3)/.006;
    const other=dz+(peer-1.3)/.006;
    const agree=finite(other)?ramp(Math.sign(delta)*other/100):0;
    const opposed=finite(other)?ramp(-Math.sign(delta)*other/140):0;
    const backing=finite(peerLine)?ramp(Math.sign(delta)*(peerLine-line)/120):0;
    const weight=confidence*(.32+.20*agree+.05*backing)*(1-.9*opposed);
    const cap=90+75*agree;
    return Math.max(-cap,Math.min(cap,delta*weight));
}

// The terrain can shelter a valley. It is not evidence that cooling is
// occurring. Require a cool, wet profile and sustained model precipitation
// in light winds. Only reinforce cooling already supported by that profile.
function valleyCooling(shift,wet,wind,sustained,shelter){
    if(!(shift<0&&shelter>0&&wet<1.6&&wet> -1.5&&wind>=0&&wind<15&&sustained>.5))return 0;
    const support=shelter*ramp((1.6-wet)/.8)*ramp((wet+1.5)/1.5)*
        ramp((15-wind)/10)*ramp((sustained-.5)/1.5);
    return Math.min(60,-shift*.65)*support;
}

function refine(raw,alt,model,peer,peerLine,mask,ice,best,close,index,lon,lat,detail,context,numeric,localWeight,anchor){
    const observed=best?.wet,measured=finite(observed);
    const dry=best&&!measured?best.station.temp:NaN;
    const wet=measured?observed:model;
    // Test the model against the sensor at its own height. As a slope
    // climbs past a sensor, the model/sensor agreement must not flip.
    const ref=best?.z??anchor;
    const atProbe=context?.z!=null&&Math.abs(context.z-ref)>300?NaN:
        (context?.projected??model)+.006*(alt-ref);
    const otherProbe=context?.otherZ!=null&&Math.abs(context.otherZ-ref)>300?NaN:
        (context?.otherProjected??peer)+.006*(alt-ref);
    const probe=measured?observed:dry<=.25?dry:atProbe;
    const direction=sign(probe);
    const near=finite(raw)&&Math.abs(raw-alt)<550;
    const nearby=index&&(!best||localWeight<1)&&(near||!finite(raw))?agreement(index,lon,lat,anchor,detail):null;
    const local=!!best&&(measured||dry<=.25);
    const opposed=nearby&&direction&&nearby.direction!==direction&&localWeight<.5;
    const conflict=direction&&(sign(atProbe)===-direction||(sign(otherProbe)===-direction&&!close)||dry>=4&&direction>0);
    let kind='unknown',line=raw,ratio=NaN,uncertain=false,cooling=0;
    if(!finite(raw)){
        // Without a model snow line, never invent a numeric altitude.
        const cold=nearby?.direction===1&&!opposed||close&&local&&direction===1;
        if(!ice&&!conflict&&mask===1&&cold){kind='snow';ratio=1;}
        else if(!ice&&mask===2&&close&&measured&&observed>=3){kind='rain';ratio=0;}
    }else{
        let shift=context?.shift??modelShift(raw,alt,model,peer,peerLine);
        // Only a small nudge from the temperature-derived radar mask.
        // Never invert warm evidence or use its rate instead of the radar.
        const rv=mask===1&&shift<0?context?.maskWeight??1:0;
        shift+=rv*Math.max(-8,.06*shift)*ramp((165+shift)/35);
        const limit=ramp((550-Math.abs(raw-alt))/160);
        const supported=!!nearby&&!opposed&&(!best||localWeight<1);
        // A pair of independently located stations can refine the line.
        // Fade their contribution with spatial support, never count a lone
        // remote instrument as a local temperature.
        if(supported&&finite(nearby.tw)&&!ice){
            const thermal=anchor-raw+(nearby.tw-1.3)/.006;
            const target=Math.max(-225,Math.min(225,.45*shift+.55*thermal));
            const corroboration=ramp(-nearby.direction*shift/35);
            if((target-shift)*nearby.direction<0)
                shift+=(target-shift)*nearby.strength*limit*corroboration*(1-localWeight);
        }
        // Keep local measurements dominant. A warm, dry reading with no RH
        // is not a wet-bulb measurement and cannot establish rain by itself.
        if(best&&conflict)shift*=1-localWeight*limit;
        else if(local&&near&&!ice){
            const target=best.z-raw+((measured?observed:Math.max(-.5,dry))-1.3)/.006;
            const bounded=Math.max(-280,Math.min(280,target));
            const trust=localWeight*limit*(measured?.87:.60);
            shift+=(bounded-shift)*trust;
        }
        if(context?.cooling>0&&shift<0&&!opposed&&!conflict&&!ice){
            const warmth=measured?ramp((1.6-observed)/.8):dry>=3?0:1;
            // Do not count the same cooling twice if a local observation
            // has already put the limit below the model's cooled estimate.
            cooling=Math.max(0,Math.min(context.cooling,shift-context.shift+context.cooling))*warmth;
            shift-=cooling;
        }
        line=context?.surface??(raw+shift);
        if(numeric==='level')return line;
        ratio=snowMix(alt-line);
        // Mixed precipitation and contradictory evidence are different.
        // Keep the continuous tint at the terrain. A categorical warning
        // never draws a contour of its own.
        const split=Math.abs(alt-raw)<300&&finite(peerLine)&&(alt-peerLine)*(alt-raw)<0&&
            Math.abs(raw-peerLine)>300&&!local&&!nearby&&sign(model)!==sign(peer);
        const comparable=best&&Math.abs(best.z-alt)<=150;
        uncertain=!!(ice||opposed||split||local&&localWeight>.25&&conflict||
            (ratio>=.85&&(model>=2.2||comparable&&(dry>=4||observed>=2.2)))||
            (ratio<=.15&&(model<=.4||comparable&&(dry<=.25||observed<=.4))));
        kind=uncertain?'transition':ratio>=.85?'snow':ratio<=.15?'rain':'transition';
    }
    if(numeric)return ratio;
    return detail?{kind,line,raw,wet,mix:ratio,uncertain,cooling,wind:context?.wind,sustained:context?.sustained,
        station:best?.station??null,nearby:!best?nearby?.stations??null:null,peerLine,mask,ice}:kind;
}
function sign(t){return t<=.8?1:t>=1.8?-1:0;}

function assess(line,alt,wet,index,lon,lat,detail=false,alpine=false,peer=NaN,peerLine=NaN,mask=0,ice=false,context=null,numeric=false){
    if(!finite(alt)||alt< -500||alt>9000||!alpine&&(!finite(line)||line< -3000||line>8000))
        return numeric?NaN:detail?{kind:'unknown',station:null,wet:NaN}:'unknown';
    const model=finite(wet)&&wet>=-70&&wet<=55?wet:NaN;
    const candidates=index&&validPosition(lon,lat)&&index.cells.get(key(cell(lon),cell(lat)));
    // Correct a column's melting layer, not a series of independent
    // 150 m bands on a mountainside. Outside that layer retain the
    // observation nearest to the surface for the point reading.
    const layer=alpine&&finite(line)&&Math.abs(line-alt)<=425;
    const anchor=layer?line+.5*(context?.shift??0):alt;
    let best=null,score=Infinity,close=false,localWeight=0;
    if(candidates){
        const field=index.relief,i=field?field.indexAt(lon,lat):0;
        const cos=Math.cos(lat*rad);
        for(let n=0;i>=0&&n<candidates.length;n++){
            const s=candidates[n],dz=Math.abs(anchor-s.z),radius=layer?340:150;
            if(dz>radius)continue;
            // Squared chord distance (km²), sub-millimetre error at 5 km.
            const d2=4*earth*earth*(Math.sin((lat-s.lat)*rad/2)**2+
                cos*s.cos*Math.sin((lon-s.lon)*rad/2)**2);
            if(d2>25)continue;
            const cost=d2/25+(dz/radius)**2+(s.age/(60*minute))**2;
            if(cost>=score)continue;
            if(field&&field.separated(index.dem,s,i%field.grid.width,Math.floor(i/field.grid.width),
                layer?index.dem[i]&32767:alt))continue;
            if(alpine)localWeight=ramp((25-d2)/21)*ramp((radius-dz)/(layer?200:105))*ramp((31-s.age/minute)/16);
            best=s;score=cost;close=d2<=4&&dz<=75&&s.age<=15*minute;
        }
    }
    if(alpine)return refine(finite(line)&&line>=-3000&&line<=8000?line:NaN,alt,model,peer,peerLine,mask,ice,
        best,close,index,lon,lat,detail,context,numeric,localWeight,anchor);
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
const api={wetBulb,stationIndex,stationPhase,assess,snowMix,modelShift,valleyCooling};
if(typeof module==='object'&&module.exports)module.exports=api;else root.RadarPhase=api;
})(globalThis);
