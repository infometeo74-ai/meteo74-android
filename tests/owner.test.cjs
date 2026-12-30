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
function setup(fetch){
    class Node extends EventTarget{
        children=[];
        append(child){this.children.push(child);}
        before(el){dialog=el;}
        setAttribute(name,value){this[name]=value;}
        showModal(){this.open=true;}
        close(){this.open=false;this.dispatchEvent(new Event('close'));}
        remove(){if(this===dialog)dialog=null;}
        replaceChildren(){this.children=[];}
        focus(){}
    }
    const document=new Node(),window=new Node(),entry=new Node(),settings=new Node();
    let dialog,expire;
    window.MeteoService={base:'https://example.test/',headers:{}};
    document.createElement=()=>new Node();
    document.getElementById=id=>({'about-dialog':settings,'owner-entry':entry,'owner-dialog':dialog})[id];
    function lookup(cls,node=dialog){
        if(!node)return;
        if(node.className==='owner-'+cls)return node;
        for(const child of node.children){const found=lookup(cls,child);if(found)return found;}
    }
    runInNewContext(readFileSync(source,'utf8'),{
        document,window,AbortController,fetch,performance,
        setTimeout(fn,ms){if(ms===300000)expire=fn;},clearTimeout(){}
    });
    function taps(n){for(let i=0;i<n;i++)entry.dispatchEvent(new Event('click'));}
    taps(5);assert.ok(!dialog);
    settings.showModal();taps(4);assert.ok(!dialog);
    taps(1);assert.ok(dialog?.open);
    return {lookup,expire,document,submit(code){lookup('code').value=code;return lookup('submit').onclick();}};
}
test('Un refus de lecture ne donne accès à aucun chiffre et le champ du code est vidé',async()=>{
    let requests=0;
    const ui=setup(async(url,o)=>{
        requests++;
        assert.equal(url,'https://example.test/meteo74-audience');assert.equal(o.method,'POST');
        assert.equal(o.redirect,'error');assert.equal(o.cache,'no-store');assert.equal(o.credentials,'omit');
        assert.deepEqual(JSON.parse(o.body),{action:'report',code:'x'.repeat(32)});
        return {ok:false,status:403,json:async()=>report()};
    });
    await ui.submit('court');assert.equal(requests,0);
    await ui.submit('x'.repeat(32));assert.equal(requests,1);
    assert.match(ui.lookup('status').textContent,/refusé/);
    assert.equal(ui.lookup('code').value,'');
    assert.ok(!ui.lookup('cards'));ui.expire();assert.ok(!ui.lookup('body'));
});
test('En arrière-plan, le dialogue annule la lecture même si le serveur répond tardivement',async()=>{
    let finish,signal;
    const ui=setup((url,o)=>new Promise(resolve=>{finish=resolve;signal=o.signal;}));
    const reading=ui.submit('y'.repeat(32));
    ui.document.hidden=true;ui.document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(signal.aborted,true);assert.ok(!ui.lookup('body'));
    finish({ok:true,status:200,json:async()=>report()});await reading;
    assert.ok(!ui.lookup('body'));
});
