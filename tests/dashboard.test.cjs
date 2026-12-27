const test=require('node:test');
const assert=require('node:assert/strict');
const {restore,initial,sync,insertTile,move,resized,columns,dimensions,pack}=require('../app/src/main/assets/web/dashboard');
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
test('La hauteur varie indépendamment de la largeur, y compris à droite',()=>{
    assert.deepEqual(resized(place('a'),2,130),{size:'s',height:280});
    assert.deepEqual(resized(place('b'),60,0),{size:'m',height:174});
    assert.deepEqual(resized(place('b'),-60,130,true),{size:'l',height:280});
    assert.deepEqual(resized(place('c','m'),-65,0),{size:'s',height:174});
    assert.deepEqual(resized(place('c','l'),10,250),{size:'l',height:440});
    assert.deepEqual(resized(place('c','l'),5,-250),{size:'m',height:174});
    assert.deepEqual(resized(place('b','m'),15,-4),{size:'m',height:174});
    assert.deepEqual(dimensions(true,-35,'right'),{size:'s',side:'right',height:150});
});
test('Les réglages par tuile et la largeur des colonnes sont conservés sans écraser les favoris',()=>{
    const active={split:57,hidden:['location'],tiles:[{...place('a'),height:327,side:'right'},{...place('b','m'),height:190}]};
    assert.deepEqual(sync(restore(JSON.parse(JSON.stringify(active))),entries),active);
    const bad=restore({split:90,tiles:[{...place('a','l'),height:-42,side:'left'}, {...place('b'),side:'other',height:5000}]});
    assert.deepEqual(bad,{split:70,tiles:[{...place('a','m'),height:174},{...place('b'),height:440}],hidden:[]});
});
test('Deux petites tuiles peuvent occuper la colonne voisine d’une tuile verticale',()=>{
    const data=[{size:'s',actual:312},{size:'s',actual:150},{size:'s',actual:150},{size:'l',actual:310}];
    const grid=pack(data,358,60);
    assert.deepEqual(grid.slots.map(({side,y})=>[side,y]),[['left',0],['right',0],['right',162],['full',324]]);
    assert.equal(grid.height,634);
    assert.equal(grid.slots[0].width,208);
    assert.equal(grid.slots[1].width,138);
    assert.equal(grid.slots[3].width,358);
    assert.equal(pack([],310,50).height,0);
});
test('La colonne choisie reste en place au changement de largeur de l’écran',()=>{
    for(const width of [296,340,350,380,500,680]){
        const cols=columns(width,70);
        assert.equal(cols.left+cols.right+cols.gap,width);
        assert.ok(cols.left>=138&&cols.right>=138);
        const row={size:'s',side:'right',actual:194};
        const {slots,height}=pack([row,row,{...row,side:'left'},{size:'l',actual:430}],width,30);
        assert.deepEqual(slots.map(r=>r.side),['right','right','left','full']);
        assert.deepEqual(slots.map(r=>r.y),[0,194+cols.gap,0,388+2*cols.gap]);
        assert.equal(height,388+2*cols.gap+430);
    }
});
test('Les tuiles ne se chevauchent pas avec des tailles et contenus variables',()=>{
    for(const width of [296,358,566])for(const split of [35,50,62]){
        const input=Array.from({length:50},(_,i)=>({size:i%9?'s':'m',side:['left',null,null,'right',null][i%5],actual:150+i*13%290}));
        const {slots,height}=pack(input,width,split);
        slots.forEach((s,i)=>{
            assert.ok(s.x>=0&&s.x+s.width<=width&&s.y+input[i].actual<=height);
            for(const [j,t] of slots.slice(0,i).entries()){
                assert.ok(s.x+s.width<t.x||t.x+t.width<s.x||s.y>t.y+input[j].actual||t.y>s.y+input[i].actual);
            }
        });
    }
});
test('Le GPS masqué ne fait pas disparaître le favori du même village',()=>{
    const all=[{key:'location',townCode:'74100',place:{latitude:46.12,longitude:6.25}},
               {key:'a',townCode:'74100',place:{latitude:46.121,longitude:6.252}}];
    assert.deepEqual(visible(all,C).map(e=>e.key),['location']);
    const board=sync({tiles:[place('a')],hidden:['location']},all);
    assert.deepEqual(visible(all.filter(e=>!board.hidden.includes(e.key)),C).map(e=>e.key),['a']);
    assert.deepEqual(sync(board,all.slice(1)),{tiles:[place('a')],hidden:[]});
});

test('La présence des poignées ne change pas la colonne lors de la validation',()=>{
    const rows=[330,150,150,180,185,170,165].map(actual=>({size:'s',actual}));
    const edit=pack(rows.map(r=>({...r,actual:r.actual+36})),358,50,36);
    const display=pack(rows,358,50);
    assert.deepEqual(edit.slots.map(r=>r.side),display.slots.map(r=>r.side));
});
