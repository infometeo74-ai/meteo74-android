const test=require('node:test');
const assert=require('node:assert/strict');
const radar=require('../app/src/main/assets/web/radar-render.js');

for(const hd of [false,true])test('Le masque de neige reste sur le versant, même sec entre deux passages de pluie · '+(hd?'Alpes':'monde'),async t=>{
    const z=12,scale=256*2**z,left=2120*256+32,top=1456*256+72;
    const time=1797768000,w=33,h=12;
    const tile=new Uint8ClampedArray(256*256*4);
    for(let y=0;y<256;y++)for(let x=0;x<256;x++){
        const height=32768+(x>=48?2100:500);
        tile.set([height>>8,height&255,0,255],4*(256*y+x));
    }
    let terrainCalls=0,mapzen=0;
    const stubs={
        MeteoTerrain:hd?{
            inArea:()=>true,
            surface:async()=>{terrainCalls++;return {heights:Float32Array.from({length:w*h},(_,i)=>i%w>=16?500:2100),complete:true};},
            sample:()=>({z:2100,level:13})
        }:undefined,
        fetch:async url=>{
            if(url.includes('terrarium')){mapzen++;return new Response('tile');}
            if(url.startsWith('test:'))return new Response(new Uint8Array([+url.slice(5)]));
            const p=new URL(url).searchParams,lons=p.get('longitude').split(',');
            return Response.json(p.get('latitude').split(',').map((lat,i)=>({
                latitude:+lat,longitude:+lons[i],elevation:1400,
                hourly_units:{time:'unixtime',snowfall_height:'m'},
                hourly:{time:[time,time+3600],snowfall_height:[1400,1400]}
            })));
        },
        createImageBitmap:async()=>({}),
        OffscreenCanvas:class{
            getContext(){return {
                drawImage(){},getImageData(){return {data:tile};},
                createImageData:(x,y)=>({data:new Uint8ClampedArray(4*x*y)}),
                putImageData:im=>{this.pixels=im.data;}
            };}
            transferToImageBitmap(){return this;}
        },
        SwissRadar:{decode(bytes){
            const shift=new Uint8Array(bytes)[0];
            return {width:w,height:h,x0:0,y0:0,dx:1,dy:1,key:'fixture',
                values:Float32Array.from({length:w*h},(_,i)=>shift===255?
                    ([5,27].includes(i%w)?.03:.08):Math.abs(i%w-shift)<3?2.56:0),
                projection:{forward:([lon,lat])=>[(lon/360+.5)*scale-left,top-(.5-Math.asinh(Math.tan(lat*Math.PI/180))/(2*Math.PI))*scale]}
            };
        }},
        RadarMotion:{reduce:()=>null}
    };
    for(const [key,value] of Object.entries(stubs)){
        const old=global[key];global[key]=value;
        t.after(()=>{if(old===undefined)delete global[key];else global[key]=old;});
    }
    const frames=[],samples=[],engine=radar.engine((msg,transfer)=>{
        if(msg.type==='sample')samples.push(msg);
        if(msg.type==='frame'){
            assert.ok(transfer.includes(msg.weather.buffer));
            frames.push(msg);
        }
    });
    const view={id:1,w,h,cssW:w,cssH:h,z,left,top,provider:'swiss',snow:true,
        common:true,fusion:true,motion:true,blend:true,lastTime:time+300};
    await engine({type:'prepare',view});
    for(const [k,x] of [5,27].entries())await engine({type:'frame',id:1,frame:{time:time+k*300,url:'test:'+x}});
    assert.equal(frames.length,2);
    for(const [k,frame] of frames.entries()){
        assert.equal(frame.weather.length,w*h*3);
        for(let i=0;i<w*h;i++){
            const x=i%w,rate=frame.weather[3*i]+256*frame.weather[3*i+1];
            assert.equal(frame.weather[3*i+2],(x>=16)!==hd?255:0);
            assert.equal(rate,Math.abs(x-[5,27][k])<3?256:0);
            assert.equal(frame.image.pixels[4*i+3]>0,rate>0);
        }
    }
    // A weak RZC column with resolved neighbours on both slopes. Only the
    // snowy slope may be coloured, in the bitmap, motion texture and popup.
    const weak={time:time+300,url:'test:255'};
    await engine({type:'frame',id:1,frame:weak});
    assert.equal(frames.length,3);
    for(const x of [5,27]){
        const i=5*w+x,cold=(x>=16)!==hd;
        assert.equal(frames[2].image.pixels[i*4+3]>0,cold);
        assert.equal(frames[2].weather[i*3],cold?3:0);
        const lon=((left+x+.5)/scale-.5)*360,lat=Math.atan(Math.sinh(Math.PI*(1-2*(top+5.5)/scale)))*180/Math.PI;
        await engine({type:'sample',id:1,frame:weak,lon,lat,x:(x+.5)/w,y:5.5/h,token:x,elevation:{z:cold?2100:500}});
        const reading=samples.pop();
        assert.equal(reading.rate,cold?.03:0);
        assert.equal(reading.phase,cold?'Neige probable':null);
        assert.equal(!!reading.trace,!cold);
    }
    if(hd){
        assert.equal(terrainCalls,1);
        assert.equal(mapzen,0);
        const lon=((left+5.5)/scale-.5)*360,lat=Math.atan(Math.sinh(Math.PI*(1-2*(top+5.5)/scale)))*180/Math.PI;
        const request={type:'sample',id:1,frame:{time},lon,lat,x:5.5/w,y:5.5/h};
        await engine({...request,token:1});
        await engine({...request,token:2,elevation:{z:500,source:'IGN LiDAR HD'}});
        await engine({...request,token:3,elevation:{z:1400.25,source:'IGN RGE ALTI',level:null}});
        await engine({...request,token:4,elevation:{z:950.15,source:'swisstopo'}});
        await engine({...request,token:5,elevation:{z:910,source:'Mapterhorn · aperçu',level:9}});
        assert.deepEqual(samples.map(s=>s.rate),[2.56,2.56,2.56,2.56,2.56]);
        assert.deepEqual(samples.map(s=>s.details.alt),[2100,500,1400.25,950.15,2100]);
        assert.deepEqual(samples.map(s=>s.details.kind),['snow','rain','transition','rain','snow']);
        assert.equal(samples[2].phase,'Pluie et neige mêlées possibles');
        assert.equal(samples[2].details.mix,require('../app/src/main/assets/web/radar-phase.js').snowMix(.25));
        assert.equal(terrainCalls,1);
    }
});
