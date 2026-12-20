const test=require('node:test');
const assert=require('node:assert/strict');
const {estimate,reduce}=require('../app/src/main/assets/web/radar-motion.js');
const w=320,h=280;
function field(dx,dy,other=false){
    const rates=new Uint16Array(w*h);
    for(let i=0;i<w*h;i++){
        const x=i%w,y=Math.floor(i/w);
        const first=(x-90-dx)**2+(y-90-dy)**2;
        const second=(x-222+dx)**2+(y-184+dy)**2;
        rates[i]=Math.round(600*Math.exp(-first/650)+(other?800*Math.exp(-second/500):0));
    }
    return rates;
}
const grid=(...args)=>reduce(field(...args),w,h);
function vector(f,x,y){
    const k=4*(Math.floor(x/w*f.width)+Math.floor(y/h*f.height)*f.width);
    return [(f.data[k]-128)*f.scale,(f.data[k+1]-128)*f.scale];
}
test('Deux cellules peuvent se déplacer en directions opposées sans déplacer le fond de carte',()=>{
    const a=grid(0,0,true),b=grid(12,6,true),flow=estimate(a,b,35);
    assert.ok(flow);
    for(const [x,y,sign] of [[96,93,1],[216,181,-1]]){
        const [u,v]=vector(flow,x,y);
        assert.ok(Math.hypot(u-12*sign,v-6*sign)<1.2);
    }
    const back=vector(estimate(b,a,35),96,93);
    assert.ok(Math.hypot(back[0]+12,back[1]+6)<1.2);
});
test('Un écho immobile, disparu, absent ou uniforme ne crée pas de vecteur artificiel',()=>{
    const a=grid(0,0),empty=new Uint16Array(w*h);
    assert.equal(estimate(a,a,40),null);
    assert.equal(estimate(a,reduce(empty,w,h),40),null);
    for(const rate of [0,100,65535]){
        const b=reduce(empty.fill(rate),w,h);
        assert.equal(estimate(b,b,40),null);
    }
    assert.equal(estimate(a,grid(12,6),.2),null);
});
test('La réduction distingue le sec des lacunes, sans altérer la grille de mesure',()=>{
    const input=field(0,0,true);
    input[90*w+90]=65535;
    const original=input.slice(),a=reduce(input,w,h);
    assert.deepEqual(input,original);
    assert.equal(a.data[0],0);
    assert.equal(a.data[Math.floor(90/a.step)*a.width+Math.floor(90/a.step)],255);
    const flow=estimate(a,grid(12,6,true),40);
    assert.ok(flow);
    assert.deepEqual(vector(flow,90,90),[0,0]);
    assert.ok(vector(flow,216,181)[0]<-10);
});
