const test=require('node:test');
const assert=require('node:assert/strict');
require('../app/src/main/assets/web/radar-motion.js');
const {estimate,project,horizon}=require('../app/src/main/assets/web/radar-nowcast.js');
const area={width:180,height:180,meters:1000};
function observation(t){
    const {width:w,height:h}=area,rgba=new Uint8ClampedArray(4*w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const u=x-6*t,v=y+3*t;
        const cloud=Math.exp(-((u-78)**2/1600+(v-100)**2/990));
        const texture=170+24*Math.sin(u*.32)+21*Math.cos(v*.4)+25*Math.sin((u+v)*.25);
        const k=(y*w+x)*4;
        const background=x<16&&y<18?140:15;
        rgba[k]=rgba[k+1]=rgba[k+2]=background+texture*cloud;
        rgba[k+3]=255;
    }
    return rgba;
}
const error=(a,b)=>a.reduce((s,n,i)=>s+Math.abs(n-b[i]),0);
for(const count of [2,3]){
    test('Le déplacement estimé sur '+count+' observations rapproche la projection de l’image suivante',()=>{
        const history=[0,1,2].slice(-count).map(observation),last=history.at(-1).slice();
        const field=estimate(history,area,600);
        assert.ok(field);
        assert.deepEqual(project(last,field,0),last);
        const prediction=project(history.at(-1),field,1),real=observation(3);
        assert.ok(error(prediction,real)<error(last,real)*.75);
        assert.deepEqual(history.at(-1),last);
        assert.equal(prediction[(9*area.width+9)*4],last[(9*area.width+9)*4]);
        for(let i=0;i<field.vx.length;i++)assert.ok(Math.hypot(field.vx[i],field.vy[i])<=30.001);
    });
}
test('Aucune trajectoire déduite d’une image unique, d’une séquence immobile ou d’un délai invalide',()=>{
    const image=observation(1);
    assert.equal(horizon,3600);
    assert.equal(estimate([image],area,600),null);
    assert.equal(estimate([image,image,image],area,600),null);
    assert.equal(estimate([image,observation(2)],area,0),null);
});
