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
