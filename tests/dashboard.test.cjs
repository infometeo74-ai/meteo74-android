const test=require('node:test');
const assert=require('node:assert/strict');
const {restore,initial,sync,insertTile,move,resized}=require('../app/src/main/assets/web/dashboard');
const {visible}=require('../app/src/main/assets/web/home');
const C=require('../app/src/main/assets/web/core');
const place=(key,size='s')=>({kind:'place',ref:key,size,id:'place|'+key});
const entries=['location','a','b'].map(key=>({key}));
const ids=rows=>rows.map(t=>t.id);

test('Migration à la demande dans l’ordre des favoris, avec le radar en dernier',()=>{
    assert.equal(restore(null),null);
    assert.deepEqual(initial([],false),{tiles:[],hidden:[]});
    const board=initial(entries,false);
    assert.deepEqual(ids(board.tiles),['place|location','place|a','place|b','radar|']);
    assert.deepEqual(board.tiles.map(t=>t.size),['l','s','s','l']);
    assert.deepEqual(initial(entries,true).tiles.map(t=>t.size),['l','l','l','l']);
    assert.deepEqual(restore(JSON.parse(JSON.stringify(board))),board);
});
test('Une disposition vide volontaire est distincte du premier lancement',()=>{
    assert.equal(restore({tiles:null}),null);
    const empty=restore({tiles:[],hidden:['location','a','b']});
    assert.deepEqual(sync(empty,entries),empty);
    assert.deepEqual(sync(empty,entries.concat({key:'c'})).tiles,[place('c')]);
});
test('Restauration prudente, identifiants stables, une seule tuile par contenu',()=>{
    const raw={tiles:[null,{},'x',{kind:'alert',ref:'x'},{kind:'alert',ref:'y'},
        {kind:'cam',ref:'Salève · Gare',size:'x',id:'faux'},{kind:'cam',ref:'Salève · Gare'},
        {kind:'cam',ref:''},{kind:'map',ref:15},{kind:'unknown',ref:'x'},place('a')],
        hidden:['a','b','b',3,{}]};
    const clean=restore(raw);
    assert.deepEqual(ids(clean.tiles),['alert|','cam|Salève · Gare','place|a']);
    assert.equal(clean.tiles[1].size,'m');
    assert.deepEqual(clean.hidden,['b']);
});
test('Les prévisions et le soleil peuvent exister sans la photo du lieu',()=>{
    const refs=['daily','hourly','sun','snow','sensor','cam','map'];
    const board=restore({tiles:refs.map(kind=>({kind,ref:'a'})),hidden:['a']});
    assert.deepEqual(sync(board,[{key:'a'}]),board);
    assert.deepEqual(sync(board,[]).tiles.map(t=>t.kind),['snow','sensor','cam','map']);
    assert.deepEqual(sync(board,[]).hidden,[]);
});
test('Déplacement dans les deux sens, y compris au-delà d’une tuile large',()=>{
    const input=initial(entries,false).tiles;
    const reordered=move(input,'radar|','place|a');
    assert.deepEqual(ids(reordered),['place|location','radar|','place|a','place|b']);
    assert.deepEqual(move(reordered,'radar|','place|b'),input);
    assert.deepEqual(move(input,'inconnu','place|a'),input);
    assert.deepEqual(move(input,'place|b','place|b'),input);
});
test('Une nouvelle demi-tuile utilise la place libre sans réordonner les autres',()=>{
    const row=initial(entries.slice(0,2),false).tiles;
    assert.deepEqual(ids(insertTile(row,place('b'))),ids(initial(entries,false).tiles));
    assert.deepEqual(ids(insertTile(row,place('b','m'))),[...ids(row),'place|b']);
    assert.equal(row.length,3);
});
test('Les trois tailles sont bornées et les petits mouvements sont ignorés',()=>{
    assert.equal(resized('s',-90,-10),'s');
    assert.equal(resized('s',38,20),'m');
    assert.equal(resized('m',0,54),'l');
    assert.equal(resized('l',14,-35),'m');
    assert.equal(resized('s',125,0),'l');
    assert.equal(resized('l',0,-136),'s');
    assert.equal(resized('m',15,-11),'m');
    assert.equal(resized('l',134,85),'l');
});
test('Le GPS masqué ne fait pas disparaître le favori du même village',()=>{
    const all=[{key:'location',townCode:'74100',place:{latitude:46.12,longitude:6.25}},
               {key:'a',townCode:'74100',place:{latitude:46.121,longitude:6.252}}];
    assert.deepEqual(visible(all,C).map(e=>e.key),['location']);
    const board=sync({tiles:[place('a')],hidden:['location']},all);
    assert.deepEqual(visible(all.filter(e=>!board.hidden.includes(e.key)),C).map(e=>e.key),['a']);
    assert.deepEqual(sync(board,all.slice(1)),{tiles:[place('a')],hidden:[]});
});
