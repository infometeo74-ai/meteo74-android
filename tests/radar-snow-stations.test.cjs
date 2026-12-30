const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {stationPhase,stationIndex}=require('../app/src/main/assets/web/radar-phase');
const field=require('../app/src/main/assets/web/observations-field');
const time=Date.parse('2026-12-30T22:25:00Z')/1000;
const station=(id,lon,alt,temp,humidity,extra={})=>({
    id,name:id,time:time*1000,lon,lat:46,alt,tempUse:'reference',
    values:{temp,humidity},...extra
});
const first=station('a',6.25,1450,-1,96),second=station('b',6.30,1510,0,97);
function check(rows,expected,alt=1450){
    const index=stationIndex(rows,time);
    const fraction=stationPhase(index,6.25,46,alt);
    const result=stationPhase(index,6.25,46,alt,true);
    assert.equal(fraction,expected);
    if(Number.isNaN(expected))return assert.equal(result,null);
    assert.equal(result.mix,expected);
    assert.equal(result.kind,expected?'snow':'rain');
    assert.equal(result.alt,alt);
    assert.equal(result.name,'Stations proches');
    assert.notEqual(result.station.name,result.nearby[0].name);
    assert.ok(!('line' in result));
}

test('Le secours exige deux capteurs indépendants, valides et contemporains de l’écho',()=>{
    check([first,second],1);
    for(const bad of [
        {time:(time-1801)*1000},{time:(time+1)*1000},{tempUse:'indicative'},
        {id:first.id},{lon:6.251},{lon:6.55},{values:{temp:NaN}}
    ])check([first,{...second,...bad}],NaN);
    check([],NaN);
    check([first],NaN);
    check([first,second],NaN,NaN);
    check([station('a',6.25,1450,-3),station('b',6.30,1450,-2)],NaN);
});

test('Aucun report automatique depuis deux sommets froids vers la vallée ou au-dessus des capteurs',()=>{
    check([first,second],NaN,600);
    check([first,second],NaN,2300);
    const upper=station('haut',6.27,2300,-6,95);
    check([first,upper],1,1850);
    check([first,upper,station('redoux',6.28,2050,3.8,94)],NaN,1850);
    check([first,second,station('inversion',6.285,1820,4)],NaN);
    check([first,second,station('doux',6.245,1440,3.1,97)],NaN);
});

test('La pluie demande une température humide chaude et une confirmation indépendante',()=>{
    const a=station('vallée',6.25,450,5.1,91),b=station('plaine',6.30,480,4.6);
    check([a,b],0,450);
    check([a,b,station('froid',6.26,490,-1,99)],NaN,450);
    check([station('a',6.25,450,5.1),b],NaN,450);
    check([first,second,a,b],0,450);
});

test('Une crête séparant la cible de tous les thermomètres bloque le transfert',t=>{
    const previous=global.ObservationField;
    t.after(()=>{if(previous)global.ObservationField=previous;else delete global.ObservationField;});
    global.ObservationField={...field,separated:()=>true};
    const dem=new Uint16Array(field.grid.width*field.grid.height);
    const index=stationIndex([first,second],time,dem);
    assert.ok(Number.isNaN(stationPhase(index,6.27,46,1450)));
});

test('Contrôle sur le relief des Alpes le 30 décembre à 22 h 25 UTC',t=>{
    // Météo-France via LiveStation, Licence Ouverte. Thermomètres à 22 h 24 UTC.
    const rows=[
        ['Saisies',6.535333,45.755,1614,-.5,98,1],
        ['Mont Arbois',6.669,45.855333,1833,-.6,96,1],
        ['Le Grand-Bornand',6.471833,45.973333,1430,.2,98,1],
        ['Flaine',6.697167,46.002833,1611,1.4,88,1],
        ['Bonneville',6.399833,46.0685,453,5.1,91,0],
        ['Ayze',6.431333,46.0795,449,4.6,null],
        ['Chamonix',6.8775,45.9295,1042,1.2,99,NaN]
    ];
    const previous=global.ObservationField;
    t.after(()=>{if(previous)global.ObservationField=previous;else delete global.ObservationField;});
    global.ObservationField=field;
    const bytes=fs.readFileSync(require.resolve('../app/src/main/assets/web/assets/observations-terrain.bin'));
    const dem=field.terrain(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
    const stations=rows.map(([name,lon,lat,z,temp,rh])=>station(name,lon,z,temp,rh,{lat,time:(time-60)*1000}));
    const index=stationIndex(stations,time,dem);
    for(const [name,lon,lat,z,,,expected] of rows){
        if(expected===undefined)continue;
        const ground=dem[field.indexAt(lon,lat)]&32767;
        for(const h of [z,ground])assert.equal(stationPhase(index,lon,lat,h),expected,name+' '+h+' m');
    }
});
