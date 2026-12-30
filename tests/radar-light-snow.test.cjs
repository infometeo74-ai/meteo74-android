const test=require('node:test');
const assert=require('node:assert/strict');
const R=require('../app/src/main/assets/web/radar-render.js');
const C=require('../app/src/main/assets/web/radar-colors.js');
function patch(values,source='swiss'){
    return {source,coord:{index:[4],fx:[0],fy:[0]},data:{width:3,values:Uint16Array.from(values)}};
}
test('Six mailles RZC sur neuf dont trois franchissant le seuil normal et une phase froide sont nécessaires pour montrer une neige très faible',()=>{
    const values=[5,6,9,2,2,2,0,1,65535],g=patch(values);
    for(const rate of [2,3,4]){
        assert.ok(R.lightSnow(g,0,rate,.85));
        for(const mix of [0,.5,.84,NaN])assert.equal(R.lightSnow(g,0,rate,mix),false);
        for(const source of ['france','europe'])assert.equal(R.lightSnow(patch(values,source),0,rate,1),false);
    }
    for(const rate of [0,1,5,NaN])assert.equal(R.lightSnow(g,0,rate,1),false);
    for(const center of [0,65535])assert.equal(R.lightSnow(patch([6,6,6,6,center,6,6,6,6]),0,3,1),false);
    assert.equal(R.lightSnow(patch([8,5,4,4,2,4,4,4,4]),0,2,1),false);
    g.data.values[3]=1;
    assert.equal(R.lightSnow(g,0,2,1),false);
    g.coord.index[0]=-1;
    assert.equal(R.lightSnow(g,0,2,1),false);
});
test('Le violet faible reste visible en couleurs fixes et en dégradé sans abaisser le seuil de pluie',()=>{
    const rgba=new Uint8ClampedArray(4);
    for(const blend of [true,false])for(let n=0;n<=5;n++)for(const mix of [0,.5,.84,.85,1]){
        C.paint(rgba,0,n,mix,blend);
        assert.equal(rgba[3]>0,n>=5||n>=2&&mix>=.85);
    }
});
