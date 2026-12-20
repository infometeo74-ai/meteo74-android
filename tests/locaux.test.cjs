const test=require('node:test');
const assert=require('node:assert/strict');
const local=import('../supabase/functions/meteo74-neige/locaux.mjs');
const now=Date.parse('2026-12-20T09:00:00Z');
const text=textContent=>({textContent});

function saleve(date){
    const elements=[
        {id:'foyer',nom:'Foyer et téléski',statut:'ouvert'},
        {id:'piste-bleue',nom:'Bleue',statut:'ouverte',description:'Aller-retour 9,6 km'},
        {id:'piste-rouge-depart',nom:'Départ',statut:'fermée'},
        {id:'piste-rouge-col',nom:'Col',statut:'fermé'}
    ];
    return {json:async()=>({mis_a_jour:date,elements})};
}
function montmin(date,total='1/2'){
    const panel={querySelector:q=>text(q.endsWith('__updated')?'Dernière confirmation : '+date:total)};
    const row=(name,status)=>({querySelector:q=>q.endsWith('strong')?text(name):
        q.endsWith('dot')?{className:'montmin-slope-dot--blue'}:text(status)});
    const section=(title,rows)=>({querySelector:()=>text(title),querySelectorAll:()=>rows});
    const alpine=section('Ski alpin',[row('Plan Bois','Ouverte'),row('Le Parron','Fermée')]);
    const other=section('Autres espaces',[row('Luge','Ouverte')]);
    return async()=>({querySelector:()=>panel,querySelectorAll:()=>[other,alpine]});
}
test('Le Salève · seul le fond est renseigné, le local du foyer ne compte jamais comme téléski',async()=>{
    const {locaux}=await local;
    const doc=saleve('2026-12-20');
    const r=await locaux('fond-le-saleve',doc,null,now);
    assert.deepEqual(r.trails,{open:1,total:3,listed:true});
    assert.equal(r.lifts,null);
    assert.equal(r.routes[0].lengthKm,9.6);
    assert.equal(await locaux('le-saleve-la-croisette',doc,null,now),null);
});
test('Montmin · la somme des pistes alpines doit concorder avec le total de la station',async()=>{
    const {locaux}=await local;
    const id='montmin-col-de-la-forclaz',stamp='20/12/2026 à 09:12';
    const r=await locaux(id,montmin(stamp),null,now);
    assert.equal(r.routes.length,2);
    assert.equal(r.trails.open,1);
    assert.equal(r.routes[0].difficulty,'blue');
    assert.equal(r.lifts,null);
    assert.equal(await locaux(id,montmin(stamp,'0/2'),null,now),null);
    assert.equal(await locaux(id,montmin('20/12/2026 à 10:30'),null,now),null);
});
test('Le Salève et Montmin · aucune annonce périmée ou future parmi les ouvertures',async()=>{
    const {locaux}=await local;
    const {combine}=await import('../supabase/functions/meteo74-neige/merge.mjs');
    assert.equal(await locaux('montmin-col-de-la-forclaz',montmin('15/12/2026 à 14:13'),null,now),null);
    for(const date of ['2026-12-11','2026-12-21','date absente']){
        assert.equal(await locaux('fond-le-saleve',saleve(date),null,now),null);
    }
    const yesterday=await locaux('fond-le-saleve',saleve('2026-12-19'),null,now);
    const r=combine([yesterday],null,now);
    assert.equal(r.trails,null);
    assert.equal(r.lastOpening.date,'2026-12-19');
    assert.equal(r.lastOpening.trails.total,3);
});
