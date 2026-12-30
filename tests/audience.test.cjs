'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {create}=require('../app/src/main/assets/web/audience.js');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function setup(){
    let now=Date.parse('2026-03-29T21:59:30Z'),stored=null,random=0,tick,fail=false;
    const calls=[],view=[];
    const env={
        Date:{now:()=>now},document:{hidden:false},navigator:{onLine:true},
        localStorage:{
            setItem(key,v){if(fail)throw Error('quota');stored=v;},
            getItem(){return stored;},removeItem(){stored=null;}
        },
        crypto:{getRandomValues:b=>b.fill(++random)},
        MeteoService:{base:'https://example.test/functions/',headers:{apikey:'public'}},
        setInterval(cb){tick=cb;return 1;},clearInterval(){tick=null;},
        setTimeout,clearTimeout,AbortController,
        async fetch(url,options){calls.push({url,options,body:JSON.parse(options.body)});return {status:204};}
    };
    function open(v='0.10.102'){
        const a=create(env,v,(state,message)=>view.push({state,message}));
        a.resume();return a;
    }
    return {env,open,calls,view,get saved(){return JSON.parse(stored);},get random(){return random;},
        advance(ms){now+=ms;tick?.();},fail(){fail=true;}};
}
test('Aucun identifiant ni requête avant le choix ou après refus, même au redémarrage',()=>{
    const f=setup(),a=f.open();
    a.online();assert.equal(f.saved,null);
    a.choose(false);a.pause();f.open();
    assert.equal(f.random,0);assert.equal(f.calls.length,0);
    assert.deepEqual(f.saved,{state:'off'});assert.equal(f.view.at(-1).state,'off');
});
test('Envoi minimal au premier plan, une fois par jour à Paris et par changement de version',async()=>{
    const f=setup(),a=f.open();
    a.choose(true);a.resume();a.online();await flush();
    assert.equal(f.calls.length,1);
    const {url,options,body}=f.calls[0];
    assert.equal(url,'https://example.test/functions/meteo74-audience');
    assert.equal(options.method,'POST');assert.equal(options.credentials,'omit');
    assert.equal(options.referrerPolicy,'no-referrer');assert.equal(options.redirect,'error');
    assert.equal(options.cache,'no-store');assert.equal(options.headers.apikey,'public');
    assert.match(body.token,/^[0-9a-f]{64}$/);
    assert.deepEqual(body,{action:'record',version:'0.10.102',token:f.saved.token});
    a.pause();f.advance(60000);a.online();
    f.env.document.hidden=true;a.resume();assert.equal(f.calls.length,1);
    f.env.document.hidden=false;a.resume();await flush();
    assert.equal(f.calls.length,2);
    a.pause();f.open().pause();assert.equal(f.calls.length,2);
    f.open('0.10.103');await flush();
    assert.equal(f.calls.length,3);assert.equal(f.calls[2].body.token,body.token);
    assert.equal(f.calls[2].body.version,'0.10.103');
});
test('Retrait hors ligne, reprise après redémarrage et nouveau code en cas de réacceptation',async()=>{
    const f=setup(),a=f.open();
    a.choose(true);await flush();
    const token=f.saved.token;
    f.env.navigator.onLine=false;a.choose(false);a.pause();
    const b=f.open();assert.equal(f.calls.length,1);assert.equal(f.saved.state,'erase');
    f.env.navigator.onLine=true;b.online();await flush();
    assert.deepEqual(f.calls[1].body,{action:'erase',token});
    assert.deepEqual(f.saved,{state:'off'});b.choose(true);await flush();
    assert.notEqual(f.saved.token,token);
});
test('Un retrait en cours d’envoi attend la fin de la requête et empêche le rétablissement du consentement',async()=>{
    const f=setup(),a=f.open();let finish;
    const fetch=f.env.fetch;
    f.env.fetch=async(...args)=>{await fetch(...args);return new Promise(resolve=>{finish=resolve;});};
    a.choose(true);await flush();a.choose(false);a.online();a.choose(true);
    assert.equal(f.calls.length,1);
    f.env.fetch=fetch;finish({status:204});await flush();
    assert.deepEqual(f.calls.map(c=>c.body.action),['record','erase']);
    assert.deepEqual(f.saved,{state:'off'});
});
test('Aucune transmission si le choix ne peut pas être enregistré',()=>{
    const f=setup();f.fail();
    const a=f.open();a.choose(true);f.advance(60000);a.resume();
    assert.equal(f.calls.length,0);assert.ok(f.view.at(-1).message);
});
test('Échec réseau sans blocage puis nouvel essai. Seul le statut 204 confirme l’effacement',async()=>{
    const f=setup(),a=f.open(),fetch=f.env.fetch;
    f.env.fetch=async()=>{throw Error('offline');};
    a.choose(true);await flush();f.env.fetch=fetch;a.resume();assert.equal(f.calls.length,0);
    f.advance(60000);await flush();assert.equal(f.calls.length,1);
    f.env.fetch=async()=>({status:500});a.choose(false);await flush();assert.equal(f.saved.state,'erase');
    f.env.fetch=fetch;a.online();await flush();assert.deepEqual(f.saved,{state:'off'});
});
