const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const web=path.resolve(__dirname,'../app/src/main/assets/web');
const F=global.ObservationField=require(path.join(web,'observations-field.js'));
const P=require(path.join(web,'radar-phase.js')),R=require(path.join(web,'radar-render.js'));
const time=1797777600,lat=46.02,lon=6.26;
const station=(id,x,z,temp,humidity=100)=>({id,name:id,lat,lon:x,alt:z,time:time*1000,
    tempUse:'reference',values:{temp,humidity}});

test('Une seule bande progressive, même au franchissement de la marge thermique de 300 m',()=>{
    const seen=new Set();
    assert.equal(P.snowMix(-140),0);
    assert.equal(P.snowMix(0),.5);
    assert.equal(P.snowMix(140),1);
    const grid=R.alpineGrid();
    grid.rows=grid.nodes.map(()=>({elevation:1250,models:[{suffix:'_meteoswiss_icon_ch1',
        hourly:{time:[time],snowfall_height:[1120],wet_bulb_temperature_2m:[.65]}}]}));
    const obs={alpine:R.atTime(grid,time)};
    let prev=0,last;
    for(let z=800;z<=1400;z+=.5){
        const v={w:1,h:1,lat:[lat],lon:[lon],heights:[z]};
        const d=R.phaseAt(v,obs,0,true),amount=R.phaseAt(v,obs,0,false,true,true);
        assert.equal(d.mix,amount);
        assert.ok(amount>=prev&&amount-prev<.003);
        if(last!==undefined)assert.equal(last,d.line);
        if(z===949)assert.ok(Number.isNaN(d.wet));
        if(z===950)assert.ok(Number.isFinite(d.wet));
        last=d.line;prev=amount;seen.add(Math.round(255*amount));
    }
    assert.equal(seen.size,256);
});
test('Deux vallées à la même altitude avec des températures mesurées différentes',()=>{
    const grid=R.alpineGrid();
    const dem=new Uint16Array(F.grid.width*F.grid.height).fill(32768+1000);
    grid.rows=grid.nodes.map(()=>({elevation:1000,models:[{suffix:'_meteoswiss_icon_ch1',
        hourly:{time:[time],snowfall_height:[1000],wet_bulb_temperature_2m:[1.3]}}]}));
    grid.shelter=R.valleyShelter(grid,dem);
    const obs={alpine:R.atTime(grid,time),index:P.stationIndex([
        station('Vallon froid',lon,1000,.4),station('Vallon doux',lon+.15,1000,2.4)
    ],time,dem)};
    const v={w:2,h:1,lat:[lat],lon:[lon,lon+.15],heights:[1000,1000],dem};
    v.valley=R.valleyWeights(v,grid);
    const [cold,warm]=[0,1].map(i=>R.phaseAt(v,obs,i,true));
    assert.equal(cold.alt,warm.alt);
    assert.equal(cold.raw,warm.raw);
    assert.ok(cold.line<930&&warm.line>1070);
    assert.equal(cold.kind,'snow');assert.equal(warm.kind,'rain');
    for(let i=0;i<2;i++)assert.equal(R.phaseAt(v,obs,i,false,true,true),R.phaseAt(v,obs,i,true).mix);
    const late={alpine:obs.alpine,index:P.stationIndex([station('Périmé',lon,1000,.4)],time+1801,dem)};
    const d=R.phaseAt(v,late,0,true);
    assert.equal(d.line,1000);assert.equal(d.kind,'transition');assert.equal(d.uncertain,false);
});
test('La station corrige le niveau de la couche, sans faire réapparaître la pluie plus haut',()=>{
    for(const temp of [-.4,.25,.6,1,1.3,1.5,2,2.4,2.8]){
        const index=P.stationIndex([station('Référence',lon,1000,temp)],time);
        for(let raw=735;raw<=1265;raw+=10){
            let previous=0;
            for(let z=500;z<=1500;z+=2){
                const wet=1.3+.006*(raw-z);
                const ratio=P.assess(raw,z,wet,index,lon,lat,false,true,wet,raw,0,false,{shift:0},true);
                assert.ok(ratio>=previous-1e-8&&ratio-previous<.011);
                previous=ratio;
            }
        }
    }
});
test('Des précipitations soutenues, peu de vent et un profil froid sont nécessaires au renfort en vallée',()=>{
    const calm=P.valleyCooling(-130,.6,4,2.5,1);
    assert.equal(calm,60);
    for(const args of [[40,.6,4,2.5,1],[-130,2.5,4,2.5,1],[-130,.6,4,2.5,0],[-130,.6,20,2.5,1],
        [-130,.6,4,.2,1],[-130,.6,NaN,2.5,1],[-130,.6,4,NaN,1]])
        assert.equal(P.valleyCooling(...args),0);
    const q=(ice,wind=4)=>P.assess(1150,1000,.6,null,lon,lat,true,true,.6,1150,0,ice,
        {shift:-130,cooling:P.valleyCooling(-130,.6,wind,2.5,1)});
    const valley=q(false),windy=q(false,25),freezing=q(true);
    assert.equal(valley.line,windy.line-60);
    assert.equal(freezing.cooling,0);assert.equal(freezing.uncertain,true);
});
test('Une crête isolée ne suffit pas à définir une vallée et un col ne reçoit pas de bonus d’abri',()=>{
    const grid=R.alpineGrid(),{width,height}=F.grid;
    grid.rows=grid.nodes.map(()=>({elevation:900}));
    const k=grid.passEnd,r=F.indexAt(grid.nodes[k].lon,grid.nodes[k].lat);
    const dem=new Uint16Array(width*height).fill(32768+900);
    dem[r+4]=32768+1400;
    assert.equal(R.valleyShelter(grid,dem)[k],0);
    dem[r-4]=32768+1400;
    assert.equal(R.valleyShelter(grid,dem)[k],1);
    grid.passStart=k;grid.passEnd=k+1;
    assert.equal(R.valleyShelter(grid,dem)[k],0);
    assert.equal(R.valleyShelter(grid,null),null);
});
test('Le vent et les deux cumuls de modèle doivent être exploitables, avec les bonnes unités',()=>{
    const node={lat,lon};
    const input={latitude:lat,longitude:lon,elevation:1000,
        hourly_units:{time:'unixtime',wind_speed_10m:'km/h',precipitation:'mm',snowfall_height:'m',wet_bulb_temperature_2m:'°C'},
        hourly:{time:[time-3600,time],wind_speed_10m:[6,5],precipitation:[2.5,3],snowfall_height:[1150,1150],wet_bulb_temperature_2m:[.4,.4]}};
    const field=()=>R.atTime({rows:[R.modelRow(input,node)],shelter:[1]},time).fields[0];
    assert.ok(field().cooling[0]>0);assert.equal(field().sustained[0],2.5);
    input.hourly.precipitation[0]=0;
    assert.equal(field().cooling[0],0);
    input.hourly.precipitation[0]=2;
    input.hourly_units.wind_speed_10m='m/s';assert.equal(field().cooling[0],0);
    input.hourly_units.wind_speed_10m='km/h';input.hourly_units.precipitation='inch';
    assert.equal(field().cooling[0],0);
    input.hourly_units.precipitation='mm';input.hourly.wind_speed_10m[1]=null;
    assert.equal(field().cooling[0],0);
});
