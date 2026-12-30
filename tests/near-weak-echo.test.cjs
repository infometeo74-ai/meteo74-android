const test=require('node:test');
const assert=require('node:assert/strict');
const {track}=require('../app/src/main/assets/web/near-rain.js');

const width=101,center=50*width+50;
function patch(rate,x=-1,y=-1,size=3){
 const scan=new Float32Array(width*width);
 for(let row=0;row<size;row++)for(let col=0;col<size;col++){
  scan[center+x+col+(y+row)*width]=rate;
 }
 return scan;
}
const detect=(before,current)=>track(before,current,width,center);

test('Un écho faible sur un seul passage reste sans alerte, même étendu',()=>{
 const weak=patch(.18);
 assert.equal(detect(null,weak),null);
 assert.equal(detect(patch(0),weak),null);
 assert.equal(detect(patch(0),new Float32Array(width*width).fill(.13)),null);
 const gap=patch(.18);
 gap[center]=NaN;
 assert.equal(detect(gap,weak),null);
 assert.equal(detect(weak,gap),null);
});

test('Quatre échos faibles à 1 ou 2 km ne déclenchent rien sur la maille sèche',()=>{
 const east=patch(.13,1,0,2);
 assert.equal(detect(null,east),null);
 assert.equal(detect(east,east),null);
 assert.equal(detect(east,patch(.13)),null);
 assert.equal(detect(patch(.13),east),null);
});

test('Bruine sur place confirmée sur deux scans cohérents, seuil inclus en Float32',()=>{
 assert.equal(detect(patch(.12),patch(.12)),0);
 assert.equal(detect(patch(.24),patch(.15)),0);
 assert.equal(detect(patch(.11),patch(.11)),null);
 const speck=patch(.19,0,0,1);
 assert.equal(detect(speck,speck),null);
});

test('Alerte immédiate sur un groupe franc mais pas sur une pointe isolée',()=>{
 assert.equal(detect(null,patch(.3,0,0,2)),0);
 assert.equal(detect(null,patch(2,1,0,2)),0);
 const single=patch(.16);
 single[center]=4;
 assert.equal(detect(null,single),null);
});

test('Une bande en approche reste détectée même faible si elle se dirige vers le lieu',()=>{
 // Carré de 5 km, déplacement de 3 km vers l’est en cinq minutes.
 const block=(x,y,rate)=>patch(rate,x-2,y-2,5);
 const weak=detect(block(-15,0,.18),block(-12,0,.18));
 const strong=detect(block(-15,0,2),block(-12,0,2));
 assert.ok(strong>0&&weak>=strong&&weak<1800);
 assert.equal(detect(block(-15,3,.18),block(-12,3,.18)),null);
 assert.equal(detect(block(-12,0,.18),block(-15,0,.18)),null);
});
