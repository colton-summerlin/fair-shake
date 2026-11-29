// Bundles src/ into site/ (the folder deployed to Cloudflare Pages).
import { build } from "esbuild";
import { cpSync, mkdirSync } from "node:fs";
mkdirSync("site", { recursive: true });
await build({ entryPoints: ["src/main.js"], bundle: true, format: "esm", minify: true, sourcemap: false,
  target: ["chrome120"], outfile: "site/app.js", loader: { ".json": "json" } });
for (const f of ["index.html", "styles.css", "favicon.svg", "_headers"]) { try { cpSync(f, "site/" + f); } catch {} }
console.log("built site/");
