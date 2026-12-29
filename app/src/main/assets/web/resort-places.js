/* A village forecast uses the same reference point as the commune search.
   The ski area may measure snow at a different altitude, sometimes kilometres away. */
(function(root){
'use strict';
// Single localities outside the commune index. Require the full name and a
// nearby ski departure. Never infer an identity from a domain, sector or prefix.
const departures={
    FR:['avoriaz','flaine','les-carroz-daraches','le-semnoz','romme','praz-de-lyssommand','sommand',
        'notre-dame-de-bellecombe','la-giettaz','la-rosiere-1850','les-arcs-bourg-st-maurice',
        'la-plagne','tignes','sainte-foy-tarentaise','courchevel','pralognan-la-vanoise',
        'menthieres','les-rousses','espace-alpin-bellefontaine'],
    CH:['champery','morgins','la-fouly','champex-lac','les-marecottes-salvan','leysin',
        'les-diablerets','verbier','ovronnaz','les-paccots','st-cergue-la-dole'],
    IT:['courmayeur','la-thuile','pila','saint-rhemy-crevacol','valgrisenche']
};
const countries={FR:['France'],CH:['Suisse','Schweiz','Svizzera','Switzerland'],IT:['Italie','Italia','Italy']};
// The local map (assets/places/54.json) puts these village centres respectively
// 4.19, 3.57 and 3.02 km from the first lift. Keep the 2 km cap elsewhere.
const radiusKm={tignes:4.5,'les-rousses':4,'la-giettaz':3.5};
function create({C,catalog,photos}){
    const normalize=name=>C.normalizeSearch(name).replace(/^st /,'saint ').replace(/\bd /g,'d');
    const inside=(item,lat,lon)=>{
        const [w,s,e,n]=item.bounds;
        return lon>=w&&lon<=e&&lat>=s&&lat<=n;
    };
    const towns=new Map(photos.items.map(t=>[normalize(t.name),t]));
    const byName=new Map(),byId=new Map(),names=new Map();
    const alpine=catalog.stations.filter(s=>s.kind==='alpin');
    for(const s of alpine){
        const name=normalize(s.name);
        names.set(name,(names.get(name)||0)+1);
    }
    for(const station of alpine){
        const key=normalize(station.name),town=towns.get(key);
        if(names.get(key)!==1)continue;
        let place;
        if(town){
            if(!station.areas.some(a=>inside(town,...a.points[0])))continue;
            const [longitude,latitude]=town.point;
            place={name:town.name,longitude,latitude,admin2:'Haute-Savoie',
                admin1:'Auvergne-Rhône-Alpes',country:'France',country_code:'FR'};
        }else{
            const code=Object.keys(departures).find(c=>departures[c].includes(station.id));
            if(!code||station.areas.length!==1)continue;
            const [latitude,longitude]=station.areas[0].points[0];
            place={name:station.name,longitude,latitude,country:countries[code][0],country_code:code};
            if(station.locality)place.elevation=station.areas[0].points[0][2];
            if(!C.validPlace(place))continue;
        }
        const match={town,station,place};
        byId.set(station.id,match);
        byName.set(key,match);
    }
    for(const [alias,name] of [
        ['Chamonix','Chamonix-Mont-Blanc'],['Chamonix Mt Blanc','Chamonix-Mont-Blanc'],
        ['Saint-Gervais','Saint-Gervais-les-Bains'],['Les Contamines','Les Contamines-Montjoie'],
        ['Contamines','Les Contamines-Montjoie'],['Le Grand Bo','Le Grand-Bornand'],
        ['Sixt','Sixt-Fer-à-Cheval'],['Thollon','Thollon-les-Mémises']
    ]){
        const match=byName.get(normalize(name)),key=normalize(alias);
        if(match?.town&&!towns.has(key)&&!names.has(key))byName.set(key,match);
    }
    function stationFor(place){
        if(!C.validPlace(place))return null;
        const match=byName.get(normalize(place.name));
        if(!match)return null;
        const {town,station,place:reference}=match,code=reference.country_code;
        if(place.country_code&&String(place.country_code).toUpperCase()!==code)return null;
        if(place.country&&!countries[code].some(name=>C.normalizeSearch(name)===C.normalizeSearch(place.country)))return null;
        if(town)return inside(town,place.latitude,place.longitude)?station:null;
        const dy=(place.latitude-reference.latitude)*111.2;
        const dx=(place.longitude-reference.longitude)*111.2*Math.cos(reference.latitude*Math.PI/180);
        return Math.hypot(dx,dy)<=(radiusKm[station.id]??2)?station:null;
    }
    function placeFor(station){
        return byId.get(station?.id)?.place??null;
    }
    function isCommune(station){
        return !!byId.get(station?.id)?.town;
    }
    return {stationFor,placeFor,isCommune};
}
const api={create};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.ResortPlaces=api;
})(globalThis);
