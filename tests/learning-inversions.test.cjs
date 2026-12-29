const test=require('node:test');
const assert=require('node:assert/strict');

test('Valley contrasts pair simultaneous levels and count both misses and false positives',async()=>{
    const {compareHeights,summary}=await import('../validation/inversions.mjs');
    const data={},rows=new Map();
    const low=hour=>rows.set('74256001_'+hour,{z:542,values:Array(8).fill(0)});
    const upper=(hour,v,z=1183)=>rows.set('74083002_'+hour,{z,values:[...v,1,1,1,1,1]});
    low(0);upper(0,[1.5,-1,1]);
    low(1);upper(1,[-1,-1,2]);
    low(2);upper(2,[1,1,1],542);
    low(3);upper(4,[2,2,2]);
    low(6);upper(6,[1,0,0]);
    low(7);upper(7,[1,1,1]);
    compareHeights(rows,1,data);
    const result=summary(data),x=result['Sallanches – Combloux / 24 h / 00-06 UTC'];
    assert.equal(x.hours,3);assert.equal(x.observed,2);
    assert.deepEqual(x.models.adjusted,{hits:1,misses:1,falsePositives:1,mae:1.5});
    assert.equal(x.models.reference.misses,2);
    assert.equal(result['Sallanches – Combloux / 24 h / 00-23 UTC'].hours,4);
    assert.deepEqual(summary(data),result);
});

test('Separate wind at verification from forecast wind, with no calm filling for missing data',async()=>{
    const {episodeAudit,trial}=await import('../validation/winter-episodes.mjs');
    assert.equal(trial(0,0,4,.9,25),1);
    assert.equal(trial(0,0,-6,0,0),-1);
    for(const [w,c] of [[null,0],[-1,0],[1,null],[1,41],[2,30]]){
        assert.equal(trial(0,.1,3,w,c),.1);
    }
    const day='2026-12-01',at=Date.parse(day)/1000;
    const run=ff=>{
        const audit=episodeAudit();
        const rows=new Map([
            ['74256001_0',{z:542,values:[0,0,0,0,-2],weather:[at,ff,1,25,4,0]}],
            ['74083002_0',{z:1183,values:[2,0,0,0,2],weather:[at,3,1,25,4,0]}]
        ]);
        for(const lead of [1,3])audit.add(day,lead,rows);
        return audit.finish();
    };
    const a=run(null),b=run(0);
    const key='Sallanches – Combloux / 24 h';
    const g=a.pairs[key].groups;
    assert.equal(g.observed_unknown.hours,1);
    assert.equal(g.observed_under2,undefined);
    assert.equal(g.forecast_under2.models.trial.hits,1);
    assert.deepEqual(g.all,b.pairs[key].groups.all);
    assert.equal(g.all.models.adjusted.misses,1);
    assert.equal(a.pairs['Sallanches – Combloux / 72 h'].groups.forecast_atLeast2.models.trial,undefined);
    assert.equal(a.temperatures.t1.trial.hours,2);
    assert.equal(a.temperatures.t1.trial.worse,1);
    assert.equal(a.temperatures.t1.trial.better,1);
    assert.throws(()=>episodeAudit().add(day,1,new Map([
        ['74256001_0',{z:542,values:[0,0,0,0,0],weather:[at+3600,1,1,0,2,0]}]
    ])),/incohérente/);
});

test('Persistent contrasts require complete nights and three consecutive hours, with no bridges across gaps',async()=>{
    const {episodeAudit}=await import('../validation/winter-episodes.mjs');
    const audit=episodeAudit();
    function night(d,obs,adjusted,missing=-1){
        const rows=new Map();
        for(let i=0;i<7;i++){
            if(i!==missing)rows.set('74256001_'+i,{z:542,values:[0,0,0,0,0]});
            rows.set('74083002_'+i,{z:1183,values:[+obs[i],0,+adjusted[i],0,0]});
        }
        audit.add('2026-12-0'+d,1,rows);
    }
    night(1,'0011100','1110000');
    night(2,'0111000','0111100');
    night(3,'1111111','0000000',4);
    night(4,'0111010','0000000');
    night(5,'1010101','1111111');
    night(7,'0000111','0000000');
    const r=audit.finish(),p=r.pairs['Sallanches – Combloux / 24 h'];
    assert.deepEqual(p.nights['2026-12-01'].matched,[]);
    assert.equal(p.nights['2026-12-03'],null);
    assert.equal(p.nights['2026-12-05'].seen,false);
    assert.equal(p.episodes.length,3);
    assert.equal(p.episodes[0].end,'2026-12-02');
    assert.deepEqual(p.episodes[0].detected,['adjusted','trial']);
    assert.deepEqual(p.episodes[1].detected,[]);
    assert.equal(p.groups.all.hours,41);
    assert.equal(r.temperatures.t1.all.hours,83);
    assert.deepEqual(audit.finish(),r);
    assert.throws(()=>night(7,'1111111','0000000'),/incohérentes/);
});

test('A station shared by two sectors counts once, and the trial never changes 72 h',async()=>{
    const {episodeAudit}=await import('../validation/winter-episodes.mjs');
    const audit=episodeAudit();
    const day='2026-02-02',at=Date.parse(day)/1000;
    const rows=new Map([['74256001',542],['74083002',1183],['74236002',1833]].map(([id,z])=>[
        id+'_0',{z,values:[0,0,1,1,-1],weather:[at,0,1,25,1,25]}
    ]));
    for(const lead of [1,3])audit.add(day,lead,rows);
    const result=audit.finish();
    assert.equal(result.temperatures.t1.all.hours,3);
    assert.equal(result.temperatures.t1.all.worse,3);
    assert.equal(result.temperatures.t1.trial.better,3);
    assert.equal(result.temperatures.t3.trial,undefined);
    assert.equal(result.pairs['Sallanches – Combloux / 24 h'].groups.all.hours,1);
    assert.equal(result.pairs['Sallanches – Mont Arbois / 24 h'].groups.all.hours,1);
});
