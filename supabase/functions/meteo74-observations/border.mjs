// Project onto every segment, including the lake boundary. A distance to the
// nearest vertex alone can be kilometres off on the long segments over water.
export function borderDistance(lon,lat,rings){
    const phi=lat*Math.PI/180;
    const xScale=111.413*Math.cos(phi)-.094*Math.cos(3*phi);
    const yScale=111.133-.560*Math.cos(2*phi);
    let best=Infinity;
    for(const ring of rings){
        let x=(ring.at(-1)[0]-lon)*xScale,y=(ring.at(-1)[1]-lat)*yScale;
        for(const [a,b] of ring){
            const u=(a-lon)*xScale,v=(b-lat)*yScale,dx=u-x,dy=v-y;
            const length2=dx*dx+dy*dy;
            const t=length2?Math.max(0,Math.min(1,-(x*dx+y*dy)/length2)):0;
            best=Math.min(best,(x+t*dx)**2+(y+t*dy)**2);
            x=u;y=v;
        }
    }
    return Math.sqrt(best);
}
