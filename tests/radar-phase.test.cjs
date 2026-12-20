const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require.resolve('../app/src/main/assets/web/radar-phase.js');
const {assess,stationIndex}=require(path);
const field=require('../app/src/main/assets/web/observations-field.js');
const at=Date.parse('2026-12-20T09:10:00Z'),time=at/1000,minute=60000,lon=6.25,lat=46.1;
const site=(temp=0,humidity=100,extra={})=>({
    id:'mf-74',name:'Station témoin',source:'Météo-France',time:at,lat,lon,alt:1000,
    tempUse:'reference',values:{temp,humidity},...extra
});
const detail=(rows,line=750,wet=-2,z=1000,x=lon,y=lat)=>assess(line,z,wet,stationIndex(rows,time),x,y,true);

test('Le module se charge aussi sans require dans le navigateur ou le worker',()=>{
    const worker={};
    vm.runInNewContext(fs.readFileSync(path,'utf8'),worker);
    const api=worker.RadarPhase;
    assert.equal(api.assess(750,1000,0,api.stationIndex([site(5)],time),lon,lat),'transition');
});
test('LPN et altitude indispensables, même à proximité immédiate d’un thermomètre',()=>{
    const index=stationIndex([site()],time);
    for(const invalid of [NaN,Infinity,-Infinity,undefined,null,'0',false,9999,-9999,-32768]){
        assert.equal(assess(invalid,1000,0,index,lon,lat),'unknown');
        assert.deepEqual(assess(750,invalid,0,index,lon,lat,true),{kind:'unknown',station:null,wet:NaN});
    }
    assert.equal(assess(-3001,1000,0),'unknown');
    assert.equal(assess(8001,1000,0),'unknown');
    assert.equal(assess(-3000,0,-12),'snow');
    assert.equal(assess(8000,0,18),'rain');
    assert.equal(assess(-750,-5,-3),'snow');
    assert.equal(assess(0,250,0),'snow');
    assert.equal(assess(0,0,0),'transition');
});
test('La limite conserve une bande de transition, plus large sans température humide',()=>{
    for(const [tw,width] of [[.5,100],[-1,75],[3.5,75],[2,100],[NaN,200]]){
        const side=tw>=1.8?-1:1;
        assert.equal(assess(1000,1000+side*width,tw),'transition');
        assert.equal(assess(1000,1000+side*(width+1),tw),side>0?'snow':'rain');
    }
    for(const tw of [NaN,Infinity,undefined,null,'0',-71,56]){
        assert.deepEqual(assess(850,1000,tw,null,lon,lat,true),{kind:'transition',station:null,wet:NaN});
        assert.equal(assess(1250,1000,tw),'rain');
    }
    for(const tw of [.81,1.3,1.79]){
        assert.equal(assess(500,1000,tw),'transition');
        assert.equal(assess(1500,1000,tw),'transition');
    }
    assert.equal(assess(500,1000,.8),'snow');
    assert.equal(assess(1500,1000,1.8),'rain');
});
test('Chaque image choisit sa dernière mesure sans regarder dans le futur',()=>{
    const newer=site(0,100,{time:at-minute}),older=site(5,70,{time:at-12*minute}),future=site(10,95,{time:at+1});
    for(const rows of [[newer,older,future],[older,future,newer]]){
        assert.deepEqual(detail(rows),{kind:'snow',wet:0,
            station:{name:newer.name,source:newer.source,time:newer.time,temp:0,humidity:100,alt:1000}});
        const history=stationIndex(rows,time-5*60);
        assert.equal(assess(750,1000,0,history,lon,lat,true).station.temp,5);
    }
    assert.equal(detail([future]).station,null);
    assert.equal(detail([site(1,90,{time:at-30*minute})]).station.temp,1);
    assert.equal(detail([site(1,90,{time:at-30*minute-1})]).station,null);
    assert.equal(detail([site(1,90,{time})]).station,null);
    assert.equal(stationIndex([newer],at),null);
    assert.equal(stationIndex([newer],NaN),null);
    assert.equal(stationIndex(null,time),null);
});
test('Référence explicite et contrôles de qualité, sans ressusciter une mesure écartée',()=>{
    const previous=site(0,95,{time:at-minute});
    for(const tempUse of ['local','indicative','excluded','',undefined]){
        const row=site(4,100,{tempUse});
        assert.equal(detail([previous,row]).station,null);
        assert.equal(detail([row,previous]).station,null);
    }
    for(const extra of [{id:null},{lat:NaN},{lat:91},{lon:181},{alt:null},{alt:99},{alt:4901},
        {time:NaN},{values:null},{values:{}},{values:{temp:'0'}},{values:{temp:null}},{values:{temp:-56}},{values:{temp:56}}]){
        assert.equal(stationIndex([null,site(5,100,extra)],time),null);
    }
    assert.equal(detail([site()],750,-2,1000,null,lat).station,null);
    assert.equal(detail([site()],750,-2,1000,lon,Infinity).station,null);
});
test('Le rayon de 5 km est mesuré dans toutes les directions, dénivelé maximal 150 m',()=>{
    const rows=[site(-3)];
    for(const direction of [-1,1]){
        const near=direction*4.999/6371*180/Math.PI,far=direction*5.001/6371*180/Math.PI;
        const c=Math.cos(lat*Math.PI/180);
        assert.ok(detail(rows,750,0,1000,lon,lat+near).station);
        assert.ok(detail(rows,750,0,1000,lon+near/c,lat).station);
        assert.equal(detail(rows,750,0,1000,lon,lat+far).station,null);
        assert.equal(detail(rows,750,0,1000,lon+far/c,lat).station,null);
        assert.equal(detail(rows,750,0,1000,lon+near/c,lat+near).station,null);
        assert.ok(detail(rows,750,0,1000+direction*150).station);
        assert.equal(detail(rows,750,0,1000+direction*151).station,null);
    }
});
test('Une station comparable en altitude, proche et récente est privilégiée',()=>{
    const good=site(-2,90,{lon:lon+.005});
    const rows=[site(8,80,{id:'mf-1',alt:1149}),site(9,70,{id:'mf-2',time:at-28*minute}),
        site(10,60,{id:'mf-3',lon:lon+.04}),good];
    assert.equal(detail(rows).station.temp,-2);
    assert.equal(detail(rows.reverse()).station.temp,-2);
});
test('Une crête ou une vallée profonde bloque le transfert, même à altitude égale',t=>{
    const previous=globalThis.ObservationField;
    globalThis.ObservationField=field;
    t.after(()=>{if(previous)globalThis.ObservationField=previous;else delete globalThis.ObservationField;});
    const dem=new Uint16Array(field.grid.width*field.grid.height).fill(32768+1000);
    const y=field.rows[90],x=field.cols[100],rows=[site(6,100,{lat:y,lon:field.cols[106]})];
    const probe=()=>assess(700,1000,-2,stationIndex(rows,time,dem),x,y,true);
    assert.equal(probe().kind,'transition');
    for(const z of [1171,829]){
        dem[90*field.grid.width+103]=32768+z;
        assert.deepEqual(probe(),{kind:'snow',station:null,wet:-2});
    }
    rows.push(site(-2,100,{lat:y,lon:field.cols[92],id:'mf-2'}));
    assert.equal(probe().station.temp,-2);
    assert.equal(detail(rows,700,-2,1000,x,y).station.temp,6);
});
test('Le calcul psychrométrique dépend de l’humidité et de l’altitude du capteur',()=>{
    const dry=detail([site(3,50)]),saturated=detail([site(3,100)]);
    assert.ok(Math.abs(dry.wet+.53)<.01);
    assert.equal(dry.kind,'snow');
    assert.equal(saturated.wet,3);
    assert.equal(saturated.kind,'transition');
    for(const alt of [500,1000,2500]){
        let last=-Infinity;
        for(let humidity=5;humidity<=100;humidity+=5){
            const {wet}=detail([site(3,humidity,{alt})],500,NaN,alt);
            assert.ok(wet>last&&wet<=3);
            last=wet;
        }
    }
    assert.ok(detail([site(3,50,{alt:2500})],2000,NaN,2500).wet<dry.wet);
});
test('Sans humidité mesurée, conservation de l’humide du modèle et contrôle par le thermomètre',()=>{
    for(const humidity of [null,NaN,0,-1,'80',101]){
        const result=detail([site(5,humidity)],750,-2);
        assert.equal(result.station.humidity,null);
        assert.equal(result.wet,-2);
        assert.equal(result.kind,'transition');
    }
    const cold=site(-3,100,{values:{temp:-3}});
    assert.equal(detail([cold],1250,5).kind,'transition');
    assert.equal(detail([site(1.7,null)],1250,5).kind,'transition');
    assert.equal(detail([site(6,null)],1050,NaN).kind,'transition');
    assert.ok(Number.isNaN(detail([cold],1250,NaN).wet));
    assert.equal(detail([cold],950,NaN).kind,'snow');
});
test('Une forte confirmation locale réduit la bande mais ne franchit pas la LPN',()=>{
    for(const sign of [-1,1]){
        const temp=sign>0?-2:4,phase=sign>0?'snow':'rain',line=1000-sign*50;
        assert.equal(detail([site(temp)],line,temp).kind,phase);
        assert.equal(detail([site(temp)],1000-sign*40,temp).kind,'transition');
        assert.equal(detail([site(temp)],1000+sign*500,temp).kind,'transition');
        for(const extra of [{time:at-15*minute-1},{alt:1076},{lat:lat+.02}]){
            assert.equal(detail([site(temp,100,extra)],line,temp).kind,'transition');
        }
    }
    assert.equal(detail([site(-4)],1600,5).kind,'transition');
    assert.equal(detail([site(5)],500,-4).kind,'transition');
    assert.equal(detail([site(-4)],500,5).kind,'transition');
    assert.equal(detail([site(5)],1600,-4).kind,'transition');
});
test('Le rendu des pixels et la fiche détaillée rendent toujours le même diagnostic',()=>{
    for(const rows of [[],[site(-2)],[site(1.3)],[site(4)],[site(0,null)]]){
        const index=stationIndex(rows,time);
        for(const wet of [-5,0,.8,1.3,1.8,5,NaN])for(let line=750;line<=1250;line++){
            const kind=assess(line,1000,wet,index,lon,lat);
            assert.equal(kind,assess(line,1000,wet,index,lon,lat,true).kind);
            if(kind==='snow')assert.ok(line<1000);
            if(kind==='rain')assert.ok(line>1000);
        }
    }
});
