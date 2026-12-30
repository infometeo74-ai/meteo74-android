const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '../app/src/main/assets/web', file), 'utf8');
const html = read('index.html');
const settings = html.split('<dialog id="about-dialog">')[1].split('</dialog>')[0];

test('Les paramètres restent compacts avec les actions principales et la vigilance en accès direct', () => {
    const direct = settings.replace(/<details\b[^>]*>.*?<\/details>/gs, '');
    for (const id of ['app-update', 'audience-options', 'owner-entry']) {
        assert.ok(direct.includes('id="' + id + '"'), id);
    }
    assert.match(direct, /vigilance\.meteofrance\.fr/);
    assert.match(direct, /Version Android \d+\.\d+\.\d+/);
    assert.doesNotMatch(direct, /<small>|<div class="credit-row">|Téléchargement dans l’application/);
    assert.doesNotMatch(settings, /<details[^>]*\bopen\b/);
    for (const label of ['Localisation', 'Icônes météo', 'Sources et licences', 'Informations légales']) {
        assert.ok(settings.includes('<summary>' + label + '</summary>'), label);
    }
    assert.match(settings, /id="satellite-credit"/);
    assert.match(settings, /id="photo-sources"/);
    assert.match(read('audience.js'), /<summary>Statistiques d’utilisation/);
});

test('Le sélecteur conserve les douze types de tuiles avec des libellés courts', () => {
    const choices = read('dashboard.js').split('const categories=[')[1].split('];')[0];
    const rows = [...choices.matchAll(/\[([^\]]+)\]/g)].map(match => match[1].split(','));
    assert.equal(new Set(rows.map(row => row[0])).size, 12);
    for (const [type, name, icon, subtitle] of rows) {
        assert.ok(name && icon);
        assert.equal(subtitle, type === "'radar'" ? "'30 min'" : undefined);
    }
    assert.doesNotMatch(html, /class="cam-hint"|Touche \+ pour ajouter/);
});

test('Le détail par modèle se déplie à la demande et conserve le choix tant que la bulle reste ouverte', () => {
    const forecast = read('forecast-map.js');
    const source = forecast.slice(forecast.indexOf('function tip('), forecast.indexOf('function paint()'));
    const value = {label:'Couvert', cloud:98, lowCloud:90, stratus:true, modelMask:5, modelLow:[95, 78, 88]};
    const tip = require('node:vm').runInNewContext('(' + source.trim() + ')', {
        snow:false, keyOf:t => t.name, period:{key:'now', label:'Ce matin', dateLabel:'30 déc.'},
        C:{forecastAltitude:() => 440, finite:Number.isFinite, fmt:String},
        root:{ForecastClouds:{names:['Modèle A','Modèle B','Modèle C']}},
        entry:() => ({values:{now:value}}),
        document:{createElement:tag => ({tag, children:[], append(...items){this.children.push(...items)}})}
    });
    const town = {name:'Annecy'};
    const details = tip(town).children[2];
    assert.equal(details.textContent, 'Couvert');
    assert.match(details.children[1].textContent, /Stratus/);
    const models = details.children.at(-1);
    assert.equal(models.tag, 'details');
    assert.equal(models.open, false);
    assert.equal(models.children[0].tag, 'summary');
    assert.equal(models.children[1], 'Modèle A 95 % · Modèle C 88 %');
    assert.equal(tip(town, true).children[2].children.at(-1).open, true);
    value.modelMask = 0;
    assert.ok(!tip(town).children[2].children.some(el => el.tag === 'details'));
});
