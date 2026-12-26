import manifest from "./latest.json" with { type: "json" };


const basePath = /^(?:\/functions\/v1)?\/meteo74-updates\/([^/]+)$/;

export async function handler(req: Request): Promise<Response> {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  const name = new URL(req.url).pathname.match(basePath)?.[1];
  if (name === "latest.json") {
    return new Response(req.method === "HEAD" ? null : JSON.stringify(manifest), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
      },
    });
  }
  if (name !== manifest.file) return new Response(null, { status: 404 });

  // Public immutable release. Never forward the caller's headers to GitHub.
  const url = "https://raw.githubusercontent.com/infometeo74-ai/meteo74-android/" +
    manifest.sourceCommit + "/" + encodeURIComponent(manifest.file);
  const out = new Headers({
    "Content-Type": "application/vnd.android.package-archive",
    "Content-Disposition": 'attachment; filename="' + manifest.file + '"',
    "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=86400, immutable",
    ETag: '"' + manifest.sha256 + '"', "X-Content-Type-Options": "nosniff",
  });
  const size = manifest.size;
  let start = 0, end = size - 1;
  const range = req.headers.get("Range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (range) {
    start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    if (range[1] && range[2]) end = Math.min(end, Number(range[2]));
    if (start > end) {
      out.set("Content-Range", "bytes */" + size);
      return new Response(null, { status: 416, headers: out });
    }
    out.set("Content-Range", "bytes " + start + "-" + end + "/" + size);
  }
  out.set("Content-Length", String(end - start + 1));
  const options = { status: range ? 206 : 200, headers: out };
  if (req.method === "HEAD") return new Response(null, options);
  try {
    const file = await fetch(url, {redirect:"error", signal:AbortSignal.timeout(45000)});
    if (file.status !== 200) throw Error("Source unavailable");
    const data = await file.arrayBuffer();
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
    const digest = Array.from(hash, n => n.toString(16).padStart(2, "0")).join("");
    if (data.byteLength !== size || digest !== manifest.sha256) throw Error("Invalid APK");
    return new Response(range ? data.slice(start,end+1) : data, options);
  } catch {
    return new Response(null, {status:503, headers:{"Cache-Control":"no-store"}});
  }
}

Deno.serve(handler);
