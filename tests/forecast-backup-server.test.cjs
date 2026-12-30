const test=require('node:test');
const assert=require('node:assert/strict');
const root='../supabase/functions/meteo74-forecast/';
const data=Promise.all(['sites','compact','load','store'].map(name=>import(root+name+'.mjs')));
const now=Date.parse('2026-12-30T14:00:00Z');
const iso=t=>new Date(t).toISOString();
function fixture({lat,lon,z},offsets=[0,1,2,8]){
    const units={air_temperature:'celsius',precipitation_amount:'mm',relative_humidity:'%',wind_speed:'m/s'};
    const timeseries=offsets.map(h=>({
        time:iso(now+h*3600000),data:{
            instant:{details:{air_temperature:1-h,relative_humidity:90,wind_speed:1.2}},
            next_1_hours:{details:{precipitation_amount:h}},
            next_6_hours:{details:{precipitation_amount:10+h}}
        }
    }));
    return {geometry:{coordinates:[lon,lat,z]},properties:{meta:{updated_at:iso(now),units},timeseries}};
}

test('Secours régional limité aux 93 points publics du relief à leur altitude',async()=>{
    const [{sites},{key,url}]=await data;
    const web='../app/src/main/assets/web/',C=require(web+'core.js');
    const app=['towns','thermal-points','region','snow-valleys'].flatMap(n=>require(web+'assets/forecast/'+n+'.json'));
    assert.equal(new Set(sites.map(key)).size,93);
    assert.deepEqual(sites,app.map(p=>({lat:p.lat,lon:p.lon,z:C.forecastAltitude(p)})));
    for(const site of sites){
        const request=new URL(url(site));
        assert.equal(request.origin+request.pathname,'https://api.met.no/weatherapi/locationforecast/2.0/compact');
        for(const k of ['lat','lon'])assert.match(request.searchParams.get(k),/^\d+\.\d{4}$/);
        assert.equal(+request.searchParams.get('altitude'),site.z);
    }
});

test('Les cumuls MET durent une ou six heures et commencent à l’heure annoncée',async()=>{
    const [{sites:[p]},{unpack}]=await data;
    const row=unpack(fixture(p),p,now),t=now/1000;
    assert.deepEqual(row,{...p,updated:now,slots:[
        [t,1,0,4.32,90,1],[t+3600,0,1,4.32,90,1],
        [t+7200,-1,12,4.32,90,6],[t+28800,-7,null,4.32,90,null]
    ]});
});

test('Les données absentes ou erronées ne deviennent ni temps sec ni un cumul de substitution',async()=>{
    const [{sites:[p]},{unpack}]=await data;
    const f=fixture(p,[0,1,2,3,4,10,16]);
    f.properties.timeseries[0].data.next_1_hours.details.precipitation_amount=null;
    f.properties.timeseries[2].data.instant.details.air_temperature=null;
    f.properties.timeseries[4].data.next_6_hours.details.precipitation_amount=-1;
    const row=unpack(f,p,now);
    assert.deepEqual(row.slots.map(s=>s[2]),[null,null,3,null,20,null]);
    assert.deepEqual(row.slots.map(s=>s[5]),[null,null,1,null,6,null]);
    for(const alter of [
        f=>f.properties.meta.units.wind_speed='km/h',
        f=>f.geometry.coordinates[2]++,
        f=>f.geometry.coordinates[1]+=.1,
        f=>f.properties.meta.updated_at=iso(now-25*3600000),
        f=>f.properties.timeseries[1].time=f.properties.timeseries[0].time
    ]){
        const x=fixture(p);alter(x);assert.equal(unpack(x,p,now),null);
    }
});

test('Budget MET partagé, validateurs HTTP par point et aucun identifiant du serveur transmis',async()=>{
    const [{sites},{key},{collect,visible}]=await data;
    let t=now;
    const clock=()=>t,sleep=async ms=>{t+=ms;await new Promise(r=>setImmediate(r));};
    const starts=[],requests=[];
    const fetcher=async (url,options)=>{
        const i=requests.length;
        starts.push(t);requests.push({url,options});
        return Response.json(fixture(sites[i]),{headers:{
            'Last-Modified':new Date(now).toUTCString(),
            Expires:new Date(now+(i===0?5:1)*3600000).toUTCString()
        }});
    };
    const signal=new AbortController().signal;
    const {payload}=await collect(null,signal,fetcher,clock,sleep);
    assert.equal(payload.rows.length,93);
    assert.equal(starts.length,93);
    assert.ok(starts.every((x,i)=>!i||x-starts[i-1]>100));
    assert.deepEqual(Object.keys(visible(payload,t)).sort(),['fetchedAt','rows','source']);
    assert.equal(visible(payload,t+24*3600000),null);
    assert.equal(requests[0].options.redirect,'error');
    assert.match(requests[0].options.headers['User-Agent'],/^Meteo74\/.*github.com\/infometeo74-ai/);
    assert.deepEqual(Object.keys(requests[0].options.headers).sort(),['Accept','User-Agent']);
    t+=3*3600000;
    const checks=[];
    const second=await collect(payload,signal,async(url,options)=>{
        checks.push([url,options.headers['If-Modified-Since']]);
        return new Response(null,{status:304});
    },clock,sleep);
    assert.equal(checks.length,92);
    assert.equal(checks[0][0],requests[1].url);
    assert.equal(checks[0][1],payload.validators[key(sites[1])].modified);
    assert.deepEqual(second.payload.rows,payload.rows);
});

test('Arrêt immédiat des départs sur refus ou quota MET, avec respect de Retry-After',async()=>{
    const [,,{collect}]=await data;
    for(const status of [403,429]){
        let calls=0;
        const fetcher=async()=>{calls++;return new Response(null,{status,headers:{'Retry-After':'14400'}});};
        const {retryAt,payload}=await collect(null,new AbortController().signal,fetcher,()=>now,
            ()=>new Promise(r=>setImmediate(r)));
        assert.equal(calls,1);
        assert.equal(payload.rows.length,0);
        assert.equal(retryAt,now+14400000);
    }
});

test('Base indisponible, bail concurrent ou tentative trop récente empêchent tout appel à MET',async()=>{
    const [,,,{forecast}]=await data;
    for(const mode of ['unavailable','missing','busy','cooldown','conflict']){
        let loads=0,patches=0;
        const db=async (url,opts)=>{
            if(mode==='unavailable')return new Response(null,{status:503});
            if(mode==='missing')return Response.json([]);
            if(opts.method==='PATCH'){patches++;return Response.json([]);}
            return Response.json([{payload:null,lease_until:iso(mode==='busy'?now+1000:0),
                next_attempt:iso(mode==='cooldown'?now+1000:0)}]);
        };
        const attempt=forecast('https://example.org','private',db,()=>now,async()=>{loads++;});
        if(mode==='unavailable')await assert.rejects(attempt);
        else assert.equal(await attempt,null);
        assert.equal(loads,0);
        assert.equal(patches,mode==='conflict'?1:0);
    }
});

test('Un seul bail de 100 s, écriture réservée à son propriétaire et trois heures avant toute reprise',async()=>{
    const [{sites:[p]},{unpack},{interval},{forecast}]=await data;
    const payload={source:'met.no',fetchedAt:now,rows:[unpack(fixture(p),p,now)]};
    let t=now;
    const patches=[];
    const db=async (url,opts)=>{
        if(opts.method==='GET')return Response.json([{payload:null,lease_until:iso(0),next_attempt:iso(0)}]);
        const values=JSON.parse(opts.body);
        patches.push({url,values});
        return Response.json([{id:1,...values}]);
    };
    const out=await forecast('https://example.org','private',db,()=>t,async()=>{
        t+=22000;return {payload,retryAt:0};
    });
    assert.deepEqual(out,payload);
    const [claim,save]=patches;
    assert.match(claim.url,/id=eq\.1&lease_until=lt\.now&next_attempt=lt\.now$/);
    assert.equal(Date.parse(claim.values.lease_until),now+100000);
    assert.equal(Date.parse(claim.values.next_attempt),now+100000+interval);
    assert.ok(save.url.includes('lease_id=eq.'+claim.values.lease_id));
    assert.equal(save.values.lease_id,null);
    assert.equal(Date.parse(save.values.next_attempt),t+10800000);
});
