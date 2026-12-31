const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const C=require('../app/src/main/assets/web/core.js');
const script=fs.readFileSync(require.resolve('../app/src/main/assets/web/snow.js'),'utf8');

const now=Date.UTC(2026,11,20,10),hour=3600000;
function stationPage(kind='alpin',observations={},snow){
    const time=now/1000;
    class Clock extends Date{static now(){return now;}}
    const base=[46,6,1000],pic=[46,6.1,2000],top=[46,6.2,2400];
    const areas=kind==='fond'?[{name:'',landmark:'Plateau',points:[base]}]:[
        {name:'Brévent',landmark:'Télécabine',summit:'Pic',points:[base,pic]},
        {name:'Balme',landmark:'Village',summit:'Col',points:[base,top],approx:true}];
    const station={id:'ski',name:'Station',region:0,domain:'Domaine',report:true,areas,kind};
    const report={station_id:'ski',date:'2026-12-20',checked_at:new Date(now).toISOString(),
        snow:snow??[{name:'Balme',altitude:2400,cm:65},{name:'Village',altitude:1000,cm:0},{name:'Brévent',altitude:2000,cm:44}],
        ...(kind==='fond'?{km:{open:3.5,total:7},scope:'3,5 km de pistes tracées'}:{trails:{open:4,total:7}})};
    const cache=new Map([['snow.report2.ski',{at:now,value:report}]]);
    for(const [pt,temperature_2m] of [[base,3],[pic,-4],[top,-7]]){
        const current={time,temperature_2m,weather_code:61,precipitation:1,cloud_cover:100,cloud_cover_low:97,is_day:1,wind_speed_10m:7};
        const daily={time:[time],temperature_2m_min:[-4],temperature_2m_max:[5],weather_code:[61],sky:[{}],precipitation_sum:[1],snowfall_sum:[0]};
        cache.set('snow.point.'+pt.join(','),{at:now,value:{current,daily,dailyAt:now}});
    }
    const nodes=new Map();
    const $=id=>{
        if(!nodes.has(id))nodes.set(id,{value:'',children:[{focus(){}},{focus(){}}],setAttribute(k,v){this[k]=v;},
            focus(){},querySelector(){},querySelectorAll(){return [];},replaceChildren(){}});
        return nodes.get(id);
    };
    const window={scrollY:0,scrollTo(x,y){this.scrollY=y;}};
    const context={Date:Clock,MeteoCore:C,AbortController,URL,URLSearchParams,document:{querySelectorAll:()=>[]},
        window,setTimeout(){},clearTimeout(){}};
    vm.runInNewContext(script,context);
    const log=[];
    const page=context.MeteoSnow.create({$,C,storage:{get:(k,d)=>cache.get(k)??d},observations:{leave(){},...observations},
        catalog:{stations:[station],regions:['Alpes'],summitSources:{}},weather:C.weatherSymbol,icon:()=>'',escape:String,
        isPinned:()=>false,goHome:()=>log.push('home'),openWebcams:s=>log.push(s.id)});
    const click=(id,dataset)=>$(id).onclick({target:{closest:()=>({dataset})}});
    page.enter('ski');
    return {page,$,window,log,click};
}

test('La fiche affiche les deux altitudes et les relevés du secteur sans perdre les autres relevés',()=>{
    const {$,click}=stationPage();
    const depths=()=>$('snow-report').innerHTML.split('snow-depth-preview')[1].split('</section>')[0];
    assert.match($('snow-levels').innerHTML,/Départ.*3°.*Sommet.*-4°/);
    assert.doesNotMatch($('snow-levels').innerHTML,/Nuages bas/);
    assert.match(depths(),/Village.*0 cm.*Brévent.*44 cm/);
    assert.doesNotMatch(depths(),/65 cm/);
    assert.match($('snow-report').innerHTML,/65 cm/);
    click('snow-detail',{snowPage:'depth'});
    $('snow-area').value='1';$('snow-area').onchange();
    assert.match(depths(),/Village.*0 cm.*Balme.*65 cm/);
    assert.equal($('snow-detail')['data-panel'],'depth');
});

test('Le retour des webcams restaure le secteur, le sommet, les prévisions et le retour au favori',()=>{
    const {$,window,page,click,log}=stationPage();
    $('snow-area').value='1';$('snow-area').onchange();
    click('snow-detail',{snowPage:'days'});click('snow-levels',{level:'1'});
    window.scrollY=127;$('snow-webcams').onclick();
    const saved=page.snapshot();
    page.leave();page.restore(saved);
    assert.equal($('snow-forecast').hidden,false);
    assert.equal($('snow-report').hidden,true);
    assert.match($('snow-forecast-place').textContent,/Col.*[0-9] m/);
    assert.match($('snow-current').innerHTML,/-7°/);
    assert.equal(window.scrollY,127);
    assert.equal(page.back(),true);
    assert.deepEqual(log,['ski','home']);
});

test('Le ski de fond conserve un seul point météo et exprime les ouvertures en kilomètres',()=>{
    const {$,click}=stationPage('fond');
    const preview=$('snow-report').innerHTML.split('snow-depth-preview')[1].split('</section>')[0];
    assert.match(preview,/3 relevés.*Village.*0 cm.*Brévent.*44 cm.*Balme.*65 cm/);
    assert.match($('snow-levels').innerHTML,/Site nordique/);
    assert.doesNotMatch($('snow-levels').innerHTML,/Sommet/);
    assert.match($('snow-report').innerHTML,/3,5 \/ 7 km/);
    assert.equal($('snow-area-wrap').hidden,true);
    click('snow-levels',{level:'0'});
    assert.equal($('snow-current').hidden,false);
    assert.match($('snow-current').innerHTML,/7 km\/h/);
});

function fallsPage(snow,readingSite,cardSnowfall,loadCardFall){
    const depths={connect(){},shared:(_,report)=>report,estimate:()=>null,readingSite};
    const view=stationPage('fond',{depths,cardSnowfall,loadCardFall},snow);
    const falls=()=>view.$('snow-report').innerHTML.match(/class="snow-block snow-falls">([\s\S]*?)<\/section>/)?.[1]
        .replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()??'';
    return {...view,falls};
}

test('La fiche distingue le bulletin, la première heure complète et le cumul sur 24 h sans modifier la hauteur',()=>{
    const snow=[{name:'Plateau',altitude:1450,cm:40,lastSnowCm:5,lastSnowDate:'2026-12-20'}];
    const issuedAt=Date.parse('2026-12-20T08:33:00+01:00');
    let update,available=false;
    const {$,click,falls}=fallsPage(snow,(_s,_r,pt)=>({alt:pt.altitude,issuedAt}),site=>{
        assert.equal(site.issuedAt,issuedAt);
        return available?{since:1.7,start:now-2*hour,total:6.6,end:now}:null;
    },async (_signal,paint)=>{update=paint;});
    assert.equal(falls(),'');
    available=true;update();
    const summary=falls();
    assert.match(summary,/Depuis le bulletin Sur 24 h/);
    assert.match(summary,/Plateau 1 450 m ≈ 1,7 cm 09:00 ≈ 6,6 cm 11:00/);
    click('snow-detail',{snowPage:'depth'});
    assert.equal(falls(),summary);
    assert.match($('snow-report').innerHTML,/Dernière chute · 5 cm.*<strong>40 cm<\/strong>/);
});

test('Le relevé récent de 0 cm sur 24 h prime sur le modèle, même si le sol est enneigé',()=>{
    const observedAt=now-hour;
    const snow=[{name:'Signal',altitude:1870,cm:43,freshCm:0,freshEnd:observedAt}];
    const {falls,$}=fallsPage(snow,(_s,_r,pt)=>({alt:pt.altitude,observedAt:pt.freshEnd}),
        site=>({since:0,start:site.observedAt,total:8.5,end:now}));
    assert.match(falls(),/Depuis le relevé Sur 24 h Signal 1 870 m ≈ 0 cm 10:00 0 cm 10:00/);
    assert.doesNotMatch(falls(),/8,5 cm/);
    assert.match($('snow-report').innerHTML,/43 cm/);
});

test('Sur une fiche mixte, chaque poste garde son propre horaire et son type de référence',()=>{
    const snow=[{name:'Village',altitude:1000,cm:4},{name:'Signal',altitude:1870,cm:43,freshCm:8,freshEnd:now-hour}];
    const {falls}=fallsPage(snow,(_s,_r,pt)=>pt.freshEnd?{observedAt:pt.freshEnd}:{issuedAt:now-3*hour},
        site=>({since:site.issuedAt?2:1,start:site.issuedAt??site.observedAt,total:6,end:now}));
    assert.match(falls(),/Depuis Sur 24 h Village 1 000 m ≈ 2 cm Bulletin 08:00 ≈ 6 cm 11:00/);
    assert.match(falls(),/Signal 1 870 m ≈ 1 cm Relevé 10:00 8 cm 10:00/);
});

test('Sans heure de relevé, ni la dernière chute ni la vérification ne donnent un cumul depuis le relevé',()=>{
    const snow=[{name:'Village',altitude:1000,cm:0,lastSnowCm:5},{name:'Sommet',altitude:2000,cm:35,freshCm:7}];
    const {falls}=fallsPage(snow,(_s,_r,pt)=>({alt:pt.altitude}),()=>({since:null,total:2.5,end:now}));
    assert.match(falls(),/Village 1 000 m — ≈ 2,5 cm 11:00 Sommet 2 000 m — 7 cm Bulletin/);
});

test('Sans modèle, seuls les cumuls 24 h encore valides restent visibles, y compris les zéros',()=>{
    const snow=[{name:'Village',altitude:1000,cm:0,freshCm:0,freshEnd:now-60000},
        {name:'Brévent',altitude:2000,cm:44,freshCm:9,freshEnd:now-2*hour},
        {name:'Balme',altitude:2400,cm:65,freshCm:7,freshEnd:now+60000}];
    const {falls}=fallsPage(snow,()=>null,()=>null);
    assert.match(falls(),/Village 1 000 m — 0 cm 10:59/);
    assert.doesNotMatch(falls(),/Brévent|Balme|≈/);
});
