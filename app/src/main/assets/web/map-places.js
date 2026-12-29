/* Shared cartography for the radar, observations and snow maps. */
(function (root) {
    'use strict';
    const files = new Map();
    // Work in CSS pixels. A denser screen should not produce more names.
    // Level is the first zoom at which the gazetteer admits this place.
    function lettering(level, width) {
        const size = level <= 6 ? 11 : level <= 9 ? 10.5 : 10;
        return {size:size + (width >= 600 ? 1 : 0), weight:400};
    }
    function labelLimits(size, zoom) {
        const detail = Math.min(1, Math.max(0, (zoom - 11) / 3));
        return {
            minDistance:92 - 40 * detail,
            maxLabels:Math.max(1, Math.ceil(size.x * size.y / (23500 - 12500 * detail)))
        };
    }

    function loadFile(key) {
        if (!files.has(key)) {
            const request = fetch(key==='relief'?'assets/relief-places.json':'assets/places/' + key + '.json').then(response => {
                if (!response.ok) throw Error('Noms de lieux indisponibles');
                return response.json();
            }).catch(error => { files.delete(key); throw error; });
            files.set(key, request);
        }
        return files.get(key);
    }

    function basemap(map, pane) {
        const {leafletLayer, PolygonSymbolizer, LineSymbolizer} = protomapsL;
        const polygon = (dataLayer, fill) => ({dataLayer, symbolizer: new PolygonSymbolizer({fill})});
        const line = (dataLayer, color, width) => ({
            dataLayer, symbolizer: new LineSymbolizer({color, width, lineJoin:'round', lineCap:'round'})
        });
        const greens = new Set(['wood', 'forest', 'park', 'nature_reserve', 'grass', 'meadow', 'orchard']);
        const major = new Set(['motorway', 'trunk', 'primary']);
        const radar=pane==='base'&&map.getContainer?.().id==='map';
        function water(z,f){
            if(f.props.kind==='glacier')return '#e8eeed';
            // A pond the size of one radar dot should not look like rain.
            // Use the area of the whole feature, not the clipped tile.
            const area=f.props.way_area;
            const small=radar&&f.props.kind==='water'&&z<=10&&area>0&&area*4**(z-8)<3200000;
            return small?'#aab9ba':'#68aec4';
        }
        const rules = [
            polygon('land', (z, f) => greens.has(f.props.kind) ? '#d5dfd4' : '#e1e4dc'),
            polygon('ocean', '#91c3d4'),
            polygon('water_polygons', water),
            line('water_lines', '#80b4c5', z => z < 11 ? 0.8 : 1.4),
            polygon('buildings', '#d5d6cf'),
            {...line('streets', '#d1d1c9', z => z < 10 ? 0.6 : 1.1),
                filter:(z, f) => !major.has(f.props.kind)},
            {...line('streets', '#c0b5a0', z => z < 9 ? 0.85 : 1.65),
                filter:(z, f) => major.has(f.props.kind)},
            {...line('boundaries', '#969b9f', (z, f) => +f.props.admin_level <= 2 ? 1.2 : 0.65),
                filter:(z, f) => Number(f.props.admin_level) <= (z < 7 ? 2 : 6)}
        ];
        // Keep roads, rivers and buildings usable for placing the cursor
        // even in the middle of an opaque weather field. Draw the vector
        // tiles only once, without a solid land fill on the local maps.
        const preview=map.getContainer?.().id==='local-map';
        if(preview){
            rules.splice(0,rules.length,
                polygon('land',(z,f)=>greens.has(f.props.kind)?'#2a4b46':'#344955'),
                polygon('ocean','#1f6181'),polygon('water_polygons','#2d7294'),
                line('water_lines','#68afcd',1),
                {...line('streets','#8e9da2',.8),filter:(z,f)=>major.has(f.props.kind)},
                {...line('boundaries','#b1bec388',.9),filter:(z,f)=>Number(f.props.admin_level)<=2});
        }
        const surface=pane==='tilePane';
        if(surface){
            pane='landmarks';
            const landmarks=map.createPane(pane);
            landmarks.style.zIndex=map.getContainer().id==='obs-map'?327:314;
            landmarks.style.pointerEvents='none';
            rules.splice(0,rules.length,
                polygon('land',(z,f)=>greens.has(f.props.kind)?'rgba(53,115,75,.055)':'transparent'),
                polygon('water_polygons',(z,f)=>f.props.kind==='glacier'?'rgba(246,254,255,.11)':'rgba(24,128,168,.51)'),
                line('water_lines','rgba(32,119,164,.57)',z=>z<11?.55:1.35),
                {...polygon('buildings','rgba(50,66,79,.30)'),filter:z=>z>=15},
                {...line('streets','rgba(55,74,85,.30)',z=>z<14?.65:1.15),filter:(z,f)=>z>=12&&!major.has(f.props.kind)},
                {...line('streets','rgba(96,73,55,.38)',z=>z<11?.67:z<15?1.35:2),filter:(z,f)=>major.has(f.props.kind)},
                {...line('boundaries','rgba(61,74,89,.54)',(z,f)=>+f.props.admin_level<=2?1.1:.6),
                    filter:(z,f)=>Number(f.props.admin_level)<=(z<7?2:6)}
            );
        }
        const layer = leafletLayer({
            url:'https://vector.openstreetmap.org/shortbread_v1/{z}/{x}/{y}.mvt',
            pane, maxDataZoom:14, levelDiff:1, backgroundColor:surface?'transparent':preview?'#344955':'#eff0e9',
            paintRules:rules, labelRules:[], updateWhenIdle:true,
            attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        });
        // The vector tile renderer draws many paths asynchronously. Ask
        // for a CPU-backed tile before the first path, leaving the GPU
        // available for the radar and cloud animations during zooms.
        const createTile = layer.createTile;
        if (pane === 'base' && typeof createTile === 'function') {
            layer.createTile = function(coords, done) {
                const tile = createTile.call(this, coords, done);
                tile.getContext?.('2d', {willReadFrequently:true});
                return tile;
            };
        }
        layer.addTo(map);
    }

    function detailCells(bounds) {
        const cells = new Map();
        const south = Math.max(-85, Math.floor(bounds.getSouth()));
        const north = Math.min(85, Math.floor(bounds.getNorth()));
        const west = Math.floor(bounds.getWest());
        const east = Math.min(west + 359, Math.floor(bounds.getEast()));
        for (let lat = south; lat <= north; lat++) {
            for (let lon = west; lon <= east; lon++) {
                const x = ((lon + 180) % 360 + 360) % 360 - 180;
                const pack = Math.floor((lat + 90) / 30) * 12 + Math.floor((x + 180) / 30);
                if (!cells.has(pack)) cells.set(pack, []);
                cells.get(pack).push(lat + ',' + x);
            }
        }
        return cells;
    }

    async function placesIn(bounds, details) {
        const overview = await loadFile('overview');
        const entries = details ? [...detailCells(bounds)].filter(([key]) => overview.packs.includes(key)) : [];
        const chunks = await Promise.all(entries.map(async ([key, ids]) => {
            const pack = await loadFile(key).catch(() => ({}));
            return ids.flatMap(cell => pack[cell] || []);
        }));
        return overview.places.concat(...chunks);
    }

    const touches = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    const compare = (a, b) => a[3] - b[3] || b[4] - a[4] || a[1] - b[1] || a[2] - b[2];

    function attach(map, basePane = 'tilePane', addValues, townReading, inspectTowns, customLabels) {
        basemap(map, basePane);
        const pane = map.createPane('townNames');
        pane.style.zIndex = '450';
        pane.style.pointerEvents = 'none';
        const labels = L.layerGroup().addTo(map);
        const measure = document.createElement('canvas').getContext('2d');
        let raf = 0, revision = 0;
        map.attributionControl.addAttribution('Lieux : <a href="https://geo.api.gouv.fr/">Étalab</a>, <a href="https://www.geonames.org/">GeoNames</a>');

        function draw(rows, zoom, bounds) {
            const container = map.getContainer(), size = map.getSize();
            if (!container.clientWidth || !size.y) return;
            const origin = container.getBoundingClientRect(), center = map.getCenter().lng;
            const occupied = Array.from(container.querySelectorAll('.leaflet-control')).map(el => {
                const b = el.getBoundingClientRect();
                return [b.left-origin.left-3, b.top-origin.top-3, b.right-origin.left+3, b.bottom-origin.top+3];
            });
            const wrapper = container.parentElement;
            for (const button of wrapper.querySelectorAll('.obs-center, #recenter, #radar-badge, #radar-cloud-status, #retry-radar')) {
                const b = button.getBoundingClientRect();
                if (!b.width) continue;
                // Reserve space for the longer satellite timestamp throughout
                // playback, without moving town names whenever the time changes.
                const width = button.id === 'radar-cloud-status' ? Math.max(b.width, Math.min(132, size.x*.46)) : b.width;
                occupied.push([b.right-origin.left-width-2,b.top-origin.top-2,b.right-origin.left+2,b.bottom-origin.top+2]);
            }
            // A ski-station marker stays tappable and its icon cannot cover a town name.
            const resortBoxes = [];
            for (const marker of container.querySelectorAll('.resort-marker, .cam-pin')) {
                const b = marker.getBoundingClientRect();
                const count = marker.querySelector('b')?.getBoundingClientRect();
                resortBoxes.push([b.left-origin.left-2,(count||b).top-origin.top-3,(count||b).right-origin.left+3,b.bottom-origin.top+2]);
            }
            occupied.push(...resortBoxes);
            const south = bounds.getSouth(), north = bounds.getNorth(), west = bounds.getWest(), east = bounds.getEast();
            const nearby = [], custom = customLabels?.();
            for (const row of rows) {
                const lat = row[1] / 10000, lng = row[2] / 10000;
                if ((!custom && row[3] > zoom) || lat < south || lat > north) continue;
                const wrapped = lng + 360 * Math.round((center - lng) / 360);
                if (wrapped >= west && wrapped <= east) nearby.push(row);
            }
            nearby.sort(compare);
            labels.clearLayers();
            // Some views lay out the symbol and the town as a single tappable unit.
            if (custom && custom(labels, nearby, occupied, touches)) return;
            const anchors = [], nameBoxes = [];
            // Keep open space for the weather field. Higher zooms admit smaller, closer towns.
            const {minDistance,maxLabels} = labelLimits(size,zoom);
            // Reserve station readings first, then the main landmarks.
            // Less important labels share the space left by the grid.
            const values = addValues?.(labels, occupied, touches);
            let fill = values?.fillGaps;
            for (const row of nearby) {
                if (row[3] > zoom) continue;
                if (anchors.length === 4 && fill) { fill(); fill = null; }
                if (anchors.length >= maxLabels) break;
                const [name, y, x, level] = row, lng = x / 10000;
                const coord = [y / 10000, lng + 360 * Math.round((center - lng) / 360)];
                const point = map.latLngToContainerPoint(coord), px = point.x, py = point.y;
                if (px<4 || py<4 || px>size.x-4 || py>size.y-4) continue;
                if (anchors.some(anchor => point.distanceTo(anchor) < minDistance)) continue;
                const pin = [px-4,py-4,px+4,py+4];
                // Omit the town dot under a reading or a resort shortcut.
                // Only the name can move. Both markers keep their coordinates.
                const atValue = !row[5] && values && (values.boxes.find(box => touches(box,pin)) ||
                    resortBoxes.find(box => touches(box,pin)));
                if (nameBoxes.some(box => touches(box,pin))) continue;
                // Without readings the small dot can sit right next to a control, never underneath.
                if (!atValue && occupied.some(box => values ? touches(box,pin) :
                    px>box[0] && px<box[2] && py>box[1] && py<box[3])) continue;
                const {size:fontSize, weight} = lettering(level,size.x);
                measure.font = (row[5] ? 'italic ' : '') + weight + ' ' + fontSize + 'px system-ui, sans-serif';
                const reading = !row[5] && townReading?.(coord);
                const line = fontSize + 3;
                const w = Math.max(reading ? 50 : 0, Math.ceil(measure.measureText(name).width));
                const h = line + (reading ? 23 : 0);
                const offsets = [[7,-h/2],[-7-w,-h/2],[-w/2,-h-6],[-w/2,6],[15,-h/2],[-15-w,-h/2]];
                if (atValue) {
                    const [left,top,right,bottom] = atValue;
                    offsets.push([right-px+7,-h/2],[left-px-w-7,-h/2],[-w/2,bottom-py+5],[-w/2,top-py-h-5]);
                } else if (values) offsets.push([-w/2,21],[-w/2,-h-21]);
                // Near the radar controls a long name may fit diagonally.
                if (container.id === 'map') offsets.push([-w-5,-h-6],[5,-h-6],[-w-5,6],[5,6]);
                for (const [dx, dy] of offsets) {
                    const box = [px+dx-7,py+dy-5,px+dx+w+7,py+dy+h+5];
                    if (box[0]<1 || box[1]<1 || box[2]>size.x-1 || box[3]>size.y-1 || occupied.some(b => touches(box,b))) continue;
                    const span = document.createElement('span');
                    span.textContent = name;
                    Object.assign(span.style,{left:dx+'px',top:dy+'px',fontSize:fontSize+'px',
                        fontWeight:String(weight),lineHeight:line+'px'});
                    if (reading) {
                        span.style.width = w+'px';
                        span.style.textAlign = 'center';
                        const badge = document.createElement('b');
                        badge.className = 'town-temperature';
                        badge.textContent = reading;
                        span.append(badge);
                    }
                    // A long offset name can sit several kilometres away from
                    // its pass at radar scale. Inspect the feature itself.
                    const kind=row[5],interactive=!!reading||!!inspectTowns?.()||!!kind&&(container.id==='obs-map'||container.id==='map');
                    const icon = L.divIcon({className:'meteo-town'+(kind?' meteo-'+kind:'')+(atValue?' at-value':''), iconAnchor:[0,0], iconSize:[0,0], html:span});
                    const marker=L.marker(coord,{pane:'townNames',icon,keyboard:interactive,interactive,bubblingMouseEvents:false,alt:reading?name+' '+reading:name}).addTo(labels);
                    if(interactive)marker.on('click',()=>map.fire('click',{latlng:L.latLng(coord),place:name}));
                    occupied.push(box, pin);
                    nameBoxes.push(box);
                    anchors.push(point);
                    break;
                }
            }
            fill?.();
        }

        let layout;
        async function refresh() {
            const id = ++revision;
            const zoom = map.getZoom(), bounds = map.getBounds();
            const rows = await placesIn(bounds, zoom >= 8);
            const radar=map.getContainer().id==='map';
            if(zoom>=(radar?10:9)){
                const points=await loadFile('relief').catch(()=>[]);
                for(const [name,lat,lon,kind,rank] of points){
                    const minZoom=[0,9,10,11.5,13][rank];
                    rows.push([name,lat*10000,lon*10000,minZoom,50000,kind]);
                }
            }
            if (id !== revision) return;
            if (addValues) layout = {rows, zoom, bounds};
            draw(rows, zoom, bounds);
        }
        function schedule() {
            if (raf) return;
            raf = requestAnimationFrame(() => { raf = 0; refresh().catch(() => {}); });
        }
        // A sharper elevation tile can arrive between two frames. Repaint
        // the labels in the same frame as the raster when the view is fixed.
        if (addValues) schedule.repaint = () => {
            if (layout && layout.zoom === map.getZoom() && layout.bounds.equals(map.getBounds())) {
                draw(layout.rows, layout.zoom, layout.bounds);
            } else schedule();
        };
        map.on('moveend zoomend resize', schedule);
        map.whenReady(schedule);
        return schedule;
    }
    root.MeteoMapPlaces = {attach, basemap, placesIn, lettering, labelLimits};
})(globalThis);
