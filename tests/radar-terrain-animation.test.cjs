const test=require('node:test');
const assert=require('node:assert/strict');
const radar=require('../app/src/main/assets/web/radar-render.js');

test('Le masque de neige reste sur le versant, même sec entre deux passages de pluie',async t=>{
    const z=12,scale=256*2**z,left=2120*256+32,top=1456*256+72;
    const time=1797768000,w=33,h=12;
    const tile=new Uint8ClampedArray(256*256*4);
    for(let y=0;y<256;y++)for(let x=0;x<256;x++){
        const height=32768+(x>=48?2100:500);
        tile.set([height>>8,height&255,0,255],4*(256*y+x));
    }
    const stubs={
        fetch:async url=>{
            if(url.includes('terrarium'))return new Response('tile');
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
                values:Float32Array.from({length:w*h},(_,i)=>Math.abs(i%w-shift)<3?2.56:0),
                projection:{forward:([lon,lat])=>[(lon/360+.5)*scale-left,top-(.5-Math.asinh(Math.tan(lat*Math.PI/180))/(2*Math.PI))*scale]}
            };
        }},
        RadarMotion:{reduce:()=>null}
    };
    for(const [key,value] of Object.entries(stubs)){
        const old=global[key];global[key]=value;
        t.after(()=>{if(old===undefined)delete global[key];else global[key]=old;});
    }
    const frames=[],engine=radar.engine((msg,transfer)=>{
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
        assert.equal(frame.weather.length,w*h*2);
        for(let i=0;i<w*h;i++){
            const x=i%w,word=frame.weather[2*i]+256*frame.weather[2*i+1];
            assert.equal(word>>15,x>=16?1:0);
            assert.equal(word&32767,Math.abs(x-[5,27][k])<3?256:0);
            assert.equal(frame.image.pixels[4*i+3]>0,(word&32767)>0);
        }
    }
});
