(function(root) {
    'use strict';
    const C=typeof module==='object'&&module.exports?require('./core.js'):root.MeteoCore;
    const models=['meteofrance_arome_france','icon_seamless','gfs_seamless'],names=['AROME','ICON','GFS'];
    const fields=['cloud_cover','cloud_cover_low','cloud_cover_mid','cloud_cover_high','relative_humidity_2m'];
    const percent=v=>C.finite(v)&&v>=0&&v<=100;
    const [arome,icon,gfs]=models,ch1='meteoswiss_icon_ch1',ch2='meteoswiss_icon_ch2',ifs='ecmwf_ifs025';
    const arpege='meteofrance_arpege_europe';
    const skyIds=[...models,ch1,ch2,ifs],hd='meteofrance_arome_france_hd';
    const extra=['wet_bulb_temperature_2m','snowfall_height','freezing_level_height','sunshine_duration','temperature_2m','precipitation','weather_code','snowfall','rain','showers','wind_speed_10m','wind_gusts_10m','cape'];
    // Never mix the timing, phase or amount of a shower between models.
    // Cloud cover can also be compared when a precipitation field is missing.
    const sky=['precipitation','weather_code','snowfall','rain','showers',...fields.slice(0,4)];
    const ramp=(lead,from,to)=>Math.max(0,Math.min(1,(to-lead)/(to-from)));
    // A lower confidence at longer leads is distinct from the expiry
    // of CH2. The remaining wet members still see the same valley.
    const valleyWeight=lead=>.75+.25*ramp(lead,72,216);
    // Relative regional priorities, not skill scores. ICON seamless can
    // change grid as the lead grows. CH1 and CH2 share a single budget.
    // The global models retain a say even at very short lead times.
    // The last run can end a few hours earlier than its nominal horizon.
    // Don't infer expiry from an isolated gap or from a shortened request.
    function horizons(m){
        const end=(id,limit)=>{
            if(m.time.length<=limit)return limit;
            let j=limit;
            while(j>0&&!['cloud_cover','temperature_2m','precipitation'].some(k=>C.finite(m[k+'_'+id]?.[j])))j--;
            return j||limit;
        };
        return {fr:end(arome,48),one:end(ch1,33),two:end(ch2,120)};
    }
    function profile(j,ends){
        const near=ramp(j,ends.fr-12,ends.fr),swiss=ramp(j,ends.two-24,ends.two);
        const global=8+6*(1-near)+16*(1-swiss);
        return {ch1:.8*ramp(j,ends.one-9,ends.one),
            backing:[near,1,1,swiss,1],weights:[26*near,22+8*(1-near)+10*(1-swiss),global,(42-6*near)*swiss,global]};
    }
    function families(values,profile){
        const [fr,de,us,one,two,eu]=values;
        const ch=C.finite(one)&&C.finite(two)?two+(one-two)*profile.ch1:one??two;
        const entries=[];
        let sum=0;
        [fr,de,us,ch,eu].forEach((value,k)=>{
            const weight=profile.weights[k];
            if(C.finite(value)&&weight>0){entries.push({value,weight,index:k});sum+=weight;}
        });
        // Redistribute missing weights without letting a lone available
        // regional family drown out the others. Never count either grid twice.
        const limit=entries.length===2 ? .60 : .50;
        const top=entries.length>1&&entries.find(e=>e.weight>sum*limit);
        for(const e of entries){
            if(top&&e!==top)e.weight*=((1-limit)/(sum-top.weight));
            else if(!top)e.weight/=sum;
        }
        if(top)top.weight=limit;
        return entries;
    }
    function weighted(entries,margin=Infinity){
        // Bound only the isolated tails. Two families on the same side of
        // a disagreement keep their full influence, including the fine grids.
        let min=-Infinity,max=Infinity;
        if(entries.length>=3&&C.finite(margin)){
            const ordered=entries.map(e=>e.value).sort((a,b)=>a-b);
            min=ordered[1]-margin;
            max=ordered[ordered.length-2]+margin;
        }
        return entries.reduce((s,e)=>s+e.weight*Math.max(min,Math.min(max,e.value)),0);
    }
    function cloudReadings(m,u,j){
        return skyIds.map(id=>{
            const key='cloud_cover_'+id,v=m[key]?.[j];
            if((id===arome&&j>48)||(id===ch1&&j>33))return null;
            return percent(v)&&(!u[key]||u[key]==='%')?v:null;
        });
    }
    function skyVote(h,i,m,u,j,covers,votes,weights){
        if(votes.length<2)return false;
        (h.comparedSky??=[])[i]=true;
        // Sunshine totals end at the next timestamp. Use precisely that
        // interval for this hour, regardless of the following hour's sky.
        const next=m.time[j+1];
        const consecutive=C.finite(next)?next===m.time[j]+3600:
            typeof next==='string'&&Date.parse(next+'Z')-Date.parse(m.time[j]+'Z')===3600000;
        const durations=skyIds.map((id,k)=>{
            const key='sunshine_duration_'+id,v=m[key]?.[j+1];
            if(!consecutive||!C.finite(covers[k])||u[key]!=='s'||!C.finite(v)||v<0||v>3600)return null;
            return v;
        });
        const seconds=families(durations,weights);
        if(seconds.length>=2)(h.skySunshine??=[])[i]=weighted(seconds,600);
        const code=h.weather_code?.[i];
        // Fog, precipitation (including traces), icing and thunderstorms
        // retain their actual model record. A cloud vote isn't a rain vote.
        if(![0,1,2,3].includes(code)||C.wetHour(h,i)||!Array.isArray(h.cloud_cover))return true;
        const total=Math.round(weighted(votes,20));
        h.cloud_cover[i]=total;
        // Use the same contributing families for the cloud layers. If too
        // few report a layer, don't transplant it from a dissenting model.
        for(const field of ['cloud_cover_low','cloud_cover_mid','cloud_cover_high']){
            if(!Array.isArray(h[field]))continue;
            const layer=families(skyIds.map((id,k)=>{
                const key=field+'_'+id,v=m[key]?.[j];
                return C.finite(covers[k])&&percent(v)&&v<=covers[k]+8&&(!u[key]||u[key]==='%')?v:null;
            }),weights);
            h[field][i]=layer.length>=2?Math.min(total,Math.round(weighted(layer,20))):null;
        }
        // Split forecasts yield an intermediate sky. A brief clearance is
        // allowed even between two overcast hours if confirmed at that time.
        const clear=votes.filter(e=>e.value<=20);
        const direct=h.skySunshine?.[i];
        // Cover is a snapshot. A mostly overcast sky can still break up
        // within the hour. Require independent, simultaneous evidence and
        // keep the weight of missing sunshine reports out of the support.
        if(total>=85&&h.is_day?.[i]===1&&seconds.length>=2){
            const support=families(covers.map((v,k)=>C.finite(v)?Number(durations[k]>=900):null),weights);
            // Ask for a majority under a dense deck or with a minority
            // rain signal. Never change the rain signal or the WMO code here.
            const strict=total>=90||C.hasLowCloudLayer(total,h.cloud_cover_low?.[i])||h.disputedRain?.[i];
            if(support.filter(e=>e.value>=.5).length>=2&&weighted(support)>=(strict ? .55 : .40)&&
               Math.min(direct,weighted(seconds))>=(strict?1800:1200)){
                (h.sunThroughCloud??=[])[i]=true;
            }
        }
        const fullSun=clear.length>=2&&clear.reduce((s,e)=>s+e.weight,0)>.5&&!h.disputedRain?.[i]&&
            !(h.is_day?.[i]===1&&C.finite(direct)&&direct<600);
        h.weather_code[i]=C.drySkyCode(total,fullSun);
        return true;
    }
    // Compare occurrence separately from amount. Keep the chosen record
    // intact, including phase, clouds and WMO code. Never average rain and
    // snow, manufacture a probability or modify the radar alert here.
    function precipitationSource(h,i,read,complete,weights){
        let source=complete[0];
        if(!source)return;
        const wet=id=>['precipitation','rain','showers','snowfall'].some(key=>read(key,id)>0);
        const plain=code=>[0,1,2,3,51,53,55,61,63,65,80,81,82].includes(code);
        const liquid=id=>plain(read('weather_code',id))&&
            read('snowfall',id)===0&&read('precipitation',id)>0;
        const ordinary=id=>[0,1,2,3].includes(read('weather_code',id));
        const dry=id=>ordinary(id)&&!wet(id);
        // A liquid WMO code without any measured amount in the forecast
        // interval is not enough on its own to describe a rainy day.
        if(!wet(source)&&!ordinary(source)&&plain(read('weather_code',source)))
            source=complete.find(dry)??source;
        const byFamily=fn=>families(skyIds.map(id=>complete.includes(id)?fn(id):null),weights);
        const support=byFamily(id=>wet(id)?1:dry(id)?0:null);
        const count=support.length,rain=weighted(support);
        // Require independent support before replacing dry weather. The
        // 45–55 % band favours keeping the underlying forecast uncertain.
        const confirmed=count>=2&&rain>=.55&&support.filter(e=>e.value>.5).length>=2;
        const baseWet=C.wetHour(h,i),baseOrdinary=plain(h.weather_code?.[i]);
        const disputed=count>=2&&rain>0&&!confirmed&&baseOrdinary&&!baseWet&&complete.some(liquid);
        if(disputed&&(dry(source)||liquid(source))){
            // A minority rain scenario remains visible as uncertainty.
            (h.disputedRain??=[])[i]=true;
            return complete.find(dry);
        }
        if(dry(source)){
            // A single replacement cannot reverse a primary forecast.
            if(count<2)return;
            if(confirmed)source=complete.find(wet);
            else if((baseWet||!baseOrdinary)&&(count<3||rain>.45))return;
        }else if(liquid(source)&&count<2&&baseOrdinary&&!baseWet)return;
        if(!source||!wet(source))return source;
        // Only temper outliers among comparable liquid precipitation
        // forecasts. Leave thunderstorms, ice, snow and mixed phases alone.
        if(!liquid(source))return source;
        if(confirmed){
            // Choose one native high-resolution record, including its code.
            // As CH1 winds down CH2 takes over the Swiss contribution.
            const preferred=weights.ch1>.5?[ch1,arome,ch2,icon]:[ch2,arome,icon,ch1];
            source=preferred.find(id=>complete.includes(id)&&liquid(id))??source;
        }
        const amounts=byFamily(id=>liquid(id)?read('precipitation',id):null);
        if(amounts.length<3)return source;
        const typical=weighted(amounts,0),amount=read('precipitation',source);
        if(Math.abs(amount-typical)<=1||Math.max(amount,typical)<=3*Math.min(amount,typical))return source;
        const distance=id=>Math.abs(read('precipitation',id)-typical);
        return complete.filter(liquid).reduce((a,b)=>distance(b)<distance(a)?b:a,source);
    }
    const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
    // Keep the existing relief metric for the regional blend. Only a
    // floor with opposing, higher flanks can retain a cold air mass.
    function landform(site,z){
        const {lat,lon}=site||{},terrain=root.MeteoTerrain;
        const none={relief:0,basin:0,rim:0};
        if(!terrain?.sample||![lat,lon,z].every(C.finite))return none;
        const unit=111.2*Math.cos(lat*Math.PI/180);
        const local=terrain.sample(lat,lon,9)?.z;
        let floor=local,rim=0,enclosure=0,relief=0;
        for(let n=0;n<6;n++){
            let sides=0;
            for(const km of [1,2,2.5,4]){
                const dy=km*Math.sin(n*Math.PI/6)/111.2,dx=km*Math.cos(n*Math.PI/6)/unit;
                const a=terrain.sample(lat+dy,lon+dx,9)?.z,b=terrain.sample(lat-dy,lon-dx,9)?.z;
                if(!C.finite(a)||!C.finite(b))continue;
                if(km===2||km===4)relief=Math.max(relief,Math.min(a,b)-z,z-Math.max(a,b));
                if(km!==2)sides=Math.max(sides,Math.min(a,b)-local);
                if(km===1)floor=Math.min(floor,a,b);
            }
            rim=Math.max(rim,sides);
            enclosure+=smooth((sides-170)/450);
        }
        const basin=C.finite(local)&&Math.abs(local-z)<=130?
            smooth((rim-170)/450)*smooth(1-(local-floor)/180)*(.4+.6*smooth(enclosure/4)):0;
        return {relief:Math.max(0,Math.min(1,(relief-150)/550)),basin,rim};
    }

    // Only the lag of a pre-existing, sheltered cold layer is modelled.
    // Charge it in sub-zero hours. Keep a lagged floor temperature and
    // erode the layer during warming, especially in wind, sun or warm rain.
    // A cold but steady forecast gets no further temperature subtraction.
    function valleyCooling(data,comparison,basin,start,site,past){
        const h=data.hourly,u=data.hourly_units,m=comparison?.hourly,mu=comparison?.hourly_units;
        const out=[];
        if(!basin||!C.finite(start)||u?.temperature_2m!=='°C')return out;
        const first=h.time.indexOf(start);
        if(first<0)return out;
        const offset=m?h.time.indexOf(m.time[0]):-1,ends=m&&horizons(m);
        const valid=(v,min,max)=>C.finite(v)&&v>=min&&v<=max;
        // A new civil day starts with an empty primary history. Reuse
        // only contiguous, elapsed inputs at exactly this point and height.
        // Never feed back a corrected forecast or a future temperature.
        const key=site&&[site.lat,site.lon,data.elevation].join(',');
        const prior=key&&past?.key===key&&Array.isArray(past.rows)?past.rows.slice(-13):[];
        const rows=[];
        let lag=null,reserve=0;
        function advance(i,t,mixing){
            const lead=i-first;
            if(lead<=0)rows.push([start+lead*3600,t,mixing]);
            if(lag===null||t<lag)lag=t;
            const survival=(1-mixing)*(1-.55*smooth((t-2)/6));
            const gap=Math.min(3.5,Math.max(0,t-lag));
            const delta=basin*reserve*survival*gap*valleyWeight(lead);
            if(lead>0&&delta>0)out[i]=Math.round(delta*10)/10;
            const charge=smooth(-t/2);
            reserve=survival*(charge*(.27+.73*reserve)+(1-charge)*.92*reserve);
            lag+=Math.max(0,t-lag)*(.10+.90*mixing);
        }
        for(let i=first-12;i<h.time.length&&i<=first+240;i++){
            const stamp=start+(i-first)*3600;
            if(i<0){
                const r=prior.find(v=>Array.isArray(v)&&v[0]===stamp);
                if(r&&valid(r[1],-65,55)&&valid(r[2],0,1))advance(i,r[1],r[2]);
                else {lag=null;reserve=0;}
                continue;
            }
            const t=h.temperature_2m?.[i],j=i-offset;
            if(h.time[i]!==stamp||!valid(t,-65,55)){lag=null;reserve=0;continue;}
            const read=(key,unit,limit)=>u[key]===unit&&valid(h[key]?.[i],0,limit)?h[key][i]:null;
            let wind=read('wind_speed_10m','km/h',320);
            if(m&&offset>=0&&j>=0&&m.time[j]===h.time[i]){
                const speeds=skyIds.map(id=>{
                    if(id===ch1&&j>=ends.one)return null;
                    const key='wind_speed_10m_'+id,fine=key+'_hd';
                    if(id===arome&&mu?.[fine]==='km/h'&&valid(m[fine]?.[j],0,320))return m[fine][j];
                    return mu?.[key]==='km/h'&&valid(m[key]?.[j],0,320)?m[key][j]:null;
                });
                const group=families(speeds,profile(j,ends));
                if(group.length)wind=Math.max(wind??0,weighted(group,6));
            }
            if(wind===null){lag=null;reserve=0;continue;}
            const quiet=smooth((18-wind)/13);
            const sun=(read('sunshine_duration','s',3600)??0)/3600;
            const rain=read('rain','mm',400)??0;
            const wash=smooth(rain/2)*smooth(t/2.5);
            const mixing=1-quiet*(1-.65*sun)*(1-.8*wash);
            advance(i,t,mixing);
        }
        if(key&&rows.length)data.valleyHistory={key,rows};
        return out;
    }

    // Estimate only the residual effect of melting in a sheltered layer.
    // Temperature can fall before the first flakes reach the village.
    // Accumulate liquid-equivalent precipitation in THIS member, using
    // earlier wet hours only. Do not mix the histories of different runs.
    const noMelt={cool:0,drop:0};
    // Keep preceding wet hours out of the forecast axis, family weights
    // and sums. If the optional prefix is missing, use the original row.
    // At H+1 the six-hour warm-advection check reaches back to H-5.
    const historySize=5,priorHours=new WeakMap();
    function withHistory(row,hours){
        const h=row?.hourly;
        if(!Array.isArray(h?.time)||h.time.length!==hours+historySize)return row;
        const past={},future={};
        for(const [key,values] of Object.entries(h)){
            if(!Array.isArray(values)){future[key]=values;continue;}
            past[key]=values.slice(0,historySize);
            future[key]=values.slice(historySize);
        }
        priorHours.set(future,past);
        return {...row,hourly:future};
    }
    const protectedWeather=code=>[56,57,66,67,77,95,96,97,99].includes(code);
    // A member sometimes supplies a freezing level but no snowline.
    // Two other wet families can corroborate that the melting layer
    // is shallow. Never borrow their rain rates or their past hours.
    function supportedLine(row,i,id,z,wet,zero){
        const h=row.hourly,u=row.hourly_units;
        const ends=horizons(h),weights=profile(i,ends);
        const votes=skyIds.map(other=>{
            if(other===id||other===ch1&&i>=ends.one||
               [ch1,ch2].includes(id)&&[ch1,ch2].includes(other))return null;
            const read=(key,unit)=>{
                const name=key+'_'+other,v=h[name]?.[i];
                return u?.[name]===unit&&C.finite(v)?v:null;
            };
            const mm=read('precipitation','mm'),tw=read('wet_bulb_temperature_2m','°C');
            const wind=read('wind_speed_10m','km/h'),top=read('freezing_level_height','m');
            const line=read('snowfall_height','m'),code=read('weather_code','wmo code');
            if(!(mm>.35&&mm<=400)||tw===null||Math.abs(tw-wet)>.8||
               wind===null||wind<0||wind>=18||code===null||protectedWeather(code)||
               top===null||Math.abs(top-zero)>150||top>z+600||line===null||
               line<z-350||line>top||line>zero)return null;
            return line;
        });
        const group=families(votes,weights);
        if(group.length<2)return null;
        const levels=group.map(e=>e.value);
        if(Math.max(...levels)>z+300||Math.max(...levels)-Math.min(...levels)>180)return null;
        // Do not let a vanishing AROME or Swiss weight grant full
        // support up to its very last hour. Require two active families.
        const support=group.map(e=>{
            if(e.index===0)return ramp(i,ends.fr-12,ends.fr);
            if(e.index!==3)return 1;
            return ramp(i,ends.two-24,ends.two)*(votes[4]===null?ramp(i,ends.one-9,ends.one):1);
        }).sort((a,b)=>b-a)[1];
        return {level:weighted(group),support};
    }
    // Native precipitation categories can change abruptly between two
    // elevations in the same grid cell. Only soften that boundary when
    // another wet family agrees, with vertical support or actual model
    // snowfall in near-freezing, weakly ventilated precipitation.
    function snowTransition(runs,weights,z,basin=0){
        // Use the member's own residual melting signal only where a
        // local lowering has already been established. The final phase
        // retains the larger response, never the sum of both shifts.
        if(basin)runs=runs.map(a=>{
            if(!(a?.cool>0&&a.lowering>0)||!C.finite(a.temp)||!C.finite(a.wet)||
               !C.finite(a.wind)||a.wind>=18)return a;
            const cool=Math.min(a.cool,1)*smooth(a.lowering/65);
            const native=C.finite(a.native)?a.native-Math.min(a.lowering,cool/.006):a.native;
            return {...a,wet:a.wet-cool,temp:a.temp-cool,native};
        });
        const shelter=a=>basin*smooth((18-a.wind)/13)*smooth((1.65-a.wet)/1.1);
        let first=0,second=0,vertical=0;
        const cold=[],proof=[],complete=[],nearZero=[],flakes=[],layers=[];
        for(const a of runs){
            if(!a||!(a.mm>.2)||!C.finite(a.snow)||a.snow<0||a.snow>400||!C.finite(a.wet)||
               !C.finite(a.temp)||!C.finite(a.wind)||!C.finite(a.code)||a.code<0||a.code>99||protectedWeather(a.code)){
                cold.push(null);proof.push(null);complete.push(null);
                nearZero.push(null);flakes.push(null);layers.push(null);continue;
            }
            // An average across an abrupt thaw can hide warm air
            // arriving at the end of the accumulation interval.
            const top=C.finite(a.zero)?Math.max(a.zero,C.finite(a.endZero)?a.endZero:a.zero)-z:null;
            const base=C.finite(a.native)?a.native-z:null;
            // In a sheltered basin a coarse-grid limit can lie above
            // the actual valley floor transition. Ease the confidence
            // ramps, keeping the 600 m warm-layer veto and the dry cut.
            const quiet=shelter(a);
            const shallow=top===null?1:smooth((600-top)/(200-120*quiet));
            const near=base===null?1:smooth((270-base+200*quiet)/140);
            // The phase can change near 0 °C even in moving air. Strong
            // ventilation weakens marginal evidence, not native snowfall.
            const ventilation=smooth((a.wind-12)/12)*Math.max(smooth((a.wet+.1)/1.2),
                smooth((a.wind-16)/14)*smooth((a.wet+.8)/.8));
            const thermal=smooth((1.85-a.wet)/.85)*smooth((2.8-a.temp)/1.4)*(1-ventilation);
            const ok=thermal*shallow*near*smooth((a.mm-.2)/(.6-.42*quiet));
            const solid=smooth(a.snow/(.7*a.mm*.25));
            const aligned=top!==null&&base!==null&&base<=top?
                smooth((240-base)/100)*smooth((235-top)/100)*smooth((1.1-a.wet)/.55):0;
            const evidence=top===null?0:Math.max(solid,smooth((a.lowering-25)/95),aligned);
            cold.push(ok);proof.push(ok*evidence);complete.push(top===null?null:ok);
            // Some wet grids retain a trace of solid water but supply
            // neither vertical field. Require independent near-zero wet
            // bulbs, appreciable rates, light wind and a compatible layer.
            const rate=ok*smooth((a.mm-.5)/1.5)*smooth((.95-a.wet)/.65)*smooth((15-a.wind)/9);
            nearZero.push(rate);
            flakes.push(rate*smooth(a.snow/.07));
            layers.push(top===null?null:shallow*near);
        }
        // CH1 and CH2 have a single vote. Discount a grid before it
        // expires, both for the second vote and for vertical evidence.
        const votes=values=>families(values,weights).map(g=>{
            const ch1Only=g.index===3&&values[4]===null;
            return g.value*weights.backing[g.index]*(ch1Only?weights.ch1/.8:1);
        });
        for(const v of votes(cold)){
            second=Math.max(second,Math.min(first,v));first=Math.max(first,v);
        }
        if(!second)return null;
        for(const v of votes(proof))vertical=Math.max(vertical,v);
        // The same humidity and rate enter several checks. Take the
        // limiting confidence once, avoiding repeated attenuation.
        const support=Math.min(1,second*1.5,vertical*1.4);
        const pair=votes(nearZero).sort((a,b)=>b-a)[1]??0;
        const trace=.85*Math.min(pair,Math.max(0,...votes(flakes)),Math.max(0,...votes(layers)));
        if(!support&&!trace)return null;
        // Outside the corroborated snowfall case, a missing freezing
        // level still requires two other profiles.
        const profiles=votes(complete).sort((a,b)=>b-a);
        return cold.map((v,k)=>{
            if(!v)return null;
            const a=runs[k],profileSupport=complete[k]===null?(profiles[1]??0)*2:1;
            const strength=Math.max(Math.min(trace,nearZero[k]),Math.min(v,support,profileSupport));
            if(!strength)return null;
            // Empirical midpoint in wet-bulb °C, shifting gradually for
            // heavier precipitation. Keep the member's own snowline.
            const centre=.65+.35*smooth((a.mm-.3)/1.7)+.3*shelter(a);
            const line=z+(a.wet-centre)/.006;
            const offset=C.finite(a.native)?Math.max(-200,Math.min(200,a.native-line)):0;
            return {strength,level:Math.max(z-115,line+.30*offset)};
        });
    }
    function valleyEffects(row,i,id,z,shape,lead,wind,wet,temp,line,zero,mm,snow,code){
        if(!shape?.basin||!C.finite(lead)||lead<=0||lead>240||!C.finite(wind)||wind>=18||
           !C.finite(temp)||temp>=5||!C.finite(wet)||wet<=-.8||wet>=4.5||
           !C.finite(mm)||mm<=.2||mm>400||!C.finite(snow)||snow<0||snow>400||
           protectedWeather(code)||C.finite(zero)&&zero>z+600||C.finite(line)&&line>z+350)return noMelt;
        const {basin,rim}=shape,h=row.hourly,u=row.hourly_units,suffix=id?'_'+id:'';
        const past=id&&priorHours.get(h),prefix=past?historySize:0;
        const value=(key,k)=>k<0?past?.[key]?.[k+prefix]:h[key]?.[k];
        function at(k,key,unit,min,max,tail=''){
            const name=key+suffix+tail,v=value(name,k);
            return u?.[name]===unit&&C.finite(v)&&v>=min&&v<=max?v:null;
        }
        const exposure=v=>smooth((18-v)/13);
        const speedAt=k=>id===arome&&at(k,'precipitation','mm',0,400,'_hd')>0?
            at(k,'wind_speed_10m','km/h',0,320,'_hd')??at(k,'wind_speed_10m','km/h',0,320):
            at(k,'wind_speed_10m','km/h',0,320);
        const speed=speedAt(i);
        if(speed===null||speed>=18)return noMelt;
        const shelter=basin*exposure(Math.max(wind,speed))*valleyWeight(lead);
        let persistence=0,rate=mm,water=0,weight=1,last=0,peakPair=0,peakWet=wet,peakHeight=0,hours=0;
        const height=C.finite(zero)?zero-z:null;
        let complete=height!==null&&height>0&&wet>0&&temp>0,mixedHistory=true;
        for(let n=0;n<=5&&n<=i+prefix;n++){
            const j=i-n,p=at(j,'precipitation','mm',0,400),cm=at(j,'snowfall','cm',0,400);
            const tw=at(j,'wet_bulb_temperature_2m','°C',-65,55),v=speedAt(j);
            const freezing=at(j,'freezing_level_height','m',-500,7000);
            const base=at(j,'snowfall_height','m',-1500,6500);
            if(h.time[i]-value('time',j)!==3600*n||!(p>.2)||cm===null||tw===null||tw>=4.5||v===null||v>=18||
                protectedWeather(at(j,'weather_code','wmo code',0,99))||
                freezing!==null&&freezing>z+600||base!==null&&base>z+350)break;
            if(tw>1.8||!cm&&(base===null||base>z+250||freezing===null||freezing>z+500))mixedHistory=false;
            if(n&&n<=3&&mixedHistory){
                rate=Math.min(rate,p);
                persistence+=[0,.45,.33,.22][n]*smooth((rate-.2)/1.8)*exposure(v);
            }
            if(freezing===null||freezing<=z||tw<=0||base!==null&&base>freezing)complete=false;
            if(!complete){
                if(!cm)break;
                continue;
            }
            // The liquid part is an upper bound on what could have
            // melted. Downweight older hours, mixing and dry intervals.
            const liquid=Math.max(0,p-cm/.7);
            hours++;
            weight*=exposure(v)*smooth((p-.2)/.6);
            water+=weight*Math.min(6,liquid);
            peakPair=Math.max(peakPair,Math.min(last,liquid));
            last=liquid;
            peakHeight=Math.max(peakHeight,freezing-z);
            peakWet=Math.max(peakWet,tw);
            weight*=.84;
        }
        // Keep the existing mixed-precipitation response when the
        // freezing level is absent. Never infer snow from missing data.
        const missing=!C.finite(line);
        const peer=missing&&id&&water&&hours>=3&&height>0&&wet>0&&wet<=2.1&&
           h['snowfall_height_'+id]?.[i]==null?supportedLine(row,i,id,z,wet,zero):null;
        if(peer)line=peer.level;
        const support=missing?peer?.support??0:1;
        const lowLine=C.finite(line)?smooth((350-(line-z))/130):1;
        const lowZero=height===null?1:smooth((600-height)/160);
        let drop=snow?(170+55*smooth((rate-1)/2))*shelter*lowLine*lowZero*
            smooth((2.8-temp)/.8)*smooth((1.8-wet)/.8)*persistence*smooth(snow/(.7*mm*.24)):0;
        if(!water||!(height>0)||!(wet>0))return drop?{cool:0,drop}:noMelt;

        // Isolated saturated column, -6 K/km, Unterstrasser & Zängl
        // (2006), Eq. 4. Only a fraction of rain can be assigned to
        // melting. Exchange with air over the valley rim weakens it.
        const layer=Math.max(200,peakHeight,peakWet/.006);
        const demand=.0000194*layer*layer;
        const barrier=smooth((rim-peakHeight)/220)*smooth((600-peakHeight)/160);
        const profile=missing ? .55+support*(.8*lowLine-.55) : lowLine;
        // A rapid rise of the freezing level after sub-zero conditions
        // signals warm advection. Do not equate its rain with melting.
        let ventilation=1;
        for(let n=1;n<=6&&n<=i+prefix;n++){
            const j=i-n,prev=at(j,'freezing_level_height','m',-500,7000);
            if(h.time[i]-value('time',j)!==3600*n||prev===null)break;
            ventilation=Math.min(ventilation,smooth((400-(zero-prev))/220));
        }
        const confidence=shelter*profile*barrier*ventilation*smooth((4.5-peakWet)/1.5);
        const fraction=Math.min(1,.38*water/demand)*Math.min(1,hours/3);
        // Subtract cooling already present in the model. Melting
        // alone cannot make the village freeze. No dry-air bonus.
        const potential=Math.max(0,peakWet-.15)*fraction;
        const residual=Math.max(0,potential-(peakWet-wet));
        const cool=confidence*residual;
        if(hours>=3&&C.finite(line)&&line<=zero){
            // A sustained stratiform event can supply the same energy as
            // a burst even if no two consecutive hours exceed 2 mm/h.
            // Use one signal, with no carry-over through a dry/windy gap.
            const burst=smooth((peakPair-2)/1.5)*smooth((mm-.2)/1.8);
            const sustained=smooth((hours-3)/2)*smooth((water-2)/4.5)*smooth((mm-.35)/1.15);
            const strength=Math.max(burst,sustained)*smooth(wet/.5)*smooth((2.7-wet)/.6);
            const near=smooth((1.65-(wet-cool))/1.1);
            // A trace of solid water must not cancel the melting of
            // the remaining precipitation. Do not add the two shifts.
            drop=Math.max(drop,confidence*support*strength*near*165*smooth((fraction-.3)/.7));
        }
        return {cool,drop};
    }

    // The automatic series can be ICON itself. It must not confirm its
    // own thunderstorm. Model agreement can straddle an hourly boundary.
    // CAPE is only a confidence check, never a trigger or an all-clear.
    function convection(data,comparison,ends){
        const h=data.hourly,m=comparison?.hourly,u=comparison?.hourly_units;
        const first=m?.time?.[0],offset=m?h.time.indexOf(first):-1;
        const now=data.current?.time??first;
        if(!C.finite(now))return;
        const energy=(a,b,k,i)=>{
            const v=a?.[k]?.[i];
            return b?.[k]==='J/kg'&&C.finite(v)&&v>=0&&v<=15000?v:null;
        };
        for(let i=0;i<h.time.length;i++){
            const t=h.time[i],code=h.weather_code?.[i];
            if(!(t>now)||![80,81,82,85,86,95].includes(code)||!C.wetHour(h,i))continue;
            const lead=(t-now)/3600,j=i-offset;
            const aligned=m&&j>0&&m.time[j]===t&&t===first+j*3600;
            const votes=[],caps=[];
            const local=energy(h,data.hourly_units,'cape',i);
            if(local!==null)caps.push(local);
            if(aligned){
                const weights=profile(j,ends);
                const signals=skyIds.map(id=>{
                    const key='weather_code_'+id;
                    if(u?.[key]!=='wmo code'||!C.finite(m[key]?.[j]))return null;
                    let level=0;
                    for(const k of [j-1,j,j+1]){
                        if(k<1||m.time[k]!==t+(k-j)*3600)continue;
                        const w=m[key][k];
                        if([95,96,97,99].includes(w))level=2;
                        else if([80,81,82,85,86].includes(w))level=Math.max(level,1);
                        const v=energy(m,u,'cape_'+id,k);
                        if(v!==null)caps.push(v);
                    }
                    return level;
                });
                for(const threshold of [1,2])
                    votes.push(families(signals.map(s=>s===null?null:Number(s>=threshold)),weights));
            }
            const [showers=[],storms=[]]=votes;
            const support=list=>list.filter(e=>e.value>0).length;
            const weak=caps.length>0&&Math.max(...caps)<200;
            if(code===95){
                if(support(storms)>=2)continue;
                // Keep near-term warnings and codes for hail, severe or
                // dry storms. If all supplementary fields are missing,
                // absence of evidence alone is not a negative vote.
                const isolated=storms.length>=2&&weighted(storms)<=.60;
                if(lead<=24||!isolated&&(!weak||lead<=48))continue;
                if(!weak&&caps.some(v=>v>=500)&&lead<=72)continue;
                (h.thunderRisk??=[])[i]=weak&&lead>48?'weak':'possible';
            }else{
                // A continuous rain/snow field can carry a stray shower
                // code. Keep genuine convective amounts and brief showers.
                if(!weak||showers.length<2||support(showers)>=2||h.showers?.[i]>0||
                   !C.wetHour(h,i-1)||!C.wetHour(h,i+1))continue;
            }
            const mm=h.precipitation?.[i];
            const snow=h.snowfall?.[i]>0||[85,86].includes(code)&&!(h.rain?.[i]>0);
            const shower=code===95&&(h.showers?.[i]>0||support(showers)>=2&&!weak);
            h.weather_code[i]=snow?(shower?mm>=2?86:85:mm>=2.5?75:mm>=1?73:71):
                shower?mm>=7.5?82:mm>=2.5?81:80:mm>=7.5?65:mm>=2.5?63:61;
        }
    }

    // Ordinary codes can be interpolated across completely dry slots.
    // Keep every trace and every hazard, and never treat a null as zero.
    function dryIntervals(data){
        const h=data.hourly;
        for(let i=0;i<h.time.length;i++){
            if(!C.finite(h.time[i])||!(h.time[i]>data.current?.time)||
               ![51,53,55,61,63,65,71,73,75,80,81,82,85,86].includes(h.weather_code?.[i])||
               !percent(h.cloud_cover?.[i]))continue;
            if(['precipitation','rain','showers','snowfall'].every(key=>h[key]?.[i]===0))
                h.weather_code[i]=C.drySkyCode(h.cloud_cover[i],false);
        }
    }
    // The WMO code and snow amount can refer to model terrain far from
    // the village. Diagnose the phase only for an existing wet interval.
    // Keep liquid equivalent and native component amounts intact.
    function localPhase(data,comparison,ends,chosen,shape,primary,changed){
        const {relief,basin}=shape;
        const h=data.hourly,z=data.elevation,m=comparison?.hourly;
        if(!C.finite(z)||z<=0||z>=5000)return;
        const first=m?.time?.[0],offset=m?h.time.indexOf(first):-1;
        const cutoff=data.current?.time;
        const bounded=(v,a,b)=>C.finite(v)&&v>=a&&v<=b;
        const clamp=x=>Math.max(-1,Math.min(1,x));
        const ice=[56,57,66,67];
        const from=(series,units,i,id='')=>{
            const read=(key,unit,a,b)=>{
                const name=id?key+'_'+id:key,arr=series[name];
                if(units?.[name]!==unit||!bounded(arr?.[i],a,b))return null;
                // Accumulation is for (t-1,t]. Smooth only adjacent samples
                // of that very same field, never an earlier precipitation.
                return i>0&&C.finite(series.time[i])&&series.time[i]-series.time[i-1]===3600&&
                    bounded(arr[i-1],a,b)?(arr[i]+arr[i-1])/2:arr[i];
            };
            const temp=read('temperature_2m','°C',-65,55);
            let wet=read('wet_bulb_temperature_2m','°C',-65,55);
            if(temp!==null&&wet!==null&&wet>temp+.25)wet=null;
            let line=read('snowfall_height','m',-1500,6500);
            const zero=read('freezing_level_height','m',-500,7000);
            // An isotherm is not a snowfall height. Reject a spurious
            // near-ground snow line in distinctly warm, humid valley air.
            if(line!==null&&wet!==null&&((wet>2.3&&line<z+70)||(wet<-.7&&line>z+300)))line=null;
            const key=field=>field+(id?'_'+id:'');
            let speed=read('wind_speed_10m','km/h',0,320);
            if(id===arome){
                const fine=key('wind_speed_10m')+'_hd',w=series[fine]?.[i];
                if(units?.[fine]==='km/h'&&bounded(w,0,320)&&series[key('precipitation')+'_hd']?.[i]>0)speed=w;
            }
            const amount=(k,unit)=>units?.[key(k)]===unit?series[key(k)]?.[i]:null;
            const lead=(series.time[i]-Math.floor((cutoff??first)/3600)*3600)/3600;
            const effect=valleyEffects({hourly:series,hourly_units:units},i,id,z,shape,lead,speed,wet,temp,line,zero,
                amount('precipitation','mm'),amount('snowfall','cm'),amount('weather_code','wmo code'));
            return {wet,line,zero,...effect,temp,native:line,wind:speed,lowering:effect.drop,
                endZero:amount('freezing_level_height','m'),
                code:amount('weather_code','wmo code'),snow:amount('snowfall','cm')};
        };
        for(let i=0;i<h.time.length;i++){
            const t=h.time[i],code=h.weather_code?.[i];
            if(!C.wetHour(h,i)||!C.finite(t)||t<=cutoff||!C.finite(code)||
                ice.includes(code)||code>=95||[45,48,77].includes(code))continue;
            const own=from(primary,data.hourly_units,i),j=i-offset;
            const aligned=m&&j>0&&m.time[j]===t&&t===first+j*3600;
            // Cold, dry members must never turn a different model's rain
            // into snow. Compare only members predicting precipitation in
            // this interval. If alone, follow the selected wet forecast.
            const group=aligned?skyIds.map(id=>{
                const key='precipitation_'+id,mm=m[key]?.[j];
                if(comparison.hourly_units?.[key]!=='mm'||!bounded(mm,.001,400))return null;
                return {...from(m,comparison.hourly_units,j,id),mm};
            }):[];
            const id=chosen[i],selected=group[skyIds.indexOf(id)];
            const weights=aligned&&profile(j,ends);
            // Do not constrain the consensus around an expiring fine run
            // when its contribution has already faded to nearly zero.
            const trust=!selected?0:id===ch2?ramp(j,ends.two-24,ends.two):
                id===ch1?ramp(j,ends.one-9,ends.one):id===arome?ramp(j,ends.fr-12,ends.fr):1;
            const anchorAt=key=>{
                if(!selected)return own[key];
                const v=selected[key],base=primary.wet[i]?own[key]:null;
                if(v===null)return base;
                return base===null?(trust>0?v:null):base+trust*(v-base);
            };
            if(aligned){
                // A trace on a coarse grid is a poor match for a much
                // heavier event in a narrow valley. Weight agreement on
                // the event, never rescale the displayed amount itself.
                const target=h.precipitation?.[i];
                const amounts=[group[0]?.mm,group[1]?.mm,group[2]?.mm,
                    Math.max(group[3]?.mm||0,group[4]?.mm||0),group[5]?.mm];
                const coarse=[0,.20,.45,0,.50];
                weights.weights=weights.weights.map((w,k)=>{
                    const mm=amounts[k];
                    const match=target>.2&&mm>0?Math.max(.25,Math.sqrt(Math.min(1,mm/target))):1;
                    return w*match*(1-coarse[k]*relief);
                });
            }
            function consensus(key,margin){
                if(!aligned)return own[key];
                const values=families(group.map(p=>p?.[key]??null),weights);
                // A primary timeline can switch models. Do not import
                // its apparent persistence into a shorter wet forecast.
                if(key==='cool'||key==='drop')return values.length?weighted(values,margin):own[key];
                const anchor=anchorAt(key);
                // Even a single wet regional run can be the only source
                // of a snow line. Do not lose it when the base lacks one.
                if(values.length<2)return anchor??values[0]?.value??null;
                const vote=weighted(values,margin);
                if(anchor===null)return vote;
                // Keep the wet-bulb at the point influential across a
                // steep valley wall. Do not adjust by elevation twice.
                const bound=margin*(1-.45*relief);
                return j>120||relief>0?Math.max(anchor-bound,Math.min(anchor+bound,vote)):vote;
            }
            let wet=consensus('wet',1.25),line=consensus('line',200);
            const zero=consensus('zero',300);
            const drop=basin?consensus('drop',75)??0:0;
            const nativeSnow=h.snowfall?.[i]>0;
            // Convective water can be part of the snow total. Rain is
            // explicit, but a shower field by itself has no liquid phase.
            const liquid=h.rain?.[i]>0||!nativeSnow&&h.showers?.[i]>0;
            if(wet===null)continue;
            const solid=nativeSnow||[71,73,75,85,86].includes(code)&&!liquid;
            // Snow can reach the ground at positive air temperatures.
            // Weight the near-surface wet bulb more heavily than either a
            // single precipitation code or the interpolated snow line.
            // One local temperature correction, conditional on actual wet
            // members. Trapped cold air alone does not turn rain into snow.
            const warmNose=zero!==null&&zero>z+600;
            if(!warmNose){
                const retained=nativeSnow?Math.min(1,h.valleyCooling?.[i]??0):0;
                const cool=basin?consensus('cool',.75)??0:0;
                // Keep the larger of cold-air retention and melting.
                // Compare with the already corrected temperature so a
                // cold station anchor or a finer model is not counted twice.
                const t=h.temperature_2m?.[i],previous=h.valleyCooling?.[i]??0;
                if(cool>previous&&C.finite(t)&&t>.2&&data.hourly_units?.temperature_2m==='°C'){
                    const target=Math.max(.2,wet-cool);
                    const extra=Math.round(10*Math.max(0,Math.min(t-target,cool-previous)))/10;
                    if(extra>0){
                        h.temperature_2m[i]=Math.round((t-extra)*10)/10;
                        (h.valleyCooling??=[])[i]=Math.round((previous+extra)*10)/10;
                        changed.add(i);
                    }
                }
                wet-=Math.max(retained,cool,.006*drop);
                if(line!==null)line-=drop;
            }
            const thermal=clamp((1.1-wet)/1.1);
            const terrain=line===null?thermal:clamp((z-line)/(160+80*relief));
            const native=nativeSnow&&liquid?0:solid?1:-1;
            const score=.60*thermal+.30*terrain+.10*native;
            let phase=score>.38?'snow':score<-.38?'rain':'mix';
            if(wet>=2.4)phase='rain';
            // A sub-zero valley under a deep warm layer can have liquid
            // precipitation. Never manufacture an ice warning or erase one.
            const phases=aligned?families(skyIds.map((id,k)=>{
                if(!group[k]||comparison.hourly_units['snowfall_'+id]!=='cm')return null;
                const cm=m['snowfall_'+id]?.[j];
                if(cm>0)return 1;
                return cm===0&&['rain','showers'].some(key=>comparison.hourly_units[key+'_'+id]==='mm'&&
                    m[key+'_'+id]?.[j]>0)?0:null;
            }),weights):[];
            const water=phases.filter(p=>p.value===0).length;
            const localWet=anchorAt('wet');
            const air=h.temperature_2m?.[i],previous=h.temperature_2m?.[i-1];
            const aboveZero=air>0&&previous>0&&h.time[i-1]===t-3600;
            const allRain=water>0&&water===phases.length;
            const mostlyRain=water>0&&weighted(phases)<=.5;
            const warmLayer=zero!==null&&zero>z+650&&(line===null||line>z+100);
            if(!solid&&warmLayer&&liquid&&!phases.some(p=>p.value>0))phase='rain';
            else if(!solid&&phase==='snow'){
                if(warmLayer||line!==null&&line>z+180)phase='mix';
                else if(line===null&&liquid&&(wet>0||aboveZero&&mostlyRain))phase='mix';
            }
            // Do not turn a liquid valley forecast into snow because a
            // colder, coarser run predicts a trace. Use the actual line,
            // where available, and allow for trapped sub-zero air.
            if(liquid&&!nativeSnow&&aboveZero&&C.finite(localWet)&&localWet>0&&mostlyRain&&
               (line===null||line>z+100)){
                if(phase==='snow')phase='mix';
                if((allRain&&localWet>=1.1||localWet>=1.6)&&wet>=.7)phase='rain';
            }
            if(nativeSnow&&liquid&&wet>.35&&wet<1.9)phase='mix';
            if(phase==='snow'&&water>=2&&mostlyRain&&aboveZero&&localWet>0&&
               (line===null||line>z+100)&&air>=1)phase='mix';
            // Treat a lone low snowline cautiously in warm air when two
            // other wet families explicitly predict only liquid water.
            if(phase==='mix'&&wet>=1.5&&h.temperature_2m?.[i]>=3&&
               h.time[i-1]===t-3600&&h.temperature_2m[i-1]>=3&&water>=2&&
               phases.length-water<=1&&weighted(phases)<.5)phase='rain';
            // A cold surface beneath entirely liquid precipitation is
            // insufficient evidence of snowfall. In particular a missing
            // vertical profile cannot establish a melting layer.
            const rainOnly=liquid&&h.snowfall?.[i]===0&&!phases.some(p=>p.value>0);
            if(rainOnly&&basin){
                // One warm member can anchor the wet bulb. Preserve a
                // mix if multiple independent wet families still see a
                // substantial lowering. CH1 and CH2 share one vote.
                const votes=aligned&&drop>0?families(group.map(p=>p?
                    Number(p.drop>=60&&p.wet-p.cool<1.25):null),weights):[];
                const agreeing=votes.filter(p=>p.value>=.5).length;
                const support=agreeing>=2&&weighted(votes)>=(agreeing>=3 ? .25 : .30);
                phase=!warmNose&&(drop>=35&&wet<1.25||support)?'mix':'rain';
            }
            if(rainOnly&&line===null&&[51,53,55,61,63,65,80,81,82].includes(code))phase='rain';
            if(drop>0&&!nativeSnow&&liquid&&!warmNose&&phase==='snow')phase='mix';
            if(aligned&&!warmNose&&phase==='rain'&&wet<1.3&&liquid){
                const layer=snowTransition(group,weights,z,basin);
                const votes=layer&&families(layer.map((v,k)=>!group[k]?null:
                    v?v.strength*smooth((z+150-v.level)/150):0),weights);
                if(votes?.length&&weighted(votes)>=.25)phase='mix';
            }
            (h.localPhase??=[])[i]=phase;
            if(phase==='rain'&&![51,53,55,61,63,65,80,81,82].includes(code)){
                h.weather_code[i]=code===86?82:code===85?80:code===75?65:code===73?63:61;
            }else if(phase==='snow'&&![71,73,75,85,86].includes(code)){
                h.weather_code[i]=code===82?86:code>=80?85:code===65?75:code===63?73:71;
            }
        }
    }
    function aligned(data,comparison){
        const h=data?.hourly,m=comparison?.hourly;
        if(C.finite(data?.elevation)&&C.finite(comparison?.elevation)&&
           Math.abs(data.elevation-comparison.elevation)>2)return false;
        if(!h?.time?.length||!Array.isArray(m?.time)||!m.time.length||!h.time.includes(m.time[0]))return false;
        const first=m.time[0];
        if(!C.finite(first))return typeof first==='string'&&h.time.every(t=>typeof t==='string');
        return !data.current||(data.current.time>=first-1800&&data.current.time<first+3600);
    }
    function refine(data,comparison,observation,ends,chosen,local){
        const h=data.hourly,m=comparison?.hourly,u=comparison?.hourly_units??{};
        if(!m)return new Set();
        const first=m.time[0],offset=h.time.indexOf(first),numeric=C.finite(first);
        const changed=new Set();
        // Compare an actual nearby reading with each run at the observation
        // time. Fade the residual out over six hours. Never recycle estimates.
        const reading=observation?.sites?.[0]?.site;
        const age=data.current?.time-reading?.time/1000;
        const anchor=numeric&&observation?.kind==='reading'&&C.finite(reading?.values?.temp)&&
            Math.abs(age)<=1200&&reading.time/1000>=first&&reading.time/1000<=first+3600;
        function adjusted(id,j){
            const series=m['temperature_2m_'+id],v=series[j];
            if(!anchor||j>=7||!C.finite(series[0])||!C.finite(series[1]))return v;
            const elapsed=(reading.time/1000-first)/3600;
            const error=reading.values.temp-(series[0]+elapsed*(series[1]-series[0]));
            if(Math.abs(error)>6)return v;
            return v+Math.max(-2.5,Math.min(2.5,error))*Math.max(0,1-(j-elapsed)/6);
        }
        for(let j=1;j<m.time.length&&j<=336;j++){
            const i=j+offset;
            if(h.time[i]!==m.time[j]||(numeric&&m.time[j]!==first+j*3600))continue;
            const read=(key,id)=>m[key+'_'+id]?.[j];
            const valid=(key,id,unit)=>u[key+'_'+id]===unit&&C.finite(read(key,id));
            const weights=profile(j,ends);
            // After the regional runs end, compare the remaining families
            // only for the sky and precipitation phase. Keep the primary
            // timeline and amounts instead of importing a distant shower.
            if(j>120){
                const covers=cloudReadings(m,u,j);
                if(skyVote(h,i,m,u,j,covers,families(covers,weights),weights))changed.add(i);
                continue;
            }
            const priorities=[...(j<=48?[arome]:[]),...(j<=33?[ch1]:[]),ch2,icon];
            const validTemp=id=>valid('temperature_2m',id,'°C')&&Math.abs(read('temperature_2m',id))<=60;
            const base=h.temperature_2m?.[i];
            if(C.finite(base)){
                // HD supplies temperature and wind even when weather codes,
                // total cover and the phase of precipitation are unavailable.
                // Substitute it within AROME, never give it a second vote.
                const tempIds=skyIds.map(id=>id===arome&&validTemp(hd)?hd:id);
                const values=tempIds.map(id=>{
                    if(!validTemp(id)||((id===arome||id===hd)&&j>48)||(id===ch1&&j>33))return null;
                    return adjusted(id,j);
                });
                const temps=families(values,weights);
                if(temps.length>=2){
                    const strength=ramp(j,108,120);
                    let value=weighted(temps,3);
                    if(local&&j>8&&j<94){
                        // Exactly one archived member per family. Preserve
                        // the finer CH1 contribution in the underlying blend.
                        const fr=j<48?(tempIds[0]===hd?values[0]:null):
                            validTemp(arpege)?read('temperature_2m',arpege):null;
                        value=root.MeteoLearning.adjust(local,j,value,[fr,values[1],values[2],values[4],values[5]],m.time[j]);
                    }
                    h.temperature_2m[i]=Math.round((base+strength*Math.max(-5,Math.min(5,value-base)))*10)/10;
                    changed.add(i);
                }
            }
            const covers=cloudReadings(m,u,j),votes=families(covers,weights);
            const complete=[...priorities,gfs,ifs].filter(id=>valid('precipitation',id,'mm')&&valid('snowfall',id,'cm')&&
                valid('rain',id,'mm')&&valid('showers',id,'mm')&&sky.every(k=>C.finite(read(k,id))&&read(k,id)>=0)&&
                fields.slice(0,4).every(k=>percent(read(k,id))&&valid(k,id,'%'))&&
                valid('weather_code',id,'wmo code')&&Number.isInteger(read('weather_code',id))&&read('weather_code',id)<=99);
            // Rain alone must not replace an explicit ice or severe storm
            // signal, including hail. Keep imminent thunderstorms too.
            const baseCode=h.weather_code?.[i];
            const protectedCode=[56,57,66,67,96,97,99].includes(baseCode)||baseCode===95&&j<=24;
            const source=protectedCode?null:precipitationSource(h,i,read,complete,weights);
            if(source){
                chosen[i]=source;
                if(Array.isArray(h.sunshine_duration)){
                    const seconds=read('sunshine_duration',source);
                    h.sunshine_duration[i]=valid('sunshine_duration',source,'s')&&seconds>=0&&seconds<=3600?seconds:null;
                }
                for(const key of sky)if(Array.isArray(h[key]))h[key][i]=read(key,source);
                if(h.relative_humidity_2m&&percent(read('relative_humidity_2m',source)))h.relative_humidity_2m[i]=read('relative_humidity_2m',source);
                changed.add(i);
            }
            if(skyVote(h,i,m,u,j,covers,votes,weights)){
                changed.add(i);
                if(j<=6)data.skyCompared=true;
            }
            const windOrder=[...(j<=33?[ch1]:[]),...(j<=48?[hd]:[]),ch2,icon,...(j<=48?[arome]:[])];
            const wind=windOrder.find(id=>['wind_speed_10m','wind_gusts_10m'].every(k=>valid(k,id,'km/h')&&read(k,id)>=0));
            if(wind&&h.wind_speed_10m&&h.wind_gusts_10m){
                h.wind_speed_10m[i]=read('wind_speed_10m',wind);
                h.wind_gusts_10m[i]=Math.max(h.wind_speed_10m[i],read('wind_gusts_10m',wind));
                changed.add(i);
            }
        }
        return changed;
    }
    function dailySummary(data,changed){
        if(!changed.size)return;
        const h=data.hourly,numeric=C.finite(h.time[0]);
        data.regionalForecast=true;
        const d=data.daily;
        if(!Array.isArray(d?.time))return;
        // Use the provider's civil-day boundaries, including 23/25-hour days.
        d.time.forEach((date,k)=>{
            const indices=[];
            h.time.forEach((t,i)=>{
                if(numeric?t>=date&&t<(d.time[k+1]??date+86400):t.slice(0,10)===date)indices.push(i);
            });
            if(indices.length<23||!indices.some(i=>changed.has(i)))return;
            const summarize=(key,out,fn)=>{
                if(!d[out]||!h[key]||!indices.every(i=>C.finite(h[key][i])))return;
                d[out][k]=fn(...indices.map(i=>h[key][i]));
            };
            summarize('temperature_2m','temperature_2m_min',Math.min);
            summarize('temperature_2m','temperature_2m_max',Math.max);
            summarize('wind_speed_10m','wind_speed_10m_max',Math.max);
            summarize('wind_gusts_10m','wind_gusts_10m_max',Math.max);
            // Totals end at the timestamp, so midnight belongs to the previous day.
            const amounts=indices.map(i=>h.precipitation?.[i+1]);
            if(d.precipitation_sum&&amounts.every(v=>C.finite(v)&&v>=0))
                d.precipitation_sum[k]=Math.round(amounts.reduce((a,b)=>a+b,0)*100)/100;
            summarize('weather_code','weather_code',Math.max);
            summarize('cloud_cover','cloud_cover_mean',(...v)=>Math.round(v.reduce((a,b)=>a+b,0)/v.length));
        });
    }
    function url(points,unix=false,hours=336,regional=true){
        const ids=[...skyIds,hd];
        if(regional&&hours>50&&root.MeteoLearning?.needsArpege(points,C.forecastAltitude))ids.push(arpege);
        const q=new URLSearchParams({latitude:points.map(p=>p.lat).join(','),longitude:points.map(p=>p.lon).join(','),
            timezone:'Europe/Paris',forecast_hours:hours,models:ids.join(','),hourly:[...fields,...extra].join(',')});
        if(unix)q.set('timeformat','unixtime');
        if(unix&&regional)q.set('past_hours',historySize);
        return 'https://api.open-meteo.com/v1/forecast?'+C.elevationQuery(q,points);
    }
    function dominant(total,low,mid,high){
        if(!percent(total)||!percent(low)||low>total+8)return null;
        if(!C.hasLowCloudLayer(total,Math.min(low,total)))return false;
        // A similarly extensive middle deck makes a specifically low sky ambiguous.
        if(percent(mid)&&mid>=85&&mid>=low-8)return false;
        return low>=78||Math.max(percent(mid)?mid:0,percent(high)?high:0)<=low+8;
    }
    function check(data,comparison,observation,site,past){
        const h=data?.hourly;
        if(!Array.isArray(h?.time))return data;
        if(!aligned(data,comparison))comparison=null;
        const m=comparison?.hourly;
        // Preserve the original middle-deck veto even when an updated
        // low-layer estimate would otherwise look like isolated stratus.
        const middleDeck=h.time.map((_,i)=>{
            const mid=h.cloud_cover_mid?.[i];
            return percent(mid)&&mid>=85&&mid>=(h.cloud_cover_low?.[i]??0)-8;
        });
        data.skyCompared=false;
        delete h.comparedSky;
        delete h.skySunshine;
        delete h.sunThroughCloud;
        delete h.disputedRain;
        const ends=m&&horizons(m);
        const chosen=[];
        // Preserve matching temperature / wet-bulb pairs for validation.
        const primary={...h,temperature_2m:h.temperature_2m?.slice(),wet:h.time.map((_,i)=>C.wetHour(h,i))};
        const shape=landform(site,data.elevation);
        // Keep the primary wet history separate when refine switches
        // the selected precipitation source during an episode.
        if(shape.basin&&m)for(const key of ['precipitation','snowfall','weather_code','wind_speed_10m']){
            if(h[key])primary[key]=h[key].slice();
        }
        const changed=refine(data,comparison,observation,ends,chosen,m&&root.MeteoLearning?.match(site,data.elevation));
        const start=Math.floor((data.current?.time??m?.time[0])/3600)*3600;
        const cooling=valleyCooling(data,comparison,shape.basin,start,site,past);
        if(cooling.length){
            h.valleyCooling=cooling;
            cooling.forEach((v,i)=>{
                if(!v)return;
                h.temperature_2m[i]=Math.round((h.temperature_2m[i]-v)*10)/10;
                changed.add(i);
            });
        }
        dryIntervals(data);
        convection(data,comparison,ends);
        localPhase(data,comparison,ends,chosen,shape,primary,changed);
        dailySummary(data,changed);
        const modelTimes=new Map((Array.isArray(m?.time)?m.time:[]).map((t,i)=>[t,i]));
        h.lowAllowed=[];h.lowModelMask=[];h.stratusSignal=[];h.lowByModel=models.map(()=>[]);
        h.time.forEach((time,i)=>{
            const j=modelTimes.get(time),total=h.cloud_cover?.[i],low=h.cloud_cover_low?.[i];
            const base=middleDeck[i]&&total>=85?false:dominant(total,low,h.cloud_cover_mid?.[i],h.cloud_cover_high?.[i]);
            let mask=0,available=0,majority=false,damp=false,estimate=null;
            if(j!==undefined&&j<=336){
                const weights=profile(j,ends),u=comparison.hourly_units??{};
                const covers=cloudReadings(m,u,j);
                const readings=skyIds.map((id,k)=>{
                    const v=fields.map(field=>{
                        const key=field+'_'+id;
                        return !u[key]||u[key]==='%'?m[key]?.[j]:null;
                    });
                    if(!percent(covers[k]))return null;
                    const agree=dominant(...v);
                    if(agree===null)return null;
                    if(k<models.length){h.lowByModel[k][i]=v[1];mask|=1<<k;}
                    return {low:v[1],agree,damp:agree&&v[0]>=85&&v[1]>=80&&percent(v[4])&&v[4]>=88};
                });
                const votesFor=field=>families(readings.map(r=>r?Number(r[field]):null),weights);
                const votes=votesFor('agree');
                available=votes.length;
                const backed=entries=>entries.filter(e=>e.value>.5).length>=2&&weighted(entries)>.5;
                majority=backed(votes);
                if(majority){
                    damp=backed(votesFor('damp'));
                    estimate=weighted(families(readings.map(r=>r?.agree?r.low:null),weights),20);
                }
            }
            const dry=[0,1,2,3].includes(h.weather_code?.[i])&&!C.wetHour(h,i);
            if(dry&&!percent(low)&&majority&&percent(total)&&total>=70&&estimate<=total+8){
                (h.cloud_cover_low??=[])[i]=Math.min(total,estimate);
            }
            h.lowAllowed[i]=dry?(available>=2?majority&&base!==false:base):false;
            h.lowModelMask[i]=available>=2?mask:0;
            h.stratusSignal[i]=dry&&majority&&base!==false&&damp&&total>=85&&h.cloud_cover_low?.[i]>=78;
        });
        if(data.current&&typeof data.current.time==='number'){
            const index=h.time.indexOf(Math.floor(data.current.time/3600)*3600);
            if(index>=0)data.current.lowAllowed=h.lowAllowed[index];
        }
        return data;
    }
    async function compare(points,fetchJSON,signal,unix=false,hours=336){
        const result=new Map();
        if(!points.length)return result;
        try{
            root.MeteoLearning?.refresh();
            const terrain=root.MeteoTerrain;
            const query=url(points,unix,hours),timeout=points.length>1?16000:10000;
            const models=async()=>{
                try{return await fetchJSON(query,signal,timeout);}
                catch(error){
                    // An unsupported optional column must not turn off
                    // the seven existing model series. Respect rate limits.
                    if(!(query.includes(arpege)||unix)||signal?.aborted||![400,422].includes(error?.status))throw error;
                    return fetchJSON(url(points,unix,hours,false),signal,timeout);
                }
            };
            // The primary run needs the terrain even if all peers fail.
            const [response]=await Promise.all([models().catch(()=>null),
                terrain?.load&&points.some(p=>terrain.inArea?.(p.lat,p.lon))?terrain.load().catch(()=>false):null]);
            if(!response||signal?.aborted)return result;
            const records=Array.isArray(response)?response:[response];
            const specified=points.every(p=>C.finite(C.forecastAltitude(p)));
            records.forEach((r,i)=>{
                const id=r?.location_id??i,p=points[id];
                if(!Number.isInteger(id)||!p||!Array.isArray(r?.hourly?.time))return;
                if(r.location_id==null&&records.length!==points.length)return;
                const z=specified?C.forecastAltitude(p):null;
                if(C.finite(z)&&C.finite(r.elevation)&&Math.abs(z-r.elevation)>2)return;
                result.set(p.lat+','+p.lon,unix?withHistory(r,hours):r);
            });
        }catch{/* The primary model still supplies its own cloud layers. */}
        return result;
    }
    const api={url,check,compare,withHistory,names,snowGuidance:{snowTransition,skyIds,horizons,profile,families,aligned,landform,valleyCooling,valleyEffects}};
    if(typeof module==='object'&&module.exports)module.exports=api;else root.ForecastClouds=api;
})(globalThis);
