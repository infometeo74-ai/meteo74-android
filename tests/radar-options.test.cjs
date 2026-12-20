const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const read=file=>fs.readFileSync(require.resolve('../app/src/main/assets/web/'+file),'utf8');
const html=read('index.html').match(/<section id="view-radar"[\s\S]*?<\/section>/)[0];

test('Les trois zones, la neige et la lecture restent accessibles avec les réglages fermés',()=>{
    const dialog=html.match(/<dialog id="radar-panel"[\s\S]*?<\/dialog>/)[0];
    const outside=html.replace(dialog,'');
    for(const id of ['radar-swiss','radar-france','radar-europe','radar-snow','radar-settings',
        'map','recenter','retry-radar','radar-play','radar-range','radar-legend','radar-message','radar-source']){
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
