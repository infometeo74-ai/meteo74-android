const test=require('node:test');
const assert=require('node:assert/strict');
const field=require('../app/src/main/assets/web/radar-cloud-field.js');
const radar=require('../app/src/main/assets/web/radar-clouds.js');
const area={width:7,height:1,meters:600,bbox:'450000,5500000,994000,6044000'};
const stamp=hour=>Date.parse('2026-12-20T'+hour+':00Z')/1000;
const row=rgb=>Uint8ClampedArray.from(rgb.flatMap(c=>[...c,255]));
const white=[255,255,255],land=[0,192,0],sea=[0,0,255];
const day=field.daylight(area,stamp('11:00')),night=field.daylight(area,stamp('02:00'));

test('La rampe est transparente en ciel clair, blanche au milieu et grise sans jamais masquer la carte',()=>{
    const pixels=field.paint(Uint8Array.from({length:256},(_,i)=>i));
    const at=i=>Array.from(pixels.slice(i*4,i*4+4));
    assert.deepEqual(at(0),[0,0,0,0]);
    assert.ok(at(10)[3]>0&&at(10)[3]<12);
    assert.deepEqual(at(128).slice(0,3),white);
    assert.ok(at(232)[0]<at(180)[0]&&at(232)[2]<180);
    let alpha=0;
    for(let i=0;i<256;i++){
        const point=at(i);
        assert.ok(point[3]>=alpha&&point[3]<=191);
        alpha=point[3];
    }
    assert.ok(alpha>165);
});

test('Le jour, le sol et les lacs restent clairs et la signature neige est fortement atténuée',()=>{
    const mask=row([land,sea,white,white,white,white,white]);
    const texture=row([white,white,[15,235,18],[105,50,80],[130,140,110],[230,245,80],[25,236,231]]);
    const d=field.density(mask,texture,null,false,day,area,()=>{});
    assert.deepEqual([...d.slice(0,2)],[0,0]);
    assert.ok(d[2]<30&&d[3]<40&&d[4]>100&&d[4]<150&&d[5]>220&&d[6]>220);
    assert.ok(field.paint(d)[4*2+3]<12);
    assert.throws(()=>field.density(new Uint8Array(28),texture,null,false,day,area,()=>{}));
});

test('Les indices infrarouges sont masqués et progressifs, y compris en mode dégradé',()=>{
    const mask=row([land,sea,white,white,white,white,white]);
    const thermal=row([white,white,[70,0,90],[90,0,90],[130,0,90],[160,0,90],[180,0,90]]);
    for(const mono of [true,false]){
        const d=field.density(mask,null,thermal,mono,night,area,()=>{});
        assert.deepEqual([...d.slice(0,2)],[0,0]);
        for(let i=2;i<d.length;i++)assert.ok(d[i]>d[i-1]);
    }
});

test('Le crépuscule est local, y compris sur une vue Europe à cheval sur le jour et la nuit',()=>{
    assert.ok(day.day&&!day.night&&night.night&&!night.day);
    const wide={...area,bbox:'-2200000,5600000,3700000,6200000',width:60};
    const dawn=field.daylight(wide,stamp('07:30'));
    assert.ok(dawn.day&&dawn.night&&dawn.weight.some(w=>w>0&&w<255));
    assert.equal(dawn.weight[0],0);
    assert.equal(dawn.weight.at(-1),255);
});

test('La projection transporte l’indice brut sans inverser le mouvement des nuages gris',()=>{
    const depth=Uint8Array.from({length:256},(_,i)=>i);
    const encoded=field.encode(depth);
    assert.deepEqual(field.decode(encoded),depth);
    for(let i=1;i<256;i++)assert.ok(encoded[4*i+3]>encoded[4*i-1]);
});

test('Masques et mesures restent sur la même grille, à cinq minutes au plus',()=>{
    assert.equal(radar.period('clouds'),600);
    const v={z:9,left:67580,top:46080,cssW:500,cssH:630};
    assert.deepEqual(radar.area(v,'clouds'),radar.area(v,'rgb_geocolour'));
    for(let time=stamp('00:00');time<stamp('23:59');time+=600){
        const mask=radar.maskTime(time);
        assert.ok(!(mask%900)&&Math.abs(mask-time)<=300);
    }
    for(const band of ['rgb_fog','rgb_cloudtype']){
        assert.equal(new URL(radar.url(area,band,stamp('10:10'))).searchParams.get('LAYERS'),'mtg_fd:'+band);
    }
    assert.throws(()=>radar.url(area,'clouds',stamp('10:10')));
});
