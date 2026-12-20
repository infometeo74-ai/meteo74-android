const test=require('node:test');
const assert=require('node:assert/strict');
const {engine}=require('../app/src/main/assets/web/radar-clouds.js');
const first=Date.parse('2025-01-01T10:00:00Z')/1000,last=first+3600;
const area={width:3,height:3,meters:1250,key:'local',bbox:'1,2,3,4'};
const stamp=new Date(last*1000).toISOString();
const xml=['clm','ir108'].map(name=>'<Layer><Name>'+name+'</Name><Dimension name="time" default="'+stamp+'">'+stamp+'/'+stamp+'/PT15M</Dimension></Layer>').join('');
const job={type:'load',id:1,area,first,last,motion:true,stream:true,target:first+1920};

function setup(t,respond=()=>200){
    const events=[],calls=[],links=[];
    function mock(key,value){
        const previous=Object.getOwnPropertyDescriptor(globalThis,key);
        globalThis[key]=value;
        t.after(()=>previous?Object.defineProperty(globalThis,key,previous):delete globalThis[key]);
    }
    mock('ImageData',class{});
    mock('OffscreenCanvas',class{
        getContext(){return this;}
        drawImage(image){this.image=image;}
        getImageData(){return {data:new Uint8Array(36).fill(255)};}
        putImageData(){}
        transferToImageBitmap(){return {width:3,height:3};}
    });
    mock('createImageBitmap',async()=>({width:3,height:3}));
    mock('RadarMotion',{reduce:()=>({}),estimate:()=>({data:new Uint8Array(4)})});
    mock('fetch',async(href,{signal})=>{
        const q=new URL(href).searchParams;
        if(!q.has('TIME'))return new Response(xml);
        const i=(Date.parse(q.get('TIME'))/1000-first)/900;
        const layer=q.get('LAYERS').split(':')[1];
        calls.push({i,layer});
        const status=await respond(i,layer,signal);
        return new Response('image',{status,headers:{'content-type':layer==='clm'?'image/png':'image/jpeg'}});
    });
    const handle=engine((m,transfer=[])=>{
        // Detach motion data as in a real Worker. A detached field cannot be reused.
        const data=structuredClone(m,{transfer:transfer.filter(v=>v instanceof ArrayBuffer)});
        events.push(data);
        if(data.type!=='scene')return;
        if(data.previous)links.push(data.frame.time-900);
        if(data.frame.move)links.push(data.frame.time);
    });
    return {handle,events,links,calls};
}

test('Lecture progressive au curseur, reprise de la seule image en erreur et réutilisation en cache',async t=>{
    let failures=0;
    const {handle,events,links,calls}=setup(t,(i,layer)=>i===3&&layer==='clm'&&failures++===0?503:200);
    await handle(job);
    assert.deepEqual(calls.filter(r=>r.layer==='clm').map(r=>r.i),[2,3,4,0,1,3]);
    const scenes=events.filter(m=>m.type==='scene');
    assert.equal(scenes.length,5);
    assert.equal(scenes.at(-1).frame.time,first+2700);
    assert.equal(scenes.at(-1).previous.data.length,4);
    assert.equal(scenes.at(-1).frame.move.data.length,4);
    assert.deepEqual(links.sort(),[first,first+900,first+1800,first+2700]);
    assert.deepEqual(events.at(-1),{id:1,type:'complete',latest:last,partial:false});
    const before=calls.length;
    await handle({type:'stop'});
    await handle({...job,id:2,stream:false});
    assert.equal(calls.length,before);
    const batch=events.at(-1);
    assert.equal(batch.type,'batch');
    assert.deepEqual(batch.frames.map(f=>f.time),[first,first+900,first+1800,first+2700,last]);
    assert.equal(batch.frames.filter(f=>f.move).length,4);
});

test('Le limiteur HTTP est respecté et le suivi ne traverse jamais un trou',async t=>{
    const {handle,calls,events,links}=setup(t,(i,layer)=>layer==='ir108'?503:i===2?429:200);
    await handle(job);
    assert.equal(calls.filter(r=>r.layer==='clm'&&r.i===2).length,1);
    assert.equal(events.at(-1).partial,true);
    assert.ok(events.filter(m=>m.type==='scene').every(m=>!m.frame.infrared));
    assert.deepEqual(links.sort(),[first,first+2700]);
});

test('Une indisponibilité générale arrête les téléchargements sans relance en boucle',async t=>{
    const {handle,calls,events}=setup(t,()=>503);
    await handle({...job,first:first-3600});
    // Three completed failures stop the queue. At most two other scenes
    // are already in flight, and no failed scan is requested twice.
    const masks=calls.filter(r=>r.layer==='clm').map(r=>r.i);
    assert.ok(masks.length>=3&&masks.length<=5);
    assert.equal(new Set(masks).size,masks.length);
    assert.equal(events.at(-1).type,'error');
    assert.equal(events.some(m=>m.frame),false);
});

test('La désactivation annule toutes les requêtes en cours sans republier de scène',async t=>{
    let started;
    const ready=new Promise(r=>{started=r;});
    const {handle,events,calls}=setup(t,(_,__,signal)=>new Promise(resolve=>{
        started();signal.addEventListener('abort',()=>resolve(503),{once:true});
    }));
    const pending=handle(job);
    await ready;
    await handle({type:'stop'});
    await pending;
    assert.equal(calls.length,6);
    assert.deepEqual(events,[]);
});
