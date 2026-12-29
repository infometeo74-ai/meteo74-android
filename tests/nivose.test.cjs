const test=require('node:test'),assert=require('node:assert/strict');
const modulePath='../supabase/functions/meteo74-observations/nivose.mjs';
const winter='2026-12-29T13:00:00+01:00',time=Date.parse(winter);
const sites=[
    {identifier:'74056405',geo:{latitude:45.986333,longitude:6.896833,elevation:2365}},
    {identifier:'74056421',geo:{latitude:45.909667,longitude:6.958833,elevation:2758}}
];
// Synthetic table. The deliberately different dew point must never be used.
function row(clock='13:00',value='-8.2 °C'){
    return '<tr data-freq="1h"><th scope="row">'+clock+'</th><td data-field="td">-12 °C</td>'+
        '<td data-field="t"><span>'+value+'</span></td></tr>';
}
function fixture(about=sites[0],dateModified=winter,day='Mardi 29 Décembre 2026',rows=row()){
    return '<script type="application/ld+json">'+JSON.stringify({about,dateModified})+'</script>'+
        '<table id="table-main"><caption>Test pour le '+day+'</caption><tbody>'+rows+
        '</tbody></table><p>Données via Météo-France</p>';
}
async function read(body,now=time){
    const {nivose}=await import(modulePath);
    return nivose(now,async()=>new Response(body));
}

test('Nivôse reads only the two known stations in parallel and returns hourly air temperatures',async()=>{
    const {nivose}=await import(modulePath);
    const calls=[];
    let start;
    const gate=new Promise(resolve=>{start=resolve});
    const result=nivose(time+600000,async(url,options)=>{
        calls.push({url,options});
        await gate;
        const second=url.endsWith('74056421');
        return new Response(fixture(sites[+second],winter,undefined,
            row('13:00',second?'0 °C':'-8,2 °C')+row('12:00','1 °C')));
    });
    assert.deepEqual(calls.map(c=>c.url),sites.map(s=>'https://www.meteo-npdc.fr/observations-meteo/'+s.identifier));
    for(const {options} of calls){
        assert.ok(options.signal instanceof AbortSignal);
        assert.equal(options.redirect,'error');
    }
    start();
    const rows=await result;
    assert.deepEqual(rows.map(s=>s.id),['mf-74056405','mf-74056421']);
    assert.deepEqual(rows.map(s=>s.values),[{temp:-8.2},{temp:0}]);
    rows.forEach((s,i)=>{
        assert.equal(s.source,'Météo-France · Nivôse via Météo NPDC');
        assert.equal(s.time,Date.parse('2026-12-29T12:00:00Z'));
        assert.deepEqual({latitude:s.lat,longitude:s.lon,elevation:s.alt},sites[i].geo);
    });
});

test('Nivôse checks the Paris calendar, summer offset, midnight and the two clock changes',async()=>{
    const summer='2026-07-01T00:00:00+02:00',caption='Mercredi 01 juillet 2026';
    const [s]=await read(fixture(sites[0],summer,caption,row('00:00')),Date.parse(summer));
    assert.equal(s.time,Date.parse('2026-06-30T22:00:00Z'));
    for(const [stamp,day] of [
        ['2026-07-01T00:00:00+01:00',caption],
        ['2026-02-30T13:00:00+01:00','Lundi 2 mars 2026'],
        ['2026-03-29T02:00:00+01:00','Dimanche 29 mars 2026'],
        ['2026-10-25T02:00:00+02:00','Dimanche 25 octobre 2026'],
        ['2026-10-25T02:00:00+01:00','Dimanche 25 octobre 2026']
    ])assert.deepEqual(await read(fixture(sites[0],stamp,day,row(stamp.slice(11,16))),Date.parse(stamp)),[],stamp);
    assert.equal((await read(fixture(),time+90*60000-1)).length,1);
    assert.deepEqual(await read(fixture(),time+90*60000),[]);
    assert.deepEqual(await read(fixture(),time-1),[]);
});

test('Nivôse ignores wrong coordinates, timestamps, units, missing and conflicting temperature cells',async()=>{
    const page=fixture();
    for(const [from,to] of [
        ['74056405','74056406'],['45.986333','45.90'],['6.896833','6.90'],['2365','2400'],
        ['Mardi 29','Lundi 28'],['+01:00',''],['>13:00<','>12:00<'],['1h','6m'],['table-main','other'],
        ['data-field="t"','data-field="td"'],['-8.2 °C','—'],['-8.2 °C','-8.2 °F'],['-8.2 °C','58 °C'],
        ['</tr>','<td data-field="t">4 °C</td></tr>'],['</tbody>',row()+'</tbody>'],
        ['Données via Météo-France','']
    ])assert.deepEqual(await read(page.replace(from,to)),[],from+' -> '+to);
});

test('Nivôse failures remain local to the missing station',async()=>{
    const {nivose}=await import(modulePath);
    const second=fixture(sites[1]);
    for(const missing of [()=>{throw new Error('test')},()=>new Response(second,{status:503}),
        ()=>new Response(second.replace('{"about"','{!')),()=>new Response(second+' '.repeat(600000))]){
        const rows=await nivose(time,async url=>url.endsWith('74056421')?missing():new Response(fixture()));
        assert.deepEqual(rows.map(s=>s.id),['mf-74056405']);
    }
});
