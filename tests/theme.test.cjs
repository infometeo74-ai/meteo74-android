const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../app/src/main/assets/web/theme.js'),'utf8');
function app({dark=false,saved,offline=false,native=false}={}){
    const events={},messages=[],root={dataset:{}},bar={};
    const controls=['system','light','dark'].map(value=>({value,addEventListener(key,fn){this[key]=fn;}}));
    const media={matches:dark,addEventListener(key,fn){this[key]=fn;}};
    const bridge=native?{postMessage(mode){messages.push(mode);}}:undefined;
    const context={
        window:{matchMedia:()=>media,Meteo74Appearance:bridge},
        document:{documentElement:root,querySelector:()=>bar,querySelectorAll:()=>controls,addEventListener(key,fn){events[key]=fn;}},
        localStorage:{getItem(k){if(offline)throw Error();return saved;},
            setItem(key,value){if(offline)throw Error();assert.equal(key,'meteo74.theme');saved=value;}}
    };
    vm.runInNewContext(source,context);
    return {
        theme:()=>root.dataset.theme,bar:()=>bar.content,saved:()=>saved,events,bridge,messages,
        selected:()=>controls.find(c=>c.checked).value,
        select(value){for(const c of controls)c.checked=c.value===value;controls.find(c=>c.checked).change();},
        phone(change){media.matches=change;media.change();}
    };
}
test('Le thème suit le système à la première visite et conserve le choix manuel',()=>{
    const a=app({dark:true});
    assert.equal(a.theme(),'dark');assert.equal(a.selected(),'system');assert.equal(a.bar(),'#0E1B29');
    a.phone(false);assert.equal(a.theme(),'light');assert.equal(a.bar(),'#F2F6FB');
    a.select('dark');assert.equal(a.theme(),'dark');assert.equal(a.saved(),'"dark"');
    a.phone(true);a.phone(false);assert.equal(a.theme(),'dark');
    const b=app({saved:a.saved()});
    assert.equal(b.theme(),'dark');assert.equal(b.selected(),'dark');
    b.select('light');b.phone(true);assert.equal(b.theme(),'light');
    b.select('system');assert.equal(b.theme(),'dark');
});
test('Une valeur illisible ou un stockage indisponible ne bloquent pas le changement de thème',()=>{
    for(const settings of [{saved:'{'},{saved:'"inconnu"'},{offline:true}]){
        const a=app(settings);
        assert.equal(a.selected(),'system');a.select('dark');assert.equal(a.theme(),'dark');
    }
});
test('Les couleurs de la WebView suivent le téléphone en mode système sans écraser un choix manuel',()=>{
    const a=app({native:true});
    a.bridge.onmessage({data:'dark'});assert.equal(a.theme(),'dark');
    a.select('light');a.bridge.onmessage({data:'dark'});assert.equal(a.theme(),'light');
    a.events.visibilitychange();assert.deepEqual(a.messages,['system','light']);
    a.select('system');a.events.visibilitychange();
    assert.deepEqual(a.messages,['system','light','system','system']);
    a.bridge.onmessage({data:'dark'});assert.equal(a.theme(),'dark');
    a.events.visibilitychange();assert.equal(a.theme(),'dark');
    a.bridge.onmessage({data:'light'});assert.equal(a.theme(),'light');
});
