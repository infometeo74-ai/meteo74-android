const test = require('node:test');
const assert = require('node:assert/strict');
const provider = import('../supabase/functions/meteo74-neige/semnoz.mjs');
const now = Date.parse('2026-12-20T08:30:00Z');
const current='2026-12-20T08:03:15.930Z';
const old='2026-11-23T15:09:39.388Z';
const ski='Pistes Alpines', lift='Remontées Mécaniques', nordic='Pistes Fond';
const item=(id,name,category,state,lastModifiedAt,values={})=>({
    id,name,state,lastModifiedAt,statePrevision:state==='close'?'open':'close',
    variableGroup:{name:category},
    variableToProperties:Object.entries(values).map(([name,value])=>({variableProperty:{name},value}))
});
const fixtures=()=>[
    item(1,'Baby',ski,'open',current,{Versant:'VERSANT ANNECY',Couleurs:'Vert'}),
    item(2,'Abbaye',ski,'close',null,{Versant:'Versant Annecy',Couleurs:'Vert'}),
    item(3,'Liaison',ski,'open',current,{Versant:'LIAISON'}),
    item(4,'Téléskis Baby',lift,'open',current,{Versant:'VERSANT ANNECY'}),
    item(5,'Bambi',lift,'close',old,{Versant:'VERSANT BAUGES'}),
    item(6,'Le Lynx',nordic,'close',old,{Secteur:'La Forêt',Couleurs:'Bleu'}),
    item(7,'Luge', 'Activités', 'open', current)
];
function page(id,types) {
    const table=(category,sectors)=>({name:'VariableTableElt',props:{
        types,categories:[category],sectors,sectorProperty:{name:'Versant'}
    }});
    return {state:true,data:{id,webEmbedEnabled:true,lastModifiedAt:current,feedContentElements:
        id===1973 ? [table(ski,['Versant Annecy','Versant Bauges'])] :
            [table(nordic,['__no_sector__']),table(lift)]}};
}
async function read(id,types,load=page) {
    const doc={json:async url=>load(Number(url.split('/').pop()),types)};
    return (await provider).semnoz(id,doc,undefined,now);
}
test('Semnoz selects only public table categories and sectors, never the projected opening',async()=>{
    const r=await read('le-semnoz',fixtures());
    assert.equal(r.date,'2026-12-20');
    assert.equal(r.reportedAt,current);
    assert.deepEqual(r.trails,{open:1,total:2,listed:true});
    assert.deepEqual(r.lifts,{open:1,total:2,listed:true});
    assert.deepEqual(r.routes.map(r=>r.name),['Baby','Abbaye','Téléskis Baby','Bambi']);
    assert.equal(r.routes[0].difficulty,'green');
    assert.equal(r.routes[0].sector,'Versant Annecy');
    assert.equal(r.routes[1].status,'closed');
});
test('Nordic trails keep their own update date even when alpine statuses or page layout change',async()=>{
    const types=fixtures();
    assert.equal(await read('fond-le-semnoz',types),null);
    types[5].lastModifiedAt=current;
    const r=await read('fond-le-semnoz',types);
    assert.deepEqual(r.trails,{open:0,total:1,listed:true});
    assert.equal(r.lifts,null);
    assert.equal(r.routes[0].sector,'La Forêt');
    assert.equal(r.routes[0].difficulty,'blue');
});
test('Partial displays keep only dated status lists, without fabricating totals or changing their date',async()=>{
    const types=fixtures();
    types[3].lastModifiedAt='2026-12-19T13:13:00Z';
    types[1].state='unrecognized';
    const r=await read('le-semnoz',types);
    assert.equal(r.trails,null);
    assert.equal(r.lifts,null);
    assert.equal(r.routes.length,2);
    assert.equal(r.routes[1].status,'unknown');
    const partial=await read('le-semnoz',types,(id,types)=>{
        if (id===1973) throw Error('offline');
        return page(id,types);
    });
    assert.equal(partial.date,'2026-12-19');
    assert.equal(partial.lifts.open,1);
});
test('Unpublished pages or inaccessible feeds give no status',async()=>{
    const types=fixtures();
    assert.equal(await read('le-semnoz',types,(id,types)=>{
        const data=page(id,types);
        data.data.webEmbedEnabled=false;
        return data;
    }),null);
    assert.equal(await read('le-semnoz',types,()=>null),null);
    assert.equal(await read('la-clusaz',types),null);
});
test('Au Semnoz une piste en préparation reste hors des ouvertures confirmées',async()=>{
    const types=fixtures();
    types[1].state='in_progress';
    const r=await read('le-semnoz',types);
    assert.equal(r.trails.open,1);
    assert.equal(r.routes[1].status,'planned');
});
