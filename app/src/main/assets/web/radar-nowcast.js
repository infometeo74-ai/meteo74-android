/* Short satellite extrapolation. Velocities are measured in image pixels
   per scan. Never feed an extrapolated scene back into the estimator. */
(function(root){
'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
const horizon=3600;
function reduce(rgba,w,h){
    const step=Math.max(1,Math.ceil(Math.max(w,h)/240));
    const width=Math.floor(w/step),height=Math.floor(h/step),data=new Uint8Array(width*height);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        let s=0;
        for(let j=0;j<step;j++)for(let i=0;i<step;i++){
            const k=((y*step+j)*w+x*step+i)*4;
            s+=(rgba[k]+rgba[k+1]+rgba[k+2])*rgba[k+3];
        }
        data[y*width+x]=Math.min(254,Math.round(s/(765*step*step)));
    }
    return {width,height,step,data};
}
// Match successive brightness changes, rather than moving the terrain or
// night lights with the clouds. A local field can override this broad trend.
function dominant(a,b,c,limit){
    const {width:w,height:h,step}=c,n=w*h;
    const r=Math.min(Math.floor(limit/step),Math.floor(Math.min(w,h)/6),22);
    if(!a||r<2)return null;
    const u=new Float32Array(n),v=new Float32Array(n);
    let s=0,t=0,p=0,q=0;
    for(let i=0;i<n;i++){s+=(u[i]=b.data[i]-a.data[i]);t+=(v[i]=c.data[i]-b.data[i]);}
    for(let i=0;i<n;i++){
        u[i]=clamp(u[i]-s/n,-45,45);v[i]=clamp(v[i]-t/n,-45,45);
        p+=u[i]*u[i];q+=v[i]*v[i];
    }
    if(Math.min(p,q)<4*n)return null;
    const norm=Math.sqrt(p*q);
    function score(x,y){
        let sum=0;
        const offset=y*w+x,left=Math.max(0,-x),right=Math.min(w,w-x);
        for(let j=Math.max(0,-y);j<Math.min(h,h-y);j++){
            for(let i=j*w+left;i<j*w+right;i+=2)sum+=u[i]*v[i+offset];
        }
        return sum*2/norm;
    }
    let X=0,Y=0,best=0;
    for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){
        if(i*i+j*j>r*r)continue;
        const f=score(i,j);
        if(f>best){best=f;X=i;Y=j;}
    }
    if(best<.15||!X&&!Y||Math.abs(X)===r||Math.abs(Y)===r)return null;
    function peak(x,y){
        const l=score(X-x,Y-y),r=score(X+x,Y+y);
        return clamp((r-l)/(2*Math.max(1e-8,2*best-l-r)),-.5,.5);
    }
    const dx=step*(X+peak(1,0)),dy=step*(Y+peak(0,1));
    return Math.hypot(dx,dy)<=limit?{dx,dy}:null;
}
function estimate(images,area,seconds){
    const {width:w,height:h,meters}=area;
    if(images.length<2||!(meters>0)||!(seconds>0))return null;
    const [c,b,a]=images.slice(-3).reverse().map(img=>reduce(img,w,h));
    const {width:W,height:H,step}=c;
    if(W<16||H<16)return null;
    const limit=180000*seconds/3600/meters;
    const global=dominant(a,b,c,limit);
    const local=root.RadarMotion.estimate(b,c,limit);
    if(!global&&!local)return null;
    const spacing=4,cols=Math.ceil(W/spacing),rows=Math.ceil(H/spacing);
    const vectors=new Float32Array(cols*rows*3);
    let moving=0;
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
        const cx=i*spacing+2,cy=j*spacing+2;
        // Score the displacement against the two latest observed changes.
        function error(x,y){
            const dx=Math.round(x/step),dy=Math.round(y/step);
            let sum=0,n=0;
            for(let py=Math.max(0,cy-4);py<=Math.min(H-1,cy+4);py++){
                const v=clamp(py-dy,0,H-1)*W;
                for(let px=Math.max(0,cx-4);px<=Math.min(W-1,cx+4);px++){
                    const k=py*W+px,k0=v+clamp(px-dx,0,W-1);
                    sum+=Math.abs(c.data[k]-b.data[k0]);
                    if(a)sum+=Math.abs(b.data[k]-a.data[k0]);
                    n++;
                }
            }
            return sum/n;
        }
        const still=error(0,0);
        let x=global?.dx||0,y=global?.dy||0;
        let residual=global?error(x,y):Infinity;
        if(local){
            const col=Math.min(local.width-1,Math.floor(cx*local.width/W));
            const row=Math.min(local.height-1,Math.floor(cy*local.height/H));
            const k=(row*local.width+col)*4;
            const dx=(local.data[k]-128)*local.scale,dy=(local.data[k+1]-128)*local.scale;
            if(Math.hypot(dx,dy)>.25){
                const e=error(dx,dy);
                if(e<residual*.9){x=dx;y=dy;residual=e;}
            }
        }
        if(!Number.isFinite(residual))continue;
        const k=(j*cols+i)*3;
        vectors[k]=x;vectors[k+1]=y;
        vectors[k+2]=clamp(.5+1.8*(still-residual)/(still+residual+6),0,1)*clamp(still/6,0,1);
        if(vectors[k+2]>.5)moving++;
    }
    if(!moving)return null;
    // Interpolate the coarse field once. Reuse it for all projected times.
    const vx=new Float32Array(w*h),vy=new Float32Array(w*h),weight=new Float32Array(w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const u=clamp((x+.5)/(spacing*step)-.5,0,cols-1),v=clamp((y+.5)/(spacing*step)-.5,0,rows-1);
        const col=Math.floor(u),row=Math.floor(v),k=y*w+x;
        for(let j=row;j<=Math.min(row+1,rows-1);j++)for(let i=col;i<=Math.min(col+1,cols-1);i++){
            const p=(j*cols+i)*3,t=(1-Math.abs(i-u))*(1-Math.abs(j-v));
            vx[k]+=t*vectors[p];vy[k]+=t*vectors[p+1];weight[k]+=t*vectors[p+2];
        }
    }
    return {vx,vy,weight,w,h};
}
function project(image,field,steps){
    const {w,h,vx,vy,weight}=field;
    const out=new Uint8ClampedArray(image);
    // Always sample the most recent real scan, including for long leads.
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const k=y*w+x,u=x-steps*vx[k],v=y-steps*vy[k];
        if(u<0||v<0||u>=w-1||v>=h-1)continue;
        const a=Math.floor(u),b=Math.floor(v),s=b*w+a;
        const mix=.8*Math.max(weight[k],weight[s]);
        if(mix<.01)continue;
        const tx=u-a,ty=v-b;
        for(let c=0;c<4;c++){
            const p=s*4+c,d=k*4+c;
            const top=image[p]+tx*(image[p+4]-image[p]);
            const bottom=image[p+4*w]+tx*(image[p+4*w+4]-image[p+4*w]);
            out[d]=image[d]+mix*(top+ty*(bottom-top)-image[d]);
        }
    }
    return out;
}
root.SatelliteNowcast={estimate,project,horizon};
if(typeof module==='object'&&module.exports)module.exports=root.SatelliteNowcast;
})(globalThis);
