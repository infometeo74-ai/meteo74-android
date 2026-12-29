const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const C=require('../app/src/main/assets/web/core.js');
const script=fs.readFileSync(require.resolve('../app/src/main/assets/web/snow.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const station={id:'ski',name:'Station',kind:'alpin',region:0,domain:'Domaine',report:true,
    areas:[{name:'Secteur',landmark:'Village',summit:'Pic',points:[[46,6,1000],[46.1,6.1,2000]]}]};
const base='snow.point.46,6,1000';

function setup(catalog={stations:[station],regions:['Alpes'],summitSources:{}}){
    const state={now:Date.UTC(2026,11,20,10),requests:[],mounts:0,depth:30};
    class Clock extends Date{static now(){return state.now;}}
    const store=new Map(),nodes=new Map();
    const $=id=>{
        if(!nodes.has(id))nodes.set(id,{value:'',children:[{focus(){}},{focus(){}}],setAttribute(){},
            focus(){},querySelector(){},replaceChildren(){}});
        return nodes.get(id);
    };
    const row={dataset:{station:'ski'},isConnected:true,querySelector:$};
    $('snow-groups').querySelectorAll=q=>q.includes('data-station')?[row]:[];
    const context={Date:Clock,MeteoCore:C,AbortController,URL,URLSearchParams,document:{querySelectorAll:()=>[]},
        window:{scrollTo(){}},setTimeout(){},clearTimeout(){}};
    vm.runInNewContext(script,context);
    const weather=(i,time)=>({
        location_id:i,current:{time,temperature_2m:i?-4:3,snow_depth:0.22,weather_code:61,precipitation:1,
            cloud_cover:100,cloud_cover_low:98,is_day:1,wind_speed_10m:7,wind_gusts_10m:23},
        daily:{time:[time],temperature_2m_min:[-4],temperature_2m_max:[5],weather_code:[80],precipitation_sum:[1],snowfall_sum:[0],
            wind_gusts_10m_max:[65],precipitation_probability_max:[80],sunshine_duration:[4500]},
        hourly:{time:[time],cloud_cover:[100],cloud_cover_low:[97],is_day:[1]}
    });
    const report=()=>({station_id:'ski',date:'2026-12-20',checked_at:new Date(state.checked??state.now).toISOString(),
        snow:[{name:'Village',cm:state.depth,altitude:1000}],trails:{open:4,total:7},...state.extra});
    async function fetchJSON(url,signal){
        const q=new URL(url).searchParams;
        const kind=q.has('mode')?'list':q.has('station')?'report':q.has('daily')?'detail':'preview';
        state.requests.push({kind,signal,q});
        if(state.pending)return state.pending;
        if(kind==='report')return report();
        if(kind==='list')return {reports:state.empty?[]:[report()]};
        const time=(state.time??state.now)/1000;
        return kind==='detail'?[weather(1,time),weather(0,time)]:weather(0,time);
    }
    const view=context.MeteoSnow.create({$,C,storage:{get:(k,d)=>store.get(k)??d,set:(k,v)=>store.set(k,v)},
        catalog,service:{base:'https://test.invalid/'},
        fetchJSON,icon:()=>'',weather:C.weatherSymbol,escape:v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),isPinned:()=>false,
        observations:{resorts(){state.mounts++;},leave(){},refresh(){}}});
    return {view,state,$,store};
}

test('La fiche distingue les points, le ciel des averses et les ouvertures après minuit à Paris',async()=>{
    const {view,state:s,$,store}=setup();
    s.now=Date.UTC(2026,11,20,22,59);
    view.enter('ski');await flush();
    assert.match($('snow-current').innerHTML,/3°/);
    assert.doesNotMatch($('snow-current').innerHTML,/Nuages bas/);
    assert.match($('snow-days').innerHTML,/m74-021/);
    assert.match($('snow-report').innerHTML,/4 \/ 7/);
    $('snow-levels').onclick({target:{closest:()=>({dataset:{level:'1'}})}});
    await view.refresh();
    assert.equal(s.requests.length,2);
    s.now+=120000;await view.refresh();
    assert.equal(s.requests.length,4);
    assert.equal(store.get(base).at,s.now);
    assert.match($('snow-current').innerHTML,/Pic/);
    assert.match($('snow-current').innerHTML,/-4°/);
    assert.doesNotMatch($('snow-report').innerHTML,/4 \/ 7/);
    assert.match($('snow-report').innerHTML,/30 cm/);
    assert.match($('snow-report').innerHTML,/Bulletin du 20/);
});

test('Actualiser conserve les données plus récentes puis réessaie sans attendre le délai du cache',async()=>{
    const {view,state:s,$,store}=setup();
    view.enter('ski');await flush();
    const original=store.get(base);
    s.time=s.checked=s.now-15*60000;s.depth=11;
    await view.refresh(true);
    assert.equal(store.get(base),original);
    assert.match($('snow-days').innerHTML,/Réessayer/);
    assert.match($('snow-report').innerHTML,/30 cm/);
    delete s.time;delete s.checked;s.now+=60000;s.depth=32;
    await view.refresh();
    assert.match($('snow-report').innerHTML,/32 cm/);
    assert.doesNotMatch($('snow-days').innerHTML,/Réessayer/);
    assert.equal(store.get(base).at,s.now);
});

test('Liste actualisée sur place, cache de prévisions distinct et secours si les bulletins sont vides',async()=>{
    const {view,state:s,$,store}=setup();
    view.enter('ski');await flush();
    const initial=s.now;
    s.now+=21*60000;s.depth=37;
    view.enter();await flush();await view.refresh();
    assert.equal(store.get(base).at,s.now);
    assert.equal(store.get(base).value.dailyAt,initial);
    assert.match($('.snow-preview-extra').innerHTML,/37 cm/);
    assert.equal(s.mounts,0);
    s.empty=true;await view.refresh(true);
    assert.match($('.snow-preview-extra').innerHTML,/37 cm/);
    assert.match($('.snow-preview-extra').innerHTML,/enregistré/);
    assert.equal(s.mounts,0);
    $('snow-layout').onclick();
    assert.equal(store.get('snow.layout'),'map');
    assert.equal(s.mounts,1);
    await view.refresh(true);
    assert.equal(s.mounts,1);
    $('snow-layout').onclick();
    assert.equal(store.get('snow.layout'),'list');
});

test('Le filtre des pistes ouvertes suit les bulletins et le changement de jour sans rouvrir la liste',async()=>{
    const {view,state:s,$}=setup();
    view.enter();await flush();
    $('snow-open').onclick();
    assert.equal($('snow-count').textContent,'1 station');
    s.extra={trails:{open:0,total:7,planned:3},lifts:{open:2,total:2}};
    s.now+=60000;
    await view.refresh(true);
    assert.equal($('snow-count').textContent,'0 stations');
    assert.equal($('snow-empty').hidden,false);
    s.extra={trails:{open:2,total:7}};
    s.now+=60000;
    await view.refresh(true);
    assert.equal($('snow-count').textContent,'1 station');
    s.now+=86400000;
    await view.refresh(true);
    assert.equal($('snow-count').textContent,'0 stations');
    $('snow-reset').onclick();
    assert.equal($('snow-count').textContent,'1 station');
});

test('La reprise relance les requêtes annulées et ignore les réponses tardives',async()=>{
    const {view,state:s,store}=setup();
    let finish;
    s.pending=new Promise(resolve=>{finish=resolve;});
    view.enter('ski');view.suspend();
    assert.ok(s.requests.every(r=>r.signal.aborted));
    delete s.pending;
    await view.refresh();
    const valid=store.get(base);
    assert.equal(valid.value.current.temperature_2m,3);
    finish({current:{time:s.now/1000,temperature_2m:99},snow:[]});await flush();
    assert.equal(store.get(base),valid);
    assert.equal(store.get('snow.report2.ski').value.snow[0].cm,30);
});

test('Les tuiles partagent une requête en cours et renouvellent séparément météo et bulletin',async()=>{
    const {view,state:s,store}=setup();
    const updates=[];
    await Promise.all([view.loadHome([station],false,()=>updates.push('ancien')),
        view.loadHome([station],false,()=>updates.push('actuel'))]);
    assert.deepEqual(updates,['actuel','actuel']);
    s.now+=15*60000;await view.loadHome([station],false,()=>{});
    assert.deepEqual(s.requests.map(r=>r.kind),['preview','report','report']);
    const initial=store.get(base);
    s.now+=5*60000;s.time=s.now-3*3600000;
    await view.loadHome([station],false,()=>{});
    assert.equal(store.get(base),initial);
    delete s.time;
    await view.loadHome([station],false,()=>{});
    assert.equal(store.get(base).at,s.now);
});

test('Une source en panne conserve la hauteur datée sans recycler les ouvertures',async()=>{
    const {displayReport}=await import('../supabase/functions/meteo74-neige/reports.mjs');
    const {view,state:s,$}=setup();
    const row={date:'2026-12-20',checked_at:new Date(s.now).toISOString(),snow:[{cm:30}],trails:{open:4,total:7},routes:[{name:'A'}]};
    assert.equal(displayReport(row,s.now),row);
    assert.deepEqual(displayReport(row,s.now,true).snow,row.snow);
    assert.equal(displayReport(row,s.now,true).trails,null);
    assert.deepEqual(displayReport(row,s.now+91*60000).routes,[]);
    assert.deepEqual(displayReport(row,s.now+4*86400000).snow,[]);
    s.checked=s.now-96*60000;
    view.enter('ski');await flush();
    assert.match($('snow-report').innerHTML,/30 cm/);
    assert.match($('snow-report').innerHTML,/Dernière vérification/);
    assert.doesNotMatch($('snow-report').innerHTML,/4 \/ 7/);
    delete s.checked;
    await view.refresh(true);
    assert.match($('snow-report').innerHTML,/4 \/ 7/);
});

test('Liste et fiche conservent les trois compteurs et distinguent prévisions et état réel',async()=>{
    const {view,state:s,$}=setup();
    s.extra={areaStatus:'partial',lifts:{open:0,total:6,planned:2},km:{open:2.5,total:7},hours:'09:00 – 17:00',
        publisher:'Office',scope:'Secteur nord',dateKind:'consulted',snowPublisher:'Pisteurs',snowDate:'2026-12-19',
        snow:[{name:'Crête',cm:0,quality:'Dure',freshCm:0},{name:'Col',cm:52,lastSnowCm:12,lastSnowDate:'2026-12-18'}],
        routes:[{name:'La Bleue',type:'trails',status:'unknown',difficulty:'blue',lengthKm:1.2,sector:'Vallon'},
            {name:'Télésiège',type:'lifts',status:'planned',hours:'10:00 – 15:00'},{name:'Violette',type:'trails',status:'closed'}]};
    view.enter();await flush();
    const card=$('.snow-preview-extra').innerHTML;
    for(const text of ['Pistes · 4 / 7','Remontées · 0 / 6','2,5 / 7 km','0 cm · Crête','52 cm · Col','19 déc.'])assert.ok(card.includes(text),text);
    view.enter('ski');await flush();
    const details=$('snow-report').innerHTML;
    for(const text of ['Partiellement ouvert','2 prévues','09:00 – 17:00','Consulté le 20 déc. 2026 · Office · Secteur nord',
        'Bulletin du 19 déc. 2026 · Pisteurs','Dure · 0 cm en 24 h','Dernière chute · 12 cm · 18 déc.',
        'Vallon · Bleue · 1,2 km','Non communiqué','Prévue','Fermée','10:00 – 15:00'])assert.ok(details.includes(text),text);
    assert.doesNotMatch(details,/Estimation/);
});

test('Le modèle local prend le relais quand la hauteur manque, même si les ouvertures sont disponibles',async()=>{
    const {view,state:s,$}=setup();
    s.extra={snow:[],quality:'Fraîche',freshCm:3,lastSnowDate:'2026-12-19',lastSnowCm:8};
    view.enter();await flush();await view.refresh();
    assert.match($('.snow-preview-extra').innerHTML,/22 cm à/);
    view.enter('ski');await flush();
    assert.match($('snow-current').innerHTML,/Vent.*7 km\/h.*Rafales.*23 km\/h/);
    assert.match($('snow-days').innerHTML,/80 %.*65 km\/h.*1 h 15/);
    assert.match($('snow-report').innerHTML,/4 \/ 7.*Fraîche.*3 cm.*8 cm · 19 déc.*Neige à 1.000 m.*22 cm.*Open-Meteo/);
    $('snow-levels').onclick({target:{closest:()=>({dataset:{level:'1'}})}});
    assert.match($('snow-report').innerHTML,/Neige à 2.000 m/);
    s.now+=65*60000;s.time=s.now-65*60000;
    await view.refresh(true);
    assert.doesNotMatch($('snow-report').innerHTML,/Estimation/);
});

test('Un bilan des deux jours précédents reste cantonné à la fiche et ne vaut jamais ouverture du jour',async()=>{
    const {view,state:s,$}=setup();
    s.extra={trails:null,lastOpening:{publisher:'Station',scope:'Plateau',date:'2026-12-18',trails:{open:5,total:9},areaStatus:'open'}};
    view.enter();await flush();
    assert.doesNotMatch($('.snow-preview-extra').innerHTML,/5 \/ 9|Ouvert/);
    view.enter('ski');await flush();
    assert.match($('snow-report').innerHTML,/jour non communiquées.*Dernier bilan du 18 déc.*5 \/ 9.*Station · Plateau/);
    s.extra.lastOpening.date='2026-12-17';
    await view.refresh(true);
    assert.doesNotMatch($('snow-report').innerHTML,/Dernier bilan|5 \/ 9/);
    s.extra.lastOpening.date='2026-12-19';s.extra.areaStatus='planned';
    await view.refresh(true);
    assert.match($('snow-report').innerHTML,/Ouverture prévue/);
    assert.doesNotMatch($('snow-report').innerHTML,/Dernier bilan|5 \/ 9/);
});

test('Les ouvertures du jour complètent la neige déjà reçue sans en modifier la source ni la date',async()=>{
    const {view,state:s,$}=setup();
    s.extra={trails:null,publisher:'Nivologie'};
    view.enter('ski');await flush();
    s.checked=s.now-5000;
    s.extra={publisher:'Exploitant',snow:[]};
    await view.refresh(true);
    assert.match($('snow-report').innerHTML,/4 \/ 7.*Exploitant.*30 cm.*20 déc. 2026 · Nivologie/);
    s.extra={stale:true,trails:null,snow:[]};
    await view.refresh(true);
    assert.doesNotMatch($('snow-report').innerHTML,/4 \/ 7/);
    assert.match($('snow-report').innerHTML,/30 cm.*Nivologie.*Réessayer/);
});

test('Les crédits du bulletin affichent uniquement les liens HTTPS valides et échappent les noms',async()=>{
    const {view,state:s,$}=setup();
    s.extra={publisher:'<script>',credits:[
        {name:'<Office>',url:'https://ski.example/?a=1&b=2'},{name:'Danger',url:'javascript:alert(1)'},
        {name:'Ancien',url:'http://ski.example/'},{name:'Invalide',url:'https://'},
        {name:'Identifiants',url:'https://test@ski.example/'}]};
    view.enter('ski');await flush();
    const html=$('snow-report').innerHTML;
    assert.doesNotMatch(html,/<script>|<Office>|Danger|Ancien|Invalide|Identifiants/);
    assert.match(html,/&lt;script&gt;.*href="https:\/\/ski.example\/\?a=1&amp;b=2".*&lt;Office&gt;/);
});

test('Les pistes sont décomptées par couleur et le cumul annoncé est séparé de la hauteur estimée',async()=>{
    const {view,state:s,$}=setup();
    s.extra={snow:[],accumulation:{name:'Pré Richard',cm:30},seasonFrom:'2026-12-12',seasonEnd:'2027-04-10',
        routes:['open','planned','unknown'].map(status=>({type:'trails',name:status,difficulty:'green',status}))};
    view.enter('ski');await flush();
    const html=$('snow-report').innerHTML;
    assert.match(html,/Vertes.*1 \/ 2/);
    assert.match(html,/Saison annoncée du 12 déc. 2026 au 10 avr. 2027/);
    assert.match(html,/Cumul annoncé · Pré Richard.*30 cm.*Neige à.*22 cm/);
});

test('La fiche de Sommand garde ses coordonnées du pied au sommet, le bulletin commun reste en cache au Praz',async()=>{
    const catalog=require('../app/src/main/assets/web/snow-stations.js');
    const {view,state:s,$}=setup({...catalog,summitSources:{}});
    view.enter('sommand');await flush();
    assert.equal($('snow-name').textContent,'Sommand');
    assert.equal($('snow-domain').textContent,'Bulletin commun · Praz de Lys–Sommand');
    assert.equal($('snow-domain').hidden,false);
    assert.equal($('snow-area-wrap').hidden,true);
    assert.match($('snow-current').innerHTML,/Télésiège du Col de Sommand/);
    const forecasts=()=>s.requests.filter(r=>r.kind==='detail').map(({q})=>['latitude','longitude','elevation'].map(k=>q.get(k)));
    assert.deepEqual(forecasts(),[['46.16156,46.15255','6.5566,6.57103','1425,1800']]);
    view.enter('praz-de-lyssommand');await flush();
    assert.equal($('snow-name').textContent,'Praz de Lys');
    assert.match($('snow-current').innerHTML,/Télésiège du Haut Fleury/);
    assert.deepEqual(forecasts()[1],['46.14793,46.1479','6.58427,6.5635','1482,1980']);
    assert.deepEqual(s.requests.filter(r=>r.kind==='report').map(r=>r.q.get('station')),['praz-de-lyssommand']);
    assert.match($('snow-report').innerHTML,/4 \/ 7/);
});
