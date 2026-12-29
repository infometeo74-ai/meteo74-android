'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = '../supabase/functions/meteo74-audit/';
const runner = import(path + 'run.mjs');
const records = import(path + 'terrain.mjs');
const source = import(path + 'capture.mjs');
const wrapper = import('../validation/bundle-audit.mjs').then(({bundle}) =>
    import('data:text/javascript;base64,' + Buffer.from(bundle()).toString('base64')));
const hour = 3600000;
const now = Date.parse('2026-12-29T05:10:00Z');
const iso = ms => new Date(ms).toISOString();
const since = now - 10*60000;

test('le moteur utilise directement les scripts de l’application et isole les profils entre collectes', async () => {
    const {engine,version} = await wrapper;
    const e = engine(), fresh = engine();
    const {sites} = await records;
    const report = {version:1,through:iso(Date.now()-48*hour).slice(0,10),sites:[sites[0]]};
    await e.MeteoLearning.init({storage:{get:()=>null,set(){}},service:{base:''},fetchJSON:()=>report});
    const site = sites[0];
    assert.equal(e.MeteoLearning.match(site,site.z).site.id,site.id);
    assert.equal(fresh.MeteoLearning.match(site,site.z),null);
    const url = new URL(e.MeteoCore.forecastURL({name:site.name,latitude:site.lat,longitude:site.lon,ground:site.z},true));
    assert.equal(url.searchParams.get('elevation'),String(site.z));
    assert.equal(typeof e.MeteoWeatherStore.create,'function');
    assert.match(version,/^\d+\.\d+\.\d+$/);
});

function response(s) {
    const fields = ['temperature_2m','precipitation','wind_speed_10m','wind_gusts_10m','relative_humidity_2m',
        'weather_code','cloud_cover','sunshine_duration','snowfall_height','snowfall','precipitation_probability'];
    const units = ['°C','mm','km/h','km/h','%','wmo code','%','s','m','cm','%'];
    return {latitude:s.lat,longitude:s.lon,elevation:s.z,
        hourly_units:{time:'unixtime',...Object.fromEntries(fields.map((f,i)=>[f,units[i]]))},
        hourly:{time:Array.from({length:240},(_,k)=>(since+k*hour)/1000),temperature_2m:Array(240).fill(-1)}};
}

test('un seul poste absent est demandé, sans retoucher la référence ni antidater son émission', async () => {
    const {capture} = await source, {sites} = await records, {engine} = await wrapper;
    const [s,...done] = sites;
    const skip = new Set(done.map(p=>p.id));
    const mobile = {engine:()=>{
        const e = engine();
        e.MeteoWeatherStore = {create(opts) {
            assert.equal(opts.reading,undefined);
            return {async ensureWeather(p){
                assert.equal(p.elevation,s.z);
                const data = await opts.fetchJSON();
                data.hourly.temperature_2m[1]=0;
                data.skyCompared = true;
                return {data};
            }};
        }};
        return e;
    }};
    const primary=response(s), comparison=response(s);
    const fetch = async url=>{
        const q=new URL(url).searchParams;
        assert.equal(q.get('latitude'),String(s.lat));
        assert.equal(q.get('longitude'),String(s.lon));
        assert.equal(q.get('elevation'),String(s.z));
        return q.has('models')?comparison:primary;
    };
    const rows=[];
    assert.deepEqual(await capture(mobile,null,since,skip,fetch,r=>rows.push(...r)),{saved:1,missing:0});
    assert.equal(rows[0].cycle,iso(since));
    assert.equal(rows[0].issued_at,undefined);
    assert.equal(rows[0].hours[0][0],since/1000+3600);
    assert.equal(rows[0].hours[0][1],0);
    assert.equal(rows[0].hours[0][14],-1);
    assert.equal(rows[0].hours[0][2],null);
    assert.equal(rows[0].profile_day,null);
    assert.equal(primary.hourly.temperature_2m[1],-1);
    for(const invalid of [{elevation:s.z+1},{longitude:5},{hourly_units:{}},
        {hourly:{time:primary.hourly.time.map(t=>t+3600)}}]){
        const bad = async url=>({...await fetch(url),...invalid});
        assert.deepEqual(await capture(mobile,null,since,skip,bad,assert.fail),{saved:0,missing:1});
    }
    await assert.rejects(capture(mobile,null,since,skip,async()=>[],assert.fail),/incomplet/);
});

function fixture(sites, late=false) {
    const posts = sites.map(s=>({station:s.id}));
    const saved=[],deleted=[],tried=[];
    const day = '2026-12-26', start = Date.parse(day);
    const s = sites[0];
    const services = {
        async db(path,method='GET',body,prefer) {
            if(method==='DELETE')return deleted.push(path);
            if(path.includes('select=cycle'))return [{cycle:iso(start)}];
            if(path.includes('select=station'))return posts;
            if(path.includes('select=day'))return saved;
            if(path.startsWith('rpc/')) {
                tried.push(body.target);
                return [{cycle:iso(start),station:s.id,issued_at:iso(start+9000),start_at:start/1000,
                    lat:s.lat,lon:s.lon,z:s.z,version:'0.10.75',hours:[[(start+hour)/1000,-1,...Array(12).fill(null),3]]}];
            }
            assert.match(path,/scores\?on_conflict=day/);
            assert.equal(prefer,'resolution=ignore-duplicates,return=minimal');
            saved.push(body);
        },
        async getJSON(url){
            if(url.startsWith('https://www.data.gouv.fr/'))return {data:[{
                id:'ecc5739f-2e98-4600-a1c4-79e05a7991c9',url:'https://example.org/H_74_latest-2025-2026.csv.gz'}]};
            const first=Number(new URL(url).searchParams.get('AAAAMMJJHH__greater'));
            if(late && first>=2026122700)throw Error('jour manquant');
            const data=Array.from({length:4},(_,i)=>({NUM_POSTE:+s.id,AAAAMMJJHH:first+i,
                LAT:s.lat,LON:s.lon,ALTI:s.z,T:-2,QT:1,RR1:null,QRR1:null,FF:null,QFF:null,
                FXI3S:null,QFXI3S:null,STATUS_FXI3S:null,U:null,QU:null}));
            return {data,meta:{page:1,total:data.length}};
        }
    };
    return {services,posts,saved,deleted,tried};
}

test('un retard à J-2 ne bloque pas J-3, une relance ne réécrit aucun score',async()=>{
    const {run}=await runner, {sites}=await records;
    const {services,saved,deleted,tried}=fixture(sites,true);
    const r=await run(now,{},null,services);
    assert.deepEqual(tried,['2026-12-27','2026-12-26']);
    assert.equal(r.ok,false);
    assert.equal(r.capture.saved,0);
    assert.equal(saved[0].day,'2026-12-26');
    assert.equal(saved[0].scores[0].temp.better,1);
    assert.deepEqual(deleted,['meteo74_audit_forecasts?cycle=lt.2026-11-14','meteo74_audit_scores?day=lt.2025-12-29']);
    await run(now,{},null,services);
    assert.equal(saved.length,1);
});

test('la panne de collecte des prévisions laisse le contrôle des jours antérieurs fonctionner',async()=>{
    const {run}=await runner, {sites}=await records;
    const {services,posts,saved}=fixture(sites);
    posts.pop();
    saved.push({day:'2026-12-27'});
    const r=await run(now,{engine(){throw Error('panne');}},null,services);
    assert.equal(r.ok,false);
    assert.equal(r.capture.error,'collecte');
    assert.deepEqual(r.check,{day:'2026-12-26',groups:1});
    assert.equal(saved.length,2);
});
