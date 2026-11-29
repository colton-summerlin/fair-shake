import { build } from "esbuild";
import { cpSync, mkdirSync } from "node:fs";
const dir = "/tmp/fs-stub"; mkdirSync(dir, { recursive: true });
await build({ entryPoints: ["src/main.js"], bundle: true, format: "esm", outfile: dir + "/app.js", loader: { ".json": "json" },
  plugins: [{ name: "stub", setup(b) {
    b.onResolve({ filter: /\.\/ai\.js$/ }, () => ({ path: process.cwd() + "/tests/ai-stub.js" }));
    b.onResolve({ filter: /firebase-config\.js$/ }, () => ({ path: "cfg", namespace: "cfg" }));
    b.onLoad({ filter: /.*/, namespace: "cfg" }, () => ({ contents: "export const isConfigured=true, cloudModel='(stub)', appCheckSiteKey='', firebaseConfig={};", loader: "js" }));
  } }] });
for (const f of ["index.html", "styles.css", "favicon.svg"]) cpSync(f, dir + "/" + f);
