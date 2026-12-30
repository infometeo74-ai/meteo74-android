const test=require('node:test');
const assert=require('node:assert/strict');
const Live=require('../app/src/main/assets/web/live-stations.js');
const Field=require('../app/src/main/assets/web/observations-field.js');
const now=Date.parse('2026-12-20T09:18:55Z'),minute=60000;
const point={latitude:46.1333,longitude:6.2667,elevation:484};
const current={temperature_2m:5.5,time:Math.floor(now/900000)*900};
const dem=new Uint16Array(Field.grid.width*Field.grid.height).fill(32768+484);
const site=(id,temp,km=0,alt=484,age=6)=>({id,time:now-age*minute,lat:point.latitude,
    lon:point.longitude+km/77.25,alt,source:'Météo-France',values:{temp}});
const at=(...stations)=>Live.resolve(point,current,stations,dem,now);

test('Un zéro à la station proche est utilisé tel quel, sans modifier la prévision',()=>{
    const s=site('mf-1',0,.4,475);
    const result=at(s);
    assert.equal(result.kind,'reading');assert.equal(result.temperature,0);
    assert.equal(result.sites[0].site.time,s.time);
    assert.equal(current.temperature_2m,5.5);
    assert.equal(at({...s,values:{temp:-.2}}).temperature,-.2);
});
test('Un capteur isolé, indicatif, exclu, trop haut, hors délai ou sans altitude ne remplace jamais le modèle',()=>{
    for(const s of [site('ff-2',4),site('sc-1',21),site('mf-z',NaN),site('mf-high',0,1,1000),
        site('mf-off',2,1,null),site('mf-old',4,0,480,60),site('mf-future',1,0,484,-2),
        {...site('mf-a',2),tempUse:'excluded'},site('mf-far',0,14)]){
        assert.equal(at(s).kind,'model',s.id);
    }
    const stations=[site('mf-1',0)];
    assert.equal(Live.resolve(point,current,stations,dem,now+46*minute).kind,'model');
    assert.equal(Live.resolve({...point,elevation:null},current,stations,dem,now).kind,'model');
    assert.equal(Live.resolve(point,current,stations,null,now).kind,'model');
    assert.equal(Live.resolve({...point,longitude:7.95},current,stations,dem,now).kind,'model');
});
test('Un thermomètre de vallée corrige partiellement la température et une crête bloque ce transfert',()=>{
    const s=site('mf-arve',3,4,452);
    const res=at(s);
    assert.equal(res.kind,'local');
    assert.ok(res.temperature<5.5&&res.temperature>3);
    const ridge=dem.slice();
    ridge[Field.indexAt(point.longitude,point.latitude)+2]=32768+946;
    assert.equal(Live.resolve(point,current,[s],ridge,now).kind,'model');
    assert.equal(at(s,site('sc-21',23)).temperature,res.temperature);
});
test('Un écart régional demande trois références compatibles et se limite à trois degrés',()=>{
    const r=[15,18,21].map(k=>({...site('mf-'+k,0,k),modelTemp:5.6}));
    assert.equal(at(r[0],r[1]).kind,'model');
    assert.equal(at(...r).kind,'region');
    assert.ok(at(...r).temperature>=2.5);
    assert.equal(at(...r.map(s=>({...s,modelTemp:10}))).kind,'model');
    assert.equal(at(...r.map(s=>({...s,alt:1200}))).kind,'model');
});
function client(cache=new Map(),initial=now){
    let clock=initial,amount=0;
    const next={mode:'live',retrievedAt:now,stations:[site('mf-1',0)]};
    const live=Live.create({now:()=>clock,online:()=>true,service:{base:'service/'},storage:{
        get:k=>cache.get(k),set:(k,v)=>cache.set(k,v)},loadTerrain:async()=>dem,
        fetchJSON:async url=>{assert.equal(url,'service/meteo74-observations?mode=live');amount++;return structuredClone(next);}
    });
    return {live,advance:t=>{clock+=t;},calls:()=>amount,next,cache};
}
test('Accueil, fiche et carte partagent une requête et refusent les retours périmés et vides',async()=>{
    const {live,advance,calls,next,cache}=client();
    const [a,b]=await Promise.all([live.get(),live.get(true)]);
    assert.equal(a,b);assert.equal(calls(),1);assert.equal(cache.get('obs-v1-live'),a);
    assert.equal(live.temperature(point,current).temperature,0);
    advance(2*minute);await live.get();assert.equal(calls(),1);
    next.retrievedAt=now-30000;
    await assert.rejects(live.get(true));assert.equal(live.peek(),a);
    next.retrievedAt=now+2*minute;next.stations=[];
    await assert.rejects(live.get(true));assert.equal(live.peek(),a);
    advance(2*minute);next.stations=[site('mf-1',1)];
    await live.get();assert.equal(live.temperature(point,current).temperature,1);
});
test('Une réponse interrompue en arrière-plan ne réécrit pas le cache au retour',async()=>{
    const {live,calls}=client();
    const old=live.get();
    live.suspend();
    const resume=live.get();
    await assert.rejects(old);
    assert.equal(await resume,live.peek());assert.equal(calls(),2);
});
test('Une source momentanément absente garde son relevé daté, une température invalidée disparaît',async()=>{
    const {live,advance,next}=client();
    const first=await live.get();
    advance(minute);
    next.retrievedAt+=minute;
    next.stations=[site('ff-2',4,1)];
    next.missing=['Météo-France'];
    const second=await live.get(true);
    assert.equal(second.stations.find(s=>s.id==='mf-1').time,first.stations[0].time);
    next.stations.push({...site('mf-1',4),tempUse:'excluded'});
    assert.equal((await live.get(true)).stations.find(s=>s.id==='mf-1').tempUse,'excluded');
    assert.equal(live.temperature(point,current).kind,'model');
});
test('Le radar retrouve des relevés successifs, même à zéro, et oublie le passé après trois heures',async()=>{
    const {live,advance,next}=client();
    await live.get();
    advance(7*minute);
    next.retrievedAt+=7*minute;
    next.stations=[site('mf-1',4,0,484,-6),site('sc-1',23),site('ff-2',17)];
    await live.get(true);
    assert.deepEqual(live.radarStations().map(s=>[s.tempUse,s.values.temp]),[['reference',0],['reference',4]]);
    next.stations=[{...next.stations[0],tempUse:'excluded'}];
    await live.get(true);
    assert.equal(live.radarStations()[1].tempUse,'excluded');
    advance(181*minute);
    assert.deepEqual(live.radarStations(),[]);
});
test('La relecture après fermeture conserve les couples température-humidité à leur heure de mesure',async()=>{
    const {live,advance,next,cache}=client();
    const reference=site('mf-b',0,1.5,1450,10);
    reference.values.humidity=96;
    next.stations=[site('mf-z',4),reference,site('sc-1',4),site('ff-2',5)];
    await live.get();
    advance(8*minute);next.retrievedAt+=8*minute;
    next.stations=[{...reference,time:now+5*minute,values:{temp:-1,humidity:98}}];
    await live.get(true);
    const disk=new Map(JSON.parse(JSON.stringify([...cache])));
    const reopened=client(disk,now+8*minute);
    assert.deepEqual(reopened.live.radarStations().map(s=>[s.id,s.time,s.values.temp,s.values.humidity]),[
        ['mf-b',now-10*minute,0,96],['mf-z',now-6*minute,4,null],['mf-b',now+5*minute,-1,98]
    ]);
    assert.equal(reopened.calls(),0);
    assert.equal(client(disk,now+175*minute).live.radarStations().length,1);
    assert.deepEqual(client(disk,now+186*minute).live.radarStations(),[]);
    assert.deepEqual(disk.get('radar-readings-v1'),[]);
});
test('Une observation modifiée signale uniquement les images postérieures de 30 minutes au plus',async()=>{
    const {live,advance,next}=client();
    const changes=[],unsubscribe=live.onRadarChange(ranges=>changes.push(ranges));
    const late={...site('mf-22',0,0,470,5),time:now-5*minute+500};
    next.stations=[late,site('ff-2',6),site('mf-3',1,0,800,55)];
    await live.get();
    const t=now/1000;
    assert.deepEqual(changes,[[[t-3300,t-1500],[t-299,t+1500]]]);
    advance(minute);next.retrievedAt+=minute;
    next.stations.reverse();
    await live.get(true);
    assert.equal(changes.length,1);
    late.values.humidity=96;
    await live.get(true);
    assert.deepEqual(changes[1],[[t-299,t+1500]]);
    unsubscribe();
    late.values.humidity=97;
    await live.get(true);
    assert.equal(changes.length,2);
});
test('Un capteur invalidé ne réapparaît ni par doublon ni par le cache après relance',async()=>{
    const {live,next,cache}=client();
    const s=site('mf-a',-1);
    next.stations=[s];
    await live.get();
    next.stations=[s,{...s,tempUse:'excluded'},s];
    await live.get(true);
    assert.equal(live.radarStations().length,1);
    assert.equal(live.peek().stations[0].tempUse,'excluded');
    const reopened=client(cache);
    assert.equal(reopened.live.radarStations()[0].tempUse,'excluded');
    assert.equal(reopened.live.radarStations()[0].values.temp,null);
});
test('Un cache radar illisible ou saturé laisse les mesures et la fiche utilisables',async()=>{
    const cache=new Map([['radar-readings-v1',[null,[],['mf-!',null,null,null,null,null,now+5*minute,5,50]]]]);
    const set=cache.set.bind(cache);
    cache.set=(k,v)=>{if(k==='radar-readings-v1')throw Error('quota');return set(k,v);};
    const {live}=client(cache);
    assert.deepEqual(live.radarStations(),[]);
    live.onRadarChange(()=>{throw Error('écran fermé');});
    await live.get();
    assert.equal(live.radarStations()[0].values.temp,0);
    assert.equal(live.temperature(point,current).temperature,0);
    assert.ok(cache.has('obs-v1-live'));
});
test('Un capteur rétrogradé arrête son ancienne référence, sans ajouter les autres capteurs locaux',async()=>{
    const {live,next,advance}=client();
    await live.get();
    advance(minute);next.retrievedAt+=minute;
    next.stations=[{...site('mf-1',4,0,480,3),tempUse:'local'},site('ff-2',4,0,480,3)];
    await live.get(true);
    assert.deepEqual(live.radarStations().map(s=>[s.id,s.tempUse,s.values.temp]),
        [['mf-1','reference',0],['mf-1','excluded',null]]);
});

test('Une source manquante ou une actualisation forcée en échec déclenche une reprise anticipée',async()=>{
    const {live,advance,next,calls}=client();
    next.missing=['Météo-France · LiveStation'];
    await live.get();
    advance(minute-1);await live.get();assert.equal(calls(),1);
    advance(1);next.missing=[];next.retrievedAt+=minute;
    await live.get();assert.equal(calls(),2);
    advance(minute);await live.get();assert.equal(calls(),2);
    next.stations=[];
    await assert.rejects(live.get(true));
    next.stations=[site('mf-1',4)];next.retrievedAt+=minute;
    await live.get();assert.equal(calls(),4);
    assert.equal(live.peek().stations[0].values.temp,4);
    assert.equal(Live.refreshAfter({rainMissing:['Météo-France']}),minute);
});

function modelHour(from,to,time=current.time){
    return {current:{...current,time},minutely_15:{
        time:[-4,-3,-2,-1,0].map(n=>time+n*900),temperature_2m:[from,null,null,null,to]}};
}
test('La flèche sur une heure distingue sept niveaux et suit le dixième affiché dans les deux sens',()=>{
    const {live}=client(),temp=at();
    for(const [delta,expected] of [[0,0],[.2,0],[.25,1],[.3,1],[.9,1],[1,2],[1.9,2],[2,3],[3.6,3]]){
        for(const sign of [-1,1]){
            const value=live.hourTrend(temp,modelHour(-1.3,-1.3+sign*delta));
            assert.equal(value.kind,'model');
            assert.equal(value.level,expected?sign*expected:0);
            assert.equal(value.delta,delta?sign*Math.round(delta*10)/10:0);
        }
    }
});
test('La tendance mesurée utilise le même poste à H et H−1, y compris à 0 °C et après redémarrage',async()=>{
    const {live,advance,next,cache}=client();
    await live.get();
    advance(60*minute);next.retrievedAt+=60*minute;
    next.stations=[site('mf-1',-1.6,0,484,-54)];
    await live.get(true);
    const later=now+60*minute,data=modelHour(-5,5,current.time+3600);
    const restored=client(new Map(JSON.parse(JSON.stringify([...cache]))),later);
    await restored.live.prepare();
    for(const view of [live,restored.live]){
        const temp=view.temperature(point,data.current),value=view.hourTrend(temp,data);
        assert.equal(value.kind,'reading');assert.equal(value.level,-2);assert.equal(value.delta,-1.6);
        assert.equal(value.sites[0].id,'mf-1');
    }
});
test('Une station déplacée, révoquée ou décalée ne produit pas de variation mesurée',async()=>{
    for(const mismatch of [{id:'mf-2'},{time:now-5*minute},{lat:46},{lon:6.25},{alt:481},
        {source:'Autre'},{tempUse:'excluded'},{values:{temp:null}}]){
        const {live,next,advance}=client();
        next.stations=[{...site('mf-1',2),...mismatch}];
        await live.get();
        advance(60*minute);next.retrievedAt+=60*minute;
        next.stations=[site('mf-1',4,0,484,-54)];await live.get(true);
        const data=modelHour(1,0,current.time+3600),temp=live.temperature(point,data.current);
        assert.equal(temp.kind,'reading');
        assert.equal(live.hourTrend(temp,{current:data.current}),null);
        const value=live.hourTrend(temp,data);
        assert.equal(value.kind,'model');assert.equal(value.delta,-1);
    }
});
test('Les stations proches contribuent par leurs écarts, sans mélanger les thermomètres',async()=>{
    const {live,next,advance}=client();
    next.stations=[site('mf-a',2,1.5),site('mf-b',-2,1.5)];
    await live.get();
    advance(60*minute);next.retrievedAt+=60*minute;
    next.stations=[site('mf-a',3,1.5,484,-54),site('mf-b',0,1.5,484,-54),site('mf-c',9,1,484,-54)];
    await live.get(true);
    const data=modelHour(2,0,current.time+3600),temp=live.temperature(point,data.current);
    const value=live.hourTrend(temp,data);
    assert.equal(value.kind,'local');assert.equal(value.delta,1.5);
    assert.deepEqual(value.sites.map(s=>s.id),['mf-a','mf-b']);
});
test('Aucune flèche pour une heure incomplète ou périmée, même avec une prévision future',()=>{
    const {live,advance}=client(),temp=at(),data=modelHour(2,3);
    for(const row of [{current},modelHour(null,0),modelHour(1,null),modelHour(1,NaN),
        modelHour(1,2,current.time+3600),modelHour(1,2,current.time-3600)])
        assert.equal(live.hourTrend(temp,row),null);
    data.minutely_15.time[0]+=900;
    assert.equal(live.hourTrend(temp,data),null);
    advance(30*minute);
    assert.equal(live.hourTrend(temp,modelHour(1,2)),null);
});
test('Au retour à l’heure d’hiver, deux heures locales identiques restent séparées de 3 600 secondes',()=>{
    const time=Date.parse('2026-10-25T01:15Z')/1000;
    const {live}=client(new Map(),time*1000);
    const data=modelHour(2,1.7,time);
    data.minutely_15.time.push(time+3600);data.minutely_15.temperature_2m.push(8);
    assert.equal(live.hourTrend(at(),data).delta,-.3);
});
test('Vent partagé entre liste et carte, sans altérer les températures ni restaurer un lot périmé',async()=>{
    const cache=new Map(),storage={get:k=>cache.get(k),set:(k,v)=>cache.set(k,v)};
    let hits=0,clock=now;
    const wind={id:'owm-184',name:'La Ferme',source:'OpenWindMap',lat:46.13121,lon:6.52601,time:now,values:{wind:2.25,gust:5}};
    const next={mode:'wind',retrievedAt:now,stations:[wind]};
    const live=Live.create({storage,service:{base:'service/'},online:()=>true,now:()=>clock,fetchJSON:async url=>{
        hits++;assert.equal(url,'service/meteo74-observations?mode=wind');return structuredClone(next);
    }});
    const [a,b]=await Promise.all([live.getWind(),live.getWind(true)]);
    assert.equal(a,b);assert.equal(hits,1);assert.equal(live.peekWind(),a);
    assert.equal(live.peek(),null);assert.deepEqual(live.radarStations(),[]);
    assert.equal(live.temperature(point,current).kind,'model');
    clock+=2*minute;await live.getWind();assert.equal(hits,1);
    clock+=3*minute;await assert.rejects(live.getWind());assert.equal(live.peekWind(),a);
    next.retrievedAt=clock;next.stations=[site('mf-1',4)];
    await assert.rejects(live.getWind(true));assert.equal(live.peekWind(),a);
    next.stations=[];next.missing=['OpenWindMap'];await assert.rejects(live.getWind(true));
    assert.deepEqual(cache.get('obs-wind-v1').stations,[wind]);
});

test('Une mesure de référence à proximité immédiate survit à la panne du modèle sans réutiliser sa température',()=>{
    const s=site('mf-fresh',6.4);
    for(const c of [undefined,{time:now/1000-43200,temperature_2m:5}]){
        const out=Live.resolve(point,c,[s],dem,now);
        assert.equal(out.kind,'reading');assert.equal(out.temperature,6.4);assert.equal(out.raw,null);
        assert.equal(Live.resolve(point,c,[site('mf-other',6,2)],dem,now).kind,'model');
    }
    const at=Date.parse('2026-12-31T00:58:00+01:00');
    const result=Live.resolve(point,{time:at/1000-58*60,temperature_2m:7,hourlyEstimate:true},
        [{...site('mf-arve',5.5,2),time:at-300000}],dem,at);
    assert.equal(result.kind,'local');
});
