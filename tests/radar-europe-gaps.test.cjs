const test=require('node:test');
const assert=require('node:assert/strict');
const {engine}=require('../app/src/main/assets/web/radar-render.js');
const {rates}=require('../app/src/main/assets/web/europe-radar.js');

// Two adjacent RainViewer tiles east of OPERA's French crop. Run the real
// colour decoder and renderer, including point readings on both sides.
const light=[0,163,224,255],heavy=[0,85,136,255],snowy=[127,191,255,255];
const root='https://tilecache.rainviewer.com/v2/radar/';
async function setup(t,respond,snow=false){
    const calls=[],messages=[];
    const mocks={
        async fetch(url){
            if(!url.startsWith(root))return {ok:false};
            calls.push(url);
            const [time,size,z,x,y,scheme,options]=url.slice(root.length).split('/');
            const rgba=await respond({time:+time,size:+size,z:+z,x:+x,y:+y,scheme,options});
            return {ok:!!rgba,blob:()=>({width:+size,height:+size,rgba})};
        },
        createImageBitmap:async img=>img,
        OffscreenCanvas:class{
            getContext(){return {
                drawImage:img=>{this.img=img;},
                getImageData:()=>{
                    const {width,height,rgba}=this.img,data=new Uint8ClampedArray(width*height*4);
                    for(let k=0;k<data.length;k+=4)data.set(rgba,k);
                    return {data};
                },
                createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}
            };}
        }
    };
    for(const [name,value] of Object.entries(mocks)){
        const old=global[name];global[name]=value;
        t.after(()=>{if(old===undefined)delete global[name];else global[name]=old;});
    }
    const handle=engine(m=>messages.push(m)),id=1;
    await handle({type:'prepare',view:{id,provider:'europe',common:false,snow,
        left:9*256,top:5*256,z:4,w:32,h:16,cssW:512,cssH:256}});
    const frame=time=>({url:root+time,time});
    return {calls,
        async draw(time=1200){
            await handle({type:'frame',id,frame:frame(time)});
            return messages.findLast(m=>m.key===time);
        },
        async tap(x){
            await handle({type:'sample',id,frame:frame(1200),x,y:.5});
            return messages.findLast(m=>m.type==='sample');
        }
    };
}

test('Europe conserve une tuile valide si sa voisine manque aux deux résolutions',async t=>{
    const f=await setup(t,({x})=>x===9?light:null);
    const result=await f.draw();
    assert.equal(result.type,'frame');
    assert.equal((await f.tap(.25)).rate,rates[31]/100);
    assert.equal((await f.tap(.75)).rate,null);
    assert.equal(result.partial,true);
});

test('Europe réessaie uniquement la tuile manquante à 256 px, au même instant et au même endroit',async t=>{
    const f=await setup(t,({x,size})=>x===9?light:size===256?heavy:null);
    const [result]=await Promise.all([f.draw(),f.draw()]);
    assert.equal(result.type,'frame');
    assert.deepEqual(f.calls.sort(),[
        root+'1200/512/4/9/5/2/0_0.png',root+'1200/512/4/10/5/2/0_0.png',root+'1200/256/4/10/5/2/0_0.png'
    ].sort());
    assert.equal((await f.tap(.25)).rate,rates[31]/100);
    assert.equal((await f.tap(.75)).rate,rates[41]/100);
    assert.equal(result.partial,false);
    assert.equal(result.reduced,true);
});

test('Une tuile sans phase garde son intensité sans être déclarée pluie',async t=>{
    const f=await setup(t,({x,options})=>x===9?snowy:options==='0_0.png'?heavy:null,true);
    const result=await f.draw();
    assert.equal(result.phaseReady,false);
    assert.equal((await f.tap(.25)).details.kind,'snow');
    const fallback=await f.tap(.75);
    assert.equal(fallback.rate,rates[41]/100);
    assert.equal(fallback.details.kind,'unknown');
    assert.equal(f.calls.length,3);
    assert.equal(f.calls.at(-1),root+'1200/512/4/10/5/2/0_0.png');
});

test('Une tuile bloquée ne retarde pas les autres jusqu’au délai réseau général',async t=>{
    t.mock.timers.enable({apis:['setTimeout']});
    const f=await setup(t,({x,size})=>x===9?light:size===256?heavy:new Promise(()=>{}));
    const task=f.draw();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(f.calls.length,2);
    t.mock.timers.tick(3000);
    assert.equal((await task).type,'frame');
    assert.equal((await f.tap(.75)).rate,rates[41]/100);
    assert.equal(f.calls.at(-1),root+'1200/256/4/10/5/2/0_0.png');
});

test('Une panne totale reste une erreur et le budget de 90 requêtes inclut les replis',async t=>{
    const f=await setup(t,()=>null);
    for(let i=0;i<24;i++)assert.equal((await f.draw(1200+i*600)).type,'error');
    assert.equal(f.calls.length,90);
});
