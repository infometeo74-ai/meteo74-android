const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const web=path.resolve(__dirname,'../app/src/main/assets/web');
const F=global.ObservationField=require(path.join(web,'observations-field.js'));
const R=require(path.join(web,'radar-render.js'));

test('Une faible différence de distance aux fonds de vallée ne bascule plus entre deux limites incompatibles',()=>{
    const grid=R.alpineGrid();
    const [a,b]=[grid.passEnd+1,grid.passEnd+3];
    assert.deepEqual(grid.nodes[a],{lat:45.8607,lon:6.3284});
    assert.deepEqual(grid.nodes[b],{lat:45.8611,lon:6.3692});
    grid.rows=grid.nodes.map((n,k)=>({elevation:k===a?710:k===b?936:2500}));
    // Approximate section from Les Clefs to Manigod, along a constant elevation.
    const lon=Array.from({length:301},(_,i)=>6.3284+i*.00014),lat=[45.8609];
    const v={w:lon.length,h:1,lon,lat,heights:lon.map(()=>823)};
    const t=R.valleyWeights(v,grid);
    let last,seen=false;
    for(let i=0;i<v.w;i++){
        const w=t.weights[i]+t.weights2[i]+t.weights3[i];
        assert.ok(w>=0&&w<1.000001);
        let line=1100*(1-w);
        for(const suffix of ['','2','3']){
            const k=t['indexes'+suffix][i],s=t['weights'+suffix][i];
            if(s)assert.ok(k===a||k===b);
            line+=s*(k===a?1145:911);
        }
        seen||=t.weights2[i]>.25;
        if(last!==undefined)assert.ok(Math.abs(line-last)<3);
        last=line;
    }
    assert.ok(seen);
});

test('Chacune des 79 cibles choisit exactement son propre modèle, sans transférer de poids derrière une crête',()=>{
    const grid=R.alpineGrid(),first=grid.nx*grid.ny;
    grid.rows=grid.nodes.map(()=>({elevation:820}));
    for(let k=first;k<grid.nodes.length;k++){
        const n=grid.nodes[k];
        const point={w:1,h:1,lon:[n.lon],lat:[n.lat],heights:[820]};
        const t=R.valleyWeights(point,grid);
        assert.equal(t.indexes[0],k);
        assert.equal(t.weights[0],1);
        assert.equal(t.weights2[0]+t.weights3[0],0);
    }
    const a=grid.passEnd+1,b=a+2;
    grid.rows=grid.nodes.map((_,k)=>({elevation:k===a||k===b?820:2500}));
    const {width,height}=F.grid,dem=new Uint16Array(width*height).fill(820);
    const barrier=F.indexAt(6.347,45.86)%width;
    for(let j=0;j<height;j++)dem[j*width+barrier]=1510;
    const lon=Array.from({length:101},(_,i)=>6.3284+i*.0004);
    const v={w:lon.length,h:1,lon,lat:[45.8609],heights:lon.map(()=>820),dem};
    const t=R.valleyWeights(v,grid);
    for(let i=0;i<lon.length;i++)for(const suffix of ['','2','3']){
        const k=t['indexes'+suffix][i],w=t['weights'+suffix][i];
        const x=F.indexAt(lon[i],v.lat[0])%width;
        if(w&&x!==barrier)assert.equal(k,x<barrier?a:b);
    }
});
