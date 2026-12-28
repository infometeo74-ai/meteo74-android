const test=require('node:test');
const assert=require('node:assert/strict');
const base='../supabase/functions/meteo74-observations/';
const hour=3600000,cycle=Date.UTC(2026,11,28,12);
const stamp=t=>new Date(t).toISOString().slice(0,16);

function grid(q){
    const start=Date.parse(q.get('start_hour')+'Z'),end=Date.parse(q.get('end_hour')+'Z');
    const time=Array.from({length:1+(end-start)/hour},(_,i)=>stamp(start+i*hour));
    const lon=q.get('longitude').split(',').map(Number);
    return q.get('latitude').split(',').map((lat,index)=>{
        const hourly={time};
        for(const v of q.get('hourly').split(','))
            hourly[v]=time.map((_,i)=>v==='temperature_2m'?5+i+(start-cycle)/hour:1);
        return {latitude:+lat,longitude:lon[index],elevation:820,utc_offset_seconds:0,hourly,
            hourly_units:{snow_depth:'m',temperature_2m:'°C',snowfall:'cm'}};
    });
}

// Each request runs in a new worker. Only the simulated SQL row is shared.
function server(t,provider,payload=null){
    const row={cycle:-1,payload,lease_cycle:null,lease_until:null},calls=[];
    let handle,sequence=0,now=cycle;
    const original=globalThis.Deno;
    globalThis.Deno={env:{get:key=>key==='SUPABASE_URL'?'https://cache.test':undefined},serve:cb=>{handle=cb;}};
    t.after(()=>{globalThis.Deno=original;});
    t.mock.method(Date,'now',()=>now);
    t.mock.method(globalThis,'fetch',async(url,options={})=>{
        const {hostname,pathname,searchParams:q}=new URL(url);
        if(hostname==='api.open-meteo.com'){
            calls.push(pathname);
            return provider(pathname,q,calls.length)??Response.json(grid(q));
        }
        assert.equal(hostname,'cache.test');
        if(options.method==='POST'){
            const {p_cycle}=JSON.parse(options.body);
            if(row.cycle>=p_cycle||Date.parse(row.lease_until)>now)return Response.json(false);
            row.lease_cycle=p_cycle;
            row.lease_until=new Date(now+70000).toISOString();
            return Response.json(true);
        }
        if(options.method==='PATCH'){
            if(q.get('lease_cycle')==='eq.'+row.lease_cycle)Object.assign(row,JSON.parse(options.body));
            return new Response(null,{status:204});
        }
        return Response.json([row]);
    });
    async function field(at,suffix=''){
        now=at;
        await import(base+'index.ts?case='+encodeURIComponent(t.name)+'&worker='+(++sequence));
        return handle(new Request('https://app.test/?mode=field'+suffix));
    }
    return {field,row,calls};
}

test('Un quota avec une grille périmée ne coûte qu’un appel partagé puis la grille se rétablit',async t=>{
    const stale={schema:3,end:cycle-hour,sites:Array(132).fill(null)};
    const {field,row,calls}=server(t,(_,q,n)=>n===1?new Response(null,{status:429}):null,stale);
    assert.equal((await field(cycle)).status,503);
    assert.deepEqual(calls,['/v1/meteofrance']);
    assert.equal(Date.parse(row.lease_until),cycle+600000);
    assert.equal(row.lease_cycle,null);
    assert.equal(row.cycle,-1);
    assert.deepEqual(row.payload,stale);
    assert.equal((await field(cycle+599999)).status,503);
    assert.equal(calls.length,1);
    assert.equal((await field(cycle+600001)).status,200);
    assert.equal(row.lease_until,null);
    assert.equal(row.payload.cycle,cycle);
});

test('Les 5 tranches à venir viennent du cache sans appel, seules les 12 heures centrales restent valables',async t=>{
    const {field,row,calls}=server(t,(_,q,n)=>n>16?new Response(null,{status:429}):null);
    const current=await (await field(cycle)).json();
    assert.equal(current.upcoming,undefined);
    assert.equal(current.values.temp[0],5);
    assert.equal(calls.length,16);
    assert.deepEqual(calls.slice(0,3),Array(3).fill('/v1/meteofrance'));
    const next=await (await field(cycle,'&next=1')).json();
    assert.deepEqual(next.upcoming.map(f=>f.time),[1,2,3,4,5].map(i=>cycle+i*hour));
    assert.deepEqual(next.upcoming.map(f=>f.values.temp[0]),[6,7,8,9,10]);
    assert.ok(next.upcoming.every(f=>!f.fresh&&f.nx*f.ny===306));
    assert.equal((await (await field(cycle+2*hour,'&next=1&time='+cycle)).json()).upcoming.length,3);
    assert.equal(calls.length,16);
    assert.equal(row.payload.weatherEnd,cycle+11*hour);
    const reserve=await (await field(cycle+11*hour,'&next=1&fresh=1')).json();
    assert.equal(reserve.time,cycle+11*hour);
    assert.equal(reserve.cycle,cycle);
    assert.equal(reserve.values.temp[0],16);
    assert.equal(reserve.region,null);
    assert.deepEqual(reserve.upcoming,[]);
    assert.ok(reserve.values.snow.every(v=>v===null));
    assert.ok(reserve.fresh.values.every(v=>v===null));
    assert.equal(reserve.fresh.context,undefined);
    assert.equal((await field(cycle+12*hour)).status,503);
});

test('Un quota sur une couche facultative préserve la grille centrale et le délai Retry-After',async t=>{
    const {field,row,calls}=server(t,path=>path==='/v1/forecast'?
        new Response(null,{status:429,headers:{'Retry-After':'1800'}}):null);
    const first=await (await field(cycle,'&next=1')).json();
    assert.equal(first.values.temp[0],5);
    assert.deepEqual(first.upcoming,[]);
    assert.equal(Date.parse(row.lease_until),cycle+1800000);
    const n=calls.length;
    assert.equal(n,4);
    assert.equal((await field(cycle+1200000)).status,200);
    assert.equal(calls.length,n);
});

test('Une variable refusée ne se répète pas pour chaque lot et les créneaux vides sont exclus',async t=>{
    let rejected=0;
    const {field,row}=server(t,(_,q)=>{
        if(q.get('hourly').includes('snowfall_height')){
            rejected++;return new Response(null,{status:400});
        }
    });
    assert.equal((await field(cycle)).status,200);
    assert.equal(rejected,2);
    for(const p of row.payload.mesh)for(const series of p.v)series[4]=null;
    const {upcomingFrames}=await import(base+'model.mjs');
    assert.deepEqual(upcomingFrames(row.payload,cycle).map(f=>f.time),[1,2,3,5].map(i=>cycle+i*hour));
});
