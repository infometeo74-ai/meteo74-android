// OPERA CIRRUS 1 km. The common M74Q grid includes France, Corsica and
// the eastern edge of the Swiss radar footprint. Keep both original crops.
export const fusionArea = { column: 740, row: 2400, width: 1440, height: 1300 };
export const area = { column: 740, row: 2400, width: 1280, height: 1300 };
export const departmentArea = { column: 1608, row: 3032, width: 128, height: 112 };

function grid({column,row,width,height},quality=false) {
  const out=new Uint8Array(16+width*height*(quality?2:1));
  out.set([77,55,52,quality?81:70]);
  const head=new DataView(out.buffer);
  [width,height,column,row].forEach((v,i)=>head.setUint16(4+2*i,v,true));
  return out;
}

// Queue an existing typed array directly. A Blob would copy the entire
// grid and each compressed tile for every image of the two-hour loop.
function source(bytes) {
  return new ReadableStream({start(controller){controller.enqueue(bytes);controller.close();}});
}

async function gzip(data) {
  const compressed=source(data).pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(compressed).arrayBuffer());
}

// Limit the decompressed size and reuse a single 2 MiB tile for the whole grid.
async function inflate(bytes,format,destination) {
  const stream=source(bytes).pipeThrough(new DecompressionStream(format));
  let offset=0;
  for await (const chunk of stream) {
    if(offset+chunk.length>destination.length)throw Error("Oversized radar block");
    destination.set(chunk,offset);
    offset+=chunk.length;
  }
  if(offset!==destination.length)throw Error("Incomplete radar block");
  return destination;
}

async function decodeFusion(buffer) {
  const view = new DataView(buffer);
  if (view.getUint16(0, true) !== 0x4949 || view.getUint16(2, true) !== 42) throw Error("TIFF header");
  const offset = view.getUint32(4, true);
  const fields = new Map();
  for (let i = 0; i < view.getUint16(offset, true); i++) {
    const at = offset + 2 + 12 * i;
    fields.set(view.getUint16(at, true), { type: view.getUint16(at+2,true), count: view.getUint32(at+4,true), at: at+8 });
  }
  function value(tag, index=0) {
    const f=fields.get(tag);
    if (!f || index>=f.count) throw Error("TIFF field "+tag);
    const size=({3:2,4:4,12:8})[f.type];
    const at=(f.count*size<=4?f.at:view.getUint32(f.at,true))+index*size;
    if (f.type===3) return view.getUint16(at,true);
    if (f.type===4) return view.getUint32(at,true);
    if (f.type===12) return view.getFloat64(at,true);
    throw Error("Unexpected TIFF field type");
  }
  const strip=fields.get(42112);
  const meta=strip && new TextDecoder().decode(new Uint8Array(buffer,view.getUint32(strip.at,true),strip.count));
  if (value(256)!==3800 || value(257)!==4400 || value(258)!==32 || value(259)!==8 ||
      value(277)!==2 || value(284)!==1 || value(317)!==1 || value(339)!==3 ||
      value(33550)!==1000 || value(33550,1)!==1000 || Math.abs(value(33922,3))>1 ||
      Math.abs(value(33922,4))>1 || value(34736)!==55 || value(34736,1)!==10 ||
      !meta?.includes('role="description">DBZH<')) throw Error("Unexpected OPERA grid");
  const {column,row,width,height}=fusionArea, tw=value(322), th=value(323);
  if (tw!==512||th!==512) throw Error("Unexpected radar tile");
  const out=grid(fusionArea,true), plane=width*height;
  const scratch=new Uint8Array(tw*th*8), data=new Float32Array(scratch.buffer);
  // Only accept the documented total quality index in the second sample.
  // Zero is a valid quality value. Absent or unidentified quality is 255.
  out.fill(255,16+plane);
  const hasQuality=/<Item\b(?=[^>]*\bsample="1")(?=[^>]*\bname="task")[^>]*>\s*pl\.imgw\.quality\.qi_total\s*<\/Item>/.test(meta)
    && /<Item\b(?=[^>]*\bsample="1")(?=[^>]*\brole="description")[^>]*>\s*quality1\s*<\/Item>/.test(meta);
  for (let ty=Math.floor(row/th); ty<=Math.floor((row+height-1)/th); ty++) {
    for (let tx=Math.floor(column/tw); tx<=Math.floor((column+width-1)/tw); tx++) {
      const tile=ty*Math.ceil(value(256)/tw)+tx, start=value(324,tile), length=value(325,tile);
      if(!length || start+length>buffer.byteLength)throw Error("Incomplete radar block");
      const bytes=new Uint8Array(buffer,start,length);
      await inflate(bytes,"deflate",scratch);
      const left=Math.max(column,tx*tw), right=Math.min(column+width,(tx+1)*tw);
      const top=Math.max(row,ty*th), bottom=Math.min(row+height,(ty+1)*th);
      for(let y=top;y<bottom;y++){
        let source=2*((y-ty*th)*tw+left-tx*tw), dest=16+(y-row)*width+left-column;
        for(let x=left;x<right;x++,source+=2,dest++){
          const z=data[source];
          out[dest]=z===-9999000?255:!Number.isFinite(z)||z<=-8888000?0:Math.max(1,Math.min(254,Math.round((z+32)*2)+1));
          const q=data[source+1];
          if(hasQuality&&q>=0&&q<=1)out[dest+plane]=Math.round(q*100);
        }
      }
    }
  }
  return out;
}

function crop(source,target,quality) {
  const out=grid(target,quality);
  const {width,height}=target;
  const offset=(target.row-fusionArea.row)*fusionArea.width+target.column-fusionArea.column;
  for(let band=0;band<(quality?2:1);band++) {
    for(let y=0;y<height;y++) {
      const start=16+offset+(band*fusionArea.height+y)*fusionArea.width;
      out.set(source.subarray(start,start+width),16+(band*height+y)*width);
    }
  }
  return out;
}

// New clients only need one compressed product. Generate both old crops
// together if an older device requests them, without another upstream TIFF.
export async function extractFusion(buffer) {
  return gzip(await decodeFusion(buffer));
}

export async function legacyProducts(fusion) {
  const raw=await inflate(fusion,"gzip",grid(fusionArea,true));
  const [france,department]=await Promise.all([
    gzip(crop(raw,area,false)),gzip(crop(raw,departmentArea,true))
  ]);
  return {france,department};
}

export async function extractProducts(buffer) {
  const fusion=await extractFusion(buffer);
  return {fusion,...await legacyProducts(fusion)};
}

export async function extractGrid(buffer) {
  return gzip(crop(await decodeFusion(buffer),area,false));
}
