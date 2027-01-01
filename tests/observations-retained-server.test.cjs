const test=require('node:test');
const assert=require('node:assert/strict');
const modulePath='../supabase/functions/meteo74-observations/model.mjs';
const hour=3600000,cycle=Date.UTC(2025,11,30,6);

// Each hour has its own temperature. Two snowy hours straddle the join.
async function fixture(){
    const {loadModel,modelFrame}=await import(modulePath);
    const calls=[];
    async function read(url){
        calls.push(url);
        const q=new URL(url).searchParams;
        const start=Date.parse(q.get('start_hour')+'Z'),end=Date.parse(q.get('end_hour')+'Z');
        const times=Array.from({length:1+(end-start)/hour},(_,j)=>start+j*hour);
        const lon=q.get('longitude').split(',').map(Number);
        const hourly_units={temperature_2m:'°C',relative_humidity_2m:'%',precipitation:'mm',
            wind_speed_10m:'km/h',snow_depth:'m',snowfall:'cm',snowfall_height:'m'};
        return q.get('latitude').split(',').map((lat,i)=>{
            const hourly={time:times.map(t=>new Date(t).toISOString().slice(0,16))};
            for(const key of q.get('hourly').split(','))hourly[key]=times.map(t=>{
                const h=(t-cycle)/hour,mm=h===-22?2:h===-21?1:0;
                return ({temperature_2m:h/10,relative_humidity_2m:100,precipitation:mm,
                    wind_speed_10m:7,snow_depth:.45,snowfall:mm*.7,snowfall_height:600,
                    snowfall_water_equivalent:mm})[key]??0;
            });
            return {latitude:Number(lat),longitude:lon[i],elevation:900,utc_offset_seconds:0,hourly,hourly_units};
        });
    }
    const model=await loadModel(cycle,read,null,true);
    return {model,modelFrame,calls};
}

test('48 h contiguës sur le même cycle et les mêmes reliefs, extension facultative sans nouvelle acquisition',async()=>{
    const {model,modelFrame,calls}=await fixture();
    const time=cycle+2*hour,count=calls.length;
    const legacy=modelFrame(model,time,true,true);
    const current=modelFrame(model,time,true,true,true);
    const previous=current.previousFresh;
    assert.equal(calls.length,count);
    assert.equal(previous.time,time-24*hour);
    assert.equal(previous.fresh.context.time,previous.time);
    assert.equal(previous.fresh.context.depths,undefined);
    assert.equal(previous.region,undefined);
    assert.deepEqual(previous.snowElevation,current.snowElevation);
    assert.equal(previous.fresh.context.rows.length,220);
    assert.equal(current.fresh.context.rows.length,526);
    for(const i of [0,131,132,219]){
        const hours=previous.fresh.context.rows[i].concat(current.fresh.context.rows[i]);
        assert.equal(hours.length,48);
        hours.forEach((row,j)=>assert.deepEqual(row.slice(4),[(j-45)/10,(j-45)/10]));
        assert.equal(hours[23][2],2);
        assert.equal(hours[24][2],1);
        assert.ok(hours[23][3]>hours[24][3]&&hours[24][3]>0);
    }
    for(const i of [220,525])assert.deepEqual(current.fresh.context.rows[i][23].slice(4),[.2,.2]);
    // Apart from the opt-in fields, both windows match the old endpoint.
    for(const frame of [previous,current]){
        frame.fresh.context.rows=frame.fresh.context.rows.map(row=>row.map(h=>h.slice(0,4)));
    }
    assert.deepEqual(previous.fresh,modelFrame(model,previous.time,true).fresh);
    delete current.previousFresh;
    assert.deepEqual(current,legacy);
    assert.deepEqual(modelFrame(model,time,true,true),legacy);
});

test('Une lacune locale reste inconnue, une fenêtre incomplète ne devient jamais un cumul de 48 h',async()=>{
    const {model,modelFrame}=await fixture();
    const read=time=>modelFrame(model,time,true,true,true);
    assert.equal(read(cycle-2*hour).previousFresh,undefined);
    assert.equal(read(cycle-hour).previousFresh.time,cycle-25*hour);
    model.sites[0].weather[3][0]=null;
    model.sites[1].weather[3][1]=55;
    const previous=read(cycle).previousFresh;
    assert.equal(previous.fresh.context.rows[0][2],null);
    const dry=previous.fresh.context.rows[1][2];
    assert.ok(dry[5]<dry[4]);
    for(const p of [...model.sites,...model.valleys])p.fresh[1]=null;
    const now=read(cycle);
    assert.equal(now.previousFresh,undefined);
    assert.equal(now.fresh.context.rows[0][23].length,6);
});
