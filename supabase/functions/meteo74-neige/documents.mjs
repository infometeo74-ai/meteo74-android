// One request per public URL per run, including failed requests. Only
// LiftRadar files have their conditional cache carried over between runs.
export function documents(parseHTML, radar = null, request = fetch, now = Date.now()) {
    const texts=new Map(),jsons=new Map(),pages=new Map();
    function once(cache,url,make){
        if(!cache.has(url))cache.set(url,make());
        return cache.get(url);
    }
    const headers={'User-Agent':'Meteo74/0.8 (+https://github.com/infometeo74-ai/meteo74-android)',Accept:'*/*'};
    async function download(url,signal){
        const host=new URL(url).hostname;
        const limited=host==='liftradar.eu';
        if(limited&&!radar)throw Error('Bulletin régional réservé au répertoire');
        const prev=limited&&radar[url];
        if(prev&&now-prev.at<3600000){
            if(prev.data)return prev.data;
            throw Error('Bulletin en attente');
        }
        if(limited)radar[url]={...prev,at:now};
        const raw=await request(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(8000)]),
            headers:prev?.etag?{...headers,'If-None-Match':prev.etag}:headers});
        if(raw.status===304&&prev?.data)return prev.data;
        if(!raw.ok)console.warn('Bulletin HTTP',host,raw.status);
        if(!raw.ok||Number(raw.headers.get('Content-Length'))>6000000||
            (['www.portesdusoleil.com','www.lesgets.com','public.lumiplay.link'].includes(host)&&Number(raw.headers.get('Age'))>=5400)){
            await raw.body?.cancel();
            throw Error('Source indisponible ou périmée');
        }
        const data=await raw.text();
        if(data.length>6000000)throw Error('Page trop volumineuse');
        if(limited){
            JSON.parse(data);
            radar[url]={at:now,etag:raw.headers.get('etag'),data};
        }
        return data;
    }
    function text(url,signal){return once(texts,url,()=>download(url,signal));}
    function json(url,signal){return once(jsons,url,async()=>JSON.parse(await text(url,signal)));}
    function page(url,signal){
        return once(pages,url,async()=>{
            const markup=(await text(url,signal)).replace(/<(style|script(?![^>]*ld\+json))\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
            return parseHTML(markup).document;
        });
    }
    return Object.assign(page,{text,json});
}
