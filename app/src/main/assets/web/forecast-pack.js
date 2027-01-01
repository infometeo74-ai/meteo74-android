// Hourly two-layer approximation for new snow only. Mass and stored liquid
// are mm of water (= kg/m²), thickness is cm. Cold content is measured in
// mm of melt energy, so heating and refreezing can share one energy budget.
// Inspired by Vionnet et al. (2012), sections 3.4, 3.9, 3.10.
// https://doi.org/10.5194/gmd-5-773-2012
(function(root){
'use strict';
const heat=2100/334000; // specific heat of ice / latent heat of fusion
const layer=()=>({ice:0,liquid:0,cm:0,cold:0});
function bury(a,b,f){
    const solid=a.ice*f,liquid=a.liquid*f,cm=a.cm*f,cold=a.cold*f;
    a.ice-=solid;b.ice+=solid;
    a.liquid-=liquid;b.liquid+=liquid;
    a.cm-=cm;b.cm+=cm;
    a.cold-=cold;b.cold+=cold;
}
// The stress at mid-layer includes half the layer's own weight. Use the
// locally resolved slope for the normal load. Grain shape is unavailable.
// Integrating the relative strain exponentially keeps the thickness positive.
function compact(a,load,normal){
    const mass=a.ice+a.liquid;
    const density=100*mass/a.cm;
    if(density>=550)return;
    const cold=a.cold/(heat*a.ice);
    const wet=1+60*a.liquid/(10*a.cm);
    const viscosity=7622370*(density/250)*Math.exp(.1*cold+.023*density)/wet;
    const stress=9.80665*normal*(load+.5*mass);
    a.cm=Math.max(100*mass/550,a.cm*Math.exp(-3600*stress/viscosity));
}
// Apply positive heat only once, from the surface down. Warm first,
// melt second. Refreeze available liquid inside the existing pore space.
// A refrozen crust can have more mass but never gains fresh snow depth.
function exchange(a,pack,temperature,tau){
    if(!(a.ice>0))return;
    if(temperature<0){
        const target=-temperature*heat*a.ice;
        a.cold+=(target-a.cold)/tau;
    }
    const warm=Math.min(pack.remaining,a.cold);
    a.cold-=warm;pack.remaining-=warm;
    const melt=Math.min(pack.remaining,a.ice);
    if(melt>0){
        const dh=a.cm*(melt/a.ice);
        a.cm-=dh;a.ice-=melt;
        pack.remaining-=melt;pack.melt+=melt;pack.meltCm+=dh;
        a.liquid+=melt;
    }
    const available=a.liquid+pack.drain;
    const freeze=Math.min(available,a.cold,Math.max(0,9.17*a.cm-a.ice));
    a.ice+=freeze;a.cold-=freeze;pack.freeze+=freeze;
    // Up to 5% of the pores. The rest drains to the next layer or soil.
    const limit=.05*Math.max(0,10*a.cm-a.ice/.917);
    a.liquid=Math.min(available-freeze,limit);
    pack.drain=available-freeze-a.liquid;
}
function smooth(t){return t<=0?0:t>=1?1:t*t*(3-2*t);}
class Pack {
    static melt(temp,rain,ground,cover,cooling=0,airShield=0){
        // Near freezing, the wet-bulb depression can offset a small part of
        // the available heat. Limit that effect in sun or rain. It cannot
        // cancel heat from the ground or the liquid precipitation itself.
        const positive=Math.max(0,temp);
        const index=positive-Math.min(positive,cooling)*.75*smooth((2-temp)/2)*(1-smooth(rain));
        const air=index*(3*(1-airShield)+1.5*Math.min(1,rain))/24+positive*.007*rain;
        // Shallow, discontinuous snow is exposed to the surrounding warm
        // ground. Reduce conductive heat under an insulating layer instead
        // of discarding all sub-centimetre values after an arbitrary delay.
        const exposure=1/(1+cover*cover*cover);
        return air*(1+exposure*(.55+.45*smooth(rain)))+
            exposure*.075*Math.max(0,Math.min(ground,8))*smooth((temp+5)/4);
    }
    constructor(){
        this.top=layer();this.base=layer();
        this.ice=this.liquid=this.cm=this.dryHours=0;
        this.remaining=this.melt=this.meltCm=this.settled=this.freeze=this.drain=0;
    }
    step(solid,fresh,rain,air,energy,normal=1){
        const a=this.top,b=this.base;
        this.remaining=energy;this.drain=rain;
        this.melt=this.meltCm=this.freeze=this.settled=0;
        // Transfer rather than copy previous snow. Consecutive light falls
        // feed a shallow surface layer. A new event buries the older one.
        if(a.ice)bury(a,b,(solid&&this.dryHours>=3)||this.dryHours>=24?1:1/12);
        this.dryHours=solid?0:this.dryHours+1;
        if(b.ice)compact(b,a.ice+a.liquid+.5*solid,normal);
        if(a.ice)compact(a,.5*solid,normal);
        this.settled=Math.max(0,this.cm-a.cm-b.cm);
        a.cm+=fresh;a.ice+=solid;
        a.cold+=Math.max(0,-air)*heat*solid;
        // A thin surface follows the air faster than a buried layer. The
        // time constants are empirical, not a heat diffusion solver.
        exchange(a,this,air,3+Math.min(9,a.cm*.3));
        exchange(b,this,air,6+Math.min(30,(a.cm+b.cm)*.7));
        this.cm=a.cm+b.cm;this.ice=a.ice+b.ice;
        this.liquid=a.liquid+b.liquid;
        return this;
    }
}
if(typeof module==='object'&&module.exports)module.exports=Pack;
else root.ForecastPack=Pack;
})(globalThis);
