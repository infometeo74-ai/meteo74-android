/* Estimate local displacements between consecutive radar observations.
   Runs in the raster worker only. No measurements are replaced or extrapolated. */
(function(root){
'use strict';
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const strength=Uint8Array.from({length:65535},(_,i)=>Math.min(254,Math.round(30*Math.log1p(i/3))));

// Average short blocks of log intensity. Preserve coverage gaps separately
// from dry pixels, and ignore all visual styling (snow, hatching, colours).
function reduce(rates,w,h){
    const step=Math.max(1,Math.ceil(Math.max(w,h)/150));
    const width=Math.ceil(w/step),height=Math.ceil(h/step);
    const data=new Uint8Array(width*height);
    for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){
        let sum=0,count=0,missing=false;
        for(let j=y;j<Math.min(y+step,h);j++)for(let i=x;i<Math.min(x+step,w);i++){
            const r=rates[j*w+i];
            if(r===65535)missing=true;
            else {sum+=strength[r];count++;}
        }
        data[y/step*width+x/step]=missing?255:Math.round(sum/count);
    }
    return {width,height,step,data};
}

// Search a neighbourhood in two directions. Reject patches with too little
// structure, poor matches, or a displacement that does not work in reverse.
function match(a,b,w,h,cx,cy,radius){
    const left=Math.max(0,cx-10),right=Math.min(w-1,cx+10);
    const top=Math.max(0,cy-10),bottom=Math.min(h-1,cy+10);
    let sum=0,square=0,n=0;
    for(let y=top;y<=bottom;y+=2)for(let x=left;x<=right;x+=2){
        const p=a[y*w+x];
        if(p===255)return null;
        sum+=p;square+=p*p;n++;
    }
    const variance=square/n-(sum/n)**2;
    if(variance<6)return null;
    function cost(dx,dy){
        if(left+dx<0||right+dx>=w||top+dy<0||bottom+dy>=h)return Infinity;
        let err=0;
        const offset=dy*w+dx;
        for(let y=top;y<=bottom;y+=2)for(let i=y*w+left,end=y*w+right;i<=end;i+=2){
            const q=b[i+offset];
            if(q===255)return Infinity;
            const d=q-a[i];
            err+=d*d;
        }
        // Prefer short offsets when two patches give nearly the same error.
        return err/n+.1*(dx*dx+dy*dy);
    }
    const still=cost(0,0);
    if(!Number.isFinite(still)||still<1)return null;
    let dx=0,dy=0,best=still;
    const stride=radius>12?4:radius>5?2:1;
    for(let s=stride;s>=1;s/=2){
        const size=s===stride?Math.floor(radius/s)*s:2*s;
        const x0=dx,y0=dy;
        for(let j=y0-size;j<=y0+size;j+=s)for(let i=x0-size;i<=x0+size;i+=s){
            if(i*i+j*j>radius*radius)continue;
            const error=cost(i,j);
            if(error<best){best=error;dx=i;dy=j;}
        }
    }
    // Parabolic refinement also catches small shifts below one analysis pixel.
    function refine(u,v){
        const lo=cost(dx-u,dy-v),hi=cost(dx+u,dy+v);
        const curvature=lo+hi-2*best;
        return Number.isFinite(curvature)&&curvature>0?clamp(.5*(lo-hi)/curvature,-.5,.5):0;
    }
    const x=dx+refine(1,0),y=dy+refine(0,1);
    const confidence=clamp((1-best/still-.08)/.42,0,1)*clamp((1.45-best/variance)/.8,0,1);
    return confidence>0?{x,y,confidence}:null;
}

function estimate(a,b,maxPixels){
    const {width:w,height:h,step}=a;
    if(w!==b.width||h!==b.height||step!==b.step||w<22||h<22||!(maxPixels>0))return null;
    const limit=Math.min(22,Math.min(w,h)*.18,maxPixels/step);
    if(limit<.5)return null;
    const radius=Math.ceil(limit),width=Math.ceil(w/9),height=Math.ceil(h/9);
    const x=new Float32Array(width*height),y=new Float32Array(width*height),weights=new Float32Array(width*height);
    let found=0;
    for(let j=0;j<height;j++)for(let i=0;i<width;i++){
        const cx=Math.floor((i+.5)*w/width),cy=Math.floor((j+.5)*h/height);
        const f=match(a.data,b.data,w,h,cx,cy,radius);
        if(!f)continue;
        const r=match(b.data,a.data,w,h,cx+Math.round(f.x),cy+Math.round(f.y),radius);
        if(!r)continue;
        const dx=(f.x-r.x)/2,dy=(f.y-r.y)/2,length=Math.hypot(dx,dy);
        const error=Math.hypot(f.x+r.x,f.y+r.y);
        if(length>limit+.25||error>1+length*.25)continue;
        const q=Math.min(f.confidence,r.confidence)/(1+error*.4);
        // Deposit at the middle of the trajectory, where the shader samples.
        const mx=(cx+.5+dx*.5)*width/w-.5,my=(cy+.5+dy*.5)*height/h-.5;
        const u=Math.floor(mx),v=Math.floor(my);
        for(let row=v;row<=v+1;row++)for(let col=u;col<=u+1;col++){
            if(col<0||row<0||col>=width||row>=height)continue;
            const k=row*width+col,t=q*(1-Math.abs(mx-col))*(1-Math.abs(my-row));
            x[k]+=dx*t;y[k]+=dy*t;weights[k]+=t;
        }
        found++;
    }
    if(!found)return null;
    // A small smooth vector grid is cheaper to transmit than intermediate images.
    // Stationary or uncovered areas adjacent to uncertain motion fade normally.
    const data=new Uint8Array(width*height*4),scale=limit*step/126;
    const gaps=a.data.includes(255)||b.data.includes(255);
    function touchesGap(i,j,distance){
        const cx=(i+.5)*w/width,cy=(j+.5)*h/height;
        // Include the full support of interpolation from this vector node.
        const margin=Math.ceil(Math.max(w/width,h/height)+distance+1);
        for(let v=Math.max(0,Math.floor(cy-margin));v<=Math.min(h-1,cy+margin);v++){
            for(let u=Math.max(0,Math.floor(cx-margin));u<=Math.min(w-1,cx+margin);u++){
                if(a.data[v*w+u]===255||b.data[v*w+u]===255)return true;
            }
        }
        return false;
    }
    let moved=false;
    for(let j=0;j<height;j++)for(let i=0;i<width;i++){
        let dx=0,dy=0,total=0;
        for(let v=Math.max(0,j-1);v<=Math.min(height-1,j+1);v++)for(let u=Math.max(0,i-1);u<=Math.min(width-1,i+1);u++){
            const k=v*width+u,t=(v===j?2:1)*(u===i?2:1);
            dx+=t*x[k];dy+=t*y[k];total+=t*weights[k];
        }
        const k=4*(j*width+i),factor=step/(scale*Math.max(total,3));
        data[k]=128+clamp(Math.round(dx*factor),-127,127);
        data[k+1]=128+clamp(Math.round(dy*factor),-127,127);
        if(gaps&&touchesGap(i,j,Math.hypot(data[k]-128,data[k+1]-128)*scale/step)){
            data[k]=data[k+1]=128;
        }
        data[k+3]=255;
        if(data[k]!==128||data[k+1]!==128)moved=true;
    }
    return moved?{width,height,data,scale}:null;
}
root.RadarMotion={reduce,estimate};
if(typeof module==='object'&&module.exports)module.exports=root.RadarMotion;
})(globalThis);
