/* Local temperature calibration. This endpoint receives no location.
   A failed or outdated report always leaves the ordinary blend usable. */
(function(root){
    'use strict';
    const hour=3600000,cacheKey='forecast-learning-v1',finite=Number.isFinite;
    const clamp=(n,m)=>Math.max(-m,Math.min(m,n));
    let report=null,config,next=0,pending=null;
    function fresh(value){
        if(value?.version!==1||!/^\d{4}-\d{2}-\d{2}$/.test(value.through))return false;
        const age=Math.floor(Date.now()/(24*hour))-Date.parse(value.through)/(24*hour);
        return age>=1&&age<=5;
    }
    function leaf(p){
        return p==null||Number.isInteger(p.k)&&p.k>=0&&p.k<=4&&finite(p.bias)&&Math.abs(p.bias)<=1;
    }
    function valid(p){
        return leaf(p)||p?.k===undefined&&(p?.day||p?.night)&&leaf(p.day)&&leaf(p.night);
    }
    function accept(value){
        if(!fresh(value)||!Array.isArray(value.sites)||value.sites.length>45||!value.sites.length||
            new Set(value.sites.map(s=>s?.id)).size!==value.sites.length||
            !value.sites.every(s=>/^74\d{6}$/.test(s?.id)&&[s.lat,s.lon,s.z].every(finite)&&
                s.lat>=45.5&&s.lat<=46.6&&s.lon>=5.7&&s.lon<=7.2&&s.z>=200&&s.z<=4900&&
                valid(s.t1)&&valid(s.t3))||fresh(report)&&value.through<report.through)return false;
        report=value;
        return true;
    }
    function init(options){
        config=options;
        const entry=config.storage.get(cacheKey,null);
        if(accept(entry?.value)&&finite(entry.time)&&entry.time<=Date.now())next=entry.time+6*hour;
        return refresh();
    }
    function refresh(){
        if(!config||pending||Date.now()<next)return pending;
        const {service,fetchJSON,storage}=config;
        next=Date.now()+hour/4;
        pending=Promise.resolve().then(()=>fetchJSON(service.base+'meteo74-learning',undefined,5000,service.headers))
            .then(value=>{
                if(!accept(value))return;
                const time=Date.now();
                next=time+6*hour;
                storage.set(cacheKey,{time,value});
            }).catch(()=>{}).finally(()=>{pending=null;});
        return pending;
    }
    // A close point across a ridge or down in a different valley does not
    // represent the site. Require terrain along the path beyond 800 metres.
    function match(point,z){
        const {lat,lon}=point??{};
        if(!fresh(report)||![lat,lon,z].every(finite))return null;
        let result=null;
        for(const site of report.sites){
            const dy=site.lat-lat,dx=site.lon-lon;
            const km=Math.hypot(dy*111.2,dx*77.25),height=Math.abs(site.z-z);
            if(km>=10||height>=150)continue;
            const scale=(1-(km/10)**2)*(1-height/150);
            if(scale<.1||scale<=(result?.scale??0))continue;
            const steps=Math.max(2,Math.ceil(km/.4));
            let clear=true;
            for(let i=1;i<steps;i++){
                const v=root.MeteoTerrain?.sample?.(lat+dy*i/steps,lon+dx*i/steps,9)?.z;
                if(!finite(v)?km>.8||height>40:v>Math.max(site.z,z)+150||v<Math.min(site.z,z)-150){
                    clear=false;break;
                }
            }
            // Respect a closer station where validation rejected the change.
            if(clear)result={site,scale};
        }
        return result;
    }
    function needsArpege(points,altitude){
        return fresh(report)&&points.some(p=>report.sites.some(s=>s.t3?.k===0&&
            Math.hypot((s.lat-p.lat)*111.2,(s.lon-p.lon)*77.25)<10&&
            (!finite(altitude(p))||Math.abs(altitude(p)-s.z)<150)));
    }
    // Approximate solar elevation for twilight blending only. The reported
    // time is UTC, so a change of civil clock cannot shift the local phases.
    function daylight(seconds,lat,lon){
        const t=new Date(seconds*1000),r=Math.PI/180;
        const day=(t.getTime()-Date.UTC(t.getUTCFullYear(),0,1))/86400000;
        const dec=-23.44*r*Math.cos(2*Math.PI*(day+10)/365.25);
        const h=(seconds%86400/240+lon-180)*r;
        const sun=Math.sin(lat*r)*Math.sin(dec)+Math.cos(lat*r)*Math.cos(dec)*Math.cos(h);
        return Math.max(0,Math.min(1,(sun+.10)/.26));
    }
    function adjust(match,j,base,values,time){
        if(!match||!finite(base)||!finite(j))return base;
        const near=j<48,p=match.site[near?'t1':'t3'];
        if(!p)return base;
        // The current reading is already used in the first six hours.
        // Taper to zero between trained leads and after the third day.
        const lead=near?Math.min(1,(j-8)/12,(44-j)/14):Math.min(1,(j-50)/14,(94-j)/14);
        if(lead<=0||!values.slice(near?0:1).every(finite))return base;
        const change=part=>part&&finite(values[part.k])?clamp(part.bias+.15*clamp(values[part.k]-base,3),1):0;
        let delta=change(p);
        if(near&&p.k===undefined&&finite(time)){
            const light=daylight(time,match.site.lat,match.site.lon);
            delta=light*change(p.day)+(1-light)*change(p.night);
        }
        return base+match.scale*lead*delta;
    }
    const api={init,refresh,match,needsArpege,adjust,daylight};
    if(typeof module==='object'&&module.exports)module.exports=api;
    else root.MeteoLearning=api;
})(globalThis);
