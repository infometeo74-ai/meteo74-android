// Direct sun relative to an unobstructed horizontal surface. Use only
// the bundled terrain so the same site keeps its exposure at every zoom.
(function(root){
'use strict';
const rad=Math.PI/180,turn=2*Math.PI;
const bearings=Array.from({length:36},(_,i)=>[Math.sin(i*10*rad),Math.cos(i*10*rad)]);
const distances=[320,550,850,1250,1800,2500,3500,4800,6500,9000,12500];
const sites=new Map();
function profile(site){
    const terrain=root.MeteoTerrain,{lat,lon}=site||{};
    if(!terrain?.sample||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>=90||Math.abs(lon)>180)return null;
    const key=lat+','+lon,cached=sites.get(key);
    if(cached?.sample===terrain.sample)return cached.value;
    const cos=Math.cos(lat*rad),sin=Math.sin(lat*rad);
    let complete=true;
    function height(east,north){
        const h=terrain.sample(lat+north/111200,lon+east/(111200*cos),9)?.z;
        if(Number.isFinite(h))return h;
        complete=false;
        return NaN;
    }
    const z=height(0,0);
    if(!Number.isFinite(z))return null;
    // Surface normal from a centred slope, spanning several DEM cells.
    const x=(height(-200,0)-height(200,0))/400;
    const y=(height(0,-200)-height(0,200))/400;
    if(!Number.isFinite(x)||!Number.isFinite(y))return null;
    const norm=Math.hypot(x,y,1);
    // Store the sine of the highest ridge angle along each bearing.
    const horizon=bearings.map(([e,n])=>{
        let slope=0;
        for(const d of distances){
            const h=height(e*d,n*d);
            if(Number.isFinite(h))slope=Math.max(slope,(h-z)/d);
        }
        return slope/Math.sqrt(1+slope*slope);
    });
    const value={cos,sin,lon:lon*rad,x:x/norm,y:y/norm,up:1/norm,horizon};
    // Reuse across model updates. A grid still loading can improve later.
    if(complete){
        if(sites.size>=128)sites.delete(sites.keys().next().value);
        sites.set(key,{sample:terrain.sample,value});
    }
    return value;
}

// NOAA Global Monitoring Division, General Solar Position Calculations
// https://gml.noaa.gov/grad/solcalc/solareqns.PDF . Share the position for
// the same UTC hour across sites. The time stamp ends the forecast hour.
const hours=new Map();
function position(end){
    if(hours.has(end))return hours.get(end);
    const mid=end-1800,year=new Date(mid*1000).getUTCFullYear();
    const jan=Date.UTC(year,0,1)/1000,next=Date.UTC(year+1,0,1)/1000;
    const g=turn*(mid-jan-43200)/(next-jan);
    const eq=229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)
        -.014615*Math.cos(2*g)-.040849*Math.sin(2*g));
    const decl=.006918-.399912*Math.cos(g)+.070257*Math.sin(g)
        -.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g);
    const hour=turn*((mid%86400)/86400+eq/1440-.5);
    const sun={hour,sin:Math.sin(decl),cos:Math.cos(decl)};
    if(hours.size>=512)hours.delete(hours.keys().next().value);
    hours.set(end,sun);
    return sun;
}
function exposure(site,sun,h){
    const a=sun.cos*Math.cos(h);
    const up=site.sin*sun.sin+site.cos*a;
    if(up<=0)return 0;
    const east=-sun.cos*Math.sin(h),north=site.cos*sun.sin-site.sin*a;
    const n=site.horizon.length,sector=(Math.atan2(east,north)/turn+1)*n;
    const k=Math.floor(sector),v=sector-k;
    const ridge=site.horizon[k%n]*(1-v)+site.horizon[(k+1)%n]*v;
    // Soften the transition at the skyline and suppress grazing light.
    const visible=ridge===0?1:Math.max(0,Math.min(1,.5+(up-ridge)/.06));
    const incidence=Math.max(0,site.x*east+site.y*north+site.up*up);
    return (visible*incidence-up)*Math.min(1,up/.12);
}
function factor(site,end){
    if(!site||!Number.isSafeInteger(end)||end<=0||end>253402300799)return 0;
    const sun=position(end),h=sun.hour+site.lon;
    // Three 20-minute bins capture partial shade around sunrise and sunset.
    const mean=(exposure(site,sun,h-5*rad)+exposure(site,sun,h)+exposure(site,sun,h+5*rad))/3;
    return Math.max(-1,Math.min(1,mean));
}
// Sine of the solar elevation at the midpoint of the completed UTC hour.
function solarHeight(lat,lon,end){
    const sun=position(end),phi=lat*rad;
    return Math.sin(phi)*sun.sin+Math.cos(phi)*sun.cos*Math.cos(sun.hour+lon*rad);
}
const api={profile,factor,solarHeight};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.ForecastSun=api;
})(globalThis);
