import {today} from './reports.mjs';

const montmin='https://www.talloires-lac-annecy.com/fr/bouger/station-de-ski/ouverture-des-pistes';
const saleve='https://www.fnds.fr/';
const clock=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const text=node=>(node?.textContent||'').trim().replace(/\s+/g,' ');
const state=value=>/^ouverte?$/iu.test(value)?'open':/^ferm[ée]e?$/iu.test(value)?'closed':'unknown';

// The merger keeps the preceding two days only in a dated, collapsed history.
function allowed(date,now){
    const stamp=Date.parse(date);
    const age=Date.parse(today(now))-stamp;
    return /^20\d\d-\d\d-\d\d$/.test(date)&&age>=0&&age<=2*86400000&&new Date(stamp).toISOString().startsWith(date);
}
function tally(date,publisher,scope,sourceUrl,routes){
    if(!routes.length||routes.some(r=>r.status==='unknown'||!r.name))return null;
    const open=routes.filter(r=>r.status==='open').length;
    return {date,publisher,scope,sourceUrl,routes,snow:[],lifts:null,km:null,
        trails:{open,total:routes.length,listed:true}};
}
function montminReport(doc,now){
    const panel=doc?.querySelector('.montmin-slope-panel');
    if(!panel)return null;
    const stamp=text(panel.querySelector('.montmin-slope-panel__updated')).match(/(\d\d)\/(\d\d)\/(20\d\d) à (\d\d:\d\d)/);
    if(!stamp)return null;
    const date=stamp[3]+'-'+stamp[2]+'-'+stamp[1];
    if(!allowed(date,now)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(stamp[4])||date===today(now)&&stamp[4]>clock.format(now))return null;
    const section=[...doc.querySelectorAll('.montmin-slope-section')].find(s=>/^Ski alpin$/i.test(text(s.querySelector('h2'))));
    if(!section)return null;
    const routes=[...section.querySelectorAll('.montmin-slope-row')].map(row=>({
        name:text(row.querySelector('.montmin-slope-row__name strong')),type:'trails',
        difficulty:row.querySelector('.montmin-slope-dot')?.className.match(/--(green|blue|red|black)\b/)?.[1],
        status:state(text(row.querySelector('.montmin-slope-badge')))
    }));
    const r=tally(date,'Talloires-Montmin','Col de la Forclaz',montmin,routes);
    const total=text(panel.querySelector('.montmin-slope-panel__count strong')).replace(/\s/g,'');
    if(!r||total!==r.trails.open+'/'+r.trails.total)return null;
    return r;
}
function saleveReport(data,now){
    if(!allowed(data?.mis_a_jour,now)||!Array.isArray(data.elements))return null;
    // The local association lists the shared rental office as "foyer de fond
    // et téléski". Its state cannot establish the opening of the alpine lift.
    const trails=['piste-bleue','piste-rouge-depart','piste-rouge-col'];
    const routes=trails.map(id=>{
        const item=data.elements.find(e=>e.id===id);
        const length=item?.description?.match(/(\d+(?:[.,]\d+)?)\s*km\b/i);
        return {name:item?.nom,type:'trails',status:state(item?.statut),
            difficulty:id==='piste-bleue'?'blue':'red',lengthKm:length?Number(length[1].replace(',','.')):undefined};
    });
    return tally(data.mis_a_jour,'Domaine skiable du Salève','Ski de fond · La Croisette',saleve+'pistes.html',routes);
}
export async function locaux(id,documentFor,signal,now=Date.now()){
    if(id==='montmin-col-de-la-forclaz')return montminReport(await documentFor(montmin,signal),now);
    if(id==='fond-le-saleve')return saleveReport(await documentFor.json(saleve+'data/etat-ouverture.json',signal),now);
    return null;
}
