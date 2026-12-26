const test=require('node:test');
const assert=require('node:assert/strict');
const api=import('../supabase/functions/meteo74-neige/aravis.mjs');
const now=Date.UTC(2026,11,20,10);
const el=(textContent='',fields={},lists={},attrs={})=>({
    textContent,querySelector:key=>fields[key]??null,querySelectorAll:key=>lists[key]??[],
    getAttribute:key=>attrs[key]??null
});

test('Grand Massif keeps the sector, ski difficulty and measured zero, discards last winter’s snow',async()=>{
    const {aravis}=await api;
    const run=el('',{'.TracksInfos-item--name':{...el('Érable'),className:'TracksInfos-item--name green'},
        '.TracksInfos-item--status':el('Prévision'),'.TracksInfos-item--time':el('09:00 / 16:00')});
    const sector=el('',{'.TracksInfos-sector--name':el('Aujon')},{'.TracksInfos-list.trails .TracksInfos-item':[run]});
    const tracks=el('',{'.TracksInfos-today':el('aujourd’hui')},{
        '.TracksInfos-sector':[sector],'.TracksInfos-total.trails .TracksInfos-total--row':[el('0 | 1')]
    });
    const snow=(amount,stamp)=>el('',{'.WeatherNow-date':el('Dimanche 20 décembre'),
        '.WeatherNow-snow.height .WeatherNow-snow--data':el(amount),
        '.WeatherNow-snow.date .WeatherNow-snow--data':el(stamp),
        '.WeatherNow-snow.last .WeatherNow-snow--data':el('2 cm')});
    const read=async url=>url.includes('tracks-infos')?tracks:url.endsWith('forum')?snow('0 cm','17 décembre'):snow('4 cm','2 mars');
    const r=await aravis('flaine',read,null,null,now);
    assert.deepEqual(r.trails,{open:0,total:1,planned:1});
    assert.deepEqual(r.routes,[{type:'trails',name:'Érable',status:'planned',sector:'Aujon',difficulty:'green',hours:'09:00 – 16:00'}]);
    assert.deepEqual(r.snow,[{name:'Forum',altitude:1600,cm:0,lastSnowDate:'2026-12-17',lastSnowCm:2}]);
    assert.equal(r.dateKind,'consulted');
    const inconsistent=el('',{'.TracksInfos-today':el('aujourd’hui')},{
        '.TracksInfos-sector':[sector],'.TracksInfos-total.trails .TracksInfos-total--row':[el('1 | 1')]
    });
    const checked=await aravis('flaine',async()=>inconsistent,null,null,now);
    assert.deepEqual(checked.trails,{open:0,total:1,planned:1,listed:true});
    const missing=async url=>{if(url.includes('tracks-infos'))throw Error('offline');return snow('0 cm','');};
    assert.equal(await aravis('flaine',missing,null,null,now),null);
});

test('La Clusaz and Manigod separate alpine and Nordic runs and retain the publisher’s Paris timestamp',async()=>{
    const {aravis}=await api;
    const title=(tagName,t)=>({tagName,...el(t)});
    const sector=(name,status)=>({...el('',{'.data__sector--title':el(name)},{
        '.data__item':[el('',{'.data__name':el(name),'.data__status':el(status)})]}),
        classList:{contains:s=>s==='data__sector'}});
    const root={children:[
        title('H4','La Clusaz'),title('H5','Ski alpin'),sector('Balme','Ouvert'),
        title('H5','Ski de fond'),sector('Les Confins Nordique','Fermé'),sector('Beauregard Nordique','Ouvert'),
        title('H4','Manigod'),title('H5','Ski alpin'),sector('Merdassier','Retardé')
    ]};
    const parse=()=>({document:el('',{'.lumiplan-data':root})});
    const read=(id,generated_at='2026-12-20 09:00:13')=>aravis(id,{json:async()=>({generated_at,widgets:{full_trails:'html'}})},null,parse,now);
    const alpine=await read('la-clusaz');
    assert.equal(alpine.publishedAt,'2026-12-20T08:00:13.000Z');
    assert.deepEqual(alpine.routes.map(r=>r.name),['Balme']);
    assert.deepEqual((await read('manigod')).routes.map(r=>r.status),['delayed']);
    assert.deepEqual((await read('fond-les-confins')).trails,{open:0,total:1,listed:true});
    assert.deepEqual((await read('fond-plateau-de-beauregard')).trails,{open:1,total:1,listed:true});
    assert.equal((await read('la-clusaz','2026-12-19 18:05:12')).date,'2026-12-19');
    assert.equal(await read('la-clusaz','2026-12-18 17:59:07'),null);
    assert.equal(await read('la-clusaz','2026-12-20 15:00:00'),null);
});

test('Le Grand-Bornand separates preparation from confirmed openings and preserves unknown lift states',async()=>{
    const {aravis}=await api;
    const tab=el('Ski alpin',{},{},{href:'#alpin'});
    const group=(kind,labels)=>el('',{'.sector-sub-header .title':el(kind)},{
        '.sector-content .item':labels.map((label,i)=>el('',{'.title':el('Parcours '+i),'.status':el(label)}))
    });
    const sector=el('',{'.sector-name':el('Mont-Lachat')},{'.info-content':[
        group('Pistes',['Ouverte','En préparation','Fermée']),group('Remontées mécaniques',['NC'])
    ]});
    const block=el('',{'.snowflake-last-modified':el('20 décembre 2026 à 09:20')},{
        '.snowflake-sector-single':[sector],'.snowdepth-levels .value':[el('100 cm',{},{},{'w-tooltip-up':'2100m'})]
    });
    const read=async()=>({...el('',{}, {'a[href^="#"]':[tab]}),getElementById:()=>el('',{'.woody-component-snowflake':block})});
    const r=await aravis('le-grand-bornand',read,null,null,now);
    assert.deepEqual(r.trails,{open:1,total:3,planned:1,listed:true});
    assert.equal(r.lifts,null);
    assert.deepEqual(r.snow,[{name:'Mont-Lachat',altitude:2100,cm:100}]);
    assert.equal(r.publishedAt,'2026-12-20T08:20:00.000Z');
    assert.equal(await aravis('fond-le-grand-bornand',read,null,null,now),null);
    const withVillage=date=>async url=>url.endsWith('/meteo-neige/')?el('',{},{
        '[data-snowflake-live="last-modified"]':[el(date)],
        '.snowdepth-levels .value':[el('10cm',{},{},{'w-tooltip-down':'1000m'})]
    }):read();
    const current=await aravis('le-grand-bornand',withVillage('20 décembre 2026'),null,null,now);
    assert.deepEqual(current.snow.at(-1),{name:'Village',altitude:1000,cm:10});
    const old=await aravis('le-grand-bornand',withVillage('19 décembre 2026'),null,null,now);
    assert.deepEqual(old.snow,r.snow);
});

test('Praz de Lys – Sommand joins live statuses by id and excludes unrelated activities',async()=>{
    const {aravis}=await api;
    const map={id:'1a73be55-4c08-4ded-b858-2d63fa4624e7',name:'praz-de-lys-sommand',season:'WINTER'};
    const catalog={resorts:[{sectors:[{name:'Sommand',itemIds:['0','1','2','3']}]}],
        items:['DOWNHILL_SKIING','CROSS_COUNTRY_SKIING','PEDESTRIAN',null].map((trailType,id)=>({
            data:{type:trailType?'TRAIL':'LIFT',name:'Circuit '+id,id,trailType,trailLevel:'BLUE',
                openingTimesTheoretic:[{beginTime:'09:00',endTime:'16:10'}]}
        }))};
    const live={items:[{id:2,openingStatus:'OPEN'},{id:1,openingStatus:'FORECAST'},
        {id:0,openingStatus:'CLOSED',operating:true},{id:3,openingStatus:'OPEN'}]};
    const read={json:async url=>url.includes('/name/')?map:url.includes('dynamicPoiData')?live:catalog};
    const alpin=await aravis('praz-de-lyssommand',read,null,null,now);
    assert.deepEqual(alpin.routes.map(r=>r.status),['closed','open']);
    assert.equal(alpin.routes[0].difficulty,'blue');
    assert.equal(alpin.routes[0].sector,'Sommand');
    assert.equal(alpin.routes[1].hours,'09:00 – 16:10');
    const nordic=await aravis('fond-praz-de-lyssommand',read,null,null,now);
    assert.deepEqual(nordic.trails,{open:0,total:1,planned:1,listed:true});
    assert.equal(nordic.lifts,null);
    live.items.pop();
    assert.equal((await aravis('praz-de-lyssommand',read,null,null,now)).lifts,null);
    map.season='SUMMER';
    assert.equal(await aravis('praz-de-lyssommand',read,null,null,now),null);
});
