const test=require('node:test');
const assert=require('node:assert/strict');
const area=require('../supabase/functions/meteo74-observations/territory.json');
const api=import('../supabase/functions/meteo74-observations/datalakes.mjs');
const now=Date.UTC(2026,11,28,21,10),second=now/1000;

// Datalakes uses different axis numbers for the same quality flag in each dataset.
function daily(id){
    const clock=id===459?'y9':'y11';
    return {format_version:2,dataset:{id,file_id:id+10000},time_encoding:'Unix seconds since 1970-01-01T00:00:00Z',
        parameters:{x:{netcdf_name:'time'},y:{netcdf_name:'AirTC',unit:'°C'},y1:{netcdf_name:'RH',unit:'%'},
            [clock]:{netcdf_name:'time_qual'},y12:{netcdf_name:'AirTC_qual'}},
        data:{x:[second-1200,second-900],y:[8.29,6.86],y1:[84,89],[clock]:[0,0],y12:[0,0]}};
}
async function load(change=()=>{},region=area){
    const fetcher=async(url,{signal,redirect})=>{
        assert.ok(signal instanceof AbortSignal);
        assert.equal(redirect,'error');
        const [,route,value]=/^https:\/\/api\.datalakes-eawag\.ch\/(files\/recent|download)\/(\d+)$/.exec(url);
        const ref=route==='files/recent',id=Number(value)-(ref?0:10000);
        const result=ref?{datasets_id:id,filetype:'json',id:id+10000}:daily(id);
        change(result,id,ref);
        return {ok:true,json:async()=>result};
    };
    return (await api).datalakes(region,fetcher,()=>now);
}

test('Les deux thermomètres du Léman ont des positions et des usages distincts',async()=>{
    const {stations,partial}=await load();
    assert.equal(partial,false);
    assert.deepEqual(stations.map(s=>[s.id,s.tempUse,s.alt,s.borderKm,s.outside]),[
        ['unil-1437','local',400,13.7,true],['lexplore-459','indicative',372,10.4,true]]);
    const field=require('../app/src/main/assets/web/observations-field.js').regional();
    assert.ok(field.temperatureSite(stations[0],now));
    assert.equal(field.temperatureSite(stations[1],now),null);
    for(const s of stations){
        assert.deepEqual(s.values,{temp:6.9});
        assert.equal(s.time,now-900000);
        assert.match(s.source,/Datalakes/);
    }
});

test('Le dernier échantillon valide garde sa date si le suivant est douteux, absent ou ambigu',async()=>{
    for(const value of [null,'6',NaN,63,Infinity]){
        const {stations}=await load(f=>{if(f.data)f.data.y[1]=value;});
        assert.deepEqual(stations.map(s=>s.values.temp),[8.3,8.3]);
    }
    const {stations}=await load((f,id)=>{
        if(!f.data)return;
        if(id===459)f.data.y9[1]=1;
        else f.data.y12[1]=1;
    });
    assert.deepEqual(stations.map(s=>s.time),[now-1200000,now-1200000]);
    const duplicates=await load((f,id)=>{
        if(!f.data)return;
        f.data.x[1]=f.data.x[0];
        if(id===459)f.data.y[1]=f.data.y[0];
    });
    assert.equal(duplicates.partial,true);
    assert.deepEqual(duplicates.stations.map(s=>s.id),['lexplore-459']);
});

test('Les données hors délai, hors zone ou sans unité, date ou qualité fiable sont ignorées',async()=>{
    for(const change of [f=>f.data.x=[second+60,second-1800],f=>f.data.y12.pop(),
        f=>delete f.parameters.y12,f=>f.parameters.y.unit='°F',f=>f.parameters.y.netcdf_name='waterTemp',
        f=>f.time_encoding='ms',f=>f.dataset.id=42,f=>f.dataset.file_id++])
        assert.deepEqual((await load(f=>{if(f.data)change(f);})).stations,[]);
    let calls=0;
    const result=await load(()=>calls++,{rings:[[[2,43],[2.1,43],[2,43.1]]]});
    assert.deepEqual(result.stations,[]);
    assert.equal(calls,0);
});

test('Une station absente ou un fichier non reconnu laisse disponible l’autre thermomètre',async()=>{
    for(const change of [()=>{throw Error('offline');},r=>r.datasets_id=459,r=>r.id='bad']){
        const result=await load((r,id,ref)=>{if(id===1437&&ref)change(r);});
        assert.equal(result.partial,true);
        assert.deepEqual(result.stations.map(s=>s.id),['lexplore-459']);
    }
});
