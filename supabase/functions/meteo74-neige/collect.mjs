import {brasses} from './brasses.mjs';
import {prazDetails} from './praz.mjs';
import {locaux} from './locaux.mjs';
import {aravis} from './aravis.mjs';
import {chablais} from './chablais.mjs';
import {montblanc} from './montblanc.mjs';
import {semnoz} from './semnoz.mjs';
import {nordicReport} from './nordic.mjs';
import {alpineReport,skiReport} from './alpine.mjs';
import {combine} from './merge.mjs';
import {readBulletin,readPlan,nordicNotice,today} from './reports.mjs';

export async function collect(id,source,doc,parseHTML,previous,bulk){
    const signal=AbortSignal.timeout(11500);
    const safe=fn=>Promise.resolve().then(fn).catch(()=>null);
    if(source.kind==='region'){
        // A resort's operating range is not the altitude of its snow stakes.
        // Prefer named levels and never borrow another sector's lift counts.
        const [levels,report]=await Promise.all([
            source.sectors&&safe(async()=>{
                const url='https://bulletinv3.lumiplan.pro/bulletin.php?station='+source.sectors+'&lang=fr&isSoir=false';
                const r=readBulletin(await doc(url,signal),{kind:'lumi',snowFilter:source.snowFilter,trackFilter:'__none__'});
                if(!r.snow.length)return null;
                return {date:r.date,snow:r.snow,publisher:'Lumiplan',sourceUrl:url};
            }),
            safe(async()=>skiReport(await doc.text(source.url,signal),id,Date.now(),source))
        ]);
        return combine([levels,report],previous);
    }
    const read=async config=>{
        const item=readBulletin(await doc(config.url,signal),config);
        item.publisher ||= ({tourism:'Cluses Arve & montagnes',local:'Bulletin local',lumi:'Lumiplan',leman:'Alpes du Léman'})[config.kind];
        item.sourceUrl=config.url;
        if(id==='praz-sur-arly'&&config.kind==='depth')item.scope='Espace Diamant';
        return item;
    };
    const plan=async()=>{
        const page=await doc(source.planUrl,signal);
        return source.planArea?nordicNotice(page,source.planArea):{plan:readPlan(page)};
    };
    const resortCached=id==='praz-sur-arly'&&previous?.scope==='Praz-sur-Arly'&&
        previous.date===today(Date.now())&&Date.now()-Date.parse(previous.checked_at)<90*60000;
    if(!bulk&&resortCached)return previous;
    const [mb,pds,sem,ara,nordic,local,bs,notice,regional,praz]=await Promise.all([
        safe(()=>montblanc(id,doc,signal)),
        safe(()=>chablais(id,doc,signal)),
        safe(()=>semnoz(id,doc,signal)),
        safe(()=>aravis(id,doc,signal,parseHTML)),
        safe(()=>nordicReport(id,signal)),
        safe(()=>locaux(id,doc,signal)),
        safe(()=>brasses(id,doc,signal)),
        source.planUrl&&bulk?safe(plan):null,
        bulk?safe(()=>alpineReport(id,doc,signal)):null,
        id==='praz-sur-arly'&&safe(async()=>{
            const url='https://bulletinv3.lumiplan.pro/bulletin.php?station=espace-diamant&lang=fr&isSoir=false';
            const r=readBulletin(await doc(url,signal),{kind:'lumi',snowFilter:'praz',trackFilter:'__none__'});
            const snow=r.snow.filter(s=>/^praz[ -]sur[ -]arly$/i.test(s.name)&&Math.abs(s.altitude-1035)<=25);
            return snow.length?{date:r.date,publisher:'Lumiplan',sourceUrl:url,snow}:null;
        })
    ]);
    // The Avoriaz map describes just a subset of the Morzine–Avoriaz Nordic area.
    const direct=[local,mb,nordic?.trails?nordic:null,pds,sem,ara,nordic?.trails?null:nordic,bs,notice];
    // Praz-sur-Arly has a resort-level breakdown. The generic depth page
    // publishes counters for all of Espace Diamant, including other towns.
    if(id==='praz-sur-arly'&&regional)direct.push(await prazDetails(regional,doc,signal));
    const current=direct.filter(r=>r?.date===today(Date.now()));
    const missing=!current.some(r=>r.trails||r.km||r.lifts||r.areaStatus);
    const main=(source.kind==='tourism'&&id!=='passy-plaine-joux')||source.kind==='local'||source.kind==='brasses'||
        (missing&&['lumi','leman','depth','skiinfo'].includes(source.kind));
    if(main&&!resortCached)direct.unshift(await safe(()=>read(source)));
    if(source.alternativeKind==='local'&&missing)direct.push(await safe(()=>read({kind:'local',url:source.alternative})));

    if(regional&&id!=='praz-sur-arly')direct.push(regional);
    if(id==='praz-sur-arly'){
        // Keep the named village level independent from the opening counts.
        // An individual refresh must not overwrite it with a generic base.
        const currentDay=today(Date.now());
        const named=[praz,previous,...direct].find(r=>r&&(r.snowDate||r.date)===currentDay&&
            r.snow?.some(s=>/^praz[ -]sur[ -]arly$/i.test(s.name)&&Math.abs(s.altitude-1035)<=25));
        if(named){
            const snow=named.snow.filter(s=>/^praz[ -]sur[ -]arly$/i.test(s.name)&&Math.abs(s.altitude-1035)<=25);
            const top=[...direct,previous].find(r=>r&&(r.snowDate||r.date)===currentDay&&
                r.snow?.some(s=>s.name==='Sommet'&&s.altitude===1983));
            if(top)snow.push(top.snow.find(s=>s.name==='Sommet'&&s.altitude===1983));
            const publisher=named.snowPublisher||named.publisher;
            const credits=[...(named.credits||[]),...(top?.credits||[])];
            if(top?.sourceUrl)credits.push({url:top.sourceUrl,name:top.publisher});
            direct.unshift({date:currentDay,snow,publisher,credits,sourceUrl:named.sourceUrl});
        }
    }
    return combine(direct,previous);
}
