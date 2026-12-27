const test=require('node:test');
const assert=require('node:assert/strict');
const {cameras,photo}=require('../app/src/main/assets/web/webcam-catalog.js');
const vm=require('node:vm'),fs=require('node:fs');
const galleryScript=fs.readFileSync(require.resolve('../app/src/main/assets/web/webcams.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));

test('each camera has a public source and unique HTTPS photos or a dedicated live player',()=>{
    const seen=new Set();
    for(const camera of cameras){
        const large=photo(camera,true);
        if(!large){
            assert.ok(camera.live);
            assert.equal(photo(camera),null);
            assert.equal(new URL(camera.source).protocol,'https:');
            continue;
        }
        assert.ok(!seen.has(large),large);seen.add(large);
        assert.ok(camera.town&&camera.title&&camera.area);
        for(const url of [camera.source,photo(camera),large])assert.equal(new URL(url).protocol,'https:');
    }
    assert.ok(cameras.length>=100);
    assert.ok(new Set(cameras.map(c=>c.area)).size>=7);
});

test('mobile gallery thumbnails use the published small files and municipal views retain their camera ID',()=>{
    const annecy=cameras.find(c=>c.town==='Annecy');
    assert.match(photo(annecy),/\/small_annecy\.jpg$/);
    assert.notEqual(photo(annecy),photo(annecy,true));
    const saleve=cameras.find(c=>c.town==='Salève');
    assert.match(photo(saleve),/\/small\.jpg$/);
    assert.match(photo(saleve,true),/\/large\.jpg$/);
    for(const c of cameras.filter(c=>['Les pistes','Ardent'].includes(c.title))){
        assert.equal(new URL(photo(c)).hostname,'api.skaping.com');
    }
    const sciez=cameras.filter(c=>c.town==='Sciez');
    assert.deepEqual(sciez.map(c=>new URL(photo(c)).searchParams.get('cam')).sort(),['10','11','7']);
});

function gallery(){
    const state={now:Date.UTC(2026,11,20,10),requests:[],renders:0};
    class Clock extends Date{static now(){return state.now;}}
    const element=()=>({value:'',addEventListener(){},removeAttribute(){},async decode(){}});
    const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,element());return nodes.get(id);};
    const img=element(),time=element(),button={isConnected:true,dataset:{camera:'0'},querySelector:q=>q==='img'?img:time};
    nodes.set('cam-grid',{children:[button],querySelectorAll:()=>[],set innerHTML(value){state.renders++;}});
    const ctx={
        Date:Clock,AbortController,document:{},navigator:{onLine:true},setTimeout,clearTimeout,
        URL:{createObjectURL:blob=>blob.id,revokeObjectURL(){}},
        fetch:async(url,options)=>{
            state.requests.push({url,options});
            if(state.fail)throw Error();
            const stamp=state.stamp??state.now;
            return {ok:true,headers:{get:key=>key==='Content-Type'?'image/jpeg':new Date(stamp).toUTCString()},
                blob:async()=>({size:100,id:url+'-'+stamp})};
        }
    };
    vm.runInNewContext(galleryScript,ctx);
    state.view=ctx.MeteoWebcams.create({
        $,openDialog:id=>{$(id).open=true;},normalize:s=>s,icon:()=>'',escape:s=>s,
        catalog:{cameras:[cameras[0]],photo:(_,full)=>full?'large':'small'}
    });
    state.open=()=>$('cam-grid').onclick({target:{closest:()=>button}});
    return {view:state.view,open:state.open,context:state,$,img,time};
}

test('refresh keeps webcam filters and open detail, updating both images after five minutes',async()=>{
    const {view,context:s,open,$,img}=gallery();
    view.enter();await flush();open();await flush();
    assert.equal(s.requests.length,2);
    s.now+=240000;view.refresh();await flush();
    assert.equal(s.requests.length,2);
    view.suspend();s.now+=60000;view.refresh();await flush();
    assert.equal(s.requests.length,4);
    assert.equal(s.renders,1);
    assert.equal($('cam-dialog').open,true);
    assert.equal($('cam-large').src,'large-'+s.now);
    assert.equal(img.src,'small-'+s.now);
    assert.ok(s.requests.every(r=>r.options.cache==='no-store'));
    s.now+=1000;view.refresh(true);await flush();
    assert.equal($('cam-large').src,'large-'+s.now);
});

test('older webcam images and network failures leave the previous image explicitly marked',async()=>{
    const {view,context:s,open,$,img,time}=gallery();
    view.enter();await flush();open();await flush();
    const before=img.src,full=$('cam-large').src;
    s.stamp=s.now-3600000;s.now+=300000;view.refresh();await flush();
    assert.equal(img.src,before);
    assert.equal($('cam-large').src,full);
    assert.match(time.textContent,/enregistrée/);
    assert.match($('cam-time').textContent,/actualisation impossible/);
    s.fail=true;view.refresh(true);await flush();
    assert.equal(img.src,before);
    s.fail=false;s.stamp=s.now;view.refresh();await flush();
    assert.equal(img.src,'small-'+s.now);
    assert.doesNotMatch($('cam-time').textContent,/impossible/);
});

test('Le panorama se déplace, garde son zoom au rechargement et se recentre à la réouverture',()=>{
    const nodes={},$=id=>nodes[id]??={style:{},addEventListener(type,fn){this[type]=fn;}};
    const img=$('cam-large'),stage=$('cam-stage'),dialog={open:true,classList:{remove(){}}};
    Object.assign(stage,{clientWidth:390,clientHeight:820,setPointerCapture(){},
        getBoundingClientRect(){return {width:this.clientWidth,height:this.clientHeight,left:0,top:0};}});
    Object.assign(img,{naturalWidth:3480,naturalHeight:600});
    const ctx={ResizeObserver:class{observe(){}},clearTimeout};
    vm.runInNewContext(galleryScript.replace('root.MeteoWebcams={create,clusters}', 'root.viewer=viewer'),ctx);
    const reset=ctx.viewer($,dialog);
    img.load();
    const start=img.style.transform;
    $('cam-fit').onclick();assert.match(img.style.transform,/scale\(1\)$/);
    $('cam-fit').onclick();assert.equal(img.style.transform,start);
    const event=(pointerId,clientX)=>({button:0,pointerId,clientX,clientY:410});
    stage.onpointerdown(event(1,100));stage.onpointerdown(event(2,290));
    stage.onpointermove(event(2,340));
    const zoom=img.style.transform;assert.notEqual(zoom,start);
    stage.onpointerup(event(2,340));stage.onpointermove(event(1,140));
    const pan=img.style.transform;assert.notEqual(pan,zoom);
    img.load();assert.equal(img.style.transform,pan);
    reset();img.load();assert.equal(img.style.transform,start);
});

test('La carte garde chaque webcam une seule fois quel que soit le zoom',()=>{
    const ctx={};vm.runInNewContext(galleryScript,ctx);
    const entries=cameras.map((camera,id)=>({camera,id}));
    assert.equal(entries.length,685);
    for(const {lat,lon,town} of cameras){
        assert.ok(lat>45.2&&lat<47.1&&lon>5.5&&lon<7.4,town);
    }
    const ids=entries.map(e=>e.id);
    for(const scale of [150,1200,100000]){
        const groups=ctx.MeteoWebcams.clusters(entries,c=>({x:c.lon*scale,y:c.lat*scale*1.44}));
        assert.deepEqual(Array.from(groups.flatMap(g=>g.items.map(e=>e.id))).sort((a,b)=>a-b),ids);
        for(let i=0;i<groups.length;i++){
            const g=groups[i];
            assert.ok(groups.slice(0,i).every(h=>Math.hypot(g.x-h.x,g.y-h.y)>=42));
        }
    }
    const colocated=ctx.MeteoWebcams.clusters(entries.slice(0,2),()=>({x:1,y:1}));
    assert.equal(colocated.length,1);assert.equal(colocated[0].items.length,2);
});

test('Une miniature illisible laisse la place à la vraie photo du même appareil',async()=>{
    const {view,context,img,time}=gallery();
    img.decode=async function(){if(this.src.startsWith('small-'))throw Error('JPEG illisible');};
    view.enter();
    await flush();
    assert.deepEqual(context.requests.map(r=>r.url),['small','large']);
    assert.equal(img.hidden,false);
    assert.ok(img.src.startsWith('large-'));
    assert.match(time.textContent,/Image du/);
});
