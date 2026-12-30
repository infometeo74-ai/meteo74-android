const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const C=require('../app/src/main/assets/web/core.js');
const script=fs.readFileSync(require.resolve('../app/src/main/assets/web/snow.js'),'utf8');

function stationPage(kind='alpin'){
    const now=Date.UTC(2026,11,20,10),time=now/1000;
    class Clock extends Date{static now(){return now;}}
    const base=[46,6,1000],pic=[46,6.1,2000],top=[46,6.2,2400];
    const areas=kind==='fond'?[{name:'',landmark:'Plateau',points:[base]}]:[
        {name:'Brévent',landmark:'Télécabine',summit:'Pic',points:[base,pic]},
        {name:'Balme',landmark:'Village',summit:'Col',points:[base,top],approx:true}];
    const station={id:'ski',name:'Station',region:0,domain:'Domaine',report:true,areas,kind};
    const report={station_id:'ski',date:'2026-12-20',checked_at:new Date(now).toISOString(),
        snow:[{name:'Balme',altitude:2400,cm:65},{name:'Village',altitude:1000,cm:0},{name:'Brévent',altitude:2000,cm:44}],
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
    const page=context.MeteoSnow.create({$,C,storage:{get:(k,d)=>cache.get(k)??d},observations:{leave(){}},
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
