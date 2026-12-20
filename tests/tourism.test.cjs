const test=require('node:test');
const assert=require('node:assert/strict');
const api=import('../supabase/functions/meteo74-neige/reports.mjs');
const now=Date.UTC(2026,11,20,10);
const el=(textContent='',fields={},lists={})=>({
    textContent,querySelector:s=>fields[s]??null,querySelectorAll:s=>lists[s]??[]
});
const entry=(name,status,color)=>({
    ...el('',{'.name':el(name),'.status':el(status)}),
    className:color?'wp-block-info-neige-station__pistes__item--color-'+color:''
});
const row=value=>({parentElement:el(value,{td:el(value)})});
function site({date='20/12/2026',quality='De culture',fall='19/12/2026',trails=[],lifts=[],summaries=[]}={}){
    return el('',{
        '.wp-block-info-neige-station__heading__date':el('Dernière mise à jour : '+date+', à 14:14'),
        'th.infoneige-table--snowquality':row(quality),'th.infoneige-table--snowfall':row(fall),
        'th.infoneige-table--snowbottom':row('Bas : 0 cm / Haut : 10 cm'),
        'link[rel="canonical"]':{getAttribute:()=> 'https://www.cluses-montagnes-tourisme.com/nos-stations/'}
    },{
        '.station__summary__pistes':summaries,
        '.wp-block-info-neige-station__pistes__types--ski-alpin .wp-block-info-neige-station__pistes__item':trails,
        '.wp-block-info-neige-station__pistes__item':[...trails,entry('Ski nordique','Ouvert','v'),entry('Luge','Fermé')],
        '.wp-block-info-neige-station__remontees__item':lifts
    });
}
test('Tourist offices count graded alpine runs once per name, keeping lifts distinct',async()=>{
    const {readBulletin}=await api;
    const trails=[entry('Le Fréchet','Ouvert','v'),entry('La Colombière','Fermé','b'),
        entry('Le Névé','Ouverture prévue','r'),entry('Dérochoir','Fermée','n'),
        entry('Le Fréchet','Ouvert','v'),entry('Liaison','Ouverte','j')];
    const lifts=[entry('Le Fréchet','Ouvert'),entry('Fil neige','Fermé'),entry('Fil neige','Fermé')];
    const report=readBulletin(site({trails,lifts}),{kind:'tourism'},now);
    assert.deepEqual(report.trails,{open:1,total:4,listed:true,planned:1});
    assert.deepEqual(report.lifts,{open:1,total:2,listed:true});
    assert.deepEqual(report.routes.filter(r=>r.type==='trails').map(r=>r.difficulty),['green','blue','red','black']);
    assert.equal(report.publisher,'Cluses Montagnes Tourisme');
    assert.equal(report.quality,'De culture');
    assert.equal(report.lastSnowDate,'2026-12-19');
    assert.deepEqual(report.snow.map(p=>p.cm),[0,10]);
});
test('Tourist offices preserve alpine totals, unknown statuses and the original publication day',async()=>{
    const {readBulletin}=await api;
    const summary=(name,open,total)=>el('',{'.station__summary__pistes__title':el(name)},{
        '.pistes__summary__content':[el('',{'.opened':el(open),'.total':el(total)})]
    });
    const data={date:'18/12/2026',quality:'ND',fall:'20/02/2026',lifts:[entry('Fil neige','ND')],
        summaries:[summary('Ski alpin','2','10'),summary('Ski de fond','8','12')]};
    const report=readBulletin(site(data),{kind:'tourism'},now);
    assert.equal(report.date,'2026-12-18');
    assert.deepEqual(report.trails,{open:2,total:10});
    assert.equal(report.routes[0].status,'unknown');
    assert.equal(report.lifts,null);
    assert.equal(report.quality,undefined);
    assert.equal(report.lastSnowDate,undefined);
    const expired=readBulletin(site(data),{kind:'tourism'},Date.UTC(2026,11,24));
    assert.deepEqual(expired.routes,[]);
    assert.deepEqual(expired.snow,[]);
    assert.equal(expired.trails,null);
});
