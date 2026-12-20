/* Estimate local displacements between consecutive radar observations.
   Runs in the raster worker only. No measurements are replaced or extrapolated. */
(function(root){
'use strict';
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const strength=Uint8Array.from({length:65535},(_,i)=>Math.min(254,Math.round(30*Math.log1p(i/3))));

// Average short blocks of log intensity. Preserve coverage gaps separately
// from dry pixels, and ignore all visual styling (snow, hatching, colours).
function reduce(rates,w,h,meters=Infinity){
    const step=Math.max(1,Math.ceil(Math.max(w,h)/150),Math.ceil(600/meters));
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
function match(a,b,w,h,cx,cy,radius,checkShape){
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
    // A brighter or weaker echo on a slope can fit a translated copy of
    // itself. Require the displacement to explain the shape as well as the
    // intensity. Only check the winner and the stationary alternative.
    if(checkShape){
        if(!dx&&!dy)return null;
        function correlation(offset){
            let s=0,sq=0,product=0;
            for(let y=top;y<=bottom;y+=2)for(let i=y*w+left,end=y*w+right;i<=end;i+=2){
                const q=b[i+offset];
                s+=q;sq+=q*q;product+=q*a[i];
            }
            const v=sq/n-(s/n)**2;
            return v<1?0:(product/n-s*sum/(n*n))/Math.sqrt(variance*v);
        }
        const aligned=correlation(dy*w+dx);
        if(aligned<.55||aligned-correlation(0)<.025)return null;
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

function estimate(a,b,maxPixels,checkShape=false){
    const {width:w,height:h,step}=a;
    if(w!==b.width||h!==b.height||step!==b.step||w<22||h<22||!(maxPixels>0))return null;
    const limit=Math.min(22,Math.min(w,h)*.18,maxPixels/step);
    if(limit<.5)return null;
    const radius=Math.ceil(limit),width=Math.ceil(w/9),height=Math.ceil(h/9);
    const x=new Float32Array(width*height),y=new Float32Array(width*height),weights=new Float32Array(width*height);
    let found=0;
    for(let j=0;j<height;j++)for(let i=0;i<width;i++){
        const cx=Math.floor((i+.5)*w/width),cy=Math.floor((j+.5)*h/height);
        const f=match(a.data,b.data,w,h,cx,cy,radius,checkShape);
        if(!f)continue;
        const r=match(b.data,a.data,w,h,cx+Math.round(f.x),cy+Math.round(f.y),radius,checkShape);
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
// At regional zooms the analysis lattice stays fixed on Web Mercator.
// Align both the projection and the matcher to 9-sample intervals.
// Include context outside the screen, using the same
// downloaded scan. Broader overviews use the block averages above.
function layout(view){
    const z=6,ratio=2**(z-view.z);
    const x=view.left*ratio,y=view.top*ratio,dx=view.cssW*ratio,dy=view.cssH*ratio;
    if(Math.max(dx,dy)>180)return null;
    const left=Math.floor(x/9)*9-54,top=Math.floor(y/9)*9-54;
    const w=54+9*Math.ceil((x+dx-left)/9),h=54+9*Math.ceil((y+dy-top)/9);
    return {z,left,top,w,h,cssW:w,cssH:h,stride:9,x:x-left,y:y-top,dx,dy};
}
function regional(plan,rateAt){
    const {w:width,h:height}=plan;
    const data=new Uint8Array(width*height);
    for(let i=0;i<data.length;i++){
        const rate=rateAt(i);
        data[i]=rate<0||rate===65535?255:strength[rate];
    }
    return {width,height,step:1,data};
}

function sample(field,u,v,channel){
    const {width:w,height:h,data}=field;
    const x=clamp(u*w-.5,0,w-1),y=clamp(v*h-.5,0,h-1);
    const i=Math.min(w-2,Math.floor(x)),j=Math.min(h-2,Math.floor(y));
    const k=4*(j*w+i)+channel,fx=x-i,fy=y-j;
    const a=data[k]*(1-fx)+data[k+4]*fx,b=data[k+4*w]*(1-fx)+data[k+4*w+4]*fx;
    return ((1-fy)*a+fy*b-128)*field.scale;
}

// Keep the warp invertible in both directions. Limit changes in each
// displacement vector between adjacent nodes. Zero nodes (including gaps)
// are pinned, so smoothing cannot introduce motion into a missing scan.
function constrain(x,y,width,sx,sy){
    function bound(a,b,pitch){
        const dx=x[b]-x[a],dy=y[b]-y[a],d=Math.hypot(dx,dy);
        if(d<=pitch*.38)return false;
        const t=1-.38*pitch/d;
        const split=!x[a]&&!y[a]?0:!x[b]&&!y[b]?1:.5;
        x[a]+=split*t*dx;y[a]+=split*t*dy;
        x[b]-=(1-split)*t*dx;y[b]-=(1-split)*t*dy;
        return true;
    }
    for(let pass=0;pass<12;pass++){
        let changed=false;
        for(let i=0;i<x.length;i++){
            if(i%width&&bound(i-1,i,sx))changed=true;
            if(i>=width&&bound(i-width,i,sy))changed=true;
        }
        if(!changed)break;
    }
}

function track(a,b,plan,w,h,meters,cadence){
    // A few enlarged radar cells cannot support a local trajectory.
    // Ease into a fixed-coordinate dissolve for very narrow views.
    const extent=meters*Math.min(w,h);
    if(!(extent>14000))return null;
    const gain=clamp((extent-14000)/18000,0,1);
    const p=a.regional&&b.regional?plan:null;
    const pixelsPerUnit=p?w/p.dx:1;
    const maxPixels=140000*cadence/3600/meters;
    const field=estimate(p?a.regional:a.screen,p?b.regional:b.screen,maxPixels/pixelsPerUnit,true);
    if(!field)return null;
    const width=Math.ceil(w/24),height=Math.ceil(h/24),sx=w/width,sy=h/height;
    const x=new Float32Array(width*height),y=new Float32Array(x.length);
    const limit=Math.min(maxPixels,.095*Math.min(w,h));
    const gaps=a.screen.data.includes(255)||b.screen.data.includes(255);
    function missing(i,j){
        const {step,width:cols,height:rows}=a.screen;
        const left=Math.max(0,Math.floor(((i-.5)*sx-limit)/step)),right=Math.min(cols-1,((i+1.5)*sx+limit)/step);
        const top=Math.max(0,Math.floor(((j-.5)*sy-limit)/step)),bottom=Math.min(rows-1,((j+1.5)*sy+limit)/step);
        for(let v=top;v<=bottom;v++)for(let u=left;u<=right;u++){
            if(a.screen.data[v*cols+u]===255||b.screen.data[v*cols+u]===255)return true;
        }
        return false;
    }
    for(let j=0;j<height;j++)for(let i=0;i<width;i++){
        if(gaps&&missing(i,j))continue;
        const k=j*width+i,u=(i+.5)/width,v=(j+.5)/height;
        const fx=p?(p.x+u*p.dx)/p.w:u,fy=p?(p.y+v*p.dy)/p.h:v;
        const dx=sample(field,fx,fy,0)*pixelsPerUnit,dy=sample(field,fx,fy,1)*(p?h/p.dy:1);
        const factor=gain*limit/Math.max(limit,Math.hypot(dx,dy));
        x[k]=dx*factor;y[k]=dy*factor;
    }
    constrain(x,y,width,sx,sy);
    const data=new Uint8Array(x.length*4),scale=limit/126;
    let moving=false;
    for(let i=0;i<x.length;i++){
        const dx=Math.round(x[i]/scale),dy=Math.round(y[i]/scale);
        data[i*4]=128+dx;data[i*4+1]=128+dy;data[i*4+3]=255;
        if(dx||dy)moving=true;
    }
    return moving?{width,height,data,scale}:null;
}
root.RadarMotion={reduce,estimate,layout,regional,track};
if(typeof module==='object'&&module.exports)module.exports=root.RadarMotion;
})(globalThis);
