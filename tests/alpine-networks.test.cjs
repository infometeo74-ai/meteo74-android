const test=require('node:test');
const assert=require('node:assert/strict');
const area=require('../supabase/functions/meteo74-observations/territory.json');
const api=import('../supabase/functions/meteo74-observations/alpine-networks.mjs');
const now=Date.UTC(2026,11,26,8),hour=3600000;
test('IMIS keeps total depth independently from weather and ignores fresh snowfall',async()=>{
 const {slfRows}=await api;
 const sites=[{code:'AB1',label:'Poste',lon:7.02,lat:46.1,elevation:1840}];
 const row={station_code:'AB1',measure_date:new Date(now).toISOString(),TA_30MIN_MEAN:-4,VW_30MIN_MEAN:5,HN_1D:12};
 const result=slfRows(sites,[row,{...row,measure_date:new Date(now-2*hour).toISOString(),HS:0}], 'imis',area,now);
 assert.deepEqual(result.live[0].values,{temp:-4,wind:18});
 assert.equal(result.snow[0].values.snow,0);
 assert.equal(result.snow[0].time,now-2*hour);
 assert.equal(slfRows(sites,[{...row,HS:40}],'imis',area,now+36*hour).snow.length,0);
 assert.equal(slfRows([{...sites[0],lat:46.99,lon:7.7}],[row],'imis',area,now).live.length,0);
});
test('RAVDA keeps a measurement interval and rejects missing heights or wrong units',async()=>{
 const {aostaRows}=await api;
 const s={marker_id:12,marker_name:'Aosta',marker_type:'station',marker_lon:7.29903,marker_lat:45.7305,marker_desc:'Quota: </strong>577<br>',marker_unit:'°C',marker_value:'-2,5'};
 const rows=aostaRows({res:'OK',stations:[s,{...s,marker_value:'n.d.'},{...s,marker_unit:'cm'},{...s,marker_desc:''}]},'temp',area,now);
 assert.equal(rows.length,1);
 assert.equal(rows[0].outside,true);
 assert.equal(rows[0].time,now-hour);
 assert.equal(rows[0].windowEnd,now);
 assert.equal(rows[0].values.temp,-2.5);
});
test('Manual Swiss stations use total centimetres and respect 06 UTC and expiry',async()=>{
 const {dailyReading}=await api;
 const csv='station_abbr;reference_timestamp;hto000d0;hns000d0\nABC;26.12.2026 00:00;48;3';
 const read=t=>dailyReading(csv,{code:'ABC'},t);
 assert.equal(read(now).values.snow,48);
 assert.equal(read(now-3*hour),undefined);
 assert.equal(read(now+34*hour),undefined);
});
test('The Italian interval qualifies locally for 30 minutes at reduced weight',()=>{
 const field=require('../app/src/main/assets/web/observations-field.js').regional();
 const site={id:'vda-12',lat:45.73,lon:7.3,alt:577,time:now-hour,windowEnd:now,values:{temp:0},tempUse:'local'};
 assert.equal(field.temperatureSite(site,now).reliability,.21);
 assert.equal(field.temperatureSite(site,now+hour/2),null);
 assert.equal(field.temperatureSite({...site,windowEnd:undefined},now),null);
});

test('SLF transmet HN_1D du poste manuel en cm indépendamment de HS et de son équivalent en eau',async()=>{
 const {slfRows}=await api;
 const {freshStations}=await import('../supabase/functions/meteo74-observations/normalize.mjs');
 const sites=[{code:'AB1',label:'Poste',lon:7.02,lat:46.1,elevation:1840}];
 const row={station_code:'AB1',measure_date:new Date(now).toISOString(),HS:67,HN_1D:12,HNW_1D:8};
 const read=(h,network='study-plot')=>slfRows(sites,[{...row,HN_1D:h}],network,area,now).fresh;
 assert.equal(slfRows(sites,[row],'study-plot',area,now).snow[0].values.snow,67);
 const sparse=slfRows(sites,[{...row,HS:null},{...row,HS:60,measure_date:new Date(now-24*hour).toISOString()}],'study-plot',area,now);
 assert.equal(sparse.snow[0].time,now-24*hour);
 assert.deepEqual(freshStations(sparse.fresh,now)[0].values,{fresh:12});
 assert.deepEqual(freshStations(read(12),now)[0].values,{fresh:12});
 assert.deepEqual(freshStations(read(0),now)[0].values,{fresh:0});
 assert.deepEqual(freshStations(read(null),now),[]);
 assert.deepEqual(freshStations(read(12,'imis'),now),[]);
 assert.deepEqual(freshStations(read(12),now+7*hour),[]);
});
