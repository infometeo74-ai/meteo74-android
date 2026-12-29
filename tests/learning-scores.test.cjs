'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const scores=import('../supabase/functions/meteo74-learning/scores.mjs');
const site={id:'74014002',lat:46.024667,lon:6.644,z:1151};
const hours=fn=>Array.from({length:24},(_,i)=>fn(i));
const iso=i=>new Date(Date.UTC(2026,11,i+1)).toISOString().slice(0,10);
function history(temp,n=28){
    return Array.from({length:n},(_,i)=>{
        const t1=hours(h=>[h,temp(h,i),1,1,1,1,1]);
        const t3=hours(h=>[h,2,2,3,3,3,3]);
        return {day:iso(i),samples:[{...site,t1,t3,r1:[],r3:[]}]};
    });
}
test('Training requires validated station-hours at fixed coordinates and altitude',async()=>{
    const {sitesFor,pack}=await scores;
    const rows=hours(h=>({NUM_POSTE:74014002,AAAAMMJJHH:2026120100+h,LAT:site.lat,LON:site.lon,
        ALTI:site.z,QT:1,T:0,QRR1:1,RR1:0}));
    assert.deepEqual(sitesFor(iso(0),rows),[site]);
    assert.deepEqual(sitesFor(iso(0),rows.concat(rows[1])),[]);
    assert.deepEqual(sitesFor(iso(0),rows.map((r,i)=>i===8?{...r,ALTI:1154}:r)),[]);
    assert.deepEqual(sitesFor(iso(0),rows.map(r=>({...r,QT:9,QRR1:9}))),[]);
    rows[0].QT=9;rows[1].RR1=null;rows[2].QRR1=9;
    const row={latitude:site.lat,longitude:site.lon,elevation:site.z,utc_offset_seconds:0,
        hourly_units:{time:'unixtime'},hourly:{time:hours(h=>Date.parse(iso(0))/1000+3600*h)}};
    for(const k of ['temperature_2m','precipitation']){
        const temp=k==='temperature_2m';
        for(const m of ['meteofrance_arome_france'+(temp?'_hd':''),'icon_seamless','gfs_seamless','meteoswiss_icon_ch2','ecmwf_ifs025']){
            const name=k+'_previous_day1_'+m;
            row.hourly_units[name]=temp?'°C':'mm';
            row.hourly[name]=hours(()=>0);
        }
    }
    row.hourly.precipitation_previous_day1_ecmwf_ifs025[3]=-.03;
    row.hourly.temperature_2m_previous_day1_icon_seamless[4]=null;
    row.hourly.time[5]++;
    const [s]=pack(iso(0),rows,[site],[row]);
    assert.equal(s.t1.length,21);assert.equal(s.r1.length,20);
    assert.deepEqual(s.t1[0],[1,0,0,0,0,0,0]);assert.equal(s.t3.length,0);
    row.elevation+=120;
    assert.deepEqual(pack(iso(0),rows,[site],[row]),[]);
});
test('Reject a transient episode, a relocated site and a deteriorating correction',async()=>{
    const {learn}=await scores;
    assert.equal(learn(history(()=>2,19)),null);
    const data=history((h,i)=>i<22?2:0);
    assert.equal(learn(data).sites[0].t1,null);
    assert.equal(learn(history((h,i)=>i===27?15:1)).sites[0].t1,null);
    data[16].samples[0].z+=200;
    assert.equal(learn(data).sites[0].t3,null);
    assert.equal(learn(data.concat(data[0])),null);
});
test('Fit on earlier days only, validate gains and keep each lead separate',async()=>{
    const {learn}=await scores;
    const a=learn(history(()=>2)),b=learn(history((h,i)=>i<22?2:2.5).reverse());
    assert.equal(a.through,iso(27));assert.equal(a.sites[0].t1.n,144);
    assert.equal(a.sites[0].t1.bias,.65);assert.equal(b.sites[0].t1.bias,.65);
    assert.ok(a.sites[0].t3.bias<0);assert.equal(a.sites[0].t3.k,0);
    assert.equal(a.sites[0].r1,null);
    const r=history(()=>1);
    for(const d of r)d.samples[0].r1=hours(h=>[h,h%2,h%2,0,1,1,1]);
    const score=learn(r).sites[0].r1;
    assert.deepEqual(score.balancedErrors,[0,.5,.5,.5,.5]);
    assert.equal(learn(r).sites[0].t1,null);
});
test('Opposite nighttime and daylight errors can be learned separately at 24 h',async()=>{
    const {learn,daylight}=await scores;
    const a=learn(history((h,i)=>daylight(Date.parse(iso(i))/1000+3600*h,site.lat,site.lon)<.5?-1:3));
    const s=a.sites[0];
    assert.ok(s.t1.night.bias<0&&s.t1.day.bias>0);
    assert.equal(s.t3.night,undefined);
});
const path='../app/src/main/assets/web/forecast-learning.js';
const fresh=()=>{delete require.cache[require.resolve(path)];return require(path);};
const through=age=>new Date(Date.now()-age*86400000).toISOString().slice(0,10);
const storage={get:()=>null,set:()=>{}};
const service={base:'https://example.test/',headers:{apikey:'test'}};
const report=(sites,age=2)=>({version:1,through:through(age),sites});
test('Bound the adjustment and match the backend across winter, summer and DST',async()=>{
    const {daylight,delta}=await scores,api=fresh();
    for(const stamp of ['2026-03-29','2026-06-21','2026-10-25','2026-12-29']){
        for(let i=0;i<24;i++){
            const t=Date.parse(stamp)/1000+3600*i;
            assert.equal(api.daylight(t,site.lat,site.lon),daylight(t,site.lat,site.lon));
        }
    }
    const p={k:0,bias:1},m={scale:1,site:{...site,t1:p,t3:p}};
    for(const j of [24,72])for(const x of [-14,-3,1,20]){
        assert.equal(api.adjust(m,j,0,[x,1,2,3,4]),delta(p,0,x));
        assert.ok(Math.abs(api.adjust(m,j,0,[x,1,2,3,4]))<=1);
    }
    for(const j of [0,6,8,44,48,50,94,120,240])assert.equal(api.adjust(m,j,0,[1,1,1,1,1]),0);
    assert.equal(api.adjust(m,24,3,[null,1,2,3,1]),3);
    assert.equal(api.adjust(m,72,3,[null,1,2,3,1]),3);
    m.site.t1={night:{bias:-1,k:1},day:null};
    const midnight=Date.parse('2026-12-29')/1000;
    assert.equal(api.adjust(m,24,1,[1,1,1,1,1],midnight),0);
    assert.equal(api.adjust(m,24,1,[1,1,1,1,1],midnight+43200),1);
});
test('Never cross relief, use the closest neutral site, and keep location off the network',async t=>{
    const api=fresh(),calls=[],source={...site,t1:{k:1,bias:-.7}};
    const other={...site,lat:site.lat+.05};
    const opts={storage,service,fetchJSON:async(...args)=>{calls.push(args);return report([source]);}};
    await Promise.all([api.init(opts),api.refresh()]);await api.refresh();
    assert.equal(calls.length,1);assert.equal(calls[0][0],service.base+'meteo74-learning');
    assert.equal(calls[0][3],service.headers);
    assert.equal(api.match(site,site.z).scale,1);
    assert.equal(api.match(other,site.z),null);
    assert.equal(api.match(site,site.z+150),null);
    t.after(()=>delete global.MeteoTerrain);
    for(const height of [site.z-300,site.z+300]){
        global.MeteoTerrain={sample:()=>({z:height})};
        assert.equal(api.match(other,site.z),null);
    }
    global.MeteoTerrain={sample:()=>({z:site.z})};
    assert.ok(api.match(other,site.z)?.scale<1);
    const neutral=fresh();
    await neutral.init({...opts,fetchJSON:async()=>report([source,{...other,id:'74014004'}])});
    assert.equal(neutral.match(other,site.z).site.id,'74014004');
});
test('Reject stale, future or malformed profiles, preserve a good offline report',async()=>{
    for(const data of [report([site],7),report([site],-1),report([{...site,t1:{bias:3,k:0}}]),report([site,site]),null]){
        const api=fresh();
        await api.init({storage,service,fetchJSON:async()=>data});
        assert.equal(api.match(site,site.z),null);
    }
    const api=fresh();
    await api.init({storage:{...storage,get:()=>({time:0,value:report([site])})},
        service,fetchJSON:async()=>{throw Error('offline');}});
    assert.equal(api.match(site,site.z)?.scale,1);
});
test('Only request ARPEGE where useful, with fallback on rejected columns and no retry on quota',async t=>{
    const api=global.MeteoLearning=fresh();
    t.after(()=>delete global.MeteoLearning);
    await api.init({storage,service,fetchJSON:async()=>report([{...site,t3:{bias:.4,k:0}}])});
    const sky=require('../app/src/main/assets/web/forecast-clouds.js');
    assert.doesNotMatch(sky.url([{...site,ground:site.z+500}]),/arpege/);
    assert.doesNotMatch(sky.url([site],true,36),/arpege/);
    for(const status of [400,429]){
        const urls=[];
        await sky.compare([site],async url=>{
            urls.push(url);throw Object.assign(Error('http'),{status});
        },undefined,true);
        assert.match(urls[0],/meteofrance_arpege_europe/);
        assert.equal(urls.length,status===400?2:1);
        if(urls[1])assert.doesNotMatch(urls[1],/arpege/);
    }
});
