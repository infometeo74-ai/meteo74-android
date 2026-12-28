const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const read=file=>fs.readFileSync(require.resolve('../app/src/main/assets/web/'+file),'utf8');
const html=read('index.html').match(/<section id="view-radar"[\s\S]*?<\/section>/)[0];

test('Une carte unique sans sélecteur conserve la neige, les nuages et la lecture',()=>{
    const dialog=html.match(/<dialog id="radar-panel"[\s\S]*?<\/dialog>/)[0];
    const outside=html.replace(dialog,'');
    assert.doesNotMatch(html,/radar-(swiss|france|europe|providers|source)|trois cartes|Zone du radar/);
    for(const id of ['radar-clouds','radar-snow','radar-settings',
        'map','recenter','retry-radar','radar-play','radar-range','radar-legend','radar-message']){
        assert.ok(outside.includes('id="'+id+'"'),id);
    }
    assert.match(dialog,/id="radar-opacity"/);
    assert.match(dialog,/id="radar-speed"/);
    assert.match(dialog,/close-dialog/);
    const ids=Array.from(html.matchAll(/ id="([^"]+)"/g),m=>m[1]);
    assert.equal(new Set(ids).size,ids.length);
});

test('L’opacité suit le choix restauré par le lecteur puis ses mises à jour',()=>{
    const controls=new Map();
    const $=id=>{
        if(!controls.has(id))controls.set(id,{
            addEventListener(event,fn){this[event]=fn;},
            setAttribute(key,value){this[key]=value;}
        });
        return controls.get(id);
    };
    const panel=$('radar-panel'),button=$('radar-settings'),range=$('radar-opacity'),value=$('radar-opacity-value');
    panel.showModal=()=>{assert.ok(!panel.open);panel.open=true;};
    const context={window:{},document:{getElementById:$},setInterval(){}};
    vm.runInNewContext(read('radar-options.js'),context);
    vm.runInNewContext(read('radar-player.js'),context);
    const saved=new Map();
    context.window.MeteoRadar.create({$,storage:{get:(_,fallback)=>fallback,set:(k,v)=>saved.set(k,v)}});
    range.value='59';
    button.click();button.click();
    assert.equal(value.value,'59 %');
    assert.equal(button['aria-expanded'],'true');
    range.value='20';
    range.input();range.oninput({target:range});
    assert.equal(value.value,'20 %');
    assert.equal(range['aria-valuetext'],'20 %');
    assert.equal(saved.get('radar.opacity'),0.2);
    panel.open=false;panel.close();
    assert.equal(button['aria-expanded'],'false');
    button.click();
    assert.equal(value.value,'20 %');
});

test('Une image satellite reçue reste visible et alimente uniquement les crédits des paramètres',()=>{
    const controls=new Map(),page=read('index.html');
    const $=id=>{
        assert.ok(page.includes('id="'+id+'"'),id);
        if(!controls.has(id))controls.set(id,{style:{setProperty(){}},classList:{toggle(){}},setAttribute(){}});
        return controls.get(id);
    };
    const time=Date.UTC(2026,11,28,8)/1000,view={firstTime:time-300,lastTime:time};
    const node={style:{}},frame={time,product:'clouds'};
    let painted,scheduled=0;
    const context={
        RadarPlayback:{createPainter:()=>({show(a){painted=a;},clear(){}})},
        RadarClouds:{
            products:['clouds'],period:()=>300,pair:frames=>({a:frames[0],f:0}),
            area:()=>({key:'local',left:0,top:0,cssW:320,cssH:480,z:8}),
            engine:receive=>task=>{
                if(task.type==='load')receive({type:'batch',id:task.id,frames:[frame],latest:time});
            }
        }
    };
    vm.runInNewContext(read('radar-cloud-layer.js'),context);
    const layer=context.RadarCloudLayer.create({$,node,storage:{get:(_,v)=>v,set(){}},
        map:{unproject:p=>p},position(){},clock:()=> '09:00',current:()=>view,visible:()=>true,schedule(){scheduled++;}});
    $('radar-clouds').checked=true;
    $('radar-clouds').onchange();
    layer.show(time,false);
    assert.ok(scheduled);
    assert.equal(painted,frame);
    assert.equal(node.hidden,false);
    assert.equal($('radar-cloud-status').textContent,'Nuages · 09:00');
    assert.match($('satellite-credit').textContent,/Meteosat .*2026/);
    assert.ok(page.indexOf('id="satellite-credit"')>page.indexOf('<summary>Sources et licences</summary>'));
    assert.doesNotMatch(html,/satellite-credit/);
    $('radar-clouds').checked=false;
    $('radar-clouds').onchange();
    assert.equal(node.hidden,true);
    assert.equal($('radar-cloud-window').hidden,true);
});
