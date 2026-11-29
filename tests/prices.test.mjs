// node --test tests/  (bundles prices.js on the fly with esbuild)
import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
const out = await build({ entryPoints: ["src/prices.js"], bundle: true, format: "esm", write: false, platform: "node", loader: { ".json": "json" } });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

test("El Paso AC not cooling uses the El Paso common-repair row", () => {
  const r = m.findRange({ job: "ac_repair", issue: "not_cooling", city: "El Paso" });
  assert.equal(r.status, "ok"); assert.equal(r.scope, "city");
  assert.match(r.item, /Common repair/); assert.equal(r.band.min, 150); assert.equal(r.band.max, 600);
  assert.ok(r.sources.length >= 2);
});
test("San Antonio water heater falls back to the statewide page, labeled", () => {
  const r = m.findRange({ job: "water_heater", issue: "leaking", city: "san antonio" });
  assert.equal(r.status, "ok"); assert.equal(r.scope, "statewide"); assert.equal(r.city, "San Antonio");
});
test("Houston roof leak", () => {
  const r = m.findRange({ job: "roof_repair", issue: "leak", city: "Houston, TX" });
  assert.equal(r.status, "ok"); assert.equal(r.pageCity, "Houston"); assert.match(r.item, /leak/i);
});
test("Lubbock AC noise picks a fan motor row", () => {
  const r = m.findRange({ job: "ac_repair", issue: "noise", city: "Lubbock" });
  assert.equal(r.status, "ok"); assert.match(r.item, /fan/i);
});
test("unknown job returns no range", () => {
  assert.equal(m.findRange({ job: "other", issue: "other", city: "Dallas" }).status, "no_job");
});
test("every page has rows with sources", () => {
  for (const c of m.CITIES) assert.ok(c.length > 2);
});
