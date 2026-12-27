const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const catalog=require('../app/src/main/assets/web/webcam-catalog');
const photos=require('../app/src/main/assets/web/places-data');
const PlacePhoto=require('../app/src/main/assets/web/places-photo');
const {normalizeSearch}=require('../app/src/main/assets/web/core');
const src=fs.readFileSync(require.resolve('../app/src/main/assets/web/webcams'),'utf8');
const commune=name=>({place:PlacePhoto.search(name)[0]});

function setup(source=catalog){
    const nodes=new Map();
    function $(id){
        if(!nodes.has(id))nodes.set(id,{
            value:'',children:[],innerHTML:'',hidden:true,addEventListener(){},querySelectorAll:()=>[],
            replaceChildren(){this.innerHTML='';}
        });
        return nodes.get(id);
    }
    const root={document:{hidden:false},PlacePhoto};
    vm.runInNewContext(src,root);
    const gallery=root.MeteoWebcams.create({$,catalog:source,normalize:normalizeSearch,icon:()=>'',escape:s=>s});
    const section=$('detail-cameras'),grid=$('detail-camera-grid');
    function preview(entry){
        gallery.placePreview(entry);
        const cameras=[...grid.innerHTML.matchAll(/data-camera="(\d+)"/g)].map(m=>source.cameras[Number(m[1])]);
        assert.equal(section.hidden,!cameras.length);
        return cameras;
    }
    return {$,gallery,section,grid,preview};
}

test('À proximité, deux premières communes, distances croissantes et aucun lieu répété',()=>{
    const {preview,grid,gallery,$,section}=setup();
    const around=preview(commune('Reignier'));
    assert.equal(around.length,6);
    assert.deepEqual(around.slice(0,2).map(c=>c.town),['Étrembières','Salève']);
    assert.equal(around.length,new Set(around.map(c=>c.town)).size);
    assert.match(grid.innerHTML,/cam-distance">5,\d km/);
    assert.doesNotMatch(grid.innerHTML,/Station de ski/);
    grid.scrollLeft=150;
    gallery.suspend();
    preview(commune('Reignier'));
    assert.equal(grid.scrollLeft,150);
    assert.deepEqual(preview(commune('Pers-Jussy')).slice(0,2).map(c=>c.town),['La Chapelle-Rambaud','La Roche-sur-Foron']);
    assert.equal(grid.scrollLeft,0);
    gallery.leave();
    assert.equal(section.hidden,true);
    assert.equal(grid.innerHTML,'');
    assert.equal($('cam-grid').innerHTML,'');
});

test('Une webcam locale, un secteur ou une station déjà desservis excluent les propositions voisines',()=>{
    const {preview}=setup();
    for(const name of ['Annecy','La Roche-sur-Foron','Megève','Chamonix','Thonon','Genève','Taninges','Arâches-la-Frasse',
        'La Muraz','Monnetier-Mornex','Fillière','Glières-Val-de-Borne','Verchaix','Sciez']){
        assert.deepEqual(preview(commune(name)),[],name);
    }
    assert.deepEqual(preview({place:{name:'La Roche sur Foron',latitude:46.067,longitude:6.309}}),[]);
    assert.deepEqual(preview({place:{name:'Site',latitude:46.128,longitude:6.18},station:{id:'fond-la-chapelle-rambaud'}}),[]);
    const onlyLive={town:'Reignier-Ésery',lat:46.13,lon:6.27,area:'Genevois',title:'Le village',live:{}};
    assert.deepEqual(setup({cameras:[onlyLive,...catalog.cameras]}).preview(commune('Reignier')),[]);
});

test('Toutes les communes sans caméra reçoivent uniquement des vues distinctes à moins de 20 km',()=>{
    const {preview}=setup();
    let covered=0;
    for(const item of photos.items){
        const [longitude,latitude]=item.point;
        const cameras=preview({townCode:item.code,place:{name:item.name,latitude,longitude}});
        if(!cameras.length){covered++;continue;}
        assert.ok(cameras.length<=6);
        assert.equal(new Set(cameras.map(c=>c.town)).size,cameras.length);
        let last=0;
        for(const c of cameras){
            const dy=(c.lat-latitude)*Math.PI/180,dx=(c.lon-longitude)*Math.PI/180;
            const km=Math.hypot(dy,dx*Math.cos((c.lat+latitude)*Math.PI/360))*6371;
            assert.ok(km<=20.001&&km>=last-.001,item.name+' · '+c.town);
            last=km;
        }
    }
    assert.equal(covered,82);
});

test('Aucune proposition sans commune identifiée ou en dehors de la couverture',()=>{
    const {preview}=setup();
    assert.deepEqual(preview(null),[]);
    assert.deepEqual(preview({place:{name:'Ma position',latitude:46.13,longitude:6.27}}),[]);
    assert.deepEqual(preview({place:{name:'Paris',latitude:48.86,longitude:2.35}}),[]);
    assert.deepEqual(preview({place:{name:'Annecy',latitude:NaN,longitude:6.1}}),[]);
});
