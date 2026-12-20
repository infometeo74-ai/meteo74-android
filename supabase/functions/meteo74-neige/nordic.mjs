import catalog from './nordic.json' with {type:'json'};

// Public Explore Nordic France / Alpes du Léman identifiers. Each source page
// lists its own [uuid, French name, km, difficulty, type = trails] in its plan.
// Resalocal serves the current state separately, sometimes with translated names.
const endpoint='https://realtime.resalocal.com/api/v1/statuses?lang=fr&fields=opening,snow_reports,last_snow_fall,last_snow_fall_height,message_type,message_content,message_start_date,message_end_date';
const uuids=[...new Set(Object.values(catalog).flat().flatMap(a=>[a.uuid,...a.routes.map(r=>r[0])]))];
const colors=[null,'green','blue','red','black'];
const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'});
const hour=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'});
const numeric=(n,max)=>Number.isFinite(n)&&n>=0&&n<=max;

function opening(row,now){
    const from=Date.parse(row?.opening?.start),to=Date.parse(row?.opening?.end);
    const interval=from<to&&day.format(from)===day.format(now)&&day.format(to)===day.format(now);
    let status=({100:'closed',110:'closed',120:'closed',200:'open',300:'planned'})[row?.status]||'unknown';
    if(status==='open'||status==='planned'){
        if(to<=now)status='unknown';
        else if(from>now)status='planned';
    }
    return {status,hours:interval?hour.format(from)+' – '+hour.format(to):undefined};
}

function count(routes,type){
    const listed=routes.filter(r=>r.type===type);
    const known=listed.filter(r=>r.status!=='unknown');
    if(!known.length)return null;
    const open=known.filter(r=>r.status==='open').length;
    const planned=known.filter(r=>r.status==='planned').length;
    if(!open&&!planned&&known.length!==listed.length)return null;
    return {open,total:known.length,planned,listed:true};
}

function observations(report,row,now,sector){
    for(const obs of row?.snow_reports||[]){
        const stamp=Date.parse(obs.updated_at);
        if(!(stamp<=now&&now-stamp<=72*3600000))continue;
        const cm=obs.snow_height?.amount;
        if(obs.snow_height?.unit!=='centimeters'||!numeric(cm,1200))continue;
        const date=day.format(stamp);
        // The UI captions all measurements with a single date.
        if(report.snowDate>date)continue;
        if(report.snowDate!==date){
            report.snow=[];
            report.snowPublishedAt=obs.updated_at;
        }else if(report.snowPublishedAt!==obs.updated_at)report.snowPublishedAt=null;
        report.snowDate=date;
        const altitude=obs.altitude?.unit==='meters'&&numeric(obs.altitude.amount,5000)?obs.altitude.amount:null;
        const name=[sector,obs.label?.fr||'Station'].filter(Boolean).join(' · ');
        report.snow.push({name,altitude,cm,quality:obs.snow_quality?.label?.fr});
    }
    const last=Date.parse(row?.last_snow_fall);
    if(last<=now&&now-last<=120*86400000&&(!report.lastSnowDate||day.format(last)>report.lastSnowDate)){
        report.lastSnowDate=day.format(last);
        report.lastSnowCm=numeric(row.last_snow_fall_height,500)?row.last_snow_fall_height:null;
    }
}

function areaState(report,states,notice){
    const anyOpen=states.includes('open');
    const someOpen=report.routes.some(r=>r.status==='open');
    if(states.every(s=>s==='closed'))return 'closed';
    if(someOpen){
        // A groomed distance is useful but need not be the distance open.
        // Loops overlap, so adding up individual lengths is unreliable.
        const groomed=/^\s*(\d{1,3}(?:[.,]\d+)?)\s*km de pistes tracées\b/i.exec(notice);
        if(groomed)report.scope=groomed[1].replace('.',',')+' km de pistes tracées';
        return report.routes.some(r=>r.status==='closed'||r.status==='planned')?'partial':'open';
    }
    if(anyOpen){
        // A staffed foyer or a temporary loop can be available even when
        // every trail on the permanent plan is explicitly closed.
        if(/ouvrons le foyer|ouverture du foyer/i.test(notice)&&report.routes.length&&report.routes.every(r=>r.status==='closed')){
            report.scope='Foyer ouvert · pistes fermées';
            return 'closed';
        }
        if(/ouverture partielle/i.test(notice)){
            const loop=/boucle de (\d+(?:[.,]\d+)?)\s*km [^.]*damée/i.exec(notice);
            if(loop)report.scope='Boucle damée de '+loop[1].replace('.',',')+' km';
            return 'partial';
        }
        if(report.routes.some(r=>r.status==='planned'))return 'planned';
        if(report.routes.some(r=>r.status==='closed')){
            return report.routes.every(r=>r.status==='closed')?null:'partial';
        }
        return 'open';
    }
    if(states.includes('planned')||report.routes.some(r=>r.status==='planned'))return 'planned';
    return null;
}

export function readNordic(id,rows,now=Date.now()){
    if(!Object.hasOwn(catalog,id))return null;
    const data=new Map(rows.map(row=>[row.uuid,row]));
    const report={publisher:id.startsWith('fond-')?'Nordic France':'Alpes du Léman',
        date:day.format(now),dateKind:'consulted',routes:[],snow:[],km:null,scope:null};
    report.credits=catalog[id].map(site=>({name:site.sector?report.publisher+' · '+site.sector:report.publisher,url:site.source}));
    const states=[],hours=new Set();
    let notice='';
    for(const site of catalog[id]){
        const row=data.get(site.uuid);
        const area=opening(row,now);
        states.push(area.status);
        if(area.hours)hours.add((site.sector?site.sector+' · ':'')+area.hours);
        observations(report,row,now,site.sector);
        if(Date.parse(row?.message_start_date)<=now&&now<=Date.parse(row?.message_end_date)){
            notice=row.message_content?.fr||'';
        }
        for(const [uuid,name,lengthKm,level,type='trails'] of site.routes){
            const route=opening(data.get(uuid),now);
            if(area.status==='closed'&&route.status==='open')route.status='unknown';
            if(area.status==='planned'&&route.status==='open')route.status='planned';
            report.routes.push({name,type,...route,sector:site.sector,lengthKm,difficulty:colors[level]});
        }
    }
    report.hours=[...hours].join(' · ')||null;
    report.trails=count(report.routes,'trails');
    report.lifts=count(report.routes,'lifts');
    report.areaStatus=areaState(report,states,notice);
    if(!report.areaStatus&&!report.trails&&!report.lifts&&!report.snow.length&&!report.lastSnowDate&&
        !report.routes.some(r=>r.status!=='unknown'))return null;
    return report;
}

// Requests for each station share the same snapshot. Aborting a single caller
// must not cancel a refresh used by other stations in the directory.
let snapshot,expires=0;
async function load(){
    const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({uuids}),signal:AbortSignal.timeout(8500)});
    if(!response.ok)throw Error('Bulletin Resalocal indisponible');
    const rows=await response.json();
    if(!Array.isArray(rows)||!rows.length)throw Error('Bulletin Resalocal incomplet');
    return rows;
}

export async function nordicReport(id,signal){
    if(!Object.hasOwn(catalog,id))return null;
    signal?.throwIfAborted();
    if(Date.now()>=expires){
        expires=Date.now()+120000;
        snapshot=load().catch(error=>{
            expires=Date.now()+15000;
            throw error;
        });
    }
    const rows=await snapshot;
    signal?.throwIfAborted();
    return readNordic(id,rows);
}
