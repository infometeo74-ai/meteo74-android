/* The shared Météo74 scale. All intensities passed to the painter are in hundredths of mm/h. */
(function(root){
'use strict';
const limit=(n,low,high)=>Math.max(low,Math.min(high,n));
// Round the interpolated observation once, for both the map and the value on tap.
function hundredths(n){
    if(!Number.isFinite(n)||n<0)return -1;
    const value=Math.min(Math.round(n),65534);
    // Keep an interpolated intensity just below a threshold in its true band.
    return n+1e-8<value&&thresholds.has(value)?value-1:value;
}
// The map and its legend use the same intensity intervals (mm/h).
const intensityBands=[
    // Match the former blue contrast on the light map without multiplying
    // the layer by relief, clouds or the colour of the underlying tile.
    {from:0,  rain:'#51a8bf',snow:'#c6a1ea'},
    {from:.1, rain:'#2a87bb',snow:'#b282e1'},
    {from:.3, rain:'#1369ac',snow:'#a166d2'},
    {from:1,  rain:'#079b9d',snow:'#904dc5'},
    {from:2,  rain:'#2a9c58',snow:'#803aad'},
    {from:5,  rain:'#efba2e',snow:'#702e99'},
    {from:10, rain:'#ea7926',snow:'#612281'},
    {from:20, rain:'#d54140',snow:'#521b70'},
    {from:50, rain:'#aa1d50',snow:'#431456'}
];
const thresholds=new Set(intensityBands.map(b=>b.from*100));
// Visual floor only, in hundredths of mm/h. Do not quantize the raw radar
// readings, CPC accumulations or ingredients of the alert algorithm here.
const firstVisible=5,firstSnow=2;
thresholds.add(firstVisible);
function opacity(i,blend,snow){
    if(snow&&i>=firstSnow&&i<30)
        return blend?Math.round(99+146*(i-firstSnow)/(30-firstSnow)):i<10?117:177;
    if(i<firstVisible)return 0;
    if(i>=30)return 245;
    if(!blend)return i<10?68:155;
    return Math.round(i<10?40+(i-firstVisible)*12:100+(i-10)*7.25);
}
function palette(kind,blend=false) {
    const table=new Uint8Array(12001*4);
    const colors=intensityBands.map(band=>[1,3,5].map(start=>parseInt(band[kind].slice(start,start+2),16)));
    table.set(colors[0]); // A genuinely dry sample has zero alpha.
    let band=0;
    for(let i=1;i<=12000;i++){
        const rate=i/100;
        while(band+1<intensityBands.length&&rate>=intensityBands[band+1].from)band++;
        if(!blend||band===colors.length-1)table.set(colors[band],4*i);
        else{
            // Interpolate in intensity space between the exact legend colours.
            // No spatial filter: a dry or missing neighbour stays transparent.
            const from=band===0?firstVisible/100:intensityBands[band].from,to=intensityBands[band+1].from;
            const t=Math.max(0,(rate-from)/(to-from));
            for(let c=0;c<3;c++)table[4*i+c]=Math.round(colors[band][c]*(1-t)+colors[band+1][c]*t);
        }
        table[4*i+3]=opacity(i,blend,kind==='snow');
    }
    return table;
}
const phases=['rain','snow'];
const solid=phases.map(kind=>palette(kind)),smooth=phases.map(kind=>palette(kind,true));

// Adjacent texels are the two end colours of ONE intensity. A single
// bilinear texture lookup can blend them without sampling any other rate.
// The GPU interpolates premultiplied colours, as does paint() below.
function motionPalette(blend){
    const table=new Uint8Array(512*20*4);
    for(let phase=0;phase<2;phase++){
        const from=(blend?smooth:solid)[phase];
        for(let rate=1;rate<=5001;rate++){
            const hatch=rate===5001,src=hatch?[96,108,118,70]:from,i=hatch?0:rate*4;
            const dst=(rate*2+phase)*4,alpha=src[i+3];
            for(let c=0;c<3;c++)table[dst+c]=Math.round(src[i+c]*alpha/255);
            table[dst+3]=alpha;
        }
    }
    return table;
}

function reflectivityRate(dbz) {
    // Marshall–Palmer Z = 200 R^1.6. Reserve 65535 for missing observations.
    return Math.min(65534,Math.round(100*Math.pow(Math.pow(10,dbz/10)/200,1/1.6)));
}
// The phase weight controls colour only. It also applies when intensity
// smoothing is disabled. A half blend supplies the legend's mixed example.
function paint(rgba,index,rate,snow=false,blend=false) {
    const pair=blend?smooth:solid,p=4*limit(hundredths(rate),0,12000);
    let weight=Number.isFinite(snow)?limit(snow,0,1):snow===true?1:snow==='transition'?0.5:0;
    if(p>=4*firstSnow&&p<4*firstVisible)weight=weight>=.85?1:0;
    if(weight===0||weight===1){
        const colors=pair[weight];
        for(let c=0;c<4;c++)rgba[index+c]=colors[p+c];
        return;
    }
    const a=pair[0],b=pair[1];
    const alpha=a[p+3]+weight*(b[p+3]-a[p+3]);
    const t=alpha?weight*b[p+3]/alpha:weight;
    for(let c=0;c<3;c++)rgba[index+c]=Math.round(a[p+c]+t*(b[p+c]-a[p+c]));
    rgba[index+3]=Math.round(alpha);
}
function tint(rate,snow=false,blend=false){
    const rgba=new Uint8Array(4);
    paint(rgba,0,rate,snow,blend);
    return 'rgba('+rgba[0]+','+rgba[1]+','+rgba[2]+','+rgba[3]/255+')';
}
function gradient(snow){
    const anchors=intensityBands.map((b,i)=>{
        const value=i===0?(snow>=.85?firstSnow:firstVisible):Math.round(b.from*100);
        return tint(value,snow,true)+' '+(i+.5)*100/intensityBands.length+'%';
    });
    return 'linear-gradient(to right,'+anchors.join(',')+')';
}
root.RadarColors={intensityBands,firstVisible,firstSnow,reflectivityRate,paint,hundredths,tint,gradient,motionPalette};
if(typeof module==='object'&&module.exports)module.exports=root.RadarColors;
})(globalThis);
