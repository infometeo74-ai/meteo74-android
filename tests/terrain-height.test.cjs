const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const TerrainHeight=require('../app/src/main/assets/web/terrain-height.js');
const proj4=require('../app/src/main/assets/web/vendor/proj4.js');
const result=(...z)=>({elevations:z.map(z=>({z}))});
const api=(fetchJSON)=>TerrainHeight.create({fetchJSON,proj4});

test('Le navigateur expose TerrainHeight sans dépendance CommonJS',()=>{
    const ctx={};
    vm.runInNewContext(fs.readFileSync(require.resolve('../app/src/main/assets/web/terrain-height.js'),'utf8'),ctx);
    assert.equal(typeof ctx.TerrainHeight.create,'function');
});

test('Une seule requête IGN pour le point et les quatre voisins distants de 5 m',async()=>{
    const calls=[];
    const service=api(async (url,signal,timeout)=>{
        calls.push({url,signal,timeout});
        return result(482.79,482.76,482.86,482.97,482.8);
    });
    const data=await service.read(46.1333,6.26667);
    assert.equal(data.source,'IGN LiDAR HD');
    assert.equal(data.z,482.79);
    assert.equal(data.step,.5);
    assert.ok(Math.abs(data.slope-1.25116)<.00001);
    assert.ok(Math.abs(data.aspect-344.0546)<.0001);
    assert.deepEqual(await service.read(46.1333,6.26667),data);
    assert.equal(calls.length,1);
    const [{url,signal,timeout}]=calls,q=new URL(url).searchParams;
    assert.ok(timeout>0&&timeout<=12000);
    assert.equal(signal.aborted,false);
    assert.equal(q.get('resource'),'ign_lidar_hd_mnt_multi_wld');
    const coords=k=>q.get(k).split('|').map(Number);
    assert.deepEqual(coords('lon'),[6.26667,6.26667,6.2667347,6.26667,6.2666053]);
    assert.deepEqual(coords('lat'),[46.1333,46.133345,46.1333,46.133255,46.1333]);
});

test('Une exposition descendante va du nord vers l’est dans le sens horaire',async()=>{
    for(const [alt,expected] of [
        [[995,1000,1005,1000],0],[[1000,995,1000,1005],90],
        [[1005,1000,995,1000],180],[[1000,1005,1000,995],270]
    ]){
        const {aspect,slope}=await api(async()=>result(1000,...alt)).read(46,6.5);
        assert.equal(slope,45);
        assert.equal(aspect,expected);
    }
});

test('Sans pente significative, pas d’exposition. Sans voisin fiable, garder seulement l’altitude.',async()=>{
    const level=await api(async()=>result(481,481,481,481,481)).read(46,6.5);
    assert.equal(level.aspect,null);assert.equal(level.slope,0);
    for(const outside of [null,undefined,-99999,0,5001,Infinity,NaN,'300']){
        const data=await api(async()=>result(481,479,485,outside,478)).read(46,6.5);
        assert.equal(data.z,481);assert.equal(data.slope,null);assert.equal(data.aspect,null);
    }
});

test('Quand le LiDAR manque en Haute-Savoie, la croix RGE ALTI reste indépendante',async()=>{
    const resources=[];
    const service=api(async url=>{
        resources.push(new URL(url).searchParams.get('resource'));
        return resources.length===1?result(-99999,300,500,700,400):result(482.89,483,483,483,483);
    });
    assert.deepEqual(await service.read(46.1333,6.26667),{z:482.89,source:'IGN RGE ALTI',step:null,slope:0,aspect:null});
    assert.deepEqual(resources,['ign_lidar_hd_mnt_multi_wld','ign_rge_alti_wld']);
});

test('Genève et Aoste, coordonnées LV95 et valeurs sans pente ni résolution inventées',async()=>{
    for(const [lat,lon,easting,northing,height] of [
        [46.2037,6.15531,'2500949.32','1117727.88','375.7'],
        [45.8298,7.0839,'2572430.23','1075413.17','2895.0']
    ]){
        const calls=[];
        const service=api(async url=>{
            calls.push(new URL(url));
            if(calls.length===1)return result(-99999);
            return {height};
        });
        assert.deepEqual(await service.read(lat,lon),
            {z:Number(height),source:'swisstopo',step:null,slope:null,aspect:null});
        assert.equal(calls.length,2);
        assert.equal(calls[1].hostname,'api3.geo.admin.ch');
        assert.deepEqual(Object.fromEntries(calls[1].searchParams),{sr:'2056',easting,northing});
    }
});

test('Aucune hauteur invalide ou associée à un autre point ne devient une mesure',async()=>{
    for(const height of [-99999,'',null,'NaN',6000,'384m',true]){
        const data=await api(async url=>url.includes('geo.admin.ch')?{height}:
            {elevations:[{lon:6.15531,lat:46.8,z:999}]}).read(46.2037,6.15531);
        assert.equal(data,null);
    }
    const empty=api(async()=>{throw Error('offline');});
    assert.equal(await empty.read(46.2037,6.15531),null);
    const bad=api(async()=>{throw Error('unexpected network call');});
    assert.equal(await bad.read(NaN,6.1),null);
    assert.equal(await bad.read(46,181),null);
});

test('Annulation et changement de point écartent les retours tardifs et leur cache',async()=>{
    let release,firstSignal,calls=0;
    const service=api((url,signal)=>{
        calls++;
        if(calls===1){firstSignal=signal;return new Promise(resolve=>{release=resolve;});}
        return Promise.resolve(result(905));
    });
    const first=service.read(46,6.1);
    const ctl=new AbortController();
    const next=service.read(46,6.2,ctl.signal);
    assert.equal(firstSignal.aborted,true);
    ctl.abort();
    assert.equal(await next,null);
    release(result(1234));
    assert.equal(await first,null);
    assert.equal(calls,1);
    assert.equal((await service.read(46,6.1)).z,905);
    assert.equal(calls,2);
});

test('Une valeur moyennée déclenche une mesure isolée sans pente ni maille fictives',async()=>{
    for(const stillCoarse of [true,false]){
        const counts=[];
        const service=api(async url=>{
            const count=new URL(url).searchParams.get('lon').split('|').length;
            counts.push(count);
            if(count===1)return {elevations:[{z:4805.47,acc:stillCoarse?'Average value':'Pas de 50 cm'}]};
            const batch=result(4755,4756,4757,4758,4759);
            batch.elevations[0].measures=[{source_measure:'Average value'}];
            return batch;
        });
        const data=await service.read(45.83262,6.86517);
        assert.deepEqual(counts,[5,1]);
        assert.equal(data.z,4805.47);
        assert.equal(data.step,stillCoarse?null:.5);
        assert.equal(data.slope,null);
        assert.equal(data.aspect,null);
    }
});
