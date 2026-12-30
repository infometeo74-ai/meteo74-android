const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const C=require('../app/src/main/assets/web/core.js');
const catalog=require('../app/src/main/assets/web/snow-stations.js');
const script=fs.readFileSync(require.resolve('../app/src/main/assets/web/snow.js'),'utf8');
const MeteoSnowDepths=require('../app/src/main/assets/web/snow-depths.js');
const posts=fs.readFileSync(require.resolve('../app/src/main/assets/web/snow-posts.js'),'utf8');
const resort=id=>catalog.stations.find(s=>s.id===id);
const megeve=resort('megeve'),contamines=resort('les-contamines-montjoie');
const absent={depth:null,where:null,fresh:null,opening:null};

function setup(initial={}){
    const state={now:Date.UTC(2026,11,27,12),queries:[]};
    class Clock extends Date{static now(){return state.now;}}
    const context={Date:Clock,MeteoCore:C,MeteoSnowDepths,AbortController,URLSearchParams,document:{querySelectorAll:()=>[]}};
    vm.runInNewContext(posts,context);
    vm.runInNewContext(script,context);
    const store=new Map(Object.entries(initial)),nodes=new Map();
    const $=id=>{if(!nodes.has(id))nodes.set(id,{});return nodes.get(id);};
    const storage={get:(k,d)=>store.get(k)??d,set:(k,v)=>store.set(k,v)};
    async function fetchJSON(url,signal){
        const q=new URL(url).searchParams;
        state.queries.push({q,signal});
        if(state.pending)return state.pending;
        if(!q.has('station'))return {current:{time:state.now/1000,snow_depth:0.23}};
        return {date:'2026-12-27',checked_at:new Date(state.now).toISOString(),
            snow:[],...state.report};
    }
    const winter=context.MeteoSnow.create({$,C,storage,catalog,service:{base:'https://test.invalid/'},
        fetchJSON,icon:()=>'',escape:String});
    const info=(s=megeve)=>({...winter.homeInfo(s)});
    return {winter,state,store,info};
}

test('Une seule demande du bulletin de Megève pour les favoris fusionnés, sans météo de télécabine',async()=>{
    const {winter,state:s,info}=setup();
    assert.deepEqual(info(),absent);
    s.report={trails:{open:38,total:53},lifts:{open:12,total:24},
        snow:[{name:'Sommet',cm:100,altitude:2353,freshCm:25},{name:'Départ',cm:42,altitude:1120,freshCm:4.5}]};
    const ids=[];
    await Promise.all([winter.loadHome([],false,()=>ids.push('ancien'),[megeve,megeve]),
        winter.loadHomeReports([megeve],false,station=>ids.push(station.id))]);
    assert.deepEqual(ids,['megeve']);
    assert.deepEqual(info(),{depth:'42 cm',where:'1 120 m',fresh:'4,5 cm',opening:'38/53 pistes'});
    await winter.loadHomeReports([megeve],false,()=>{});
    assert.deepEqual(s.queries.map(x=>x.q.get('station')),['megeve']);
    await winter.loadHomeReports([megeve],true,()=>{});
    assert.equal(s.queries.length,2);
});

test('Les stations autonomes chargent leur propre météo, les stations associées restent limitées aux bulletins',async()=>{
    const {winter,state:s,info}=setup();
    await winter.loadHome([contamines],false,()=>{},[megeve,contamines]);
    assert.equal(s.queries.length,3);
    const temps=s.queries.filter(x=>x.q.has('latitude'));
    assert.equal(temps.length,1);
    assert.equal(temps[0].q.get('elevation'),String(contamines.areas[0].points[0][2]));
    assert.deepEqual(info(),absent);
    assert.deepEqual(info(contamines),{...absent,depth:'≈ 23 cm',where:'1 186 m'});
    s.now+=3600000;
    assert.deepEqual(info(contamines),absent);
});

test('Zéros et absences, quantités annoncées et dernières chutes restent distincts',async()=>{
    const {winter,state:s,info}=setup();
    s.report={trails:{open:0,total:40},snow:[{name:'Bas des pistes',cm:0,freshCm:0}]};
    await winter.loadHomeReports([megeve],false,()=>{});
    assert.deepEqual(info(),{depth:'0 cm',where:'Bas des pistes',fresh:'0 cm',opening:'0/40 pistes'});
    s.now+=60000;
    s.report={snow:[{name:'Village',cm:7,lastSnowCm:6}],trails:{planned:8,total:40},accumulation:{cm:12}};
    await winter.loadHomeReports([megeve],true,()=>{});
    assert.deepEqual(info(),{depth:'7 cm',where:'Village',fresh:null,opening:null});
});

test('Le cumul 24 h ne provient ni du sommet ni d’une balise hors période',async()=>{
    const {winter,state:s,info}=setup();
    s.report={snow:[{altitude:1450,cm:39},{altitude:1870,cm:76,freshCm:4.8}],freshCm:4.8};
    await winter.loadHomeReports([contamines],false,()=>{});
    assert.deepEqual(info(contamines),{depth:'39 cm',where:'1 450 m',fresh:null,opening:null});
    s.now+=60000;
    s.report.snow[0]={altitude:1450,cm:39,freshCm:3.9,freshEnd:s.now-91*60000};
    await winter.loadHomeReports([contamines],true,()=>{});
    assert.equal(info(contamines).fresh,null);
    s.now+=60000;
    s.report.snow[0].freshEnd=s.now-60000;
    await winter.loadHomeReports([contamines],true,()=>{});
    assert.equal(info(contamines).fresh,'3,9 cm');
});

test('Un bulletin ne peut pas rajeunir la neige d’hier ni les ouvertures périmées',async()=>{
    const {winter,state:s,info}=setup();
    s.report={snowDate:'2026-12-26',snow:[{cm:37,altitude:1120}],freshCm:8,trails:{open:21,total:65}};
    await winter.loadHomeReports([megeve],false,()=>{});
    assert.deepEqual(info(),{...absent,opening:'21/65 pistes'});
    s.now+=91*60000;
    assert.deepEqual(info(),absent);
    s.report={date:'2026-12-26',snowDate:'2026-12-27',snow:[{cm:1,altitude:1120}],freshCm:0,trails:{open:21,total:65}};
    await winter.loadHomeReports([megeve],true,()=>{});
    assert.deepEqual(info(),{depth:'1 cm',where:'1 120 m',fresh:'0 cm',opening:null});
});

test('Le cache de Montagne fournit les mêmes mesures sans doubler une requête récente',async()=>{
    const at=Date.UTC(2026,11,27,12);
    const {winter,state:s,info}=setup({'snow.directory.v1':{at,value:{megeve:{date:'2026-12-27',
        checked_at:new Date(at).toISOString(),snow:[{cm:25,altitude:1200}],trails:{open:7,total:45}}}}});
    await winter.loadHomeReports([megeve],false,()=>{});
    assert.equal(s.queries.length,0);
    assert.equal(info().opening,'7/45 pistes');
    s.now+=15*60000;
    await winter.loadHomeReports([megeve],false,()=>{});
    assert.equal(s.queries.length,1);
});

test('Quitter la fiche annule les compléments et ignore la réponse tardive',async()=>{
    const {winter,state:s,info}=setup();
    let finish;
    s.pending=new Promise(done=>{finish=done;});
    const updates=[];
    const task=winter.loadHomeReports([megeve],false,station=>updates.push(station));
    winter.stopHome();
    assert.ok(s.queries[0].signal.aborted);
    finish({date:'2026-12-27',snow:[{cm:99}],trails:{open:6}});
    await task;
    assert.deepEqual(updates,[]);
    assert.deepEqual(info(),absent);
});

test('Un bulletin par sport pour les deux versants, sans inventer de relevé à Sommand',async()=>{
    const {winter,state:s,store,info}=setup();
    const id='praz-de-lyssommand',ids=[id,'sommand','fond-'+id,'fond-sommand'];
    const rows=ids.map(resort),updates=[];
    s.report={trails:{open:12,total:20},freshCm:5,snow:[
        {name:'Centre station',cm:21,altitude:1450},{name:'Haut Fleury',cm:45,altitude:1970,freshCm:3}
    ]};
    await winter.loadHomeReports(rows,true,station=>updates.push(station.id));
    assert.deepEqual(s.queries.map(x=>x.q.get('station')).sort(),['fond-'+id,id]);
    assert.deepEqual(updates.sort(),ids.slice().sort());
    assert.equal(store.has('snow.report2.sommand'),false);
    assert.ok(store.has('snow.report2.'+id)&&store.has('snow.report2.fond-'+id));
    assert.deepEqual(info(rows[0]),{depth:'21 cm',where:'1 450 m',fresh:null,opening:'Domaine commun · 12/20 pistes'});
    for(const row of rows.slice(1))assert.deepEqual(info(row),{...absent,opening:'Domaine commun · 12/20 pistes'});
    await winter.loadHomeReports(rows.slice(1),false,()=>{});
    assert.equal(s.queries.length,2);
});

test('Les synthèses alpines et nordiques existantes restent distinctes, même hors connexion à Sommand',async()=>{
    const id='praz-de-lyssommand',at=Date.UTC(2026,11,27,12);
    const row={date:'2026-12-27',checked_at:new Date(at).toISOString(),snow:[]};
    const value={[id]:{...row,trails:{open:15,total:20}},['fond-'+id]:{...row,km:{open:8,total:40}}};
    const {winter,state,info}=setup({'snow.directory.v1':{at,value}});
    const alpin=resort('sommand'),fond=resort('fond-sommand');
    await winter.loadHomeReports([fond,alpin],false,()=>{});
    assert.equal(state.queries.length,0);
    assert.equal(info(alpin).opening,'Domaine commun · 15/20 pistes');
    assert.equal(winter.homeInfo(alpin,{includeScope:false}).opening,'15/20 pistes');
    assert.equal(info(fond).opening,'Domaine commun · 8/40 km');
});

test('Le foyer des Moises ne récupère pas les 3 cm de La Frastaz malgré seulement 25 m de dénivelé',async()=>{
    const s=resort('fond-les-moises'),{winter,state,info}=setup();
    state.report={snow:[{name:'Station des Habères (La Frastaz)',altitude:1100,cm:3},
        {name:'Station du Col du Feu (Trécout)',altitude:1200,cm:0},{name:'Sommet Mont Forchat',altitude:1539,cm:15}]};
    await winter.loadHomeReports([s],true,()=>{});
    assert.deepEqual(info(s),absent);
    state.now+=60000;
    state.report.snow.push({name:'Station des Moises (Foyer nordique)',altitude:1075,cm:0});
    await winter.loadHomeReports([s],true,()=>{});
    assert.deepEqual(info(s),{...absent,depth:'0 cm',where:'1 075 m'});
});
