/* Terrain and radar frames are prepared once per map view, away from playback. */
(function (root) {
'use strict';
const colors=root.RadarColors||require('./radar-colors.js');
const phaseModel=root.RadarPhase||require('./radar-phase.js');
const world = 256;
const missing = 65535;
const limit = (n, low, high) => Math.max(low, Math.min(high, n));
const latitude = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI;
const longitude = x => x * 360 - 180;
const mix = (a,b,t) => a+(b-a)*t;
const aborted = signal => { if(signal.aborted) throw new DOMException('Aborted','AbortError'); };
function remember(cache, key, value, max) {
    cache.delete(key); cache.set(key, value);
    while (cache.size > max) { const first=cache.keys().next().value; cache.get(first)?.close?.(); cache.delete(first); }
    return value;
}
function canvas(width,height) {
    if(typeof OffscreenCanvas==='function') return new OffscreenCanvas(width,height);
    const node=document.createElement('canvas'); node.width=width; node.height=height; return node;
}
function bitmap(node) { return node.transferToImageBitmap ? node.transferToImageBitmap() : node; }
async function request(url,signal,read,headers,timeout=18000) {
    const ctl=new AbortController(), abort=()=>ctl.abort(); aborted(signal);
    signal.addEventListener('abort',abort,{once:true}); const timer=setTimeout(abort,timeout);
    try {
        // A forecast URL can stay identical for a whole day, unlike timestamped radar frames.
        const response=await fetch(url,{headers,signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:read==='json'?'no-store':'default'});
        if(!response.ok) throw Error('Service indisponible ('+response.status+')');
        return await response[read]();
    } finally {clearTimeout(timer);signal.removeEventListener('abort',abort);}
}
async function loadImage(url,signal,timeout) {
    const blob=await request(url,signal,'blob',undefined,timeout);
    if(typeof createImageBitmap==='function') return createImageBitmap(blob);
    const src=URL.createObjectURL(blob); try {const img=new Image();img.src=src;await img.decode();return img;} finally {URL.revokeObjectURL(src);}
}
function corners(v) {
    const scale=world*2**v.z;
    return {west:longitude(v.left/scale),east:longitude((v.left+v.cssW)/scale),north:latitude(v.top/scale),south:latitude((v.top+v.cssH)/scale)};
}
function tileLayout(v,z) {
    const factor=2**(z-v.z),left=v.left*factor,top=v.top*factor,width=v.cssW*factor,height=v.cssH*factor,tiles=[];
    for(let y=Math.max(0,Math.floor(top/world));y<=Math.min(2**z-1,Math.floor((top+height-.0001)/world));y++) {
        for(let x=Math.floor(left/world);x<=Math.floor((left+width-.0001)/world);x++) {
            const wrapped=((x%2**z)+2**z)%2**z;tiles.push({x,y,key:z+'/'+wrapped+'/'+y});
        }
    }
    return {left,top,width,height,tiles};
}
function writeCoordinate(frame,coord,i,sx,sy){
    if(!(sx>=-.5&&sy>=-.5&&sx<frame.width-.5&&sy<frame.height-.5)){coord.index[i]=-1;return;}
    const a=limit(sx,0,frame.width-1),b=limit(sy,0,frame.height-1);
    const left=Math.min(Math.floor(a),frame.width-2),top=Math.min(Math.floor(b),frame.height-2);
    coord.index[i]=top*frame.width+left;coord.fx[i]=a-left;coord.fy[i]=b-top;
}
// A tap can fall kilometres from the screen pixel's centre on the Europe map.
// Always go back to each original observation before interpolating or comparing.
function pointGrid(grid,lon,lat){
    if(!grid)return null;
    const data=grid.data,[e,n]=data.projection.forward([lon,lat]);
    const coord={index:[-1],fx:[0],fy:[0]};
    writeCoordinate(data,coord,0,(e-data.x0)/data.dx-.5,(data.y0-n)/data.dy-.5);
    return {data,coord,source:grid.source};
}
function gridCoordinates(frame,v) {
    // Interpolate the map projection over short screen segments, then sample the meteorological grid at cell centres.
    const {w,h}=v,scale=world*2**v.z,index=new Int32Array(w*h),fx=new Float32Array(w*h),fy=new Float32Array(w*h);
    const coord={index,fx,fy},stride=v.stride??limit(Math.floor(2**(v.z-3)*w/v.cssW),2,12);
    const cols=Math.max(2,Math.ceil((w-1)/stride)+1),rows=Math.max(2,Math.ceil((h-1)/stride)+1),ax=new Float64Array(cols*rows),ay=new Float64Array(cols*rows);
    for(let j=0;j<rows;j++) for(let i=0;i<cols;i++) {
        const x=(v.left+(i*stride+.5)*v.cssW/w)/scale,y=(v.top+(j*stride+.5)*v.cssH/h)/scale;
        const [e,n]=frame.projection.forward([longitude(x),latitude(y)]); ax[j*cols+i]=(e-frame.x0)/frame.dx-.5;ay[j*cols+i]=(frame.y0-n)/frame.dy-.5;
    }
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
        const i=y*w+x,col=Math.min(cols-2,Math.floor(x/stride)),row=Math.min(rows-2,Math.floor(y/stride)),t=x/stride-col,u=y/stride-row,k=row*cols+col;
        const sx=mix(mix(ax[k],ax[k+1],t),mix(ax[k+cols],ax[k+cols+1],t),u),sy=mix(mix(ay[k],ay[k+1],t),mix(ay[k+cols],ay[k+cols+1],t),u);
        writeCoordinate(frame,coord,i,sx,sy);
    }
    return coord;
}
function sampledRate(frame,coord,i) {
    const k=coord.index[i];if(k<0)return -1;
    const x=coord.fx[i],y=coord.fy[i],w=frame.width,d=frame.values, absent=frame.missing??missing;
    const a=d[k],b=d[k+1],c=d[k+w],e=d[k+w+1];
    const table=frame.rateTable;
    if(a!==absent&&b!==absent&&c!==absent&&e!==absent){
        if(table)return mix(mix(table[a],table[b],x),mix(table[c],table[e],x),y);
        return mix(mix(a,b,x),mix(c,e,x),y);
    }
    const near=d[k+(x>=.5?1:0)+(y>=.5?w:0)];
    if(near===absent)return -1;
    return table?table[near]:near;
}
function clockSample(row,time,metric='snowfall_height'){
    const times=row?.hourly?.time,levels=row?.hourly?.[metric];
    if(!Array.isArray(times)||!Array.isArray(levels))return NaN;
    const valid=n=>Number.isFinite(n)&&(metric==='snowfall_height'?n>=-3000&&n<=8000:
        metric==='wind_speed_10m'||metric==='precipitation'?n>=0&&n<=400:n>=-70&&n<=55);
    const i=times.findIndex(t=>Number.isFinite(t)&&t>=time);
    if(i<0||!valid(levels[i]))return NaN;
    if(times[i]===time)return levels[i];
    const dt=times[i]-times[i-1];
    if(!i||!Number.isFinite(times[i-1])||dt<=0||dt>3600||!valid(levels[i-1]))return NaN;
    return mix(levels[i-1],levels[i],(time-times[i-1])/dt);
}
function coverageBounds(frame) {
    const positions=[];
    for(const t of [0,.5,1]) for(const edge of [[t,0],[t,1],[0,t],[1,t]]) {
        positions.push(frame.projection.inverse([frame.x0+edge[0]*frame.width*frame.dx,frame.y0-edge[1]*frame.height*frame.dy]));
    }
    return {west:Math.min(...positions.map(p=>p[0])),east:Math.max(...positions.map(p=>p[0])),south:Math.min(...positions.map(p=>p[1])),north:Math.max(...positions.map(p=>p[1]))};
}
function modelGrid(v,coverage,intervals=4) {
    const b=corners(v);
    if(coverage){b.west=Math.max(b.west,coverage.west);b.east=Math.min(b.east,coverage.east);b.south=Math.max(b.south,coverage.south);b.north=Math.min(b.north,coverage.north);}
    if(b.west>=b.east||b.south>=b.north)return null;
    const extent=Math.max(b.east-b.west,b.north-b.south),step=[.125,.25,.5,1,2,4,8,16,32].find(n=>n*intervals>=extent)??64;
    const west=Math.floor(b.west/step)*step,south=Math.floor(b.south/step)*step;
    const nx=Math.max(2,Math.ceil((b.east-west)/step)+1),ny=Math.max(2,Math.ceil((b.north-south)/step)+1),nodes=[];
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)nodes.push({lat:south+j*step,lon:west+i*step});
    return {west,south,nx,ny,step,nodes};
}
function modelAt(values,grid,lon,lat) {
    if(!grid||lon<grid.west||lat<grid.south||lon>grid.west+(grid.nx-1)*grid.step||lat>grid.south+(grid.ny-1)*grid.step)return NaN;
    const x=(lon-grid.west)/grid.step,y=(lat-grid.south)/grid.step,i=Math.min(Math.floor(x),grid.nx-2),j=Math.min(Math.floor(y),grid.ny-2),k=j*grid.nx+i;
    // Keep an exact, valid node even beside a missing cell. Do not bridge gaps.
    return cellValue(values,k,grid.nx,x-i,y-j);
}
const swissBounds={west:2.6,east:12.6,south:43.5,north:49.6};
const alpineBounds={west:5.75,east:7.125,south:45.625,north:46.5};
function overlaps(a,b){return a.west<b.east&&a.east>b.west&&a.south<b.north&&a.north>b.south;}
function alpineGrid(){
    // The local geometry must not depend on the canvas size, zoom or surrounding radar network.
    const {west,south}=alpineBounds,nx=12,ny=8,step=.125;
    const nodes=Array.from({length:nx*ny},(_,i)=>({lon:west+i%nx*step,lat:south+Math.floor(i/nx)*step}));
    // Fixed model sampling points at valley floors and resort bases. These
    // are forecast queries, never counted or presented as weather stations.
    const valleys=[
        [45.92421,6.86308],[45.97794,6.92029],[45.88957,6.78886],[46.03346,6.93328],
        [45.93117,6.76733],[45.93167,6.64033],[45.89044,6.70813],[45.80095,6.71985],
        [45.85566,6.61802],[45.8333,6.57087],[45.89283,6.62667],[45.95242,6.73982],
        [46.0765,6.7212],[46.04499,6.76665],[46.08145,6.68059],[46.02472,6.64447],
        [46.00345,6.6916],[46.01133,6.5355],[46.0496,6.4937],[46.0795,6.43133],
        [45.90313,6.42211],[45.94497,6.43496],[45.87975,6.40721],[45.7995,6.36767],
        [46.17989,6.70192],[46.15674,6.66838],[46.22611,6.64139],[46.25583,6.81883],
        [46.27565,6.72104],[46.29233,6.78121],[46.31633,6.66983],[46.20949,6.57648],
        [46.24457,6.47124],[46.16857,6.46388],[46.1333,6.2667]
    ];
    // Fixed pass samples use the same positions as the tappable gazetteer.
    // They supplement the grid across the whole region, in every radar view.
    const passes=[
        [45.8723257,6.464888], // Col des Aravis
        [46.132845,6.7111264], // Col de Joux Plane
        [45.7719525,6.1316782], // Col de Leschaux
        [45.9921571,6.4755029], // Col de la Colombière
        [45.8772848,6.4044723], // Col de la Croix Fry
        [46.3700705,6.0185691], // Col de la Faucille
        [45.8084056,6.2448355], // Col de la Forclaz
        [46.0577405,7.001395], // Col de la Forclaz
        [46.1633144,6.5746063], // Col de la Ramaz
        [45.7513817,6.8070074], // Col de la Seigne
        [46.1601865,6.6690039], // Col des Gets
        [45.9658544,6.3329442], // Col des Glières
        [46.0040756,6.9234803], // Col des Montets
        [45.758372,6.528227], // Col des Saisies
        [45.7351435,6.7067157], // Col du Bonhomme
        [46.2837744,6.6447004], // Col du Corbier
        [45.7845733,6.6738013], // Col du Joly
        [45.680445,6.8838915], // Col du Petit Saint-Bernard
        [45.6913488,6.6906056], // Cormet de Roselend
        [46.2497543,6.8456681], // Pas de Morgins
        [46.2476862,6.3977092], // Col de Saxel
        [45.8768694,6.7614212], // Col de Voza
        [46.4560133,6.0883619], // Col de la Givrine
        [46.0925656,6.1416741], // Col des Pitons
    ];
    // Sample valleys that the regular grid represents mostly by slopes.
    const floors=[
        [45.8819,6.3249],[45.8607,6.3284],[45.9075,6.3654],[45.8611,6.3692], // Thônes, Les Clefs, Les Villards, Manigod
        [45.8892,6.2382],[45.9105,6.2208],[45.8193,6.5164],[45.862,6.4954], // Alex, Dingy, Flumet, La Giettaz
        [45.7528,6.42],[45.6756,6.3926],[45.7178,6.5758],[46.2088,6.406], // Ugine, Albertville, Beaufort, Boëge
        [46.0008,6.3968],[45.7468,6.2934],[45.7764,6.2205],[46.2567,6.5309], // Borne, Faverges, Doussard, Bellevaux
        [46.0669,6.312],[45.6812,6.1383],[46.2843,6.5217],[46.1076,5.8262] // La Roche, Le Châtelard, Lullin, Valserhône
    ];
    const nearby=Array.from({length:nx*ny},()=>[]);
    for(const [lat,lon] of [...valleys,...passes,...floors]){
        const idx=nodes.length;
        nodes.push({lat,lon});
        for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
            const cx=west+(x+.5)*step,cy=south+(y+.5)*step;
            if(Math.abs(lon-cx)<=step/2+.095&&Math.abs(lat-cy)<=step/2+.064)nearby[y*nx+x].push(idx);
        }
    }
    return {west,south,nx,ny,step,nodes,nearby,passStart:nx*ny+valleys.length,passEnd:nx*ny+valleys.length+passes.length};
}
function modelRow(row,n){
    if(!Number.isFinite(row?.latitude)||!Number.isFinite(row.longitude)||Math.abs(row.latitude-n.lat)>.10||Math.abs(row.longitude-n.lon)>.15||
        row.hourly_units?.time!=='unixtime'||!Array.isArray(row.hourly?.time))return null;
    const result={elevation:row.elevation,models:[]};
    for(const suffix of ['_meteoswiss_icon_ch1','_icon_eu','']){
        const line='snowfall_height'+suffix,wet='wet_bulb_temperature_2m'+suffix;
        if(row.hourly_units[line]!=='m'||!Array.isArray(row.hourly[line]))continue;
        result.models.push({suffix,hourly:{time:row.hourly.time,snowfall_height:row.hourly[line],
            weather_code:row.hourly['weather_code'+suffix],
            wind_speed_10m:row.hourly_units['wind_speed_10m'+suffix]==='km/h'?row.hourly['wind_speed_10m'+suffix]:null,
            precipitation:row.hourly_units['precipitation'+suffix]==='mm'?row.hourly['precipitation'+suffix]:null,
            wet_bulb_temperature_2m:row.hourly_units[wet]==='°C'?row.hourly[wet]:null}});
    }
    return result.models.length?result:null;
}
// Opposing slopes, not a single nearby mountain. Look from each model
// point out to about 3 km on the regional DEM. Do not treat passes as
// valley floors. Missing terrain never adds a cold-air adjustment.
function valleyShelter(grid,dem){
    const field=root.ObservationField;
    if(!field||!dem)return null;
    const w=field.grid.width,h=field.grid.height;
    return grid.nodes.map((n,k)=>{
        const r=field.indexAt(n.lon,n.lat),z=grid.rows[k]?.elevation;
        if(r<0||!Number.isFinite(z)||k>=grid.passStart&&k<grid.passEnd)return 0;
        const x=r%w,y=Math.floor(r/w);
        if(x<6||y<6||x+6>=w||y+6>=h)return 0;
        let depth=0,below=0;
        for(const stride of [1,w,w+1,w-1]){
            let a=0,b=0;
            const end=stride===1||stride===w?6:4;
            for(let d=1;d<=end;d++){
                const u=dem[r+stride*d]&32767,v=dem[r-stride*d]&32767;
                if(!u||!v)return 0;
                a=Math.max(a,u-z);b=Math.max(b,v-z);
                below=Math.max(below,z-Math.min(u,v));
            }
            depth=Math.max(depth,Math.min(a,b));
        }
        return limit((depth-100)/250,0,1)*limit((350-below)/220,0,1);
    });
}
function atTime(grid,time){
    if(!grid?.rows)return null;
    const fields=[];
    // Use all four nodes from the same model for a pixel, including on partial outages.
    for(const suffix of ['_meteoswiss_icon_ch1','_icon_eu','']){
        const rows=grid.rows.map(row=>row?.models.find(s=>s.suffix===suffix));
        const lines=rows.map(row=>clockSample(row,time));
        if(!lines.some(Number.isFinite))continue;
        const wet=rows.map(row=>clockSample(row,time,'wet_bulb_temperature_2m'));
        const heights=grid.rows.map(row=>Number.isFinite(row?.elevation)?row.elevation:NaN);
        const ice=rows.map(row=>{
            const h=row?.hourly;
            if(!Array.isArray(h?.weather_code))return false;
            const i=h.time.findIndex(t=>t>=time&&t-time<3600);
            return i>=0&&[56,57,66,67].includes(h.weather_code[i]);
        });
        const wind=rows.map(row=>clockSample(row,time,'wind_speed_10m'));
        // Hourly model accumulations describe the preceding hour. Use the
        // lesser of two successive hourly estimates, not a single echo.
        const sustained=rows.map(row=>Math.min(clockSample(row,time,'precipitation'),clockSample(row,time-3600,'precipitation')));
        fields.push({lines,wet,heights,wind,sustained,ice,name:suffix==='_icon_eu'?'ICON-EU':suffix?'ICON-CH1':grid.name});
    }
    for(const f of fields){
        const peer=fields.find(other=>other!==f);
        f.shifts=f.lines.map((line,i)=>phaseModel.modelShift(line,f.heights[i],f.wet[i],peer?.wet[i],peer?.lines[i]));
        f.cooling=f.shifts.map((shift,i)=>phaseModel.valleyCooling(shift,f.wet[i],f.wind[i],f.sustained[i],grid.shelter?.[i]));
    }
    return {grid,fields};
}
// A summit model cell can overestimate the snow line down in an adjacent
// valley. Give a same-valley sample more weight where it represents the terrain.
// Compute the geometry once per view, independently of time and radar source.
function valleyWeights(v,grid){
    const field=root.ObservationField,dem=v.dem,g=field?.grid,cols=g?.width;
    const support=field&&dem&&g&&Number.isFinite(g.west);
    const n=v.w*v.h,indexes=new Uint8Array(n),weights=new Float32Array(n),
        indexes2=new Uint8Array(n),weights2=new Float32Array(n),
        indexes3=new Uint8Array(n),weights3=new Float32Array(n);
    const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
    const merc=lat=>Math.asinh(Math.tan(lat*Math.PI/180));
    const north=support?merc(g.north):0,scale=support?g.height/(north-merc(g.south)):0;
    const u=support?Float64Array.from(v.lon,x=>(x-g.west)*cols/(g.east-g.west)):null;
    // Choose weather columns on a common regional surface. Using the fine
    // elevation to choose a model, then comparing that model to the very
    // same elevation can reverse the gradient in a steep narrow valley.
    // Only the final phase comparison uses the fine terrain of the pixel.
    function regionalHeight(x,y){
        if(!support||x<0||y<0||x>=cols||y>=g.height)return NaN;
        const px=limit(x-.5,0,cols-1),py=limit(y-.5,0,g.height-1);
        const i=Math.min(cols-2,Math.floor(px)),j=Math.min(g.height-2,Math.floor(py)),k=i+cols*j;
        return mix(mix(dem[k]&32767,dem[k+1]&32767,px-i),
            mix(dem[k+cols]&32767,dem[k+cols+1]&32767,px-i),py-j);
    }
    const sites=grid.nodes.map((node,k)=>{
        const r=field?.indexAt(node.lon,node.lat);
        const reference=support?regionalHeight((node.lon-g.west)*cols/(g.east-g.west),(north-merc(node.lat))*scale):NaN;
        return {...node,z:grid.rows[k]?.elevation,reference,x:r%cols,y:Math.floor(r/cols)};
    });
    // Cache the extrema on each DEM path, independent of the fine pixel height.
    // Fade as the 170 m barrier used by ObservationField.separated approaches.
    function visibility(site,x,y,alt){
        if(x<0||x>=cols||y<0||y>=g.height)return 0;
        const id=y*cols+x,cache=site.paths??=new Map();
        let path=cache.get(id);
        if(!path){
            const dx=site.x-x,dy=site.y-y,length=Math.max(Math.abs(dx),Math.abs(dy));
            let high=-Infinity,low=Infinity;
            for(let j=1;j<length;j++){
                const z=dem[Math.round(y+dy*j/length)*cols+Math.round(x+dx*j/length)]&32767;
                high=Math.max(high,z);low=Math.min(low,z);
            }
            path={high,low};cache.set(id,path);
        }
        const barrier=Math.max(path.high-Math.max(alt,site.z),Math.min(alt,site.z)-path.low);
        return ease((170-barrier)/100);
    }
    for(let y=0;y<v.h;y++){
        const lat=v.lat[y],row=Math.floor((lat-grid.south)/grid.step);
        if(row<0||row>=grid.ny)continue;
        const q=support?(north-merc(lat))*scale:0,j=Math.floor(q),dy=q-j-.5;
        const j2=j+(dy<0?-1:1),fy=ease(2*Math.abs(dy));
        for(let x=0;x<v.w;x++){
            const lon=v.lon[x],col=Math.floor((lon-grid.west)/grid.step),i=y*v.w+x,alt=v.heights?.[i];
            if(col<0||col>=grid.nx||!Number.isFinite(alt))continue;
            const p=support?u[x]:0,m=Math.floor(p),dx=p-m-.5;
            const reference=regionalHeight(p,q);
            const m2=m+(dx<0?-1:1),fx=ease(2*Math.abs(dx));
            let a=0,b=0,c=0,d=0,ia=0,ib=0,ic=0;
            for(const k of grid.nearby[row*grid.nx+col]){
                const site=sites[k],dz=Number.isFinite(reference)&&Number.isFinite(site.reference)&&Math.abs(site.reference-site.z)<250?
                    Math.abs(reference-site.reference):Math.abs(alt-site.z);
                if(!Number.isFinite(site.z)||dz>=450)continue;
                const d2=((lon-site.lon)*77.3)**2+((lat-site.lat)*111.2)**2;
                if(d2>=49)continue;
                let w=(1-d2/49)**2*(1-(dz/450)**2)**2;
                if(w<=d)continue;
                if(support&&site.y>=0&&m>=0&&m<cols&&j>=0&&j<g.height){
                    // Near a cell edge, progressively honour both paths. A
                    // blocked path at the pixel itself always rules the site out.
                    let vis=visibility(site,m,j,reference);
                    if(!vis)continue;
                    vis=Math.min(vis,1-fx*(1-visibility(site,m2,j,reference)),
                        1-fy*(1-visibility(site,m,j2,reference)),
                        1-fx*fy*(1-visibility(site,m2,j2,reference)));
                    w*=vis;
                }else if(field&&(site.y<0||field.indexAt(lon,lat)<0)){
                    w*=ease((4-d2)/3);
                }
                if(w>a){d=c;c=b;ic=ib;b=a;ib=ia;a=w;ia=k;}
                else if(w>b){d=c;c=b;ic=ib;b=w;ib=k;}
                else if(w>c){d=c;c=w;ic=k;}
                else if(w>d)d=w;
            }
            if(!a)continue;
            indexes[i]=ia;
            if(!b||a===1){weights[i]=a;continue;}
            // Share the strongest local influence. The fourth score tapers
            // the third to zero when candidates exchange ranks.
            const score=t=>{const h=t*t*t*t;return t<=d?0:(t-d)/(1-h*h);};
            const first=score(a),second=score(b),third=score(c);
            const norm=a/(first+second+third||1);
            weights[i]=norm*first;
            indexes2[i]=ib;weights2[i]=norm*second;
            indexes3[i]=ic;weights3[i]=norm*third;
        }
    }
    return {indexes,weights,indexes2,weights2,indexes3,weights3};
}

// One canonical RainViewer tile at z7 contains the entire alpine grid.
// Decode only the phase. Its reflectivity never enters the OPERA/RZC rate.
const maskX=lon=>Math.floor((lon+180)/360*65536)-66*512;
const maskY=lat=>Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*32768)-45*512;
function maskAt(tiles,lon,lat,x=maskX(lon),y=maskY(lat)){
    if(!tiles?.[0])return 0;
    if(x<0||x>=512||y<0||y>=512)return 0;
    const k=x+512*y,a=tiles[0][k],b=tiles[1]?tiles[1][k]:a;
    if(!a||!b||a===127||b===127||((a^b)&128))return 0;
    return a&128?1:2;
}
// Both ICON products share the same query heights and interpolation cell.
function lerp(a,b,t){return t===0?a:t===1?b:mix(a,b,t);}
function cellValue(values,k,nx,x,y){
    return k<0?NaN:lerp(lerp(values[k],values[k+1],x),lerp(values[k+nx],values[k+nx+1],x),y);
}
// Interpolate within one model. Missing extra nodes leave their influence
// on the base grid, a well located pass can also survive a gap in that grid.
function localModel(field,nx,index,fx,fy,center,z,alt,terrain,i,detail){
    let line=cellValue(field.lines,index,nx,fx,fy);
    let shift=cellValue(field.shifts,index,nx,fx,fy);
    let cooling=cellValue(field.cooling,index,nx,fx,fy);
    let wet=cellValue(field.wet,index,nx,fx,fy);
    let ice=!!field.ice?.[center],wind,sustained;
    const count=terrain?.weights3?.[i]?3:terrain?.weights2?.[i]?2:terrain?.weights[i]?1:0;
    let used=0,total=0,totalShift=0,totalCool=0,totalZ=0,totalWet=0,wetWeight=0;
    let totalWind=0,totalRain=0;
    for(let n=0;n<count;n++){
        const k=!n?terrain.indexes[i]:n===1?terrain.indexes2[i]:terrain.indexes3[i];
        const w=!n?terrain.weights[i]:n===1?terrain.weights2[i]:terrain.weights3[i];
        if(!w||!Number.isFinite(field.lines[k]))continue;
        if(w>=.5)ice=!!field.ice[k];
        used+=w;total+=w*field.lines[k];totalShift+=w*field.shifts[k];totalCool+=w*field.cooling[k];
        totalZ+=w*field.heights[k];
        if(Number.isFinite(field.wet[k])){
            totalWet+=w*(field.wet[k]+.006*(field.heights[k]-alt));wetWeight+=w;
        }
        if(detail){totalWind+=w*field.wind[k];totalRain+=w*field.sustained[k];}
    }
    const base=1-used;
    if(Number.isFinite(line)){
        line=base*line+total;shift=base*shift+totalShift;cooling=base*cooling+totalCool;
    }else if(used>=.65){
        line=total/used;shift=totalShift/used;cooling=totalCool/used;
    }
    // A reference temperature is a diagnostic only where the local
    // terrain is representative. It never sets the width of the melt zone.
    if(Number.isFinite(wet)&&Number.isFinite(z)){
        wet=(1-wetWeight)*(wet+.006*(z-alt))+totalWet;
        z=base*z+totalZ;
    }else if(wetWeight>=.4){
        wet=totalWet/wetWeight;z=totalZ/used;
    }else wet=NaN;
    const projected=wet;
    if(Math.abs(z-alt)>300)wet=NaN;
    if(detail&&cooling>0){
        wind=base*cellValue(field.wind,index,nx,fx,fy)+totalWind;
        sustained=base*cellValue(field.sustained,index,nx,fx,fy)+totalRain;
    }
    return {line,wet,projected,z,ice,name:field.name,shift,cooling,wind,sustained};
}
// Build one continuous snow-line surface per timestamp. It is fixed in
// geographic space, shared by all views, and independent of zoom, the
// moving rate and pixel size. Only the *weather estimate* is smoothed.
// Never blur terrain or borrow an intensity from another radar pixel.
const columns=220,rows=175;
const xScale=columns/(alpineBounds.east-alpineBounds.west);
const yScale=rows/(alpineBounds.north-alpineBounds.south);
function layerGrid(grid,dem){
    const w=columns+1,h=rows+1;
    const lon=Float64Array.from({length:w},(_,x)=>alpineBounds.west+x/xScale);
    const lat=Float64Array.from({length:h},(_,y)=>alpineBounds.south+y/yScale);
    const heights=new Float32Array(w*h),field=root.ObservationField;
    for(let i=0;i<heights.length;i++){
        const x=lon[i%w],y=lat[Math.floor(i/w)],r=field?.indexAt(x,y);
        heights[i]=r>=0&&dem?(dem[r]&32767):NaN;
    }
    const v={w,h,lon,lat,heights,dem,layer:true};
    v.valley=valleyWeights(v,grid);
    return v;
}
function layerSurface(observation,dem){
    const grid=observation.alpine.grid,v=grid.mesh??=layerGrid(grid,dem);
    const w=v.w,h=v.h,n=w*h;
    const levels=new Float32Array(n);
    for(let i=0;i<n;i++)levels[i]=phaseColumn(v,observation,i,false,true,true);
    // Independently bound x/y limits by transferring only the excess
    // between adjacent cells, leaving gentle slopes and missing data alone.
    // Approx. 0.48 km E-W and 0.56 km N-S. These are rendering
    // guardrails, not a physical limit on local snow-line variation.
    const dx=110,dy=dx*1.12;
    function trim(i,j,cap){
        const d=levels[i]-levels[j];
        if(Math.abs(d)>cap){
            const r=d-Math.sign(d)*cap;
            const a=1+gain*v.valley.weights[i]**2,b=1+gain*v.valley.weights[j]**2;
            levels[i]-=r*b/(a+b);
            levels[j]+=r*a/(a+b);
        }
    }
    let gain=9;
    for(let nPass=0;nPass<4;nPass++){
        if(nPass===3)gain=0;
        for(let i=0;i<n;i++){
            if(i%w)trim(i,i-1,dx);
            if(i>=w)trim(i,i-w,dy);
        }
        for(let i=n-1;i>=0;i--){
            if(i%w<w-1)trim(i,i+1,dx);
            if(i<n-w)trim(i,i+w,dy);
        }
    }
    return levels;
}
function phaseAt(v,observation,i,detail=false,shared=false,numeric=false){
    const x=i%v.w,y=Math.floor(i/v.w),lon=v.lon[x],lat=v.lat[y],alt=v.heights?.[i];
    const local=lon>=alpineBounds.west&&lon<=alpineBounds.east&&lat>=alpineBounds.south&&lat<=alpineBounds.north;
    // Outside the Alps, only the first valid snow line sets the colour.
    // Reserve wet-bulb, station and confidence diagnostics for point queries.
    if(numeric&&!local&&!(v.provider==='europe'&&!shared)){
        const model=observation.wide;
        if(!model||!Number.isFinite(alt))return NaN;
        for(const field of model.fields){
            const line=modelAt(field.lines,model.grid,lon,lat);
            if(Number.isFinite(line))return phaseModel.snowMix(alt-line);
        }
        return NaN;
    }
    const g=observation.alpine?.grid;
    if(local&&g?.shelter&&observation.alpine.fields.length&&Number.isFinite(alt)){
        const levels=observation.levels??=layerSurface(observation,v.dem);
        const gx=(lon-alpineBounds.west)*xScale,gy=(lat-alpineBounds.south)*yScale;
        const col=Math.min(columns-1,Math.floor(gx)),row=Math.min(rows-1,Math.floor(gy));
        const line=cellValue(levels,col+(columns+1)*row,columns+1,gx-col,gy-row);
        if(Number.isFinite(line)){
            if(numeric)return phaseModel.snowMix(alt-line);
            return phaseColumn(v,observation,i,detail,shared,false,line);
        }
    }
    return phaseColumn(v,observation,i,detail,shared,numeric);
}
function phaseColumn(v,observation,i,detail,shared,numeric,surface){
    const x=i%v.w,y=Math.floor(i/v.w),lon=v.lon[x],lat=v.lat[y],alt=v.heights?.[i];
    const local=lon>=alpineBounds.west&&lon<=alpineBounds.east&&lat>=alpineBounds.south&&lat<=alpineBounds.north;
    if(!local&&v.provider==='europe'&&!shared){
        const code=observation.flags[i],kind=code===1?'snow':code===2?'rain':'unknown';
        const fraction=code===1?1:code===2?0:NaN;
        return numeric?fraction:detail?{kind,name:'RainViewer',mix:fraction}:kind;
    }
    let primary,peer;
    // Never use the valley weights of the fine grid to index a different
    // model. A failed batch need not blank a whole Alpine rectangle.
    for(let pass=local?0:1;pass<=1&&!primary;pass++){
        const model=pass===0?observation.alpine:observation.wide;
        if(!model?.fields.length||pass===1&&local&&Number.isFinite(surface))continue;
        const g=model.grid,gx=(lon-g.west)/g.step,gy=(lat-g.south)/g.step;
        const nx=g.nx,cx=Math.min(Math.floor(gx),nx-2),cy=Math.min(Math.floor(gy),g.ny-2);
        const fx=gx-cx,fy=gy-cy,index=lon<g.west||lat<g.south||lon>g.west+(g.nx-1)*g.step||lat>g.south+(g.ny-1)*g.step?-1:cx+nx*cy;
        const center=Math.round(gy)*nx+Math.round(gx),z=cellValue(model.fields[0].heights,index,nx,fx,fy);
        for(const field of model.fields){
            const sample=localModel(field,nx,index,fx,fy,center,z,alt,pass===0?v.valley:null,i,detail);
            if(!Number.isFinite(sample.line))continue;
            if(!primary){
                primary=sample;
                if(!local||!detail&&!v.layer&&Math.abs(alt-sample.line)>550)break;
            }else{peer=sample;break;}
        }
    }
    if(!local){
        if(!primary||!Number.isFinite(alt))return numeric?NaN:detail?{kind:'unknown',alt}:'unknown';
        const fraction=phaseModel.snowMix(alt-primary.line);
        if(numeric)return fraction;
        const d=phaseModel.assess(primary.line,alt,primary.wet,observation.index,lon,lat,true);
        const uncertain=d.kind==='transition'&&Math.abs(alt-primary.line)>200;
        const kind=uncertain?'transition':fraction>=.85?'snow':fraction<=.15?'rain':'transition';
        return detail?{...d,kind,alt,line:primary.line,mix:fraction,uncertain,name:primary.name}:kind;
    }
    if(v.layer&&!primary)return NaN;
    if(!primary&&Number.isFinite(surface)){
        const ratio=phaseModel.snowMix(alt-surface);
        const kind=ratio>=.85?'snow':ratio<=.15?'rain':'transition';
        return detail?{kind,line:surface,name:'locale',alt,mix:ratio}:kind;
    }
    if(primary)primary.surface=surface;
    const tiles=observation.phaseTiles;
    if(peer){primary.otherZ=peer.z;primary.otherProjected=peer.projected;}
    const mask=tiles?maskAt(tiles,lon,lat,v.maskX?.[x],v.maskY?.[y]):0;
    if(primary&&mask===1&&primary.shift<0){
        // Ease the small corroboration at edges of the coarse snow mask.
        const mx=(lon+180)/360*65536-66*512,my=(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*32768-45*512;
        const a=Math.floor(mx),b=Math.floor(my),dx=mx-a-.5,dy=my-b-.5;
        const ax=a+Math.sign(dx),by=b+Math.sign(dy);
        primary.maskWeight=Math.min(maskAt(tiles,lon,lat,ax,b)===1?1:1-2*Math.abs(dx),
            maskAt(tiles,lon,lat,a,by)===1?1:1-2*Math.abs(dy));
    }
    let target=alt;
    if(v.layer){
        target=limit(primary.line,-500,8000);
        const dz=.006*(alt-target);
        primary.projected+=dz;
        if(peer)primary.otherProjected+=dz;
    }
    const result=phaseModel.assess(primary?.line,target,primary?.wet,observation.index,lon,lat,detail,true,
        peer?.wet,peer?.line,mask,!!primary?.ice,primary,v.layer?'level':numeric);
    if(!primary&&!mask&&!v.layer&&observation.index&&Number.isFinite(alt)){
        const fallback=phaseModel.stationPhase(observation.index,lon,lat,alt,detail);
        if(detail&&fallback)return fallback;
        if(!detail&&Number.isFinite(fallback))return numeric?fallback:fallback?'snow':'rain';
    }
    return detail?{line:primary?.line,alt,name:primary?.name,peerName:peer?.name,...result}:result;
}
// OPERA's quality band qualifies an echo, never replaces it. A missing
// quality flag is distinct from a measured zero on the quality scale.
function qualityAt(grid,i){
    const {data,coord}=grid,quality=data.quality;
    // The original France feed carries no quality band.
    if(!quality)return null;
    const k=coord.index[i],w=data.width,x=coord.fx[i],y=coord.fy[i];
    if(k<0)return null;
    const values=data.values;
    if(values[k]===255||values[k+1]===255||values[k+w]===255||values[k+w+1]===255){
        // sampledRate itself uses the nearest pixel beside a no-data cell.
        const q=quality[k+(x>=.5?1:0)+(y>=.5?w:0)];
        return q<=100?q/100:null;
    }
    // A neighbouring dry cell has no quality flag. Only the wet part of
    // the interpolated echo contributes to the quality of that observation.
    let all=0,trusted=0;
    for(let n=0;n<4;n++){
        const j=k+(n&1)+(n>1?w:0),q=quality[j];
        const part=data.rateTable[values[j]]*(n&1?x:1-x)*(n>1?y:1-y);
        if(q<=100){all+=part;trusted+=part*q;}
    }
    return all>0?trusted/(100*all):null;
}
const gridRate=(grid,i)=>grid?colors.hundredths(sampledRate(grid.data,grid.coord,i)):-1;
// In the common view the national product owns every point in its grid,
// including dry and missing cells. RainViewer can only paint outside it.
function inGrid(grid,i){return !!grid&&grid.coord.index[i]>=0;}
// Require spatial support in the original 1 km PRECIP scan, independent
// of zoom. No column echo, dry cell, missing code or isolated speck can
// light up a mountain simply because the terrain is cold enough.
function lightSnow(grid,i,rate,mix){
    if(!(rate>=colors.firstSnow&&rate<colors.firstVisible&&mix>=.85&&grid?.source==='swiss'))return false;
    const {coord,data}=grid,w=data.width,d=data.values;
    if(coord.index[i]<0)return false;
    const k=coord.index[i]+(coord.fx[i]>=.5?1:0)+(coord.fy[i]>=.5?w:0);
    if(!d[k]||d[k]===missing||k<w||k>=d.length-w||k%w===0||k%w===w-1)return false;
    // A broad field of only sub-threshold traces is insufficient. Look
    // for the edge of a resolved patch in the same scan.
    let count=0,resolved=0;
    for(let j=k-w;j<=k+w;j+=w)for(let x=j-1;x<=j+1;x++){
        if(d[x]===missing||d[x]<colors.firstSnow)continue;
        count++;
        if(d[x]>=colors.firstVisible)resolved++;
    }
    return count>=6&&resolved>=3;
}
function engine(emit) {
    let view=null;
    const frames=new Map(),frenchFrames=new Map(),terrainTiles=new Map(),euroTiles=new Map(),modelNodes=new Map();
    const euroRequests=[];
    async function loadDemTile(t,signal) {
        if(terrainTiles.has(t.key))return terrainTiles.get(t.key);
        const b=await loadImage('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/'+t.key+'.png',signal,4000);
        const img=canvas(256,256),ctx=img.getContext('2d',{willReadFrequently:true});ctx.drawImage(b,0,0,256,256);b.close?.();
        const rgba=ctx.getImageData(0,0,256,256).data,heights=new Int16Array(65536);
        for(let i=0;i<heights.length;i++)heights[i]=rgba[i*4+3]?rgba[i*4]*256+rgba[i*4+1]-32768:-32768;
        return remember(terrainTiles,t.key,heights,48);
    }
    async function terrain(v) {
        const regional=root.MeteoTerrain,inside=regional?.inArea(v.lat[0],v.lon[0])&&regional.inArea(v.lat[v.h-1],v.lon[v.w-1]);
        const local=regional?.surface(v).catch(()=>null);
        // Avoid downloading another global set underneath an Alpine viewport.
        // Fall through when the pack is unreadable or has missing cells.
        const covered=inside&&await local;
        aborted(v.signal);
        const z=Math.min(14,Math.max(0,Math.round(v.z+Math.log2(v.w/v.cssW)))),layout=tileLayout(v,z),tiles=new Map();
        if(!covered||covered.heights.some(h=>!Number.isFinite(h)))
            await Promise.all(layout.tiles.map(async t=>{try{tiles.set(t.x+','+t.y,await loadDemTile(t,v.signal));}catch{} }));
        aborted(v.signal);
        const heights=new Float32Array(v.w*v.h).fill(NaN),xInfo=new Array(v.w);
        for(let x=0;x<v.w;x++){const px=layout.left+(x+.5)*layout.width/v.w-.5,tx=Math.floor(px/256);xInfo[x]=[tx,limit(px-tx*256,0,254.999)];}
        for(let y=0;y<v.h;y++){
            const py=layout.top+(y+.5)*layout.height/v.h-.5,ty=Math.floor(py/256),p=limit(py-ty*256,0,254.999),iy=Math.floor(p),fy=p-iy;
            let lastX=null,tile;
            for(let x=0;x<v.w;x++){
                const [tx,px]=xInfo[x];if(tx!==lastX){tile=tiles.get(tx+','+ty);lastX=tx;}if(!tile)continue;
                const ix=Math.floor(px),fx=px-ix,k=iy*256+ix;
                if(tile[k]===-32768||tile[k+1]===-32768||tile[k+256]===-32768||tile[k+257]===-32768)continue;
                heights[y*v.w+x]=mix(mix(tile[k],tile[k+1],fx),mix(tile[k+256],tile[k+257],fx),fy);
            }
        }
        await v.region;aborted(v.signal);
        const precise=await local;aborted(v.signal);
        // The departmental grid supplies a mask and valley tests. Its 480 m
        // sampling must never replace a finer surface on either side of it.
        for(let y=0;y<v.h;y++)for(let x=0;x<v.w;x++){
            const i=y*v.w+x,metres=precise?.heights[i];
            if(Number.isFinite(metres))heights[i]=metres;
            else if(v.dem&&v.mask[i]&&!Number.isFinite(heights[i]))heights[i]=v.dem[root.ObservationField.indexAt(v.lon[x],v.lat[y])]&32767;
        }
        const globalOK=tiles.size>0&&tiles.size===layout.tiles.length;
        v.heights=heights;v.terrainOK=(globalOK||!!covered)&&precise?.complete!==false;
        const node=canvas(v.w,v.h),ctx=node.getContext('2d'),pixels=ctx.createImageData(v.w,v.h),rgba=pixels.data;
        for(let y=1;y<v.h-1;y++){
            const meters=40075016.686*Math.cos(v.lat[y]*Math.PI/180)/(256*2**v.z);
            for(let x=1;x<v.w-1;x++){
                const i=y*v.w+x,dx=(heights[i+1]-heights[i-1])/(2*meters*v.cssW/v.w),dy=(heights[i+v.w]-heights[i-v.w])/(2*meters*v.cssH/v.h);
                if(!Number.isFinite(dx+dy))continue;
                const light=(.55*dx+.55*dy+.63)/Math.hypot(1,dx,dy),shade=limit((light-.63)*1.35,-.78,.45),k=4*i;
                rgba[k]=shade<0?34:255;rgba[k+1]=shade<0?44:251;rgba[k+2]=shade<0?57:238;rgba[k+3]=Math.round(Math.abs(shade)*240);
            }
        }
        ctx.putImageData(pixels,0,0);const image=bitmap(node);emit({type:'terrain',id:v.id,image,complete:v.terrainOK},[image]);
    }
    async function loadModel(v,grid,models,name) {
        if(!grid)return;
        const hour=Math.floor(v.lastTime/3600),stamp=h=>new Date(h*3600000).toISOString().slice(0,13)+':00';
        const key=(n,h=hour)=>models+'/'+h+'/'+n.lat+'/'+n.lon;
        const need=grid.nodes.filter(n=>v.renewModel||!modelNodes.has(key(n)));
        const jobs=[];
        for(let offset=0;offset<need.length;offset+=35){
            const batch=need.slice(offset,offset+35);
            const params=new URLSearchParams({latitude:batch.map(n=>n.lat).join(','),longitude:batch.map(n=>n.lon).join(','),models,
                hourly:'snowfall_height,wet_bulb_temperature_2m,weather_code'+(grid.nearby?',precipitation,wind_speed_10m':''),
                timeformat:'unixtime',timezone:'GMT',
                start_hour:stamp(hour-4),end_hour:stamp(hour+2),cell_selection:'nearest'});
            jobs.push(request('https://api.open-meteo.com/v1/forecast?'+params,v.signal,'json',undefined,15000).then(data=>{
                aborted(v.signal);
                const rows=Array.isArray(data)?data:[data];
                for(let i=0;i<batch.length;i++){
                    const row=modelRow(rows[i],batch[i]);
                    if(row)remember(modelNodes,key(batch[i]),row,420);
                }
            }));
        }
        await Promise.allSettled(jobs);aborted(v.signal);
        // The previous run contains forecasts up to +2 h. clockSample
        // still requires actual timestamps bracketing each radar scan.
        grid.rows=grid.nodes.map(n=>modelNodes.get(key(n))??modelNodes.get(key(n,hour-1))??modelNodes.get(key(n,hour-2)));
        grid.name=name;
        grid.partial=grid.nodes.some(n=>!modelNodes.has(key(n)));
        return grid;
    }
    function thermalLayers(v){
        if(v.thermal)return v.thermal;
        const state=v.thermal={pending:true};
        let timer;
        const finished=Promise.all(['alpine','wide'].map(async name=>{
            state[name]=await v[name];
        })).then(()=>{
            clearTimeout(timer);
            state.pending=false;
            if(v!==view||v.signal.aborted)return;
            for(const [key,scan] of v.samples)if(scan.provisional)
                emit({type:'phaseAvailable',id:v.id,key});
        });
        // Do not block the radar for a slow batch. Paint again once the
        // actual hourly models arrive, including when playback is paused.
        state.ready=Promise.race([finished,new Promise(resolve=>{timer=setTimeout(resolve,4500);})]);
        return state;
    }
    let department;
    async function localTerrain(v){
        const field=root.ObservationField;
        if(!field||!overlaps(corners(v),field.grid))return;
        if(!department)department=field.terrain(await request('assets/observations-terrain.bin',v.signal,'arrayBuffer'));
        aborted(v.signal);
        const mask=new Uint8Array(v.w*v.h);
        for(let y=0;y<v.h;y++){
            if(v.lat[y]<field.grid.south||v.lat[y]>field.grid.north)continue;
            for(let x=0;x<v.w;x++){
                const k=field.indexAt(v.lon[x],v.lat[y]);
                if(k<0||!(department[k]&32768))continue;
                mask[y*v.w+x]=1;
            }
        }
        v.dem=department;v.mask=mask;
    }
    function prepare(options) {
        view?.ctl.abort();const ctl=new AbortController();const v={...options,ctl,signal:ctl.signal,samples:new Map()};view=v;
        const scale=world*2**v.z;v.lon=Float64Array.from({length:v.w},(_,i)=>longitude((v.left+(i+.5)*v.cssW/v.w)/scale));v.lat=Float64Array.from({length:v.h},(_,i)=>latitude((v.top+(i+.5)*v.cssH/v.h)/scale));
        const bounds=corners(v);
        v.inFranceView=overlaps(bounds,{west:-10,east:15,south:39,north:54});
        v.region=localTerrain(v).catch(()=>{});
        v.relief=terrain(v).catch(()=>{if(!v.signal.aborted)emit({type:'terrainError',id:v.id});});
        if(v.snow&&(v.common||v.provider==='france')&&v.inFranceView)
            v.wide=loadModel(v,modelGrid(v,{west:-10,east:15,south:39,north:54},8),'icon_eu','ICON-EU').catch(()=>null);
        else if(v.snow&&v.provider==='europe'&&overlaps(bounds,swissBounds))
            v.wide=loadModel(v,modelGrid(v,swissBounds,8),'icon_eu','ICON-EU').catch(()=>null);
        if(v.snow&&overlaps(bounds,alpineBounds)){
            v.maskX=Int32Array.from(v.lon,maskX);v.maskY=Int32Array.from(v.lat,maskY);
            v.alpine=loadModel(v,alpineGrid(),'meteoswiss_icon_ch1,icon_eu','ICON').catch(()=>null);
        }
    }
    async function loadSwiss(frame,v,timeout=18000) {
        if(frames.has(frame.url))return frames.get(frame.url);
        const raw=await request(frame.url,v.signal,'arrayBuffer',undefined,timeout);aborted(v.signal);
        const data=SwissRadar.decode(raw,root.hdf5,root.proj4),packed=new Uint16Array(data.values.length);
        for(let i=0;i<packed.length;i++)packed[i]=Number.isFinite(data.values[i])?limit(Math.round(data.values[i]*100),0,65534):missing;
        data.values=packed;return remember(frames,frame.url,data,26);
    }
    async function loadFrance(url,v){
        if(frenchFrames.has(url))return frenchFrames.get(url);
        const raw=await request(url,v.signal,'arrayBuffer',FranceRadar.headers,12000);aborted(v.signal);
        const data=FranceRadar.decode(raw,root.proj4);
        if(url.endsWith('.fusion.bin')!==!!data.quality)throw Error('Produit OPERA inattendu');
        return remember(frenchFrames,url,data,26);
    }
    function project(data,v,source){
        const coords=v.coordinates??=new Map();
        if(!coords.has(data.key))coords.set(data.key,gridCoordinates(data,v));
        return {data,coord:coords.get(data.key),source};
    }
    async function observedFrame(frame,v){
        const french=!!frame.operaUrl||v.provider==='france';
        let data,nationalOnly=false;
        if(french){
            // The alternative crop comes from the same TIFF at the same time.
            // Never use a Swiss frame, an older scan or a mosaic as a substitute.
            try{data=await loadFrance(frame.operaUrl||frame.url,v);}
            catch(error){
                aborted(v.signal);
                if(!frame.nationalUrl)throw error;
                data=await loadFrance(frame.nationalUrl,v);
                nationalOnly=true;
            }
        }else data=await loadSwiss(frame,v);
        aborted(v.signal);
        if(v.snow&&!v.wide)v.wide=loadModel(v,modelGrid(v,coverageBounds(data),french?8:4),
            french?'icon_eu':'meteoswiss_icon_ch1,icon_eu',french?'ICON-EU':'ICON').catch(()=>null);
        return {...project(data,v,french?'france':'swiss'),nationalOnly};
    }
    function mosaic(url,v){
        // A 10-minute tile can be shared by two adjacent 5-minute intervals.
        // Share work in flight, not just completed tiles.
        const pending=v.mosaics??=new Map();
        if(!pending.has(url)){
            const task=europe({url},v).finally(()=>pending.delete(url));
            pending.set(url,task);
        }
        return pending.get(url);
    }
    async function fetchEuropeanTile(url,size,signal,timeout){
        // Every attempt uses the same rolling allowance. A busy client can
        // still display cached tiles immediately and retry on the next refresh.
        aborted(signal);
        const now=Date.now();
        while(euroRequests.length&&now-euroRequests[0]>=60000)euroRequests.shift();
        if(euroRequests.length>=90)return null;
        euroRequests.push(now);
        const ctl=new AbortController(),cancel=()=>ctl.abort();
        signal.addEventListener('abort',cancel,{once:true});
        const timer=setTimeout(cancel,timeout);
        try{
            // Image decoding can outlive fetch. Discard and close a late bitmap.
            const decoded=loadImage(url,ctl.signal).then(img=>{
                try{
                    if(ctl.signal.aborted||img.width!==size||img.height!==size)return null;
                    const ctx=canvas(size,size).getContext('2d',{willReadFrequently:true});
                    ctx.drawImage(img,0,0);
                    return remember(euroTiles,url,EuropeRadar.decode(ctx.getImageData(0,0,size,size).data),64);
                }finally{img.close?.();}
            });
            const stopped=new Promise(resolve=>ctl.signal.addEventListener('abort',()=>resolve(null),{once:true}));
            return await Promise.race([decoded,stopped]);
        }catch{return null;}
        finally{clearTimeout(timer);signal.removeEventListener('abort',cancel);}
    }
    function europeanTile(url,size,v,timeout){
        if(euroTiles.has(url))return euroTiles.get(url);
        const pending=v.tileRequests??=new Map();
        if(!pending.has(url)){
            pending.set(url,fetchEuropeanTile(url,size,v.signal,timeout).finally(()=>pending.delete(url)));
        }
        return pending.get(url);
    }
    function europeanGeometry(v){
        let z=Math.min(7,Math.floor(v.z));
        while(z>1&&tileLayout(v,z).tiles.length>6)z--;
        const layout=tileLayout(v,z),left=Math.floor(layout.left/world),top=Math.floor(layout.top/world);
        const width=(Math.ceil((layout.left+layout.width)/world)-left)*512;
        const height=(Math.ceil((layout.top+layout.height)/world)-top)*512;
        const near=new Int32Array(v.w*v.h),index=new Int32Array(v.w*v.h),fx=new Float32Array(v.w*v.h),fy=new Float32Array(v.w*v.h);
        const gx=new Float64Array(v.w);
        for(let x=0;x<v.w;x++)gx[x]=limit((layout.left-left*world+(x+.5)*layout.width/v.w)*2-.5,0,width-1);
        for(let y=0;y<v.h;y++){
            const gy=limit((layout.top-top*world+(y+.5)*layout.height/v.h)*2-.5,0,height-1),iy=Math.min(height-2,Math.floor(gy));
            for(let x=0;x<v.w;x++){
                const i=y*v.w+x,ix=Math.min(width-2,Math.floor(gx[x]));
                near[i]=Math.round(gy)*width+Math.round(gx[x]);index[i]=iy*width+ix;fx[i]=gx[x]-ix;fy[i]=gy-iy;
            }
        }
        return {left,top,width,height,tiles:layout.tiles,near,coord:{index,fx,fy}};
    }
    async function europe(frame,v){
        const geo=v.euroGeometry??=europeanGeometry(v);
        const values=new Uint8Array(geo.width*geo.height).fill(EuropeRadar.unknown);
        let unresolvedPhase,partial=false,reduced=false,available=false;
        const attempts=v.snow?[[512,1,2400],[512,0,1600],[256,0,1200]]:[[512,0,2400],[256,0,1600]];
        await Promise.all(geo.tiles.map(async t=>{
            const start=(t.y-geo.top)*512*geo.width+(t.x-geo.left)*512;
            let remaining=512*512;
            for(const [size,phase,timeout] of attempts){
                const url=frame.url+'/'+size+'/'+t.key+'/2/0_'+phase+'.png';
                const tile=await europeanTile(url,size,v,timeout);
                aborted(v.signal);
                if(!tile)continue;
                if(!tile.hasUnknown&&size===512&&(!v.snow||phase)){
                    for(let y=0;y<512;y++)values.set(tile.values.subarray(y*512,(y+1)*512),start+y*geo.width);
                    remaining=0;break;
                }
                // Fill only unknown pixels. A 256 px tile covers the same
                // footprint: expand decoded codes without mixing RGBA colours.
                const shift=size===256?1:0,noPhase=v.snow&&!phase;
                if(noPhase)unresolvedPhase??=new Uint8Array(values.length);
                const before=remaining;
                for(let y=0;y<512;y++){
                    const source=(y>>shift)*size,dest=start+y*geo.width;
                    for(let x=0;x<512;x++){
                        if(values[dest+x]!==EuropeRadar.unknown)continue;
                        const code=tile.values[source+(x>>shift)];
                        if(code===EuropeRadar.unknown)continue;
                        values[dest+x]=code;remaining--;
                        if(noPhase)unresolvedPhase[dest+x]=1;
                    }
                }
                if(shift&&remaining<before)reduced=true;
                if(!remaining)break;
            }
            if(remaining)partial=true;
            if(remaining<512*512)available=true;
        }));aborted(v.signal);
        if(!available)throw Error('Mosaïque radar indisponible');
        return {data:{width:geo.width,values,missing:EuropeRadar.unknown,rateTable:EuropeRadar.rates},
            coord:geo.coord,near:geo.near,unresolvedPhase,partial,reduced};
    }
    function displacements(v,time,observation,rates){
        const cadence=v.cadence||(v.provider==='europe'?600:300);
        const metersPerPixel=40075017*Math.cos(v.lat[v.h>>1]*Math.PI/180)*v.cssW/(world*2**v.z*v.w);
        const moves=[],motion=root.RadarMotion;
        if(metersPerPixel*Math.min(v.w,v.h)<=14000)return moves;
        const plan=motion.layout(v),data=observation.grid?.data;
        if(!observation.motion){
            observation.motion={screen:motion.reduce(rates,v.w,v.h,metersPerPixel),vectors:new WeakMap()};
            // Use the regional grid only when one radar covers the screen.
            // Each crop gets its own projection onto the same geographic lattice.
            if(plan&&data&&!observation.surface&&!observation.grid.coord.index.includes(-1)){
                const coords=v.trackingCoords??=new Map();
                if(!coords.has(data.key))coords.set(data.key,gridCoordinates(data,plan));
                const grid={data,coord:coords.get(data.key)};
                observation.motion.regional=motion.regional(plan,i=>gridRate(grid,i));
            }
        }
        // Responses can arrive in either order. Never span a missing scan.
        for(const otherTime of [time-cadence,time+cadence]){
            const other=v.samples.get(otherTime);
            if(!other?.motion||!!other.surface!==!!observation.surface||other.grid?.source!==observation.grid?.source)continue;
            const [a,b]=otherTime<time?[other,observation]:[observation,other];
            // Track each pair of rate grids once, even when a station or a
            // snow mask arrives late. Transfer a copy so the cache stays intact.
            const vectors=a.motion.vectors;
            if(!vectors.has(b.motion))vectors.set(b.motion,motion.track(a.motion,b.motion,plan,v.w,v.h,metersPerPixel,cadence));
            const field=vectors.get(b.motion);
            if(field)moves.push({from:Math.min(time,otherTime),to:Math.max(time,otherTime),
                before:a.serial,after:b.serial,field:{...field,data:field.data.slice()}});
        }
        return moves;
    }
    // The mask is optional. Start it alongside the primary scan and models,
    // reuse the European tile cache and never hold playback for a missing tile.
    function phaseTiles(v,urls){
        if(!v.snow||!v.alpine||!root.EuropeRadar||!urls?.length)return null;
        const key=urls.join('|');
        const layers=v.phaseLayers??=new Map();
        if(layers.has(key))return layers.get(key);
        const entry={tiles:null};
        const requests=urls.map(url=>europeanTile(url+'/512/7/66/45/2/0_1.png',512,v,2800));
        entry.ready=Promise.all(requests).then(tiles=>{
            if(!v.signal.aborted&&tiles.every(Boolean))entry.tiles=tiles.map(t=>t.values);
            return entry.tiles;
        }).catch(()=>null);
        return remember(layers,key,entry,28);
    }
    async function draw(frame,v,serial,urls){
        const hint=phaseTiles(v,urls);
        const european=v.provider==='europe';
        const national=european&&frame.operaUrl&&v.inFranceView;
        // On wide maps RZC replaces column reflectivity only where there
        // is an actual ground estimate for this scan. Zero is a valid rate.
        const paired=!v.common&&frame.surface?.time===frame.time&&frame.surface?.url&&
            overlaps(corners(v),swissBounds);
        const [grid,base,after,surface]=await Promise.all([
            !european||national?observedFrame(frame,v):null,
            european&&frame.url?mosaic(frame.url,v).catch(()=>null):null,
            european&&frame.nextUrl?mosaic(frame.nextUrl,v).catch(()=>null):null,
            paired?loadSwiss(frame.surface,v,4500).then(data=>project(data,v,'swiss')).catch(()=>null):null
        ]);
        aborted(v.signal);
        if(!grid&&!base&&!surface)throw Error('Aucun radar disponible');
        const observation={serial,grid,surface};
        const interpolate=!!(base&&after&&frame.nextUrl);
        observation.mosaicTime=frame.mosaicTime??frame.time;
        observation.interpolated=interpolate;
        if(v.snow){
            const thermal=thermalLayers(v);
            await Promise.all([thermal.ready,v.relief,v.region]);aborted(v.signal);
            const {alpine,wide}=thermal;
            observation.provisional=thermal.pending;
            if(alpine&&alpine.shelter===undefined){
                alpine.shelter=valleyShelter(alpine,v.dem);
                // With full coverage the frame interpolates a common
                // weather mesh. Compute dense weights only for a fallback.
                if(!alpine.shelter||alpine.rows.some(node=>!node))v.valley=valleyWeights(v,alpine);
            }
            observation.alpine=atTime(alpine,frame.time);observation.wide=atTime(wide,frame.time);
            observation.index=phaseModel.stationIndex(v.stations||[],frame.time,v.dem);
            observation.modelFailed=!thermal.pending&&(
                alpine?.partial||wide?.partial||!!v.alpine&&!observation.alpine?.fields.length||!!v.wide&&!observation.wide?.fields.length);
            if(hint){
                observation.phaseTiles=hint.tiles;
                if(!hint.tiles)hint.ready.then(tiles=>{
                    if(tiles&&view===v&&!v.signal.aborted&&v.samples.get(frame.time)===observation)
                        emit({type:'phaseAvailable',id:v.id,key:frame.time});
                });
            }
            if(european)observation.flags=new Uint8Array(v.w*v.h);
        }
        // Keep only the screen samples of the European mosaic, never its full stitched tiles.
        if(european)observation.rates=new Uint16Array(v.w*v.h);
        const tracking=v.motion&&root.RadarMotion;
        // RG carries the moving rate. B is a continuous colour weight fixed
        // to the terrain, including dry pixels crossed by the moving echo.
        const weather=tracking&&v.snow?new Uint8Array(3*v.w*v.h):null;
        // A redraw can change the phase without changing the radar scan.
        // Require the very same decoded data in this view. A European mosaic
        // can gain tiles independently, so always rebuild its tracking mask.
        const previous=tracking&&!european&&v.samples.get(frame.time);
        if(previous&&previous.grid.data===grid.data&&previous.surface?.data===surface?.data)observation.motion=previous.motion;
        const motionRates=tracking&&!observation.motion?(v.scratch??=new Uint16Array(v.w*v.h)):null;
        const node=canvas(v.w,v.h),ctx=node.getContext('2d'),pixels=ctx.createImageData(v.w,v.h),rgba=pixels.data;
        let phaseReady=true;
        const sources=motionRates&&surface?new Uint8Array(v.w*v.h):null;
        for(let y=0;y<v.h;y++)for(let x=0;x<v.w;x++){
            const i=y*v.w+x,k=4*i;
            const ground=gridRate(surface,i);
            const onGrid=ground>=0||inGrid(grid,i);
            let native=gridRate(base,i);
            let estimated=false;
            if(interpolate){
                const next=gridRate(after,i);
                // A failed tile in the next mosaic cannot erase this one.
                // Keep its actual timestamp when interpolation is impossible.
                if(native>=0&&next>=0){
                    native=colors.hundredths((native+next)/2);estimated=true;
                }else if(native>=0){
                    observation.unpaired??=new Uint8Array(v.w*v.h);
                    observation.unpaired[i]=1;
                }
            }
            const reading=ground>=0?ground:onGrid?gridRate(grid,i):native;
            let rate=reading>0&&reading<colors.firstVisible?0:reading;
            if(motionRates){
                // A product boundary is not a moving front. Mark the seam
                // only in the tracking mask, never in the observation.
                if(sources)sources[i]=ground>=0?2:onGrid?1:0;
                const seam=sources?(x&&sources[i-1]!==sources[i]||y&&sources[i-v.w]!==sources[i]):
                    european&&grid&&((x&&inGrid(grid,i-1)!==onGrid)||(y&&inGrid(grid,i-v.w)!==onGrid));
                motionRates[i]=rate<0||seam?missing:rate;
            }
            // An exact tap can be just outside a grid even if the screen
            // pixel's centre is inside it. Only keep the true mosaic fallback.
            if(european)observation.rates[i]=native<0?missing:native;
            if(rate<0){
                const stripe=Math.floor(v.left+(x+.5)*v.cssW/v.w)+Math.floor(v.top+(y+.5)*v.cssH/v.h);
                if(((stripe%13+13)%13)<2){
                    rgba[k]=96;rgba[k+1]=108;rgba[k+2]=118;rgba[k+3]=70;
                    if(weather){weather[i*3]=5001&255;weather[i*3+1]=5001>>8;}
                }
                continue;
            }
            const weakGrid=ground>=0?surface:grid;
            if(rate===0&&!weather&&!(v.snow&&reading>=colors.firstSnow&&weakGrid?.source==='swiss'))continue;
            let snowy=false;
            if(v.snow){
                if(european&&base&&!onGrid){
                    const pos=base.near[i],code=base.data.values[pos];
                    const other=estimated?after.data.values[pos]:code;
                    if(code!==EuropeRadar.unknown&&code!==0&&!base.unresolvedPhase?.[pos]&&other!==0&&other!==EuropeRadar.unknown&&
                        (!estimated||!after.unresolvedPhase?.[pos])&&!((code^other)&EuropeRadar.snowFlag))
                        observation.flags[i]=code&EuropeRadar.snowFlag?1:2;
                }
                const phase=phaseAt(v,observation,i,false,onGrid&&(ground>=0||grid.source==='france'),true);
                if(rate>0&&!Number.isFinite(phase))phaseReady=false;
                snowy=Number.isFinite(phase)?phase:0;
                if(!rate&&lightSnow(weakGrid,i,reading,snowy))rate=reading;
                if(weather){
                    const intensity=Math.min(rate,5000);
                    weather[i*3]=intensity&255;
                    weather[i*3+1]=intensity>>8;
                    weather[i*3+2]=Math.round(255*snowy);
                }
            }
            if(rate>0)colors.paint(rgba,k,rate,snowy,v.blend);
        }
        let moves=[];
        if(!v.allowed||v.allowed.has(frame.time)){
            if(tracking){
                try{moves=displacements(v,frame.time,observation,motionRates);}
                catch{v.motion=false;} // A tracking failure must not discard a valid scan.
            }
            remember(v.samples,frame.time,observation,26);
        }
        ctx.putImageData(pixels,0,0);
        // A missing value at the pinned site is not a dry radar scan.
        const uncovered=!!v.preview&&gridRate(grid,Math.floor(v.h/2)*v.w+Math.floor(v.w/2))<0;
        return {image:bitmap(node),weather,modelFailed:!!observation.modelFailed,surfaceFailed:!!paired&&!surface,smoothPalette:!!v.blend,phaseReady,uncovered,
            partial:european&&(!base||!!base.partial||!!frame.nextUrl&&(!after||!!after.partial)),
            reduced:!!(base?.reduced||after?.reduced),nationalOnly:!!grid?.nationalOnly,
            mosaicTime:observation.mosaicTime,interpolated:interpolate,moves,serial};
    }
    // A user-requested second reading has no route into the image, motion
    // vectors or the primary result. Match by scan time, never by proximity.
    let swissList=[],swissAt=0;
    async function compareSwiss(m,v){
        let rate=null;
        try{
            const age=Date.now()-swissAt;
            if(!swissList.length||age<0||age>180000||m.frame.time>swissList.at(-1).time){
                const fetchJSON=(url,signal)=>request(url,signal,'json',undefined,7000);
                swissList=await SwissRadar.loadFrames(fetchJSON,v.signal);
                swissAt=Date.now();
            }
            const frame=swissList.find(f=>f.time===m.frame.time);
            if(frame&&v.sampleToken===m.token){
                const data=await loadSwiss(frame,v,8000);
                const value=gridRate(pointGrid({data},m.lon,m.lat),0);
                if(value>=0)rate=value/100;
            }
        }catch{/* No comparable observation at this point and time. */}
        if(view===v&&!v.signal.aborted&&m.token===v.sampleToken){
            emit({type:'comparison',id:v.id,token:m.token,time:m.frame.time,rate});
        }
    }
    let operaList=[],operaAt=0;
    async function compareOpera(m,v,grid){
        let rate=null;
        try{
            let data=grid?.source==='france'?grid.data:null;
            if(!data){
                const age=Date.now()-operaAt;
                if(!operaList.length||age<0||age>180000||m.frame.time>operaList.at(-1).time){
                    operaList=await FranceRadar.loadFrames((url,signal,ms,headers)=>
                        request(url,signal,'json',headers,7000),v.signal);
                    operaAt=Date.now();
                }
                const frame=operaList.find(f=>f.time===m.frame.time);
                if(!frame||v.sampleToken!==m.token)throw Error();
                try{data=await loadFrance(frame.operaUrl||frame.url,v);}
                catch(error){
                    if(!frame.url||frame.operaUrl===frame.url||m.token!==v.sampleToken)throw error;
                    data=await loadFrance(frame.url,v);
                }
            }
            const value=gridRate(pointGrid({data},m.lon,m.lat),0);
            if(value>=0)rate=value/100;
        }catch{/* No OPERA observation at this time. */}
        if(view===v&&!v.signal.aborted&&m.token===v.sampleToken)
            emit({type:'comparison',id:v.id,token:m.token,time:m.frame.time,rate});
    }
    function sample(m,v){
        const i=limit(Math.floor(m.y*v.h),0,v.h-1)*v.w+limit(Math.floor(m.x*v.w),0,v.w-1);
        const observation=v.samples.get(m.frame.time);
        let value=-1,details=null;
        const info={source:observation?.grid?.source||v.provider};
        const cell=root.MeteoTerrain?.sample(m.lat,m.lon);
        // An offline overview in the UI is sometimes coarser than the
        // tiles already available in the radar worker.
        if(cell&&(!Number.isFinite(m.elevation?.z)||
            (Number.isFinite(m.elevation.level)&&m.elevation.level<cell.level)))
            info.elevation={z:cell.z,source:cell.level<=12?'Mapterhorn · aperçu':'Mapterhorn'};
        else if(Number.isFinite(m.elevation?.z))info.elevation=m.elevation;
        v.sampleToken=m.token;
        if(observation){
            const exact=Number.isFinite(m.lon)&&Number.isFinite(m.lat);
            const grid=exact?pointGrid(observation.grid,m.lon,m.lat):observation.grid;
            const pos=exact?0:i,onGrid=inGrid(grid,pos);
            const surface=exact?pointGrid(observation.surface,m.lon,m.lat):observation.surface;
            const ground=gridRate(surface,pos);
            if(ground>=0){
                value=ground;
                info.source='swiss';
            }else if(onGrid){
                value=gridRate(grid,pos);
                if(info.source==='france'){
                    if(value>0)info.quality=qualityAt(grid,pos);
                    info.compare=!!m.compare&&exact&&m.lon>=2&&m.lon<=13&&m.lat>=43&&m.lat<=50;
                }
            }else if(observation.rates){
                info.source='europe';value=observation.rates[i];
                info.interpolated=observation.interpolated&&!observation.unpaired?.[i];
                info.time=info.interpolated?m.frame.time:observation.mosaicTime;
            }
            if(info.source==='swiss')info.compare=!!m.compare&&exact;
            if(value===missing)value=-1;
            if(v.snow&&value>=colors.firstSnow){
                const r=exact&&v.dem?root.ObservationField.indexAt(m.lon,m.lat):-1;
                const inAlps=m.lon>=alpineBounds.west&&m.lon<=alpineBounds.east&&m.lat>=alpineBounds.south&&m.lat<=alpineBounds.north;
                if(exact&&(inAlps||v.provider!=='europe'||info.source!=='europe')&&(info.elevation||r>=0&&(v.dem[r]&32768))){
                    const alt=info.elevation?.z??(Number.isFinite(v.heights?.[i])?v.heights[i]:v.dem[r]&32767);
                    const point={w:1,h:1,lon:[m.lon],lat:[m.lat],dem:v.dem,heights:[alt],provider:v.provider};
                    const grid=observation.alpine?.grid;
                    if(grid)point.valley=valleyWeights(point,grid);
                    details=phaseAt(point,observation,0,true,ground>=0||info.source==='france');
                }else details=phaseAt(v,observation,i,true,ground>=0||info.source==='france');
            }
            if(value>0&&value<colors.firstVisible&&!lightSnow(ground>=0?surface:grid,pos,value,details?.mix)){
                info.trace=true;value=0;details=null;
            }
        }
        const phase=details?.ice?'Risque de verglas':details?.uncertain?'Type de précipitations incertain':
            {snow:'Neige probable',rain:'Pluie probable',transition:'Pluie et neige mêlées possibles',unknown:'Type indéterminé'}[details?.kind]||null;
        emit({type:'sample',id:v.id,token:m.token,rate:value<0?null:value/100,phase,details,time:m.frame.time,...info});
        if(info.compare){
            if(info.source==='swiss')void compareOpera(m,v,observation.grid);
            else void compareSwiss(m,v);
        }
    }
    async function handle(m) {
        if(m.type==='prepare'){prepare(m.view);return;}if(m.type==='stop'){view?.ctl.abort();view=null;return;}
        const v=view;if(!v||m.id!==v.id)return;
        if(m.type==='catalog'){
            if(m.stations)v.stations=m.stations;
            v.allowed=new Set(m.times);
            for(const time of v.samples.keys())if(!v.allowed.has(time))v.samples.delete(time);
            return;
        }
        if(m.type==='sample'){sample(m,v);return;}
        if(m.type==='frame')try{
            const result=await draw(m.frame,v,m.serial,m.phaseSources),image=result.image;
            if(v!==view||v.signal.aborted){image.close?.();return;}
            emit({type:'frame',id:v.id,key:m.frame.time,...result},
                [image,...result.moves.map(x=>x.field.data.buffer),...(result.weather?[result.weather.buffer]:[])]);
        }catch(e){if(v===view&&!v.signal.aborted)emit({type:'error',id:v.id,key:m.frame.time});}
    }
    return handle;
}
root.RadarRender={engine,lightSnow,maskAt,qualityAt,pointGrid,alpineGrid,valleyWeights,valleyShelter,atTime,modelRow,phaseAt,clockSample,modelGrid,modelAt,coverageBounds,sampledRate,gridCoordinates,corners};
if(typeof module==='object'&&module.exports)module.exports=root.RadarRender;
})(globalThis);
