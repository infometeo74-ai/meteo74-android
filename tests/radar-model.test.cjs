const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const web=path.resolve(__dirname,'../app/src/main/assets/web');
const R=require(path.join(web,'radar-render.js'));
const t=1797757200,ch='_meteoswiss_icon_ch1',eu='_icon_eu';
function record(n,z=1000,line=1300,wet=3){
    const hourly={time:[t,t+3600]},hourly_units={time:'unixtime'};
    for(const suffix of [ch,eu]){
        const levels='snowfall_height'+suffix,temperatures='wet_bulb_temperature_2m'+suffix;
        hourly[levels]=suffix===ch?[line,line+100]:[700,700];hourly_units[levels]='m';
        hourly[temperatures]=suffix===ch?[wet,wet]:[-1,-1];hourly_units[temperatures]='°C';
    }
    return {latitude:n.lat,longitude:n.lon,elevation:z,hourly,hourly_units};
}
const screen=(n,z)=>({w:1,h:1,lon:[n.lon],lat:[n.lat],heights:[z]});

test('Le worker embarque ses dépendances et s’initialise sans require',()=>{
    const ready=[],context=vm.createContext({console,TextDecoder,TextEncoder,postMessage:x=>ready.push(x.type)});
    context.self=context;
    context.importScripts=(...names)=>{for(const name of names)vm.runInContext(fs.readFileSync(path.join(web,name),'utf8'),context,{filename:name});};
    context.importScripts('radar-worker.js');
    assert.deepEqual(ready,['ready']);
    assert.ok(context.RadarPhase&&context.ObservationField&&context.MeteoService);
});
test('La limite conserve le niveau de la mer, les valeurs négatives et les lacunes horaires',()=>{
    const row={hourly:{time:[t,t+3600],snowfall_height:[-200,200]}};
    assert.equal(R.clockSample(row,t+1800),0);
    row.hourly.snowfall_height[0]=null;
    assert.ok(Number.isNaN(R.clockSample(row,t+1800)));
    row.hourly.snowfall_height[0]=-9999;
    assert.ok(Number.isNaN(R.clockSample(row,t)));
    row.hourly.snowfall_height[0]=500;
    row.hourly.time[1]+=3600;
    assert.ok(Number.isNaN(R.clockSample(row,t+7200+1)));
    assert.ok(Number.isNaN(R.clockSample(row,t+1800)));
    const grid={west:6,south:46,nx:2,ny:2,step:.125};
    assert.equal(R.modelAt([0,NaN,NaN,NaN],grid,6,46),0);
    assert.ok(Number.isNaN(R.modelAt([0,NaN,NaN,NaN],grid,6.01,46)));
});
test('Rejet des mauvaises coordonnées et unités, repli sur un seul modèle par cellule',()=>{
    const grid=R.alpineGrid(),n=grid.nodes[0],r=record(n);
    assert.equal(R.modelRow({...r,longitude:null},n),null);
    assert.equal(R.modelRow({...r,latitude:42},n),null);
    assert.equal(R.modelRow({...r,hourly_units:{time:'unixtime',snowfall_height:'ft'}},n),null);
    grid.rows=grid.nodes.map(p=>R.modelRow(record(p),p));
    const v=screen({lat:n.lat+.015,lon:n.lon+.01},1000);
    for(const provider of ['swiss','france','europe']){
        const current=R.phaseAt({...v,provider},{alpine:R.atTime(grid,t+1800)},0,true);
        assert.equal(current.name,'ICON-CH1');assert.equal(current.raw,1350);
        assert.ok(Math.abs(current.line-current.raw)<=165);
        assert.equal(current.kind,'rain');
    }
    grid.rows[1].models[0].hourly.snowfall_height[1]=null;
    const fallback=R.phaseAt(v,{alpine:R.atTime(grid,t+1800)},0,true);
    assert.equal(fallback.name,'ICON-EU');assert.equal(fallback.raw,700);assert.equal(fallback.kind,'snow');
    assert.equal(R.phaseAt(v,{alpine:R.atTime(grid,t-30)},0),'unknown');
    assert.equal(R.phaseAt({...v,provider:'europe'},{flags:[1]},0),'unknown');
});
test('Hors Alpes, la couleur animée garde exactement le mélange au toucher et les lacunes du modèle',()=>{
    const grid={west:4,south:45,nx:2,ny:2,step:.5};
    grid.rows=Array.from({length:4},(_,i)=>{
        const n={lat:grid.south+(i>>1)*grid.step,lon:grid.west+(i%2)*grid.step};
        return R.modelRow(record(n,1000,900+80*i),n);
    });
    const obs={wide:R.atTime(grid,t),flags:[1]};
    const match=(lon,lat,alt)=>{
        const v=screen({lat,lon},alt);
        const d=R.phaseAt(v,obs,0,true,true);
        const color=R.phaseAt(v,obs,0,false,true,true);
        assert.equal(color,d.mix??NaN);
        // OPERA owns its grid even in the European view. Elsewhere,
        // the mosaic retains its own phase, including missing values.
        v.provider='europe';
        assert.equal(R.phaseAt(v,obs,0,false,true,true),color);
        assert.equal(R.phaseAt(v,obs,0,false,false,true),1);
        return color;
    };
    const ratio=match(4.1,45.3,1010);
    assert.ok(ratio>0&&ratio<1);
    obs.wide.fields[0].lines[1]=NaN;
    assert.equal(match(4.1,45.3,700),.5); // second model
    obs.wide.fields[1].lines[1]=NaN;
    assert.ok(Number.isNaN(match(4.1,45.3,700)));
    assert.equal(match(4,45,900),.5); // exact node beside a gap
    assert.ok(Number.isNaN(match(4.6,45,900)));
    assert.ok(Number.isNaN(match(4,45,NaN)));
});
test('Le point de vallée affine la limite locale et ne remplace pas un point en altitude',()=>{
    const grid=R.alpineGrid(),count=grid.nx*grid.ny;
    assert.equal(count,96);assert.equal(grid.nodes.length-count,79);
    const n=grid.nodes[count];
    grid.rows=grid.nodes.map((p,i)=>R.modelRow(i<count?record(p,2200,1950,-5):record(p,1060,1030,-1),p));
    for(const z of [1060,2200]){
        const v=screen(n,z);v.valley=R.valleyWeights(v,grid);
        const point=R.phaseAt(v,{alpine:R.atTime(grid,t)},0,true);
        assert.equal(point.raw,z===1060?1030:1950);
        // Both models now corroborate a subzero wet bulb in the valley.
        if(z===1060)assert.ok(point.line<point.raw&&point.line>=point.raw-165);
        assert.equal(point.kind,'snow');
    }
});
test('Dans les Alpes, le radar suisse conserve la neige du modèle régional quand la grille fine est trouée',()=>{
    const grid={west:6,south:46,nx:2,ny:2,step:.125};
    grid.rows=Array.from({length:4},(_,i)=>{
        const n={lat:grid.south+(i>>1)*grid.step,lon:grid.west+(i%2)*grid.step};
        return R.modelRow(record(n,1000,900,-2),n);
    });
    const v={...screen({lon:6.04,lat:46.05},1700),provider:'swiss'};
    const wide=R.atTime(grid,t);
    grid.rows[1]=null;
    for(const alpine of [undefined,R.atTime(grid,t)]){
        const obs={alpine,wide};
        const d=R.phaseAt(v,obs,0,true);
        assert.equal(d.kind,'snow');
        assert.equal(R.phaseAt(v,obs,0,false,true,true),d.mix);
        assert.equal(R.phaseAt(v,{alpine},0),'unknown');
    }
});
