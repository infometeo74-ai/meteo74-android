const test=require('node:test');
const assert=require('node:assert/strict');
const {engine}=require('../app/src/main/assets/web/radar-clouds.js');
const first=Date.parse('2025-01-01T10:00:00Z')/1000,last=first+3600;
const area={width:3,height:3,meters:1250,key:'local',bbox:'1,2,3,4'};
const stamp=new Date(last*1000).toISOString();
const xml=['clm','ir108'].map(name=>'<Layer><Name>'+name+'</Name><Dimension name="time" default="'+stamp+'">'+stamp+'/'+stamp+'/PT15M</Dimension></Layer>').join('');
const mtg=['rgb_geocolour','vis06_hrfi','ir105_hrfi','rgb_cloudtype','rgb_fog'].map(name=>
    '<Layer><Name>'+name+'</Name><Dimension name="time" default="'+stamp+'">'+stamp+'/'+stamp+'/PT10M</Dimension></Layer>').join('');
const job={type:'load',id:1,area,first,last,motion:true,stream:true,target:first+1920};

function setup(t,respond=()=>200,dark=false){
    const events=[],calls=[],links=[],decodes=[];
    function mock(key,value){
        const previous=Object.getOwnPropertyDescriptor(globalThis,key);
        globalThis[key]=value;
        t.after(()=>previous?Object.defineProperty(globalThis,key,previous):delete globalThis[key]);
    }
    mock('ImageData',class{});
    mock('OffscreenCanvas',class{
        getContext(){return this;}
        drawImage(image){this.image=image;}
        getImageData(){return {data:new Uint8Array(36).fill(dark?0:255)};}
        putImageData(){}
        transferToImageBitmap(){return {width:3,height:3};}
    });
    mock('createImageBitmap',async blob=>{
        decodes.push(blob);
        return {width:3,height:3,original:true};
    });
    mock('RadarMotion',{reduce:()=>({}),estimate:()=>({data:new Uint8Array(4)})});
    mock('fetch',async(href,{signal})=>{
        const q=new URL(href).searchParams;
        if(!q.has('TIME'))return new Response(href.includes('/mtg_fd/')?mtg:xml);
        const i=(Date.parse(q.get('TIME'))/1000-first)/(q.get('LAYERS').startsWith('mtg_fd:')?600:900);
        const layer=q.get('LAYERS').split(':')[1];
        calls.push({i,layer});
        const status=await respond(i,layer,signal);
        if(status instanceof Response)return status;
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
    return {handle,events,links,calls,decodes,mock};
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

test('GeoColour transfère les images directement et ne redécode pas la séquence à chaque actualisation',async t=>{
    const {handle,events,calls,links,decodes}=setup(t);
    const load={...job,product:'rgb_geocolour',last:last-600};
    await handle(load);
    const photos=events.filter(m=>m.type==='scene').map(m=>m.frame);
    assert.equal(photos.length,6);
    assert.ok(photos.every(f=>f.product===load.product&&f.image.original));
    assert.deepEqual(links,[]);
    const retained=photos.map(f=>f.time);
    await handle({...load,id:2,stream:false,force:true,retained});
    assert.equal(events.at(-1).type,'batch');
    assert.deepEqual(events.at(-1).frames,[]);
    assert.equal(events.at(-1).partial,false);
    assert.equal(decodes.length,6);
    await handle({...load,id:3,last,stream:false,force:true,retained});
    assert.deepEqual(events.at(-1).frames.map(f=>f.time),[last]);
    assert.deepEqual(calls.map(c=>c.i),[3,4,5,0,1,2,6]);
    assert.equal(decodes.length,7);
    await handle({...load,id:4,last,stream:false});
    assert.equal(calls.length,7);
    assert.equal(events.at(-1).frames.length,7);
});

test('Le canal visible noir passe à l’infrarouge du même instant, sans mélanger les deux images',async t=>{
    const {handle,events,calls}=setup(t,()=>200,true);
    await handle({...job,stream:false,first:last,product:'vis06_hrfi'});
    assert.deepEqual(calls,[{i:6,layer:'vis06_hrfi'},{i:6,layer:'ir105_hrfi'}]);
    const [frame]=events.at(-1).frames;
    assert.equal(frame.product,'ir105_hrfi');
    assert.equal(frame.time,last);
    assert.equal(frame.image.original,true);
});

test('Une image datée d’un autre passage ou un document XML ne deviennent jamais une observation',async t=>{
    const {handle,events}=setup(t,i=>{
        if(i===2)return new Response('bad time',{headers:{'content-type':'image/jpeg',warning:'99 Nearest value used: time='+stamp+'  (mtg_fd:rgb_geocolour)'}});
        if(i===4)return new Response('old scan',{headers:{'content-type':'image/jpeg','last-modified':new Date(first*1000).toUTCString()}});
        if(i===5)return new Response('<ServiceException/>',{headers:{'content-type':'text/xml'}});
        return 200;
    });
    await handle({...job,stream:false,product:'rgb_geocolour'});
    assert.equal(events.at(-1).partial,true);
    assert.deepEqual(events.at(-1).frames.map(f=>(f.time-first)/600),[0,1,3,6]);
});

test('Le calcul réutilise uniquement les vrais passages en mémoire et s’arrête à une heure',async t=>{
    const {handle,events,calls,mock}=setup(t);
    const product='rgb_geocolour',inputs=[],leads=[];
    mock('SatelliteNowcast',{
        horizon:3600,
        estimate(frames,a,step){inputs.push({frames,a,step});return {};},
        project(image,field,lead){leads.push(lead);assert.equal(image,inputs[0].frames[2]);return image;}
    });
    await handle({...job,product});
    const samples=[last-1200,last-600,last].map(time=>({time,product}));
    const task={type:'project',id:2,samples,area,end:last+5400,interval:300};
    const downloads=calls.length;
    await handle(task);
    assert.deepEqual(events.at(-1),{id:2,type:'forecastEnd'});
    assert.deepEqual(leads,Array.from({length:12},(_,i)=>(i+1)/2));
    assert.equal(inputs.length,1);
    assert.equal(inputs[0].step,600);
    assert.equal(inputs[0].frames.length,3);
    const projected=events.filter(m=>m.type==='forecast');
    assert.equal(projected.at(-1).frame.time,last+3600);
    for(const invalid of [[samples[2]],samples.map(f=>({...f,time:f.time+600})),[samples[0],{...samples[1],product:'ir105_hrfi'},samples[2]]]){
        await handle({...task,id:3,samples:invalid});
        assert.deepEqual(events.at(-1),{id:3,type:'forecastError'});
    }
    assert.equal(inputs.length,1);
    assert.equal(calls.length,downloads);
});

test('Une réouverture pendant une panne retrouve au plus trois images du même secteur et du même canal',async t=>{
    const {handle,mock}=setup(t);
    const store=new Map();
    mock('caches',{open:async()=>({
        put:async(k,v)=>store.set(k,v),match:async k=>store.get(k)?.clone()
    })});
    const load={...job,product:'rgb_geocolour'};
    await handle(load);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(store.size,1);
    const events=[];
    mock('fetch',async()=>{throw Error('catalogue indisponible');});
    async function reopen(changes){
        events.length=0;
        await engine(m=>events.push(m))({...load,...changes});
        return events.at(-1);
    }
    const result=await reopen({last:last+600});
    assert.equal(result.type,'complete');
    assert.equal(result.partial,true);
    assert.deepEqual(events.filter(m=>m.type==='scene').map(m=>m.frame.time).sort(),[last-1200,last-600,last]);
    assert.equal((await reopen({area:{...area,key:'ailleurs'}})).type,'error');
    assert.equal((await reopen({product:'ir105_hrfi'})).type,'error');
    assert.equal((await reopen({first:last+3600,last:last+7200})).type,'error');
});

test('Le refus de stockage local laisse le satellite fonctionner normalement',async t=>{
    const {handle,events,mock}=setup(t);
    mock('caches',{open:async()=>{throw Error('stockage désactivé');}});
    await handle({...job,product:'rgb_geocolour'});
    assert.deepEqual(events.at(-1),{id:1,type:'complete',latest:last,partial:false});
});

test('Le fond cartographique n’affiche que le champ interprété et partage les masques entre passages',async t=>{
    const {handle,events,calls,mock}=setup(t);
    mock('RadarCloudField',require('../app/src/main/assets/web/radar-cloud-field.js'));
    await handle({...job,product:'clouds'});
    const obs=events.filter(m=>m.type==='scene');
    assert.equal(obs.length,7);
    assert.ok(obs.every(m=>m.frame.product==='clouds'&&!m.frame.image.original));
    const requested=name=>calls.filter(c=>c.layer===name).map(c=>c.i).sort();
    assert.deepEqual(requested('clm'),[0,1,2,3,4]);
    assert.deepEqual(requested('rgb_cloudtype'),[0,1,2,3,4,5,6]);
    assert.equal(calls.length,12);
    await handle({...job,id:2,stream:false,product:'clouds'});
    assert.equal(calls.length,12);
    assert.equal(events.at(-1).frames.length,7);
});

test('Sans masque, aucune image brute ne se substitue aux nuages',async t=>{
    const {handle,events,calls,mock}=setup(t,(_,layer)=>layer==='clm'?404:200);
    mock('RadarCloudField',require('../app/src/main/assets/web/radar-cloud-field.js'));
    await handle({...job,product:'clouds'});
    assert.equal(events.at(-1).type,'error');
    assert.ok(!events.some(m=>m.frame));
    assert.ok(calls.every(c=>c.layer==='clm'||c.layer==='rgb_cloudtype'));
});

test('Le secours infrarouge passe par le masque et garde la même date après perte du visible',async t=>{
    const {handle,events,calls,mock}=setup(t,(_,layer)=>layer==='rgb_cloudtype'?404:200);
    mock('RadarCloudField',require('../app/src/main/assets/web/radar-cloud-field.js'));
    await handle({...job,first:last,product:'clouds'});
    assert.ok(calls.some(c=>c.layer==='ir105_hrfi'&&c.i===6));
    const f=events.find(m=>m.type==='scene').frame;
    assert.equal(f.time,last);
    assert.equal(f.product,'clouds');
    assert.ok(!f.image.original);
});
