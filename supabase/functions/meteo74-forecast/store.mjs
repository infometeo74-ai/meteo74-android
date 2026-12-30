import {collect,interval,visible} from './load.mjs';

// This row is private. A losing writer may return the saved forecast, but
// never issues external requests. Reserve the full cooldown at claim time
// to protect the provider even if the worker dies before writing results.
export async function forecast(base,token,fetcher=fetch,now=Date.now,load=collect){
    const begun=now(),deadline=AbortSignal.timeout(68000);
    const path=base+'/rest/v1/meteo74_forecast_backup?id=eq.1';
    const iso=ms=>new Date(ms).toISOString();
    async function db(filter='',update=null){
        const headers={apikey:token,Authorization:'Bearer '+token,'Content-Type':'application/json',Prefer:'return=representation'};
        const res=await fetcher(path+filter,{method:update?'PATCH':'GET',headers,
            body:update?JSON.stringify(update):undefined,redirect:'error',
            signal:AbortSignal.any([deadline,AbortSignal.timeout(4000)])});
        if(!res.ok){
            await res.body?.cancel();
            throw Error('Cache indisponible');
        }
        const data=await res.json();
        if(!Array.isArray(data)||data.length>1)throw Error('Cache invalide');
        return data[0];
    }
    const row=await db();
    if(!row)return null;
    const saved=visible(row.payload,now());
    if(Date.parse(row.next_attempt)>now()||Date.parse(row.lease_until)>now())return saved;
    const lease=crypto.randomUUID(),until=now()+100000;
    const claim=await db('&lease_until=lt.now&next_attempt=lt.now',{
        lease_id:lease,lease_until:iso(until),next_attempt:iso(until+interval)
    }).catch(()=>null);
    if(claim?.lease_id!==lease)return saved;
    const remaining=Math.max(0,60000-(now()-begun));
    const signal=AbortSignal.any([deadline,AbortSignal.timeout(remaining)]);
    const {payload,retryAt}=await load(claim.payload,signal,fetcher,now);
    const persisted=await db('&lease_id=eq.'+lease+'&select=id',{
        payload,lease_id:null,lease_until:iso(0),next_attempt:iso(Math.max(now()+interval,retryAt))
    }).catch(()=>null);
    return persisted?.id===1?visible(payload,now()):saved;
}
