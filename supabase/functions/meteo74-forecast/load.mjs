import {key,unpack,url} from './compact.mjs';
import {sites} from './sites.mjs';

export const interval=3*3600000;
const agent='Meteo74/0.10.99 https://github.com/infometeo74-ai';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const fixed=new Set(sites.map(key));
function usable(row,now){
    return row&&fixed.has(key(row))&&Number.isFinite(row.updated)&&row.updated>=now-86400000&&
        row.updated<=now+300000&&Array.isArray(row.slots)&&row.slots.at(-1)?.[0]*1000>now;
}
// Strip the internal HTTP validators from all client responses.
export function visible(payload,now){
    if(payload?.source!=='met.no'||!Number.isFinite(payload.fetchedAt)||!Array.isArray(payload.rows))return null;
    const rows=payload.rows.filter(row=>usable(row,now));
    return rows.length?{source:'met.no',fetchedAt:payload.fetchedAt,rows}:null;
}
export async function collect(previous,signal,fetcher=fetch,now=Date.now,sleep=wait){
    const old=visible(previous,now());
    const rows=new Map((old?.rows??[]).map(row=>[key(row),row]));
    const validators={...previous?.validators};
    let fetchedAt=old?.fetchedAt||0,stop=false,retryAt=0;
    async function read(site){
        const k=key(site),prior=rows.get(k),saved=validators[k];
        const headers={'User-Agent':agent,Accept:'application/json'};
        if(prior&&Number.isFinite(Date.parse(saved?.modified)))headers['If-Modified-Since']=saved.modified;
        const response=await fetcher(url(site),{redirect:'error',headers,
            signal:AbortSignal.any([signal,AbortSignal.timeout(8500)])});
        const time=now();
        if(response.status===403||response.status===429){
            stop=true;
            const after=response.headers.get('Retry-After')?.trim()||'';
            const at=/^\d+$/.test(after)?time+Number(after)*1000:Date.parse(after);
            if(Number.isFinite(at)&&at<8e15)retryAt=Math.max(retryAt,at);
        }
        const unchanged=response.status===304&&prior;
        if(unchanged||!response.ok)await response.body?.cancel();
        if(!unchanged&&!response.ok)return;
        if(response.status===203)console.warn('MET Norway Locationforecast 2.0 deprecated');
        const row=unchanged?prior:unpack(await response.json(),site,time);
        if(!row||prior&&row.updated<prior.updated)return;
        const modified=response.headers.get('Last-Modified')||(unchanged?saved?.modified:null);
        const expires=Date.parse(response.headers.get('Expires'));
        validators[k]={modified,expires:Number.isFinite(expires)?expires:0};
        rows.set(k,row);
        fetchedAt=Math.max(fetchedAt,time);
    }
    // A single database lease covers every instance. Space starts globally
    // within this lease, and bound the simultaneous requests on slow links.
    const active=new Set();
    let last=-Infinity;
    for(const site of sites){
        if(validators[key(site)]?.expires>now())continue;
        if(active.size>=4)await Promise.race(active);
        const delay=last+155-now();
        if(delay>0)await sleep(delay);
        if(signal.aborted||stop)break;
        last=now();
        const task=read(site).catch(()=>{}).finally(()=>active.delete(task));
        active.add(task);
    }
    await Promise.all(active);
    const available=sites.map(site=>rows.get(key(site))).filter(row=>usable(row,now()));
    return {payload:{source:'met.no',fetchedAt,rows:available,validators},retryAt};
}
