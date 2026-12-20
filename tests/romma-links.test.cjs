const test=require('node:test');
const assert=require('node:assert/strict');
const links=require('../app/src/main/assets/web/romma-links.js');

test('Les liens ROMMA pointent vers des pages externes distinctes, sans données météo',()=>{
    assert.ok(links.length>0);
    assert.equal(new Set(links.map(x=>x.url)).size,links.length);
    assert.equal(new Set(links.map(x=>x.name)).size,links.length);
    for(const entry of links){
        assert.deepEqual(Object.keys(entry).sort(),['name','url']);
        assert.ok(entry.name.trim());
        assert.match(entry.url,/^https:\/\/www\.romma\.fr\/station_24\.php\?id=[1-9]\d*$/);
    }
});
