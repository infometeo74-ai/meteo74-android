import { extractFusion, legacyProducts } from "./grid.mjs";

const mirrors = [
  "https://object-store.os-api.cci1.ecmwf.int/openradar-24h-backup",
  "https://s3.r1.cloud.eumetsat.int/openradar-24h",
];
const cors = { "Access-Control-Allow-Origin":"*", "X-Content-Type-Options":"nosniff", "Access-Control-Allow-Headers":"authorization, apikey, content-type" };
type Products = {
  fusion: Awaited<ReturnType<typeof extractFusion>>,
  legacy?: ReturnType<typeof legacyProducts>,
};
const frames = new Map<number, Products>();
const pending = new Map<number, Promise<Products>>();
let catalog: {at:number,items:Map<number,string>} | null = null;
let listing: Promise<Map<number,string>> | null = null;

function stamp(t:number) { return new Date(t*1000).toISOString().slice(0,16).replace(/[-:]/g,""); }
// An Android client may still be playing an announced scan when the next
// one pushes it out of the two-hour catalogue. Both archives use this key.
function archiveURL(time:number) {
  const s=stamp(time);
  return mirrors[0]+"/"+s.slice(0,4)+"/"+s.slice(4,6)+"/"+s.slice(6,8)+"/OPERA/COMP/OPERA@"+s+"@0@DBZH.tiff";
}
async function discover(now:number) {
  const start=now-10800, hours=new Set<string>();
  for(let t=Math.floor(start/3600)*3600;t<=now;t+=3600)hours.add(stamp(t).slice(0,11));
  const items=new Map<number,string>();
  for(const base of mirrors){
    await Promise.all(Array.from(hours,async h=>{
      const dir=h.slice(0,4)+"/"+h.slice(4,6)+"/"+h.slice(6,8)+"/OPERA/COMP/";
      const qs=new URLSearchParams({"list-type":"2",prefix:dir+"OPERA@"+h,"max-keys":"150"});
      try{
        const response=await fetch(base+"?"+qs,{signal:AbortSignal.timeout(9000)});
        if(!response.ok)return;
        const xml=await response.text();
        for(const match of xml.matchAll(/<Key>([0-9/]+\/OPERA\/COMP\/OPERA@(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)@0@DBZH\.tiff)<\/Key>/g)){
          const t=Date.UTC(+match[2],+match[3]-1,+match[4],+match[5],+match[6])/1000;
          if(t>=start&&t<=now+60&&t%300===0&&!items.has(t))items.set(t,base+"/"+match[1]);
        }
      }catch{/* Try another mirror when this hour is unavailable. */}
    }));
    // Merge missing scans from the other mirror only for a stale or incomplete sequence.
    const newest=Math.max(...items.keys());
    if(newest>=now-900&&Array.from({length:25},(_,i)=>newest-i*300).every(t=>items.has(t)))break;
  }
  const newest=Math.max(...items.keys());
  if(newest<now-3600)throw Error("Observations indisponibles");
  return new Map(Array.from(items).filter(([t])=>t>=newest-7200).sort((a,b)=>a[0]-b[0]));
}
async function available(){
  const now=Math.floor(Date.now()/1000);
  if(catalog&&now-catalog.at<60)return catalog.items;
  listing??=discover(now).then(items=>{catalog={at:now,items};return items;}).catch(error=>{
    if(catalog&&now-catalog.at<300)return catalog.items;
    throw error;
  }).finally(()=>{listing=null;});
  return listing;
}
async function loadFusion(url:string) {
  // Both mirrors publish the same object keys, sometimes with a delay.
  const primary=mirrors.find(base=>url.startsWith(base+"/"))!;
  const alternate=mirrors.find(base=>base!==primary)!+url.slice(primary.length);
  for(const endpoint of [url,alternate]){
    try{
      const response=await fetch(endpoint,{signal:AbortSignal.timeout(7500)});
      if(!response.ok){await response.body?.cancel();throw Error("Observation indisponible");}
      if(Number(response.headers.get("Content-Length"))>24_000_000){await response.body?.cancel();throw Error("Format inattendu");}
      const bytes=await response.arrayBuffer();
      if(bytes.byteLength>24_000_000)throw Error("Format inattendu");
      return await extractFusion(bytes);
    }catch(error){if(endpoint===alternate)throw error;}
  }
  throw Error("Observation indisponible");
}
async function prepare(time:number,url:string):Promise<Products>{
  const saved=frames.get(time);if(saved)return saved;
  const task=pending.get(time);if(task)return task;
  const job=(async()=>{
    const packed={fusion:await loadFusion(url)};
    for(const t of frames.keys())if(t<time-10800)frames.delete(t);
    if(frames.size>=28)frames.delete(frames.keys().next().value!);
    frames.set(time,packed);return packed;
  })().finally(()=>pending.delete(time));
  pending.set(time,job);return job;
}
Deno.serve(async req=>{
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:{...cors,"Access-Control-Allow-Methods":"GET, OPTIONS"}});
  if(req.method!=="GET")return new Response(null,{status:405,headers:{...cors,Allow:"GET, OPTIONS"}});
  const path=new URL(req.url).pathname.split("/").pop()||"";
  const file=/^(\d{10})(\.74|\.fusion)?\.bin$/.exec(path);
  if(path!=="frames"&&!file)return new Response(null,{status:404,headers:cors});
  try{
    if(!file){
      const items=await available();
      return Response.json({times:[...items.keys()],quality74:true,qualityFusion:true},{headers:{...cors,"Cache-Control":"public, max-age=45"}});
    }
    const time=Number(file[1]),age=Math.floor(Date.now()/1000)-time;
    if(time%300!==0||age < -60||age>10800)return new Response(null,{status:404,headers:cors});
    const cached=frames.get(time)??pending.get(time);
    let url=catalog?.items.get(time);
    if(!cached&&!url){
      if(age>=7200)url=archiveURL(time);
      else{
        try{url=(await available()).get(time);}
        catch{url=archiveURL(time);}
      }
    }
    const products=cached?await cached:url?await prepare(time,url):null;
    if(!products)return new Response(null,{status:404,headers:cors});
    let bytes=products.fusion;
    if(file[2]!==".fusion"){
      products.legacy??=legacyProducts(products.fusion).catch(error=>{delete products.legacy;throw error;});
      const legacy=await products.legacy;
      bytes=file[2]?legacy.department:legacy.france;
    }
    return new Response(bytes as BodyInit,{headers:{...cors,"Content-Type":"application/octet-stream","Content-Encoding":"gzip","Cache-Control":"public, max-age=7200, immutable"}});
  }catch{return new Response("Radar momentanément indisponible",{status:503,headers:{...cors,"Cache-Control":"no-store"}});}
});
