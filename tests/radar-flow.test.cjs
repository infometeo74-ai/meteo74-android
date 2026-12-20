const test=require('node:test');
const assert=require('node:assert/strict');
const {createPainter}=require('../app/src/main/assets/web/radar-playback.js');
require('../app/src/main/assets/web/radar-colors.js');
require('../app/src/main/assets/web/radar-flow.js');

const scans=(snow=true,width=5,height=3)=>Array.from({length:5},()=>({
    image:{width,height},weather:snow?new Uint8Array(width*height*3):null,smoothPalette:true
}));
const vectors=(width=1)=>({width,height:1,data:new Uint8Array(width*4),scale:1});

function setup(t){
    const calls=[],nodes=[],painted=[];
    let active;
    const gl=new Proxy({
        TEXTURE0:0,NO_ERROR:0,RGB:1,RGBA:2,
        getProgramParameter:()=>true,getShaderParameter:()=>true,
        isContextLost:()=>false,
        activeTexture(id){active=id;},
        texImage2D(...args){if(args.at(-1))calls.push(['new',active,args.at(-1)]);},
        texSubImage2D(...args){calls.push(['update',active,args.at(-1)]);},
        getError(){calls.push(['check',active]);return 0;}
    },{get:(obj,key)=>obj[key]??(()=>{})});
    const previous={document:global.document,WebGLRenderingContext:global.WebGLRenderingContext};
    t.after(()=>Object.assign(global,previous));
    global.WebGLRenderingContext=true;
    global.document={createElement:()=>({
        style:{},setAttribute(){},
        getContext:type=>type==='webgl'?gl:{drawImage:image=>painted.push(image),clearRect(){}}
    })};
    const painter=createPainter({appendChild:node=>nodes.push(node)});
    return {painter,gl,calls,painted,nodes};
}

for(const snow of [true,false])test('Le radar réutilise les trois textures et les vecteurs · '+(snow?'neige':'pluie'),t=>{
    const {painter,calls}=setup(t);
    const [a,b,c,d,e]=scans(snow),flow=vectors();
    painter.show(a,b,.5,flow,c);
    const allocated=snow?[4,0,1,3,2]:[0,1,3,2];
    assert.deepEqual(calls.map(([op,id])=>[op,id]),allocated.flatMap(id=>[['new',id],['check',id]]));
    calls.length=0;
    painter.show(a,b,.8,flow,c);
    assert.deepEqual(calls,[]);
    const next=vectors(),last=vectors();
    painter.show(b,c,.5,next,d);
    painter.show(c,d,.5,last,e);
    assert.deepEqual(calls,[
        ['update',3,next.data],['update',0,d.weather||d.image],
        ['update',3,last.data],['update',1,e.weather||e.image]
    ]);
});

test('Taille, format et effacement déclenchent de nouvelles allocations contrôlées',t=>{
    const {painter,calls}=setup(t);
    function show(frames,flow){
        calls.length=0;
        const [a,b,c]=frames;
        painter.show(a,b,.5,flow,c);
        assert.ok(painter.motionAvailable());
        return calls.filter(([op])=>op==='check').map(([,id])=>id);
    }
    show(scans(false),vectors());
    assert.deepEqual(show(scans(true),vectors()),[4,0,1,2]);
    const large=scans(true,7),flow=vectors(2);
    assert.deepEqual(show(large,flow),[0,1,3,2]);
    painter.clear();
    assert.deepEqual(show(large,flow),[4,0,1,3,2]);
    assert.deepEqual(show(scans(false,7),vectors(2)),[0,1,2]);
});

for(const fault of ['allocation','contexte perdu','données tronquées','échec de mise à jour']){
    test('Repli sur les deux images 2D en cas de problème GPU · '+fault,t=>{
        const {painter,gl,painted,nodes}=setup(t);
        const [a,b,c,d]=scans();
        painter.show(a,b,.5,vectors(),c);
        assert.ok(painter.motionAvailable());
        if(fault==='allocation')gl.getError=()=>1285;
        if(fault==='contexte perdu')gl.isContextLost=()=>true;
        if(fault==='données tronquées')d.weather=d.weather.subarray(1);
        if(fault==='échec de mise à jour')gl.texSubImage2D=()=>{throw Error('WebGL');};
        painter.show(b,c,.5,vectors(fault==='allocation'?2:1),d);
        assert.equal(painter.motionAvailable(),false);
        assert.deepEqual(painted,[b.image,c.image]);
        assert.equal(nodes[2].style.visibility,'hidden');
    });
}
