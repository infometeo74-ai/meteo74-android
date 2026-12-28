const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {setImmediate: nextTurn} = require('node:timers/promises');

const directory = path.join(__dirname, '../app/src/main/assets/web/assets/places');
const read = key => JSON.parse(fs.readFileSync(path.join(directory, key + '.json'), 'utf8'));
const overview = read('overview');

test('Les grandes villes et les communes du Genevois apparaissent à des zooms successifs', () => {
    const regional = read(54)['46,6'];
    const zoom = (rows, name) => {
        const place = rows.find(row => row[0] === name);
        assert.ok(place, name);
        return place[3];
    };
    assert.ok(zoom(overview.places, 'Paris') < zoom(overview.places, 'Genève'));
    assert.ok(zoom(overview.places, 'Annecy') < zoom(regional, 'Reignier-Ésery'));
    assert.ok(zoom(regional, 'Reignier-Ésery') < zoom(regional, 'Scientrier'));
});

test('Chaque petite localité est accessible depuis le secteur de ses coordonnées', () => {
    assert.ok(overview.places.every(row => row[3] <= 7));
    for (const key of overview.packs) {
        for (const [cell, rows] of Object.entries(read(key))) {
            for (const [name, lat, lon, zoom] of rows) {
                const y = Math.floor(lat / 10000), x = Math.floor(lon / 10000);
                assert.equal(cell, y + ',' + x, name);
                assert.equal(key, Math.floor((y + 90) / 30) * 12 + Math.floor((x + 180) / 30), name);
                assert.ok(zoom > 7 && zoom <= 14, name);
            }
        }
    }
});

test('Le fond reste sans texte et les communes très proches sont espacées sur mobile', async () => {
    const rows = [['Ville principale', 5000, 5000, 4, 1000000]];
    for (let lat = 500; lat < 10000; lat += 500) {
        for (let lon = 500; lon < 10000; lon += 500) rows.push(['Bourg', lat, lon, 7, 25000]);
    }
    const points = [];
    let basemap;
    const container = {clientWidth:320, getBoundingClientRect:() => ({left:0,top:0}), querySelectorAll:() => []};
    container.parentElement = container;
    function project([lat, lon]) {
        const x = lon * 320, y = (1 - lat) * 300;
        return {x,y,distanceTo:p => Math.hypot(x-p.x,y-p.y)};
    }
    const map = {
        createPane:() => ({style:{}}), attributionControl:{addAttribution(){}}, on(){},
        whenReady:fn => fn(), getZoom:() => 7, getSize:() => ({x:320,y:300}),
        getCenter:() => ({lng:.5}), getContainer:() => container, latLngToContainerPoint:project,
        getBounds:() => ({getSouth:() => 0,getNorth:() => 1,getWest:() => 0,getEast:() => 1})
    };
    const context = {
        protomapsL:{PolygonSymbolizer:class {},LineSymbolizer:class {},
            leafletLayer:options => ({addTo(){basemap=options;}})},
        L:{layerGroup:() => ({addTo:() => ({clearLayers(){points.length=0;}})}),divIcon:opts => opts,
            marker:(coord,{icon}) => ({addTo(){points.push({...project(coord),name:icon.html.textContent,style:icon.html.style});}})},
        document:{createElement:() => ({style:{},getContext:() => ({measureText:s => ({width:s.length*7})})})},
        requestAnimationFrame:fn => {queueMicrotask(fn);return 1;},
        fetch:async () => ({ok:true,json:() => ({places:rows,packs:[]})})
    };
    vm.runInNewContext(fs.readFileSync(path.join(directory, '../../map-places.js'), 'utf8'), context);
    let height=79;
    const readings=[];
    const bounds=map.getBounds();
    bounds.equals=other=>other===bounds;
    map.getBounds=()=>bounds;
    const refresh=context.MeteoMapPlaces.attach(map,'tilePane',()=>{readings.push(height);});
    await nextTurn();
    assert.deepEqual(readings,[79]);
    // The finer relief and its label must appear before the next browser paint.
    height=77;refresh.repaint();
    assert.deepEqual(readings,[79,77]);
    assert.equal(basemap.labelRules.length, 0);
    assert.ok(basemap.paintRules.length > 0);
    assert.equal(points[0].name, 'Ville principale');
    assert.ok(points.length >= 5 && points.length <= 9, String(points.length));
    for (const [i, point] of points.entries()) {
        for (const other of points.slice(i+1)) assert.ok(point.distanceTo(other) >= 46);
    }

    // At the right edge, keep the full name above the cloud timestamp.
    container.id='map';
    const badge={id:'radar-cloud-status',getBoundingClientRect:()=>({left:211,right:310,top:250,bottom:275,width:99})};
    container.querySelectorAll=selector=>selector.includes('#radar-cloud-status')?[badge]:[];
    rows.splice(0,rows.length,['Saint-Gervais-les-Bains',1750,9750,4,5000]);
    refresh();
    await nextTurn();
    assert.equal(points[0].name,'Saint-Gervais-les-Bains');
    assert.ok(points[0].y+parseFloat(points[0].style.top)+parseFloat(points[0].style.lineHeight)<250);
    assert.ok(points[0].x+parseFloat(points[0].style.left)>0);
});

test('La densité des noms augmente avec le zoom et la surface, sans grossir le texte', () => {
    const context = {};
    vm.runInNewContext(fs.readFileSync(path.join(directory, '../../map-places.js'), 'utf8'), context);
    const {lettering, labelLimits} = context.MeteoMapPlaces;
    const phone = {x:378,y:367};
    let rule = labelLimits(phone, 11);
    assert.equal(rule.maxLabels, 6);
    assert.ok(labelLimits({x:280,y:240}, 11).maxLabels < rule.maxLabels);
    assert.ok(labelLimits({x:740,y:570}, 11).maxLabels > rule.maxLabels);
    for (const z of [12, 13, 14]) {
        const next = labelLimits(phone, z);
        assert.ok(next.maxLabels > rule.maxLabels);
        assert.ok(next.minDistance < rule.minDistance);
        rule = next;
    }
    for (const level of [5, 9, 10, 12, 14]) {
        const font = lettering(level, phone.x);
        assert.equal(font.weight, 400);
        assert.ok(font.size >= 10 && font.size <= 11);
    }
});

test('Sur le Salève à 3 km d’échelle, les six repères principaux restent visibles et les points évitent le zoom', async () => {
    const size = {x:378,y:367}, scale = 256 * 2**11, lat = 46.1215, lon = 6.22236;
    const northing = y => Math.asinh(Math.tan(y * Math.PI / 180)) * scale / (2 * Math.PI);
    function project([y,x]) {
        const px = Math.round(size.x/2 + (x-lon) * scale / 360);
        const py = Math.round(size.y/2 + northing(lat) - northing(y));
        return {x:px,y:py,distanceTo:p=>Math.hypot(px-p.x,py-p.y)};
    }
    const markers = [], controls = [];
    const container = {id:'obs-map',clientWidth:size.x,getBoundingClientRect:()=>({left:0,top:0}),
        querySelectorAll:sel=>sel==='.leaflet-control'?controls:[]};
    container.parentElement = container;
    const map = {createPane:()=>({style:{}}),attributionControl:{addAttribution(){}},on(){},whenReady:fn=>fn(),
        getZoom:()=>11,getSize:()=>size,getCenter:()=>({lng:lon}),getContainer:()=>container,
        latLngToContainerPoint:project,getBounds:()=>({getSouth:()=>46,getNorth:()=>46.24,getWest:()=>6.09,getEast:()=>6.36})};
    const context = {
        protomapsL:{PolygonSymbolizer:class{},LineSymbolizer:class{},leafletLayer:()=>({addTo(){}})},
        L:{layerGroup:()=>({addTo:()=>({clearLayers(){markers.length=0;}})}),divIcon:opts=>opts,
            marker:(coord,{icon})=>({addTo(){markers.push({point:project(coord),name:icon.html.textContent});return this;},on(){}})},
        document:{createElement:()=>({style:{},getContext:()=>({measureText:s=>({width:s.length*5.7})})})},
        requestAnimationFrame:fn=>{queueMicrotask(fn);return 1;},
        fetch:async url=>({ok:true,json:()=>JSON.parse(fs.readFileSync(path.join(directory,'../..',url),'utf8'))})
    };
    vm.runInNewContext(fs.readFileSync(path.join(directory,'../../map-places.js'),'utf8'),context);
    const refresh = context.MeteoMapPlaces.attach(map);
    await nextTurn();
    assert.deepEqual(markers.map(m=>m.name).sort(), ['Genève','Annemasse','Collonges-sous-Salève',
        'Grand Piton du Salève','Reignier-Ésery','La Roche-sur-Foron'].sort());
    const {x,y} = markers.find(m=>m.name==='Genève').point;
    controls.push({getBoundingClientRect:()=>({left:x-12,top:y-12,right:x+12,bottom:y+12})});
    refresh();
    await nextTurn();
    assert.ok(markers.length > 0 && markers.every(m=>m.name!=='Genève'));
    assert.ok(markers.every(({point:p})=>p.x>=4 && p.x<=size.x-4 && p.y>=4 && p.y<=size.y-4));
});

test('Le chiffre du village garde sa position entre les flocons et les noms, avant le remplissage de la grille',async()=>{
    const village=read(54)['45,6'].find(row=>row[0]==='Les Contamines-Montjoie');
    let flakeY=228,enabled=false;
    const flake={getBoundingClientRect:()=>({left:144,right:168,top:flakeY-12,bottom:flakeY+12}),querySelector:()=>null};
    const container={id:'obs-map',clientWidth:320,getBoundingClientRect:()=>({left:0,top:0}),
        querySelectorAll:sel=>sel.split(',').some(s=>s.trim()==='.resort-marker')?[flake]:[]};
    container.parentElement=container;
    const markers=[],bounds={getSouth:()=>45.8,getNorth:()=>45.84,getWest:()=>6.71,getEast:()=>6.74,equals:b=>b===bounds};
    const map={createPane:()=>({style:{}}),attributionControl:{addAttribution(){}},on(){},whenReady:fn=>fn(),
        getZoom:()=>12.5,getSize:()=>({x:320,y:300}),getContainer:()=>container,
        getCenter:()=>({lng:6.727}),getBounds:()=>bounds,latLngToContainerPoint:()=>({x:160,y:140})};
    const context={
        protomapsL:{PolygonSymbolizer:class{},LineSymbolizer:class{},leafletLayer:()=>({addTo(){}})},
        L:{layerGroup:()=>({addTo:()=>({clearLayers(){markers.length=0;}})}),divIcon:opts=>opts,
            marker:(coord,{icon})=>({addTo(){markers.push(icon);}})},
        document:{createElement:()=>({style:{},getContext:()=>({measureText:()=>({width:155})})})},
        requestAnimationFrame:fn=>{queueMicrotask(fn);return 1;},
        fetch:async url=>({ok:true,json:()=>url.endsWith('relief-places.json')?[]:{places:[village],packs:[]}})
    };
    vm.runInNewContext(fs.readFileSync(path.join(directory,'../../map-places.js'),'utf8'),context);
    const reading=[142,134,178,164]; // Slightly south of the town pin.
    let drawn,fills=0;
    const refresh=context.MeteoMapPlaces.attach(map,'tilePane',(_,occupied,touches)=>{
        if(!enabled)return;
        drawn=!occupied.some(box=>touches(box,reading));
        if(drawn)occupied.push(reading);
        return {boxes:drawn?[reading]:[],fillGaps(){
            fills++;
            assert.equal(markers.length,1);
            const style=markers[0].html.style;
            const x=160+parseFloat(style.left),y=140+parseFloat(style.top);
            const name=[x,y,x+155,y+parseFloat(style.lineHeight)];
            assert.equal(touches(name,occupied[0]),false);
            if(drawn)assert.equal(touches(name,reading),false);
        }};
    });
    await nextTurn();
    assert.equal(markers[0].className,'meteo-town');
    enabled=true;refresh.repaint();
    assert.equal(drawn,true);
    assert.equal(markers[0].html.textContent,village[0]);
    assert.match(markers[0].className,/at-value/);
    flakeY=140;refresh.repaint();
    assert.equal(drawn,false);
    assert.equal(markers[0].html.textContent,village[0]);
    assert.equal(fills,2);
});

test('Un appui sur le nom décalé dans le radar interroge le col, le sommet ou le lac à ses coordonnées exactes',async()=>{
    const relief=read('../relief-places');
    const names=['Col des Aravis','Mont Blanc','Lac d’Annecy','Col de la Faucille','Cormet de Roselend'];
    const points=names.map(name=>relief.find(row=>row[0]===name));
    assert.deepEqual(points[0].slice(1,3),[45.8723257,6.464888]);
    // IGN BD TOPO road vertices on D1005 and D925, checked against the
    // LiDAR HD ground heights (1320.54 and 1968.26 m, December 2026).
    assert.deepEqual(points[3].slice(1,3),[46.3700705,6.0185691]);
    assert.deepEqual(points[4].slice(1,3),[45.6913488,6.6906056]);
    const hits=[],markers=[];
    let target=points[0];
    const container={id:'map',clientWidth:360,getBoundingClientRect:()=>({left:0,top:0}),querySelectorAll:()=>[]};
    container.parentElement=container;
    const map={
        createPane:()=>({style:{}}),attributionControl:{addAttribution(){}},on(){},whenReady:fn=>fn(),
        getZoom:()=>12,getSize:()=>({x:360,y:360}),getContainer:()=>container,
        getCenter:()=>({lng:target[2]}),getBounds:()=>({getSouth:()=>target[1]-.001,getNorth:()=>target[1]+.001,
            getWest:()=>target[2]-.001,getEast:()=>target[2]+.001}),
        latLngToContainerPoint:()=>({x:180,y:180,distanceTo:()=>0}),
        fire:(type,data)=>hits.push([type,data.place,data.latlng.lat,data.latlng.lng])
    };
    const context={
        protomapsL:{PolygonSymbolizer:class{},LineSymbolizer:class{},leafletLayer:()=>({addTo(){}})},
        L:{layerGroup:()=>({addTo:()=>({clearLayers(){markers.length=0;}})}),divIcon:opts=>opts,
            latLng:([lat,lng])=>({lat,lng}),
            marker:(coord,opts)=>({opts,addTo(){markers.push(this);return this;},on(type,fn){this[type]=fn;}})},
        document:{createElement:()=>({style:{},getContext:()=>({measureText:s=>({width:s.length*7})})})},
        requestAnimationFrame:fn=>{queueMicrotask(fn);return 1;},
        fetch:async url=>({ok:true,json:()=>url.endsWith('relief-places.json')?relief:{places:[],packs:[]}})
    };
    vm.runInNewContext(fs.readFileSync(path.join(directory,'../../map-places.js'),'utf8'),context);
    const refresh=context.MeteoMapPlaces.attach(map,'base');
    for(const point of points){
        target=point;
        refresh();await nextTurn();
        const [marker]=markers;
        assert.equal(marker.opts.interactive,true);
        assert.equal(marker.opts.bubblingMouseEvents,false);
        marker.click({latlng:{lat:45.86,lng:6.42}});
        const [type,name,lat,lng]=hits.pop();
        assert.equal(type,'click');
        assert.equal(name,point[0]);
        assert.ok(Math.abs(lat-point[1])<1e-10&&Math.abs(lng-point[2])<1e-10);
    }
});

test('Sur le radar, les étangs ponctuels se distinguent des échos faibles',()=>{
    let rules;
    const context={protomapsL:{
        PolygonSymbolizer:class{constructor(options){Object.assign(this,options);}},LineSymbolizer:class{},
        leafletLayer:options=>({addTo(){rules=options.paintRules;}})
    }};
    vm.runInNewContext(fs.readFileSync(path.join(directory,'../../map-places.js'),'utf8'),context);
    function water(id){
        context.MeteoMapPlaces.basemap({getContainer:()=>({id})},'base');
        return rules.find(r=>r.dataLayer==='water_polygons').symbolizer.fill;
    }
    const radar=water('map'),other=water('obs-map');
    const pond={props:{kind:'water',way_area:123000}};
    assert.notEqual(radar(8,pond),other(8,pond));
    assert.equal(radar(13,pond),other(13,pond));
    for(const kind of ['water','glacier','river']){
        const lake={props:{kind,way_area:200000000}};
        assert.equal(radar(8,lake),other(8,lake));
    }
});
test('Le fond du radar réserve ses tuiles 2D avant le dessin et garde le rappel Leaflet', async () => {
    const order = [], coords = {z:10,x:528,y:364}, map = {createPane:()=>({style:{}}),getContainer:()=>({id:'obs-map'})};
    let layer;
    const canvas = {
        getContext(mode, options) {
            assert.equal(mode, '2d');
            assert.equal(options.willReadFrequently, true);
            order.push('contexte');
        }
    };
    const createTile = function (position, done) {
        assert.equal(this, layer);
        assert.equal(position, coords);
        queueMicrotask(() => { order.push('dessin'); done(null, canvas); });
        return canvas;
    };
    const context = {
        protomapsL:{PolygonSymbolizer:class {}, LineSymbolizer:class {},
            leafletLayer:() => ({createTile,addTo(target){ assert.equal(target, map); layer=this; }})}
    };
    vm.runInNewContext(fs.readFileSync(path.join(directory, '../../map-places.js'), 'utf8'), context);
    context.MeteoMapPlaces.basemap(map, 'base');
    assert.equal(layer.createTile.length, 2);
    const tile = layer.createTile(coords, (err, drawn) => {
        assert.equal(err, null);
        assert.equal(drawn, canvas);
        order.push('prête');
    });
    assert.equal(tile, canvas);
    await nextTurn();
    assert.deepEqual(order, ['contexte','dessin','prête']);
    context.MeteoMapPlaces.basemap(map, 'tilePane');
    assert.equal(layer.createTile, createTile);
});
