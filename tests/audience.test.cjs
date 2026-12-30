'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {create}=require('../app/src/main/assets/web/audience.js');
const key='meteo74.audience.2',legacy='meteo74.audience.1';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function setup(time='2026-03-29T21:59:30Z'){
    let now=Date.parse(time),tick,fail=false;
    const calls=[],view=[],store=new Map();
    const env={
        Date:{now:()=>now},document:{hidden:false},navigator:{onLine:true},
        localStorage:{
            setItem(k,v){if(fail)throw Error('quota');store.set(k,v);},
            getItem(k){return store.get(k)??null;},removeItem(k){store.delete(k);}
        },
        MeteoService:{base:'https://example.test/functions/',headers:{apikey:'public'}},
        setInterval(cb){tick=cb;return 1;},clearInterval(){tick=null;},
        setTimeout,clearTimeout,AbortController,
        async fetch(url,options){calls.push({url,options,body:JSON.parse(options.body)});return {status:204};}
    };
    function open(v='0.10.103'){
        const a=create(env,v,(state,message)=>view.push({state,message}));
        a.resume();return a;
    }
    return {env,open,calls,view,store,get saved(){return JSON.parse(store.get(key)??null);},
        advance(ms){now+=ms;tick?.();},set(s){now=Date.parse(s);tick?.();},fail(){fail=true;}};
}
test('Uniquement le compteur agrégé, sans identifiant, par jour de Paris et par version',async()=>{
    const f=setup(),a=f.open();
    a.resume();a.online();await flush();
    assert.equal(f.calls.length,1);
    const {url,options,body}=f.calls[0];
    assert.equal(url,'https://example.test/functions/meteo74-audience');
    assert.equal(options.method,'POST');assert.equal(options.credentials,'omit');
    assert.equal(options.referrerPolicy,'no-referrer');assert.equal(options.redirect,'error');
    assert.equal(options.cache,'no-store');assert.equal(options.headers.apikey,'public');
    assert.deepEqual(body,{action:'count',day:'2026-03-29',version:'0.10.103',gap:31,previous:null});
    assert.deepEqual(Object.keys(f.saved).sort(),['day','until','version']);
    a.pause();f.open().pause();assert.equal(f.calls.length,1);
    f.open('0.10.104');await flush();
    assert.deepEqual(f.calls[1].body,{...body,version:'0.10.104',gap:0,previous:'0.10.103'});
    f.advance(60000);await flush();
    assert.deepEqual(f.calls[2].body,{...body,day:'2026-03-30',version:'0.10.104',gap:1,previous:'0.10.104'});
});
test('Les refus et retraits antérieurs sont respectés. Aucun ancien identifiant ne sort du téléphone',()=>{
    for(const state of ['off','erase','on']){
        const f=setup();
        f.store.set(legacy,JSON.stringify({state,token:'a'.repeat(64),version:'0.10.102',day:'2026-03-29'}));
        const a=f.open();a.pause();f.open();
        assert.equal(f.store.has(legacy),false);
        assert.equal(f.calls.length,state==='on'?1:0);
        if(state==='on')assert.equal(f.calls[0].body.gap,31);
        else assert.deepEqual(f.saved,{off:true});
        assert.ok(!JSON.stringify([f.calls,f.saved]).includes('a'.repeat(64)));
    }
});
test('Le choix reste modifiable et survit à la fin de validité des données locales',async()=>{
    const f=setup(),a=f.open();await flush();
    a.choose(false);a.pause();
    const b=f.open();b.choose(true);assert.equal(f.calls.length,1);
    b.choose(false);b.pause();f.set('2028-07-14');const c=f.open();
    assert.deepEqual(f.saved,{off:true});assert.equal(f.calls.length,1);
    c.choose(true);assert.equal(f.calls.length,2);
});
test('Aucun comptage en arrière-plan, hors connexion ou si le stockage est indisponible',async()=>{
    const f=setup();f.env.document.hidden=true;
    const a=f.open();a.online();assert.equal(f.calls.length,0);
    f.env.document.hidden=false;f.env.navigator.onLine=false;
    a.resume();assert.equal(f.calls.length,0);
    f.env.navigator.onLine=true;a.online();await flush();
    assert.equal(f.calls.length,1);
    a.pause();f.advance(60000);a.online();
    assert.equal(f.calls.length,1);
    f.fail();a.resume();assert.equal(f.calls.length,1);
    assert.ok(f.view.at(-1).message);
});
test('Les compteurs utilisent des jours calendaires, même aux changements d’heure, puis oublient la version à 30 jours',async()=>{
    for(const [prev,next] of [['2026-03-28T23:10:00Z','2026-03-29T22:10:00Z'],['2026-10-24T22:10:00Z','2026-10-25T23:10:00Z']]){
        const f=setup(prev);f.open();await flush();f.set(next);await flush();
        assert.equal(f.calls[1].body.gap,1);
        f.advance(29*86400000);await flush();assert.equal(f.calls[2].body.gap,29);
        f.advance(30*86400000);await flush();assert.equal(f.calls[3].body.gap,30);
        assert.equal(f.calls[3].body.previous,null);
    }
});
test('Les 13 mois du repère ne sont jamais prolongés par les ouvertures',async()=>{
    const f=setup('2026-01-31');f.open();await flush();
    const until=f.saved.until;
    f.set('2027-02-27');await flush();assert.equal(f.saved.until,until);
    f.set('2027-02-28');await flush();assert.equal(f.calls[2].body.gap,31);
});
test('Une requête en cours ou une réponse perdue ne créent aucun doublon au redémarrage',async()=>{
    const f=setup(),fetch=f.env.fetch;
    f.env.fetch=async(...args)=>{await fetch(...args);throw Error('timeout');};
    const a=f.open();a.online();await flush();
    f.advance(1200000);await flush();a.pause();f.open();await flush();
    assert.equal(f.calls.length,2);
    assert.notEqual(f.calls[0].body.day,f.calls[1].body.day);
});
test('En cas de saturation explicite les tentatives sont espacées sans modifier le jour précédent',async()=>{
    const f=setup('2026-01-03'),fetch=f.env.fetch,a=f.open();
    await flush();
    let status=429;
    f.env.fetch=async(...args)=>{await fetch(...args);return {status};};
    f.set('2026-01-04');await flush();
    assert.equal(f.saved.day,'2026-01-03');a.online();a.resume();assert.equal(f.calls.length,2);
    status=503;f.advance(60000);await flush();assert.equal(f.calls.length,3);
    status=204;f.advance(60000);await flush();assert.equal(f.calls.length,3);
    f.advance(60000);await flush();assert.equal(f.calls.length,4);assert.equal(f.saved.day,'2026-01-04');
    assert.deepEqual(f.calls[1].body,f.calls[3].body);
});
