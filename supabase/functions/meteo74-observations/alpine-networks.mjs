// Public observations only. All external requests run inside the server's
// shared station refresh, never one SLF or Aosta request per client.
import {borderDistance} from './border.mjs';
import {contains,recent} from './normalize.mjs';
const minute=60000,hour=60*minute;
function location(lon,lat,alt,area){
    if(![lon,lat,alt].every(Number.isFinite)||lon<5||lon>7.73||lat<45.1||lat>47||alt<100||alt>4900)return null;
    const outside=!contains(lon,lat,area),km=outside?borderDistance(lon,lat,area.rings):0;
    if(!(km<=50))return null;
    return {lon,lat,alt,outside,borderKm:Math.round(km*10)/10};
}
const valid=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
function put(map,row){
    if(!map.has(row.id)||row.time>map.get(row.id).time)map.set(row.id,row);
}
export function slfRows(catalog,measurements,network,area,now){
    const sites=new Map(),snow=new Map(),fresh=new Map(),live=new Map();
    for(const s of catalog){
        if(!/^[A-Z0-9]{2,10}$/.test(s.code)||!s.label)continue;
        const pos=location(s.lon,s.lat,s.elevation,area);
        if(pos)sites.set(s.code,{...pos,id:'slf-'+network+'-'+s.code,name:s.label,
            source:network==='imis'?'WSL/SLF · IMIS':'WSL/SLF · poste manuel'});
    }
    for(const row of measurements){
        const site=sites.get(row.station_code);
        if(!site||!row.measure_date?.endsWith('Z'))continue;
        const time=Date.parse(row.measure_date);
        if(!Number.isFinite(time)||time>now+minute||now-time>=36*hour)continue;
        // HS is observed total depth in cm. HN_1D is fresh snowfall.
        if(network==='study-plot'&&valid(row.HN_1D,0,250)&&time<=now&&now-time<2*hour)
            put(fresh,{...site,time,freshCm:row.HN_1D,freshEnd:time});
        if(valid(row.HS,0,1000))put(snow,{...site,time,values:{snow:Math.round(row.HS*10)/10}});
        if(network!=='imis'||!recent(time,now))continue;
        const values={};
        for(const [key,column,min,max,factor] of [['temp','TA_30MIN_MEAN',-55,55,1],['humidity','RH_30MIN_MEAN',0,100,1],
            ['wind','VW_30MIN_MEAN',0,95,3.6],['gust','VW_30MIN_MAX',0,110,3.6],['dir','DW_30MIN_MEAN',0,360,1]]){
            if(valid(row[column],min,max))values[key]=Math.round(row[column]*factor*10)/10;
        }
        if(Object.keys(values).length)put(live,{...site,time,values});
    }
    return {live:[...live.values()],snow:[...snow.values()],fresh:[...fresh.values()]};
}
export function aostaRows(data,kind,area,checkedAt){
    if(data.res!=='OK'||!Array.isArray(data.stations))throw Error('Bulletin RAVDA absent');
    const rows=[];
    for(const s of data.stations){
        if(!Number.isSafeInteger(s.marker_id)||!s.marker_name||s.marker_type!=='station')continue;
        const alt=Number(/Quota\s*:\s*<\/strong>\s*(\d{2,4})\s*<br/i.exec(s.marker_desc)?.[1]);
        const pos=location(s.marker_lon,s.marker_lat,alt,area);
        if(!pos||s.marker_unit!==(kind==='snow'?'cm':'°C')||!/^[-+]?\d+(?:[.,]\d+)?$/.test(s.marker_value))continue;
        const v=Number(String(s.marker_value).replace(',','.'));
        if(!(kind==='snow'?valid(v,0,1000):valid(v,-55,55)))continue;
        // Public map gives an interval, not a sensor timestamp. Keep the
        // lower bound for expiry, and label the interval in the client.
        rows.push({...pos,id:'vda-'+s.marker_id,name:s.marker_name,source:'Vallée d’Aoste · RAVDA',
            time:checkedAt-hour,windowEnd:checkedAt,values:{[kind]:v}});
    }
    return rows;
}
async function request(url,opts={}){
    const r=await fetch(url,{signal:AbortSignal.timeout(10500),redirect:'error',...opts});
    if(!r.ok){await r.body?.cancel();throw Error('Données indisponibles');}
    return r;
}
async function valley(area){
    const url='https://presidi2.regione.vda.it/str_dataview';
    const page=await request(url);
    const token=/X-CSRF-Token['"],\s*['"]([^'"]+)/.exec(await page.text())?.[1];
    if(!token)throw Error('Formulaire RAVDA indisponible');
    const cookie=page.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
    const read=async(kind,prid)=>{
        const result=await request(url+'_get_map_last_data',{method:'POST',
            headers:{cookie,'X-CSRF-Token':token,'X-Requested-With':'XMLHttpRequest',referer:url},
            body:new URLSearchParams({prid,aggr:'hh'})});
        return aostaRows(await result.json(),kind,area,Date.now());
    };
    const [live,snow]=await Promise.allSettled([read('temp','1'),read('snow','8')]);
    if(live.status==='rejected'&&snow.status==='rejected')throw Error('RAVDA indisponible');
    return {live:live.value||[],snow:snow.value||[],liveFailed:live.status==="rejected",snowFailed:snow.status==="rejected"};
}
export function dailyReading(csv,site,now){
    const [header,...lines]=csv.trim().split(/\r?\n/),cols=header.split(';'),index=cols.indexOf('hto000d0');
    if(index<0||cols[0]!=='station_abbr'||cols[1]!=='reference_timestamp')return;
    for(const line of lines.reverse()){
        const cells=line.split(';'),match=/^(\d\d)\.(\d\d)\.(\d{4}) 00:00$/.exec(cells[1]);
        if(cells[0]!==site.code||!match||!/^\d{1,4}$/.test(cells[index]))continue;
        const time=Date.parse(match[3]+'-'+match[2]+'-'+match[1]+'T06:00:00Z'),cm=Number(cells[index]);
        if(time<=now&&now-time<36*hour&&cm<=1000)return {...site,time,values:{snow:cm}};
    }
}
async function manual(area,memo,previous,now){
    const base='https://data.geo.admin.ch/ch.meteoschweiz.ogd-nime/';
    const catalog=await memo('nime-catalog',24*hour,async()=>{
        const bytes=await (await request(base+'ogd-nime_meta_stations.csv')).arrayBuffer();
        const lines=new TextDecoder('windows-1252').decode(bytes).trim().split(/\r?\n/);
        const cols=lines.shift().split(';'),sites=[];
        for(const line of lines){
            const cells=line.split(';'),get=k=>cells[cols.indexOf(k)],code=get('station_abbr');
            if(!/^[A-Z0-9]{3}$/.test(code)||!get('station_name'))continue;
            const pos=location(+get('station_coordinates_wgs84_lon'),+get('station_coordinates_wgs84_lat'),+get('station_height_masl'),area);
            if(pos)sites.push({...pos,code,id:'nime-'+code,name:get('station_name'),source:'MétéoSuisse · neige manuelle'});
        }
        return sites;
    });
    const snow=[],checked={...previous?.checked},signal=AbortSignal.timeout(14500);
    const queue=catalog.filter(s=>!(checked[s.code]>now-3*hour)).sort((a,b)=>(checked[a.code]||0)-(checked[b.code]||0));
    async function worker(){
        while(queue.length&&!signal.aborted){
            const site=queue.shift(),id=site.code.toLowerCase();
            try{
                const csv=await (await request(base+id+'/ogd-nime_'+id+'_d_recent.csv',{signal})).text();
                const row=dailyReading(csv,site,now);
                if(row)snow.push(row);
                checked[site.code]=now;
            }catch{ /* Retry this station on the next shared refresh. */ }
        }
    }
    await Promise.all(Array.from({length:5},worker));
    return {snow,checked};
}
export async function alpineNetworks(area,memo,previous,now){
    async function slf(network){
        const base='https://measurement-api.slf.ch/public/api/'+network+'/';
        const [catalog,rows]=await Promise.all([
            memo('slf-'+network,24*hour,async()=> (await request(base+'stations')).json()),
            request(base+'measurements').then(r=>r.json())]);
        return slfRows(catalog,rows,network,area,now);
    }
    const parts=await Promise.allSettled([slf('imis'),slf('study-plot'),valley(area),manual(area,memo,previous,now)]);
    const live=[],snow=new Map(),fresh=new Map();
    for(const part of parts)if(part.status==='fulfilled'){
        live.push(...(part.value.live||[]));
        for(const s of part.value.snow)put(snow,s);
        for(const s of part.value.fresh||[])put(fresh,s);
    }
    for(const s of previous?.snow||[])if(now-s.time<(s.windowEnd?90*minute:36*hour))put(snow,s);
    for(const s of previous?.fresh||[])if(now-s.time<2*hour)put(fresh,s);
    return {live,snow:[...snow.values()],fresh:[...fresh.values()],checked:parts[3].value?.checked||previous?.checked,
        liveMissing:[...(parts[0].status==='rejected'?['SLF IMIS']:[]),
            ...(parts[2].status==='rejected'||parts[2].value.liveFailed?['Vallée d’Aoste']:[])],
        missing:parts.flatMap((p,i)=>p.status==='rejected'||(i===2&&p.value.snowFailed)?[['SLF IMIS','SLF manuel','Vallée d’Aoste','MétéoSuisse neige'][i]]:[])};
}
