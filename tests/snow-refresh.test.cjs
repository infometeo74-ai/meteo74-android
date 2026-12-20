const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const C=require('../app/src/main/assets/web/core.js');
const script=fs.readFileSync(require.resolve('../app/src/main/assets/web/snow.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const station={id:'ski',name:'Station',kind:'alpin',region:0,domain:'Domaine',report:true,
    areas:[{name:'Secteur',landmark:'Village',summit:'Pic',points:[[46,6,1000],[46.1,6.1,2000]]}]};
const base='snow.point.46,6,1000';

function setup(){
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
    const context={Date:Clock,MeteoCore:C,AbortController,URLSearchParams,document:{querySelectorAll:()=>[]},
        window:{scrollTo(){}},setTimeout(){},clearTimeout(){}};
    vm.runInNewContext(script,context);
    const weather=(i,time)=>({
        location_id:i,current:{time,temperature_2m:i?-4:3,snow_depth:0.22,weather_code:61,precipitation:1,
            cloud_cover:100,cloud_cover_low:98,is_day:1},
        daily:{time:[time],temperature_2m_min:[-4],temperature_2m_max:[5],weather_code:[80],precipitation_sum:[1],snowfall_sum:[0]},
        hourly:{time:[time],cloud_cover:[100],cloud_cover_low:[97],is_day:[1]}
    });
    const report=()=>({station_id:'ski',date:'2026-12-20',checked_at:new Date(state.checked??state.now).toISOString(),
        snow:[{name:'Village',cm:state.depth,altitude:1000}],trails:{open:4,total:7}});
    async function fetchJSON(url,signal){
        const q=new URL(url).searchParams;
        const kind=q.has('mode')?'list':q.has('station')?'report':q.has('daily')?'detail':'preview';
        state.requests.push({kind,signal});
        if(state.pending)return state.pending;
        if(kind==='report')return report();
        if(kind==='list')return {reports:state.empty?[]:[report()]};
        const time=(state.time??state.now)/1000;
        return kind==='detail'?[weather(1,time),weather(0,time)]:weather(0,time);
    }
    const view=context.MeteoSnow.create({$,C,storage:{get:(k,d)=>store.get(k)??d,set:(k,v)=>store.set(k,v)},
        catalog:{stations:[station],regions:['Alpes'],summitSources:{}},service:{base:'https://test.invalid/'},
        fetchJSON,icon:()=>'',weather:C.weatherSymbol,escape:String,isPinned:()=>false,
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
    assert.equal(s.mounts,1);
    s.empty=true;await view.refresh(true);
    assert.match($('.snow-preview-extra').innerHTML,/37 cm/);
    assert.match($('.snow-preview-extra').innerHTML,/enregistré/);
    assert.equal(s.mounts,1);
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
