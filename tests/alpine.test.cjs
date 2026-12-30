const test = require('node:test');
const assert = require('node:assert/strict');
const report = import('../supabase/functions/meteo74-neige/alpine.mjs');
const now = Date.parse('2026-12-20T08:30:00Z');

function ski(slug, overrides={}) {
    const row = {slug, title:slug, region:'alpes-du-nord',country_code:'FR-FR',
        updatedAt:'2026-12-19T23:23:32+00:00', snow:'$a', lifts:'$b', runs:'$c', status:'$d', km:'$e', ...overrides};
    const stream = [
        ['a',{base:0, middle:null, summit:110, last24:0}],
        ['b',{open:0,total:22}], ['c',{open:8,total:40}],
        ['d',{openingDate:'2026-12-19',closingDate:'2027-03-28'}],
        ['e',{open:2.5,total:100}], ['f', row]
    ].map(([key,v])=>key+':'+JSON.stringify(v)+'\n').join('');
    return [stream.slice(0,61),stream.slice(61)].map(s=>'<script>self.__next_f.push('+JSON.stringify([1,s])+')</script>').join('');
}
function berg(slug, time='2026-12-20 08:41:06') {
    return '<table><tr class="tr0"><td data-value="Hirmentaz Bellevaux"><a href="/'+slug+'/schneebericht/">station</a></td>'+
        '<td data-value="0">-</td><td data-value="35">35 cm</td><td data-value="5">5 cm</td>'+
        '<td data-value="6"><div></div>6/<span>14</span></td><td data-value="'+time+'">Aujourd’hui</td></tr></table>';
}
const radar = {
    id:'portes-du-mont-blanc',country:'fr',region:'Haute-Savoie', name:'Les Portes du Mont-Blanc',
    status:'open',fetched_at:'2026-12-20T08:21:45.814439+01:00',
    snow:{mountain_cm:110,valley_cm:15,fresh_cm:8,last_snowfall:'2026-12-18',
        stations:[{name:'Sommet',depth_cm:108,elevation_m:1850,condition:'Dure'},{name:'Village',depth_cm:null}]},
    lifts:{open:16,total:22},slopes:{open:27,total:61,open_km:30,total_km:100,open_km_estimated:true},
    source_details:{conditions:[
        {url:'https://www.lumiplan.com/',attribution_required:true},
        {url:'https://meteofrance.com/',attribution_required:null},
        {url:'javascript:alert(1)'}
    ]}
};
const fixtures = ({regional, table, individual}={}) => ({
    text:async url=>url.includes('skiinfo') ? regional : table,
    json:async()=>individual
});
async function read(id, options, clock=now) {
    return (await report).alpineReport(id,fixtures(options),undefined,clock);
}

test('Skiinfo resolves split JSON records, Paris dates, zero measurements and decimal distances',async()=>{
    const r = await read('cordon',{regional:ski('cordon')});
    assert.equal(r.date,'2026-12-20');
    assert.equal(r.reportedAt,'2026-12-19T23:23:32.000Z');
    assert.deepEqual(r.snow.map(p=>p.cm),[0,110]);
    assert.deepEqual(r.lifts,{open:0,total:22});
    assert.deepEqual(r.km,{open:2.5,total:100});
    assert.equal(r.freshCm,0);
    assert.equal(r.seasonEnd,'2027-03-28');
});
test('Stale counters never inherit the current season or cache date',async()=>{
    const regional=ski('passy',{updatedAt:'2026-04-04T11:00:00Z'});
    const r=await read('passy-plaine-joux',{regional});
    assert.equal(r.date,null);
    assert.equal(r.lifts,null);
    assert.equal(r.freshCm,undefined);
    assert.equal(r.seasonStart,'2026-12-19');
    assert.deepEqual(r.snow,[]);
    const later=await read('passy-plaine-joux',{regional},Date.parse('2027-04-10T10:00:00Z'));
    assert.equal(later,null);
});
test('Foreign, undated or future snow and invalid counts are ignored',async()=>{
    const regional=ski('cordon',{country_code:'AT'});
    assert.equal(await read('cordon',{regional}),null);
    for(const updatedAt of ['2026-12-20T09:00:00Z','2026-12-20','2026-12-19T09:00:00']) {
        assert.equal((await read('cordon',{regional:ski('cordon',{updatedAt})})).date,null);
    }
    const r=await read('cordon',{regional:ski('cordon',{lifts:{open:7,total:6},runs:{open:null,total:22},
        snow:{base:'0',middle:-1,summit:30,last24:null}})});
    assert.equal(r.lifts,null);
    assert.equal(r.trails,null);
    assert.deepEqual(r.snow.map(p=>p.cm),[30]);
});
test('Bergfex requires displayed centimetres and keeps its timestamp, counters and calibration separate',async()=>{
    const id='bellevaux-hirmentaz';
    const r=await read(id,{table:berg(id),regional:ski(id)});
    assert.equal(r.publisher,'Bergfex');
    assert.equal(r.reportedAt,'2026-12-20T07:41:06.000Z');
    assert.deepEqual(r.snow.map(p=>p.cm),[35]);
    assert.deepEqual(r.lifts,{open:6,total:14});
    assert.equal(r.trails,null);
    assert.equal(r.freshCm,undefined);
    assert.equal(r.seasonEnd,'2027-03-28');
    assert.equal(r.credits.at(-1).name,'Skiinfo');
    assert.equal(await read(id,{table:berg(id,'2026-12-20 19:45:00')}),null);
    assert.equal(await read(id,{table:berg('combloux')}),null);
});
test('LiftRadar keeps operator attribution, measured station elevations and exact domain',async()=>{
    const r=await read('combloux',{individual:radar});
    assert.equal(r.scope,'Les Portes du Mont-Blanc');
    assert.equal(r.lastSnowDate,'2026-12-18');
    assert.equal(r.freshCm,undefined);
    assert.equal(r.km,null);
    assert.deepEqual(r.snow,[{name:'Sommet',cm:108,altitude:1850,quality:'Dure'}]);
    assert.deepEqual(r.credits.map(c=>c.name),['LiftRadar (liftradar.eu)','Lumiplan','Météo-France']);
    assert.equal(await read('cordon',{individual:radar}),null);
    assert.equal(await read('praz-sur-arly',{individual:radar}),null);
});
test('A cached LiftRadar status retains its original age, no_report never means zero open',async()=>{
    for(const change of [{status:'no_report',lifts:{open:0,total:22}},{status_from:'2026-10-12T08:45:00Z'},
        {lifts_updated_at:'2026-04-08T11:00:00Z'},{fetched_at:null}]) {
        assert.equal(await read('combloux',{individual:{...radar,...change}}),null);
    }
    const r=await read('combloux',{individual:{...radar,status_from:'2026-12-19T08:00:00Z'}});
    assert.equal(r.date,'2026-12-19');
    assert.equal(r.reportedAt,'2026-12-19T08:00:00.000Z');
});
test('The whole catalogue needs two shared pages and only five distinct individual feeds',async()=>{
    const ids=Object.keys(require('../supabase/functions/meteo74-neige/feeds.json'));
    const network=new Set(), individual=new Set();
    const stale={text:url=>{network.add(url);throw Error('offline');},json:url=>{individual.add(url);throw Error('offline');}};
    const {alpineReport}=await report;
    const all=await Promise.all(ids.map(id=>alpineReport(id,stale,undefined,now)));
    assert.ok(all.every(r=>r===null));
    assert.equal(network.size,2);
    assert.deepEqual([...individual].sort(),['les-brasses','portes-du-mont-blanc','praz-de-lys-sommand','praz-sur-arly','roc-d-enfer']
        .map(s=>'https://liftradar.eu/json/fr/'+s+'.json'));
});
