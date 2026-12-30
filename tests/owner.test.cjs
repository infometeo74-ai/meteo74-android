'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const source=require.resolve('../app/src/main/assets/web/owner.js');
const {validReport}=require(source);
const report=()=>({date:'2027-01-03',since:'2026-12-30',today:1,week:2,month:2,total:2,
    versions:[{version:'0.10.102',count:2}],
    days:Array.from({length:30},(_,i)=>({day:new Date(Date.UTC(2027,0,3-29+i)).toISOString().slice(0,10),
        active:+(i>=25),new:+(i===25||i===27)}))});
test('Rapport propriétaire sur 30 jours consécutifs, y compris au changement d’année',()=>{
    assert.ok(validReport(report()));
    for(const mutate of [
        r=>r.days.pop(),r=>r.days.reverse(),r=>r.days[1].day=r.days[0].day,
        r=>r.since='2027-02-31',r=>r.date='2027-01-02',r=>r.versions[0].version='<img>',
        r=>r.month='2',r=>r.days[29].new=-1,r=>r.days[3].active=Infinity,r=>r.week=2.2
    ]){
        const r=report();mutate(r);assert.equal(validReport(r),false);
    }
});
function setup(bridge=true){
    let dialog,expire,now=0;
    const calls=[];
    class Node extends EventTarget{
        children=[];style={};classList={toggle(){}};
        append(child){child.parent=this;this.children.push(child);}
        before(el){dialog=el;}
        setAttribute(name,value){this[name]=value;}
        showModal(){this.open=true;}
        close(){this.open=false;this.dispatchEvent(new Event('close'));}
        remove(){
            if(this===dialog)dialog=null;
            else if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);
        }
        replaceChildren(){this.children=[];}
        focus(){}
        querySelectorAll(){return this.children.flatMap(n=>n.type==='password'?[n]:n.querySelectorAll());}
    }
    const document=new Node(),window=new Node(),entry=new Node(),settings=new Node();
    const owner={postMessage:s=>calls.push(JSON.parse(s))};
    if(bridge)window.Meteo74Owner=owner;
    document.createElement=()=>new Node();
    document.getElementById=id=>({'about-dialog':settings,'owner-entry':entry,'owner-dialog':dialog})[id];
    function lookup(cls,node=dialog){
        if(!node)return;
        if(node.className==='owner-'+cls)return node;
        for(const child of node.children){const found=lookup(cls,child);if(found)return found;}
    }
    runInNewContext(readFileSync(source,'utf8'),{
        document,window,performance:{now:()=>now},
        setTimeout(fn,ms){if(ms===300000)expire=fn;},clearTimeout(){}
    });
    function taps(n){for(let i=0;i<n;i++)entry.dispatchEvent(new Event('click'));}
    taps(5);assert.ok(!dialog);
    settings.showModal();taps(4);assert.ok(!dialog);
    now+=3050;taps(4);assert.ok(!dialog);
    taps(1);assert.ok(dialog?.open);
    const reply=fields=>owner.onmessage({data:JSON.stringify({
        id:calls.at(-1).id,status:'ok',paired:false,bio:false,canBio:true,...fields
    })});
    return {lookup,reply,expire,document,calls,owner,taps,submit(pin,code=''){
        if(lookup('code'))lookup('code').value=code;
        lookup('pin').value=pin;lookup('submit').onclick();
    }};
}
test('Aucun accès de secours dans un navigateur sans interface native',()=>{
    const ui=setup(false);
    assert.match(ui.lookup('muted').textContent,/Android/);
    assert.equal(ui.calls.length,0);
    assert.ok(!ui.lookup('submit')&&!ui.lookup('cards'));
});
test('Association, PIN gardé comme texte, refus et limitation, aucun code conservé dans les champs',()=>{
    const ui=setup();
    assert.equal(ui.calls[0].action,'state');
    ui.reply({report:report()});assert.ok(!ui.lookup('cards'));
    const pin=ui.lookup('pin'),code=ui.lookup('code');
    ui.submit('000000','court');ui.submit('short','x'.repeat(32));assert.equal(ui.calls.length,1);
    ui.lookup('enable').checked=true;
    ui.submit('000000','x'.repeat(32));
    assert.deepEqual(ui.calls.at(-1),{id:2,action:'pin',code:'x'.repeat(32),pin:'000000',enable:true});
    assert.equal(pin.value,'');assert.equal(code.value,'');
    ui.reply({status:'refused',report:report()});
    assert.match(ui.lookup('status').textContent,/refusé/);assert.ok(!ui.lookup('cards'));
    ui.submit('000000','x'.repeat(32));
    ui.reply({status:'limited'});
    assert.match(ui.lookup('status').textContent,/15 minutes/);
    ui.expire();assert.ok(!ui.lookup('body'));
});
test('Après liaison, biométrie annulée puis PIN de secours et oubli avec confirmation',()=>{
    const ui=setup();
    ui.reply({paired:true,bio:true});assert.ok(!ui.lookup('code')&&!ui.lookup('enable'));
    ui.lookup('bio').onclick();assert.deepEqual(ui.calls.at(-1),{id:2,action:'bio'});
    ui.reply({status:'cancelled',paired:true,bio:true});assert.ok(!ui.lookup('cards'));
    ui.submit('000000');assert.deepEqual(ui.calls.at(-1),{id:3,action:'pin',code:'',pin:'000000',enable:false});
    ui.reply({paired:true,bio:true,report:report()});
    assert.ok(ui.lookup('cards'));
    ui.lookup('forget').onclick();ui.lookup('stay').onclick();
    assert.equal(ui.calls.length,3);
    ui.lookup('forget').onclick();ui.lookup('erase').onclick();
    assert.deepEqual(ui.calls.at(-1),{id:4,action:'forget'});
    ui.reply({});assert.ok(!ui.lookup('body'));
});
test('Biométrie sans PIN transmis, verrouillage en arrière-plan et réponse obsolète ignorée',()=>{
    const ui=setup();
    ui.reply({paired:true,bio:true});
    ui.lookup('bio').onclick();assert.deepEqual(ui.calls.at(-1),{id:2,action:'bio'});
    ui.document.hidden=true;ui.document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(ui.calls.at(-1).action,'cancel');assert.ok(!ui.lookup('body'));
    ui.document.hidden=false;ui.taps(5);
    ui.reply({paired:true,bio:true});ui.lookup('bio').onclick();
    ui.reply({id:2,paired:true,bio:true,report:report()});assert.ok(!ui.lookup('cards'));
    ui.reply({paired:true,bio:true,report:report()});assert.ok(ui.lookup('cards'));
    ui.lookup('close').onclick();assert.ok(!ui.lookup('body'));
});
test('Sans biométrie disponible, le PIN seul est proposé et la fermeture vide la saisie',()=>{
    const ui=setup();
    ui.reply({paired:true,canBio:false});
    assert.ok(!ui.lookup('bio')&&!ui.lookup('code')&&!ui.lookup('enable'));
    const pin=ui.lookup('pin');pin.value='000000';
    ui.lookup('close').onclick();assert.equal(pin.value,'');
});
