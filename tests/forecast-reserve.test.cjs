const test=require('node:test');
const assert=require('node:assert/strict');
const path='../app/src/main/assets/web/';
const S=require(path+'forecast-snow.js'),Res=require(path+'forecast-reserve.js');
const C={forecastAltitude:p=>p.z};
const start=S.hour(Date.now()),sites=[{lat:46,lon:6,z:500},{lat:46,lon:7,z:1300}];
const row=(h=0,version=25,z=500,hours=240)=>{
    const stamp=start-h*3600;
    return {time:stamp*1000,date:'',values:{},version,elevation:z,snow:{start:stamp,hours,
        support:Array(hours+1).fill(0),retained:{1:String.fromCharCode(265,320),25:String.fromCharCode(265,420),73:String.fromCharCode(265,520)}}};
};
const reserve=cache=>Res.create({S,C,cache,notify(){}});
test('La version 0.10.97 fournit un secours à +24 h sans confondre zéro et donnée absente',()=>{
    const old=row(0,24),cache=new Map([['46,6',old]]);
    const r=reserve(cache).select(sites,start,24);
    assert.equal(r.rows.size,1);assert.equal(r.start,start);
    assert.equal(S.atHour(r.rows.get('46,6').snow,24)[0],0);
    assert.equal(S.atHour(r.rows.get('46,6').snow,25)[0],1);
    assert.equal(old.version,24);
});
test('Les heures de départ ne se mélangent jamais, les données anciennes ou à la mauvaise altitude sont écartées',()=>{
    const cache=new Map([['46,6',row(1)],['46,7',row(0,25,1300)]]);
    const r=reserve(cache);
    assert.deepEqual([...r.select(sites,start,24).rows.keys()],['46,7']);
    for(const invalid of [row(12),row(-1),row(0,6),row(0,25,1100),{...row(),snow:{...row().snow,retained:{1:'x'}}}]){
        const result=reserve(new Map([['46,6',invalid]])).select(sites,start,24);
        assert.equal(result.rows.size,0);
    }
});
test('Une actualisation trop courte préserve la séquence complète avec son départ réel',()=>{
    const cache=new Map([['46,6',row(1)],['46,7',row(1,25,1300)]]);
    const r=reserve(cache);
    for(const [k,obj] of cache){
        const early=row(0,25,obj.elevation,14);
        cache.set(k,early);r.remember(k,early);
    }
    assert.equal(r.select(sites,start,24).start,start-3600);
    assert.equal(r.select(sites,start,24).rows.size,2);
    assert.equal(r.select(sites,start,12).start,start);
    for(const [k,obj] of cache)cache.set(k,row(0,25,obj.elevation));
    assert.equal(r.select(sites,start,240).start,start);
    assert.equal(r.select(sites,start,240).rows.size,2);
});
test('Stockage limité, la copie courte conserve tous les sites et les heures en mémoire restent intactes',()=>{
    const cache=new Map([['46,6',row()],['46,7',row(0,25,1300)]]);
    let stored;
    const storage={set(k,rows){if(rows[0][1].snow.hours>24)return false;stored=rows;return true;}};
    assert.ok(Res.persist(storage,'forecast-map-v1',[...cache]));
    assert.equal(stored.length,2);
    assert.equal(stored[1][1].snow.hours,24);
    assert.equal(S.atHour(stored[1][1].snow,24)[0],0);
    assert.equal(S.atHour(stored[1][1].snow,25),null);
    assert.equal(S.atHour(cache.get('46,7').snow,240)[0],2);
});
test('La copie complète du même cycle reste prioritaire sur les 24 h de secours du stockage synchrone',()=>{
    const cache=new Map([['46,6',row()]]);
    const r=reserve(cache);
    cache.set('46,6',row(0,25,500,24));
    assert.equal(r.select(sites,start,24).rows.get('46,6').snow.hours,240);
});
test('Le nouveau calcul de fonte remplace la réserve précédente à heure et durée égales',()=>{
    const key='46,6',cache=new Map([[key,row(0,25)]]);
    const r=reserve(cache);
    assert.equal(r.select(sites,start,24).rows.get(key).version,25);
    const fresh=row(0,26);
    r.remember(key,fresh);cache.clear();
    assert.equal(r.select(sites,start,24).rows.get(key).version,26);
});
