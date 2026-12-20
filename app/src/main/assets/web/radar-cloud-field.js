/* Only a scalar cloud field crosses the rendering boundary. The satellite
   colour channels are indicators, not a photograph or a physical depth. */
(function(root){
'use strict';
const clamp=x=>Math.max(0,Math.min(x,1));
function smooth(a,b,x){
    const t=clamp((x-a)/(b-a));
    return t*t*(3-2*t);
}
const radians=Math.PI/180;
// Approximate solar elevation across the actual Mercator footprint. Use
// both bands in twilight so that Europe does not switch all at once.
function daylight(area,time){
    const {width:w,height:h}=area;
    const [west,south,east,north]=area.bbox.split(',').map(Number);
    const date=new Date(time*1000),days=(time-Date.UTC(date.getUTCFullYear(),0,1)/1000)/86400;
    const b=2*Math.PI*(days-80)/365.25;
    const correction=(9.87*Math.sin(2*b)-7.53*Math.cos(b)-1.5*Math.sin(b))/4;
    const decl=23.44*radians*Math.sin(b);
    const hour=(time%86400/240-180+correction)*radians;
    const lon=new Float32Array(w),weight=new Uint8Array(w*h);
    for(let i=0;i<w;i++)lon[i]=Math.cos(hour+(west+(east-west)*(i+.5)/w)/6378137);
    let min=255,max=0;
    for(let j=0;j<h;j++){
        const lat=Math.atan(Math.sinh((north+(south-north)*(j+.5)/h)/6378137));
        const l=Math.sin(lat)*Math.sin(decl),m=Math.cos(lat)*Math.cos(decl);
        for(let i=0;i<w;i++){
            const t=Math.round(255*smooth(.035,.156,l+m*lon[i]));
            weight[j*w+i]=t;
            if(t<min)min=t;
            if(t>max)max=t;
        }
    }
    return {weight,day:max>0,night:min<255};
}

// FCI Cloud Type: green is VIS 0.64 reflectance. High green alone may
// indicate alpine snow. Ice clouds and water clouds contribute to the
// red and blue channels respectively. A clear MSG mask always wins.
function visible(r,g,b){
    const depth=clamp((g-35)/205);
    const snow=smooth(85,150,g)*(1-smooth(.34,.59,Math.max(r,b)/Math.max(g,1)));
    return (.035+.965*depth)*(1-.94*snow);
}
// Night Microphysics red is the 12.3–10.5 µm difference. Use only a
// small contribution from cloud-top temperature. Single-channel IR is
// a more conservative fallback, not an optical depth measurement.
function thermal(r,b,mono){
    if(mono)return .15+.64*clamp((r-73)/105);
    return .045+.80*clamp((r-50)/130)+.155*clamp((160-b)/160);
}
function density(mask,day,night,mono,light,area,blur){
    const {width:w,height:h}=area,n=w*h;
    if(!mask||mask.length!==n*4||(!day&&!night)||day&&day.length!==n*4||night&&night.length!==n*4)
        throw Error('Données nuageuses incomplètes');
    const cover=new Uint8Array(n),field=new Uint8Array(n);
    let valid=0;
    for(let i=0;i<n;i++){
        const k=i*4;
        if(!mask[k+3])continue;
        valid++;
        cover[i]=Math.round(mask[k]*mask[k+3]/255);
    }
    if(!valid)throw Error('Masque nuageux vide');
    // Round off the block edges of the lower-resolution MSG mask. Keep
    // the exterior strictly clear and let FCI provide the detail inside.
    const radius=Math.min(9,Math.max(1,Math.round(1600/area.meters)));
    blur(cover,w,h,radius);blur(cover,w,h,radius);
    for(let i=0;i<n;i++){
        const k=i*4;
        if(!mask[k]||!mask[k+3])continue;
        const sun=day?(night?light.weight[i]/255:1):0;
        const v=day?visible(day[k],day[k+1],day[k+2]):0;
        const t=night?thermal(night[k],night[k+2],mono):0;
        const edge=smooth(.3,.96,cover[i]/255);
        field[i]=Math.round(255*edge*(sun*v+(1-sun)*t));
    }
    // Suppress JPEG ringing without smoothing away small clearings.
    blur(field,w,h,1);
    for(let i=0;i<n;i++)if(!mask[4*i]||!mask[4*i+3])field[i]=0;
    return field;
}
// The control scales all opacities. Even at full strength the darkest
// core preserves at least a quarter of the map below it.
const ramp=new Uint8ClampedArray(256*4);
for(let i=1;i<=255;i++){
    const d=i/255,k=4*i,shade=smooth(.54,1,d);
    ramp[k]=255-165*shade;
    ramp[k+1]=255-153*shade;
    ramp[k+2]=255-139*shade;
    ramp[k+3]=Math.min(191,Math.round(3+163*smooth(.025,.69,d)+25*shade));
}
function paint(field){
    const rgba=new Uint8ClampedArray(4*field.length);
    for(let i=0;i<field.length;i++){
        const k=i*4,p=4*field[i];
        rgba[k]=ramp[p];rgba[k+1]=ramp[p+1];rgba[k+2]=ramp[p+2];rgba[k+3]=ramp[p+3];
    }
    return rgba;
}
// Estimate and advect the original scalar field. A grey core must never
// look like a thin cloud to the motion tracker because it is darker.
function encode(field){
    const rgba=new Uint8ClampedArray(4*field.length).fill(255);
    for(let i=0;i<field.length;i++)rgba[i*4+3]=field[i];
    return rgba;
}
function decode(rgba){
    const field=new Uint8Array(rgba.length/4);
    for(let i=0;i<field.length;i++)field[i]=rgba[4*i+3];
    return field;
}
root.RadarCloudField={daylight,density,paint,encode,decode};
if(typeof module==='object'&&module.exports)module.exports=root.RadarCloudField;
})(globalThis);
