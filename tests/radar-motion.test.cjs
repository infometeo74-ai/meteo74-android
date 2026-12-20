const test=require('node:test');
const assert=require('node:assert/strict');
const {estimate,reduce,layout,regional,track}=require('../app/src/main/assets/web/radar-motion.js');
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

// The same isolated shower is observed on a fixed world grid (1 700 m per
// unit). Its centre moves by 3.4 km east and 1.7 km north in five minutes.
function shower(z,pan=0){
    const world=6075,zoom=2**(z-6);
    const plan=layout({z,cssW:500,cssH:450,left:world*zoom-250+pan,top:world*zoom-225});
    const meters=1700*plan.dx/w;
    function scan(dx,dy,amplitude=600,hole=false){
        const value=(x,y)=>Math.round(amplitude*Math.exp(-((x-world-dx)**2+(y-world-dy)**2)/12));
        const rates=Uint16Array.from({length:w*h},(_,i)=>value(
            plan.left+plan.x+(i%w+.5)*plan.dx/w,plan.top+plan.y+(Math.floor(i/w)+.5)*plan.dy/h));
        if(hole)rates[w*h/2+w/2]=65535;
        const grid=regional(plan,i=>value(plan.left+i%plan.w+.5,plan.top+Math.floor(i/plan.w)+.5));
        return {screen:reduce(rates,w,h,meters),regional:grid};
    }
    const a=scan(0,0);
    return {meters,x:w*(.5-pan/500),pair:(...args)=>track(a,scan(...args),plan,w,h,meters,300)};
}
test('Un écho garde son déplacement géographique après glissement et changement de zoom',()=>{
    for(const [z,pan] of [[8,0],[8.45,70],[8.65,-50],[9,0],[10,70]]){
        const {meters,x,pair}=shower(z,pan);
        const flow=pair(2,-1);
        assert.ok(flow);
        const [u,v]=vector(flow,x,h/2);
        assert.ok(Math.abs(u*meters-3400)<170);
        assert.ok(Math.abs(v*meters*h*500/(w*450)+1700)<170);
    }
});
test('Une variation de puissance seule et un très gros plan passent en fondu fixe',()=>{
    const {pair}=shower(9);
    assert.equal(pair(0,0,1200),null);
    assert.equal(pair(0,0,200),null);
    assert.equal(shower(13).pair(2,-1),null);
});
test('Les lacunes du rendu détaillé restent fixes même si le suivi régional les ignore',()=>{
    const {pair}=shower(9);
    const flow=pair(2,-1,600,true);
    assert.ok(flow);
    assert.deepEqual(vector(flow,w/2,h/2),[0,0]);
});
test('Les mouvements opposés restent bornés sans replier les cellules ni sortir de la marge',()=>{
    const a={screen:grid(0,0,true)},b={screen:grid(24,12,true)};
    const f=track(a,b,null,w,h,230,300);
    assert.ok(f);
    for(let i=0;i<f.width*f.height;i++){
        const k=i*4;
        const diff=offset=>Math.hypot(f.data[k]-f.data[k-offset],f.data[k+1]-f.data[k-offset+1])*f.scale;
        assert.ok(Math.hypot(f.data[k]-128,f.data[k+1]-128)*f.scale<.10*Math.min(w,h));
        if(i%f.width)assert.ok(diff(4)<.5*w/f.width);
        if(i>=f.width)assert.ok(diff(4*f.width)<.5*h/f.height);
    }
});
