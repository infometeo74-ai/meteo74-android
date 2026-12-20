const test = require('node:test');
const assert = require('node:assert/strict');
const provider = import('../supabase/functions/meteo74-neige/brasses.mjs');
const now = Date.parse('2026-12-20T08:30:00Z');

function node(fields={},rows={}) {
    return {
        querySelector:key=>fields[key] ? {textContent:fields[key]} : null,
        querySelectorAll:key=>rows[key] || []
    };
}
function doc({date='19 Dec 2026', name='Les Brasses', status='Complexe fermé', counts='0 sur 12', depth='0', depthDate='19 December 2026'}={}) {
    return node({
        '#snow_report_intro_1':"Le dernier bulletin d'enneigement "+name+", ci-dessous, a été mis à jour le "+date+".",
        '.resort-snow-depths-snippet h2':'Épaisseurs de neige à Les Brasses :: Mis à jour le '+depthDate,
        '.resort-condition__status':status,
        '.snow-report-page__webcam-label':'Updated on 20 December 2026'
    },{
        '.resort-condition__table tr':[
            node({th:'Prochaine chute de neige:',td:'8 cm'}),
            node({th:'Ouverture de la saison:',td:'25 December 2026'}),
            node({th:'Remontées ouvertes:',td:counts})
        ],
        '.resort-snow-depths-snippet__table tr':[
            node({th:'Profondeur de Neige en Haut:', '.resort-snow-depths-snippet__value':depth+' cm'}),
            node({th:'Profondeur de Neige en Bas:', '.resort-snow-depths-snippet__value':'0 cm'})
        ]
    });
}
async function read(options) {
    return (await provider).brasses('les-brasses',async()=>doc(options),undefined,now);
}
test('Brasses preserves the report day separately from the webcam and season announcement',async()=>{
    const r=await read();
    assert.equal(r.areaStatus,'closed');
    assert.equal(r.date,'2026-12-19');
    assert.equal(r.seasonStart,'2026-12-25');
    assert.deepEqual(r.lifts,{open:0,total:12});
    assert.deepEqual(r.snow,[]);
    const {combine}=await import('../supabase/functions/meteo74-neige/merge.mjs');
    const result=combine([r],null,now);
    assert.equal(result.lastOpening.areaStatus,'closed');
    assert.equal(result.lifts,null);
    assert.equal(result.areaStatus,null);
});
test('Brasses excludes conflicting states and stale, invalid or unrelated reports',async()=>{
    for (const options of [{date:'22 Mar 2026'}, {date:'21 Dec 2026'}, {date:'31 Nov 2026'},
        {name:'Plaine Joux'}, {counts:'5 sur 12'}]) assert.equal(await read(options),null);
    const unknown=await read({status:'-'});
    assert.equal(unknown.lifts,null);
    assert.equal(unknown.areaStatus,undefined);
});
test('Brasses uses snow only from the same dated bulletin, keeping the forecast out',async()=>{
    const options={status:'Station ouverte',counts:'5 sur 12',depth:'35'};
    const r=await read(options);
    assert.equal(r.seasonStart,undefined);
    assert.deepEqual(r.lifts,{open:5,total:12});
    assert.deepEqual(r.snow.map(p=>p.cm),[35,0]);
    assert.deepEqual((await read({...options,depthDate:'12 December 2026'})).snow,[]);
    assert.equal(r.freshCm,undefined);
});
test('Brasses does not request the alpine report for Plaine Joux nordic skiing',async()=>{
    const {brasses}=await provider;
    let calls=0;
    async function offline() { calls++; throw Error('offline'); }
    assert.equal(await brasses('fond-plaine-joux-les-brasses',offline),null);
    assert.equal(calls,0);
    assert.equal(await brasses('les-brasses',offline),null);
    assert.equal(calls,2);
});
test('La version anglaise des Brasses apporte aussi le dernier bilan daté',async()=>{
    const page=node({'#snow_report_intro_1':'The latest Les Brasses snow report shown below was updated on 19 Dec 2026.',
        '.resort-condition__status':'Resort Closed'},{'.resort-condition__table tr':[
            node({th:'Lifts open:',td:'0 out of 12'}),node({th:'Season opens:',td:'25 December 2026'})]});
    const result=await (await provider).brasses('les-brasses',async url=>url.includes('www.')?page:null,undefined,now);
    assert.deepEqual(result.lifts,{open:0,total:12});
    assert.equal(result.seasonStart,'2026-12-25');
    assert.equal(result.areaStatus,'closed');
});
