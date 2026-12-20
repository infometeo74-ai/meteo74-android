const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const web=path.resolve(__dirname,'../app/src/main/assets/web');
const F=global.ObservationField=require(path.join(web,'observations-field.js'));
const P=require(path.join(web,'radar-phase.js')),R=require(path.join(web,'radar-render.js'));
const window={};
vm.runInNewContext(fs.readFileSync(path.join(web,'radar-player.js'),'utf8'),{window});
const {phaseSources}=window.MeteoRadar;

// 20 December 2026, 15:40 Europe/Paris. Near the pass the two models
// forecast high snow lines but a cold surface. No instrument at the pass.
const t=1797777600,lat=45.8723257,lon=6.464888,alt=1486.17;
const dem=F.terrain(fs.readFileSync(path.join(web,'assets/observations-terrain.bin')).buffer);
const sensor=(id,lat,lon,alt,temp,humidity)=>({id,name:id,lat,lon,alt,values:{temp,humidity},
    time:(t-600)*1000,tempUse:'reference'});
const bornand=sensor('Le Grand-Bornand',45.973333,6.471833,1430,.9,95);
const saisies=sensor('Col des Saisies',45.755,6.535333,1614,-.1);
const stationIndex=items=>P.stationIndex(items,t,dem);
const aravis=(items,mask=1,line=1566.67,wet=-.34,peer=-.14)=>
    P.assess(line,alt,wet,stationIndex(items),lon,lat,true,true,peer,1556.67,mask);
const tile=code=>new Uint8Array(512*512).fill(code);

test('Les 24 points de modèle de col correspondent exactement aux repères de la carte',()=>{
    const grid=R.alpineGrid(),places=require(path.join(web,'assets/relief-places.json'));
    const passes=grid.nodes.slice(grid.passStart,grid.passEnd);
    assert.equal(new Set(passes.map(p=>p.lat+','+p.lon)).size,24);
    for(const n of passes)assert.ok(places.some(([,y,x,type])=>x===n.lon&&y===n.lat&&type==='col'));
});
test('Indice neige uniquement à la bonne heure ou entre deux images qui concordent',()=>{
    const before={time:t-300,url:'1'},after={time:t+300,url:'2'},now={time:t,url:'3'};
    assert.equal(phaseSources([before],t),null);
    assert.equal(phaseSources([after],t),null);
    assert.equal(phaseSources([{...before,time:t-600},after],t),null);
    assert.deepEqual([...phaseSources([after,before],t)],['1','2']);
    assert.deepEqual([...phaseSources([after,now,before],t)],['3']);
    const snow=tile(161),liquid=tile(33);
    assert.equal(R.maskAt([snow],lon,lat),1);
    assert.equal(R.maskAt([liquid],lon,lat),2);
    assert.equal(R.maskAt([snow,tile(144)],lon,lat),1);
    for(const other of [liquid,tile(0),tile(127)])assert.equal(R.maskAt([snow,other],lon,lat),0);
    assert.equal(R.maskAt([snow],-1,48),0);
    assert.equal(R.maskAt([],lon,lat),0);
});
test('Aravis à 15 h 40, les deux thermomètres renforcent le diagnostic sans devenir une mesure au col',()=>{
    const measured=aravis([bornand,saisies]),models=aravis([]);
    assert.equal(measured.station,null);
    assert.deepEqual(measured.nearby.map(s=>s.name),[bornand.name,saisies.name]);
    assert.equal(measured.kind,'snow');
    assert.equal(measured.raw,1566.67);
    assert.equal(Math.round(measured.line/50)*50,1350);
    assert.equal(Math.round(models.line/50)*50,1400);
    assert.ok(measured.raw-measured.line<=225);
    assert.equal(aravis([bornand,saisies],0).kind,'snow');
});
test('Une seule station éloignée, deux flux du même site ou des mesures incompatibles ne forment pas une paire',()=>{
    for(const other of [{...bornand,id:'autre flux'},{...saisies,time:t*1000+1},
        {...saisies,time:(t-1801)*1000},{...saisies,tempUse:'indicative'},
        {...saisies,values:{temp:4,humidity:95}},{...saisies,alt:950},{...saisies,lat:45.68}]){
        const d=aravis([bornand,other]);
        assert.equal(d.nearby,null);
        assert.equal(d.line,aravis([]).line);
    }
});
test('Au Bouchet, un masque neige ne renverse pas les indications chaudes de la station et des modèles',()=>{
    const s=sensor('Le Bouchet SAPC',45.7995,6.367667,925,4.3);
    const d=P.assess(1430,929.98,2.91,stationIndex([s]),s.lon,s.lat,true,true,3,1500,1);
    assert.equal(d.station.temp,4.3);
    assert.equal(d.station.humidity,null);
    assert.equal(d.wet,2.91);
    assert.equal(d.kind,'rain');
});
test('Un capteur proche est prioritaire et une contradiction thermique reste incertaine',()=>{
    const warm=sensor('sur place',lat,lon,alt,4,95);
    const d=aravis([bornand,saisies,warm]);
    assert.equal(d.station.name,warm.name);
    assert.equal(d.nearby,null);
    assert.equal(d.kind,'transition');
    assert.equal(d.raw,d.line);
    assert.equal(aravis([bornand,saisies],1,1300,3,3).kind,'transition');
});
test('Sans limite de modèle, un faisceau d’indices froids peut indiquer la neige sans inventer une altitude',()=>{
    const d=aravis([bornand,saisies],1,NaN,NaN,NaN);
    assert.equal(d.kind,'snow');
    assert.ok(Number.isNaN(d.line));
    assert.equal(aravis([bornand],1,NaN,NaN,NaN).kind,'unknown');
    assert.equal(aravis([bornand,saisies],0,NaN,NaN,NaN).kind,'unknown');
    assert.equal(P.assess(1400,NaN,-1,null,lon,lat,false,true,-1,1300,1),'unknown');
});
test('Le point du col fonctionne malgré les lacunes autour. Le risque de verglas suspend le diagnostic neige',()=>{
    const grid=R.alpineGrid(),k=grid.nodes.findIndex(n=>n.lat===lat&&n.lon===lon);
    const time=[t-2400,t+1200],ch='_meteoswiss_icon_ch1',eu='_icon_eu';
    const model=(suffix,level,wet,code)=>({suffix,hourly:{time,snowfall_height:level,wet_bulb_temperature_2m:wet,weather_code:code}});
    const v={w:1,h:1,lon:[lon],lat:[lat],heights:[alt],dem};
    grid.rows=grid.nodes.map(()=>null);
    grid.rows[k]={elevation:1485,models:[model(ch,[1560,1570],[-.2,-.4],[51,53]),model(eu,[1530,1570],[-.2,-.1],[3,71])]};
    v.valley=R.valleyWeights(v,grid);
    assert.equal(v.valley.indexes[0],k);
    for(const code of [53,56,57,66,67]){
        grid.rows[k].models[0].hourly.weather_code[1]=code;
        const obs={alpine:R.atTime(grid,t),index:stationIndex([bornand,saisies]),phaseTiles:[tile(161)]};
        const d=R.phaseAt(v,obs,0,true);
        assert.equal(R.phaseAt(v,obs,0),d.kind);
        assert.equal(d.kind,code===53?'snow':'transition');
        assert.equal(d.ice,code!==53);
        assert.equal(Math.round(d.raw),1567);
        assert.equal(Math.round(d.peerLine),1557);
    }
});
