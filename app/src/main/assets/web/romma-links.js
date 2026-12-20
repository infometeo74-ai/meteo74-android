/* External navigation only. No ROMMA measurements are requested, stored or
   included in the live network. The visitor opens the publisher’s own page. */
(function(root){
'use strict';
const links=[
    [709,'Andilly'],
    [718,'Annecy'],
    [39,'Arâches-la-Frasse'],
    [171,'Archamps'],
    [36,'Aviernoz'],
    [195,'Avoriaz · Arare'],
    [197,'Avoriaz · Plateau'],
    [196,'Avoriaz · Serraussaix'],
    [704,'Bonneguête'],
    [81,'Chamonix-Mont-Blanc'],
    [708,'Copponex'],
    [10,'Crempigny'],
    [73,'Crêts du Salève'],
    [701,'Droisy'],
    [703,'Frangy'],
    [253,'Hirmentaz'],
    [19,'La Chapelle-d’Abondance'],
    [115,'La Roche-sur-Foron'],
    [23,'Le Sappey'],
    [765,'Les Clefs'],
    [130,'Marignier'],
    [275,'Mégevette'],
    [166,'Morzine'],
    [102,'Passy'],
    [288,'Passy · L’Abbaye'],
    [241,'Passy · Plaine-Joux'],
    [265,'Poisy'],
    [261,'Rumilly'],
    [37,'Saint-Sixt · Orange'],
    [142,'Sciez-sur-Léman'],
    [2104,'Serraval'],
    [168,'Seythenex'],
    [223,'Sixt-Fer-à-Cheval'],
    [297,'Solaison'],
    [98,'Taninges'],
    [24,'Thyez · Sur le Coux'],
    [702,'Vallières'],
    [121,'Verchaix'],
    [140,'Villy-le-Bouveret']
].map(([id,name])=>({name,url:'https://www.romma.fr/station_24.php?id='+id}));
if(typeof module==='object'&&module.exports)module.exports=links;
else root.MeteoRommaLinks=links;
})(globalThis);
