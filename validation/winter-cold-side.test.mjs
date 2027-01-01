import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const script=fileURLToPath(new URL('./winter-cold-side.mjs',import.meta.url));
function sample(d,seen=-1) {
    const rows=Array.from({length:7},(_,h)=>[h,seen,1,-1,-1,1,1]);
    return {day:'2026-12-0'+d,samples:[{id:'74063002',lat:46.25,lon:6.81,z:1155,
        t1:rows,t3:structuredClone(rows)}]};
}
function run(days) {
    const [header,...lines]=execFileSync(process.execPath,[script],{
        input:JSON.stringify(days),encoding:'utf8',stdio:['pipe','pipe','pipe']
    }).trim().split('\n');
    return lines.map(line=>Object.fromEntries(line.split(',').map((x,i)=>[header.split(',')[i],Number(x)])));
}
test('Two consecutive nights are one episode and a missing hour breaks it at both leads',()=>{
    const missing=sample(3);
    missing.samples[0].t3[4][1]=null;
    const rows=run([sample(4),sample(1),missing,sample(2),sample(5,0)]);
    assert.equal(rows.length,2);
    for(const r of rows){
        assert.equal(r.nights,4);
        assert.equal(r.episodes,2);
        assert.equal(r.frost,21);
        assert.equal(r.miss1,0);
        assert.equal(r.falseNights1,1);
        assert.equal(r.false1,7);
    }
    assert.equal(rows[0].missRun0,2);
    assert.equal(rows[0].missRun1,0);
    assert.equal(rows[0].better,21);
    assert.equal(rows[0].worse,7);
});
test('Reject duplicate dates or incompatible observations',()=>{
    assert.throws(()=>run([sample(1),sample(1)]));
    const d=sample(1);
    d.samples[0].t1[1][1]=2;
    assert.throws(()=>run([d]));
});
