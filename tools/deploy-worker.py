"""Pack site/ into one Cloudflare Worker script (files gzipped + base64-embedded).

Writes .deploy-worker.js: an async function for the Cloudflare API "execute" tool that PUTs
the script `fair-shake` and enables its workers.dev route. Usage:
  npm run build && python3 tools/deploy-worker.py
"""
import base64, gzip, json, mimetypes, os
SITE, NAME = "site", "fair-shake"
TYPES = {".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8",
         ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"}
files = {}
for root, _, names in os.walk(SITE):
    for n in names:
        if n == "_headers": continue
        p = os.path.join(root, n); rel = "/" + os.path.relpath(p, SITE)
        ext = os.path.splitext(n)[1]
        files[rel] = [TYPES.get(ext, mimetypes.guess_type(n)[0] or "application/octet-stream"),
                      base64.b64encode(gzip.compress(open(p, "rb").read(), 9)).decode()]
worker = """const F=%s;
const H={"X-Content-Type-Options":"nosniff","Referrer-Policy":"strict-origin-when-cross-origin","Permissions-Policy":"camera=(), microphone=(), geolocation=()"};
export default{async fetch(req){const u=new URL(req.url);let p=u.pathname;if(p.endsWith("/"))p+="index.html";
const f=F[p]||F[p+".html"];if(!f)return new Response("Not found",{status:404,headers:H});
const bin=Uint8Array.from(atob(f[1]),c=>c.charCodeAt(0));
const body=new Blob([bin]).stream().pipeThrough(new DecompressionStream("gzip"));
return new Response(body,{headers:{...H,"content-type":f[0],"cache-control":p.endsWith(".html")?"no-cache":"public, max-age=300"}});}};""" % json.dumps(files)
code = """async () => {
  const code = %s;
  const meta = { main_module: "worker.js", compatibility_date: "2026-11-01" };
  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify(meta)], { type: "application/json" }));
  form.append("worker.js", new Blob([code], { type: "application/javascript+module" }), "worker.js");
  const put = await cloudflare.request({ method: "PUT", path: `/accounts/${accountId}/workers/scripts/%s`, body: form });
  const sub = await cloudflare.request({ method: "POST", path: `/accounts/${accountId}/workers/scripts/%s/subdomain`, body: { enabled: true, previews_enabled: false } });
  return { ok: put.success, id: put.result?.id, size: code.length, subdomain: sub.success };
}""" % (json.dumps(worker), NAME, NAME)
open(".deploy-worker.js", "w").write(code)
print("wrote .deploy-worker.js", len(code), "bytes;", len(files), "files")
