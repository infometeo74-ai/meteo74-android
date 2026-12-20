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
    {from:0,  rain:'#51a8bf',snow:'#c6a1ea',transition:'#98aaff'},
    {from:.1, rain:'#2a87bb',snow:'#b282e1',transition:'#7f90fd'},
    {from:.3, rain:'#1369ac',snow:'#a166d2',transition:'#6674ed'},
    {from:1,  rain:'#079b9d',snow:'#904dc5',transition:'#555fd9'},
    {from:2,  rain:'#2a9c58',snow:'#803aad',transition:'#464dc3'},
    {from:5,  rain:'#efba2e',snow:'#702e99',transition:'#3c40ac'},
    {from:10, rain:'#ea7926',snow:'#612281',transition:'#303494'},
    {from:20, rain:'#d54140',snow:'#521b70',transition:'#272c7e'},
    {from:50, rain:'#aa1d50',snow:'#431456',transition:'#1e2267'}
];
const thresholds=new Set(intensityBands.map(b=>b.from*100));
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
            const from=band===0?.01:intensityBands[band].from,to=intensityBands[band+1].from;
            const t=(rate-from)/(to-from);
            for(let c=0;c<3;c++)table[4*i+c]=Math.round(colors[band][c]*(1-t)+colors[band+1][c]*t);
        }
        table[4*i+3]=blend&&i<10?Math.round(75+170*Math.sqrt(i/10)):245;
    }
    return table;
}
// The same three blocks in this order are sampled in radar-flow.js.
const phases=['rain','snow','transition'];
const solid=phases.map(kind=>palette(kind)),smooth=phases.map(kind=>palette(kind,true));

// Exact CPU colours, premultiplied for GPU interpolation. 20 rows per
// phase at 256 centi-mm/h per row, saturating at the last legend band.
function motionPalette(blend){
    const table=new Uint8Array(256*20*phases.length*4);
    for(let phase=0;phase<phases.length;phase++){
        const from=(blend?smooth:solid)[phase];
        const offset=phase*256*20*4;
        for(let rate=1;rate<=5001;rate++){
            const hatch=rate===5001,src=hatch?[96,108,118,70]:from,i=hatch?0:rate*4;
            const dst=offset+rate*4,alpha=src[i+3];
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
function paint(rgba,index,rate,snow=false,blend=false) {
    const colors=(blend?smooth:solid)[snow==='transition'?2:snow?1:0];
    const p=4*limit(hundredths(rate),0,12000);
    for(let channel=0;channel<4;channel++)rgba[index+channel]=colors[p+channel];
}
function tint(rate,snow=false,blend=false){
    const rgba=new Uint8Array(4);
    paint(rgba,0,rate,snow,blend);
    return 'rgba('+rgba[0]+','+rgba[1]+','+rgba[2]+','+rgba[3]/255+')';
}
function gradient(snow){
    const anchors=intensityBands.map((b,i)=>{
        const value=i===0?1:Math.round(b.from*100);
        return tint(value,snow,true)+' '+(i+.5)*100/intensityBands.length+'%';
    });
    return 'linear-gradient(to right,'+anchors.join(',')+')';
}
root.RadarColors={intensityBands,reflectivityRate,paint,hundredths,tint,gradient,motionPalette};
if(typeof module==='object'&&module.exports)module.exports=root.RadarColors;
})(globalThis);
