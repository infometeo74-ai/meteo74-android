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
    {from:0,  rain:'#60c5e0',snow:'#c6a1ea'},
    {from:.1, rain:'#329fdb',snow:'#b282e1'},
    {from:.3, rain:'#177cc8',snow:'#a166d2'},
    {from:1,  rain:'#079b9d',snow:'#904dc5'},
    {from:2,  rain:'#2a9c58',snow:'#803aad'},
    {from:5,  rain:'#efba2e',snow:'#702e99'},
    {from:10, rain:'#ea7926',snow:'#612281'},
    {from:20, rain:'#d54140',snow:'#521b70'},
    {from:50, rain:'#aa1d50',snow:'#431456'}
];
const thresholds=new Set(intensityBands.map(b=>b.from*100));
function palette(kind) {
    const table=new Uint8Array(12001*4);
    const colors=intensityBands.map(band=>[1,3,5].map(start=>parseInt(band[kind].slice(start,start+2),16)));
    table.set(colors[0]); // A genuinely dry sample has zero alpha.
    let band=0;
    for(let i=1;i<=12000;i++){
        const rate=i/100;
        while(band+1<intensityBands.length&&rate>=intensityBands[band+1].from)band++;
        table.set(colors[band],4*i);
        table[4*i+3]=245;
    }
    return table;
}
const rainColors=palette('rain'),snowColors=palette('snow');

function reflectivityRate(dbz) {
    // Marshall–Palmer Z = 200 R^1.6. Reserve 65535 for missing observations.
    return Math.min(65534,Math.round(100*Math.pow(Math.pow(10,dbz/10)/200,1/1.6)));
}
function paint(rgba,index,rate,snow=false) {
    const colors=snow?snowColors:rainColors;
    const p=4*limit(hundredths(rate),0,12000);
    for(let channel=0;channel<4;channel++)rgba[index+channel]=colors[p+channel];
}
root.RadarColors={intensityBands,reflectivityRate,paint,hundredths};
if(typeof module==='object'&&module.exports)module.exports=root.RadarColors;
})(globalThis);
