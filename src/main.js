import demo from "../data/demo.json";
import { initFirebase, warmUpDevice, deviceStatus, readCall, writeReply, appCheckState } from "./ai.js";
import { isConfigured, cloudModel } from "./firebase-config.js";
import { findRange, canonicalCity, money, JOB_LABEL } from "./prices.js";
import { initStore, loadShop, saveShop, loadHistory, saveHistory, backend } from "./store.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const state = { shop: { ...demo.shop }, calls: demo.calls.map((c) => ({ ...c })), sel: null, mode: "auto", results: {}, busy: false };
const configured = initFirebase();
let devState = "unsupported";

// ---------- "How it's running" (footer toggle) ----------
async function renderStatus() {
  devState = await deviceStatus();
  const devText = { available: "Gemini Nano ready on this device", downloadable: "Gemini Nano: downloadable", downloading: "Gemini Nano: downloading", unavailable: "No Gemini Nano on this device", unsupported: "No Gemini Nano on this device" }[devState] || devState;
  $("#status").innerHTML = `
    <span class="path ${devState === "available" ? "dev" : ""}"><i></i>${esc(devText)}</span>
    <span class="path ${configured ? "cloud" : ""}"><i></i>${configured ? "Cloud fallback: " + esc(cloudModel) : "Cloud: not configured"}</span>
    <span class="path ${backend === "firestore" ? "cloud" : ""}"><i></i>Customer notes: ${backend === "firestore" ? "Firestore" : "this browser"}</span>
    <span class="path"><i></i>App Check: ${esc(appCheckState || "off")}</span>
    ${navigator.onLine ? "" : '<span class="path warn"><i></i>Offline</span>'}`;
}
function banner(html) { const b = $("#banner"); b.innerHTML = html; b.hidden = !html; }

// ---------- callers ----------
function renderCalls() {
  $("#shopLabel").textContent = `Who called? · ${state.shop.shortName} (demo)`;
  $("#calls").innerHTML = state.calls.map((c, i) => {
    const r = state.results[c.id];
    const sub = esc(c.hint || c.time);
    return `<button class="call ${state.sel === c.id ? "on" : ""}" role="listitem" data-id="${c.id}" aria-current="${state.sel === c.id}">
      <span class="av a${i % 4}" aria-hidden="true">${esc((c.name.replace(/^Don /, "") || "?")[0])}</span>
      <span class="nm"><b>${esc(c.name)}${c.returning ? ' <span class="ret">returning</span>' : ""}</b><small>${sub}</small></span>${r?.reply ? '<span class="done" aria-label="drafted">✓</span>' : ""}</button>`;
  }).join("") + `<button class="call add" id="newCallBtn" aria-label="Paste a new missed call" title="Paste a new missed call"><span class="av" aria-hidden="true">+</span></button>`;
  document.querySelectorAll(".call[data-id]").forEach((b) => b.onclick = () => select(b.dataset.id));
  $("#newCallBtn").onclick = () => {
    if (state.busy) return;
    const id = "c" + Date.now();
    state.calls.push({ id, name: "New caller", phone: "", time: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), note: "" });
    select(id); $("#note")?.focus();
  };
}
function select(id) { if (state.busy) return; state.sel = id; renderCalls(); renderMain(); }

// ---------- small path tag ----------
const PATH = { ON_DEVICE: ["dev", "On this device"], IN_CLOUD: ["cloud", "In the cloud"], UNKNOWN: ["", "Path unknown"] };
const pathTag = (r, extra = "") => { const [c, t] = PATH[r.source] || PATH.UNKNOWN; return `<span class="path ${c}"><i></i>${t} · ${(r.ms / 1000).toFixed(1)}s${extra}</span>`; };
const busyTag = (t) => `<span class="path busy"><i></i>${t}</span>`;

// ---------- step 2: the fair price ----------
function rangeBody(rg) {
  if (rg.status !== "ok") {
    const why = { no_job: "This doesn't look like a job we have published prices for.", no_page: "No published price for this job yet.", no_row: "No matching published price." }[rg.status] || "";
    return `<p class="wait">${why} So the reply won't mention a price.</p>`;
  }
  const b = rg.band, lo = b.min, hi = b.max, span = hi - lo || 1;
  const pct = (v) => ((v - lo) / span) * 84 + 8;
  const where = rg.scope === "city"
    ? `<span class="where">${esc(rg.pageCity)} · ${esc(rg.item)}</span>`
    : `<span class="where">${esc(rg.item)}</span><span class="fallback">Texas statewide price${rg.city ? ` · no ${esc(rg.city)} page yet` : ""}</span>`;
  return `<div class="range" aria-label="Typical price range">
    <div class="rtop">${where}</div>
    <div class="big">${money(b.typLow)}–${money(b.typHigh)}</div>
    <span class="honest">Published estimates · not a quote</span>
    <div class="track" role="img" aria-label="Full spread ${money(lo)} to ${money(hi)}${b.plus ? " plus" : ""}; typical ${money(b.typLow)} to ${money(b.typHigh)}">
      <div class="full" style="left:${pct(lo)}%;width:${pct(hi) - pct(lo)}%"></div>
      <div class="zone" style="left:${pct(b.typLow)}%;width:${Math.max(pct(b.typHigh) - pct(b.typLow), 2)}%"></div>
    </div>
    <div class="scale"><div style="left:${pct(lo)}%"><b>${money(lo)}</b>low</div><div class="typ" style="left:${(pct(b.typLow) + pct(b.typHigh)) / 2}%">typical</div><div style="left:${pct(hi)}%"><b>${money(hi)}${b.plus ? "+" : ""}</b>high</div></div>
    ${rg.service ? `<p class="fine">${esc(rg.service.item)}: usually ${money(rg.service.band.typLow)}–${money(rg.service.band.typHigh)}.</p>` : ""}
    <p class="fine">Source: <a href="${esc(rg.page)}" target="_blank" rel="noopener">${esc(rg.page.replace("https://", ""))}</a>${rg.sources.length ? `, citing ${rg.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title.split(",")[0])}</a>`).join(", ")}` : ""}. Picked by code, not by the AI.</p>
  </div>`;
}

// ---------- step 3: phone ----------
function phone(c, r) {
  let body;
  if (r.writing) body = `<div class="typing" aria-label="Otto is writing"><i></i><i></i><i></i></div>`;
  else if (r.reply) body = `<div class="bubble"><textarea id="reply" class="bubble-edit" aria-label="Draft reply, editable">${esc(r.reply.text.trim())}</textarea></div>`;
  else body = `<div class="ph-empty">Your reply shows up here.</div>`;
  return `<div class="phone" aria-label="Reply preview"><div class="screen">
    <div class="convo"><div class="whom"><b>${esc(r.call?.callerName || c.name)}</b>${esc(c.phone || "")}</div>
      <div class="missed">Missed call · ${esc(c.time)}</div>${body}</div>
    <div class="actions"><button class="btn ghost" id="copy" ${r.reply ? "" : "disabled"}>Copy</button><a class="btn" id="sms" href="#" ${r.reply ? "" : 'aria-disabled="true" tabindex="-1" style="opacity:.45;pointer-events:none"'}>Open in Messages</a></div>
  </div></div><p class="sendnote">Nothing sends by itself. You press send.</p>`;
}

const step = (n, title, st, meta, inner) => `<section class="step ${st}" data-step="${n}">
  <div class="sh"><span class="num" aria-hidden="true">${n}</span><h2>${title}</h2>${meta ? `<span class="meta">${meta}</span>` : ""}</div>
  <div class="sb">${inner}</div></section>`;

// ---------- main ----------
function renderMain() {
  const c = state.calls.find((x) => x.id === state.sel);
  if (!c) { $("#main").innerHTML = `<p class="wait">Pick a caller above to start.</p>`; return; }
  const r = state.results[c.id] || (state.results[c.id] = {});
  const call = r.call, p = r.pipe || {};
  const lang = r.langChoice || "auto";
  const hist = r.history || c.history || [];
  const s1 = `
    <h1>${esc(call?.callerName || c.name)}${call?.city ? `<span class="muted"> · ${esc(call.city)}</span>` : ""}</h1>
    <textarea id="note" rows="3" aria-label="Missed call note">${esc(c.note)}</textarea>
    ${c.returning ? `<details class="hist" ${r.historyUsed ? "open" : ""}><summary>Past visits (${hist.length})</summary><textarea id="hist" rows="4" aria-label="Customer history">${esc(hist.join("\n"))}</textarea></details>` : ""}
    <div class="controls">
      <button class="btn big" id="draft" ${configured && !state.busy ? "" : "disabled"}>${state.busy ? "Working…" : r.reply ? "Write it again" : "Write my reply"}</button>
      <details class="opts"><summary>Options</summary>
        <div class="seg" role="group" aria-label="Reply language">
          ${[["auto", "Caller's language"], ["en", "English"], ["es", "Español"]].map(([v, t]) => `<button data-lang="${v}" aria-pressed="${lang === v}">${t}</button>`).join("")}
        </div></details>
    </div>
    ${r.err ? `<div class="err" role="alert">${r.err}</div>` : ""}`;
  const m1 = p.read?.st === "active" ? busyTag("Reading…") : p.read?.d || "";
  const m2 = r.range ? `<span class="path data"><i></i>Bundled data · no AI</span>` : "";
  const m3 = p.write?.st === "active" ? busyTag("Writing…") : p.write?.d || "";
  $("#main").innerHTML = `<div class="flow">
    ${step(1, "Missed call", "on", m1, s1)}
    ${step(2, "Fair price", r.range ? "on" : "wait", m2, r.range ? rangeBody(r.range) : `<p class="wait">The published price for this job lands here.</p>`)}
    ${step(3, "Reply", r.reply || r.writing ? "on" : "wait", m3, phone(c, r))}
  </div>`;
  for (const t of [$("#note")]) if (t) { t.style.height = "auto"; t.style.height = t.scrollHeight + 4 + "px"; }
  const rep = $("#reply"); if (rep) { const fit = () => { rep.style.height = "auto"; rep.style.height = rep.scrollHeight + "px"; }; fit(); rep.addEventListener("input", fit); }
  document.querySelectorAll(".seg button").forEach((b) => b.onclick = () => { r.langChoice = b.dataset.lang; document.querySelectorAll(".seg button").forEach((x) => x.setAttribute("aria-pressed", x === b)); });
  $("#draft")?.addEventListener("click", () => draft(c));
  $("#copy")?.addEventListener("click", async () => { await navigator.clipboard.writeText($("#reply").value).catch(() => {}); const b = $("#copy"); b.textContent = "Copied!"; b.classList.add("yay"); setTimeout(() => { if (b) { b.textContent = "Copy"; b.classList.remove("yay"); } }, 1600); });
  $("#sms")?.addEventListener("click", (e) => {
    e.preventDefault(); if (!r.reply) return;
    const num = (c.phone || "").replace(/[^\d+]/g, "");
    // Demo callers use fictional 555 numbers, so the recipient is left blank on purpose.
    location.href = `sms:${c.realNumber ? num : ""}?&body=${encodeURIComponent($("#reply").value)}`;
  });
}

// Glide the next step into view as the flow moves down the page.
function reveal(n, block) {
  const el = document.querySelector(`[data-step="${n}"]`); if (!el) return;
  const rc = el.getBoundingClientRect(); if (rc.top >= 0 && rc.bottom <= innerHeight) return;
  el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block });
}
function setListening(on) { $("#ottoMark")?.classList.toggle("listen", on); }

// ---------- the pipeline ----------
async function draft(c) {
  if (state.busy) return;
  warmUpDevice(() => {});
  const r = state.results[c.id];
  const note = $("#note").value.trim(); c.note = note;
  r.history = c.returning ? $("#hist").value.split("\n").map((s) => s.trim()).filter(Boolean) : null;
  if (c.returning) saveHistory(c.id, r.history).catch(() => {});
  const writeMode = state.mode !== "auto" ? state.mode : (r.history?.length ? "prefer_in_cloud" : "prefer_on_device");
  const readMode = state.mode !== "auto" ? state.mode : "prefer_on_device";
  state.busy = true; setListening(true);
  Object.assign(r, { err: null, range: null, reply: null, writing: false, pipe: { read: { st: "active" } } });
  renderMain();
  try {
    const read = await readCall(note, readMode);
    const call = read.data; call.city = canonicalCity(call.city) || call.city; r.call = call;
    r.pipe.read = { st: "done", d: pathTag(read) };
    const range = findRange(call); r.range = range;
    r.pipe.write = { st: "active" };
    r.writing = true; renderMain(); renderCalls(); reveal(2, "start");
    const useRange = state.shop.showRanges && range.status === "ok";
    const language = (r.langChoice || "auto") === "auto" ? call.language : r.langChoice;
    const slot = call.urgency === "urgent" ? state.shop.openings[0] : (state.shop.openings[1] || state.shop.openings[0]);
    const reply = await writeReply({ note, call, shop: state.shop, slot, language, history: r.history,
      range: useRange ? { scope: range.scope, pageCity: range.pageCity, item: range.item, low: money(range.band.typLow), high: money(range.band.typHigh) } : null }, writeMode);
    r.reply = reply; r.historyUsed = !!r.history?.length; r.writing = false;
    r.pipe.write = { st: "done", d: pathTag(reply, `${language === "es" ? " · Español" : ""}${r.historyUsed ? " · used past visits" : ""}`) };
  } catch (e) {
    console.error(e);
    r.writing = false;
    for (const k of ["read", "write"]) if (r.pipe[k]?.st === "active") r.pipe[k] = { st: "fail", d: '<span class="path warn"><i></i>Stopped</span>' };
    const msg = String(e.message || e);
    r.err = /App Check/i.test(msg) ? `The AI request was rejected by Firebase App Check ${esc(msg)}`
      : `Couldn't draft: ${esc(msg)}${navigator.onLine ? "" : " — you're offline and Gemini Nano isn't ready on this device."}`;
  }
  state.busy = false; setListening(false);
  renderCalls(); renderMain(); renderStatus();
  if (r.reply) reveal(3, "end");
}

// ---------- settings ----------
function fillSettings() {
  $("#sName").value = state.shop.name; $("#sShort").value = state.shop.shortName; $("#sVoice").value = state.shop.voice;
  $("#sOpen").value = state.shop.openings.join("\n"); $("#sRanges").checked = state.shop.showRanges; $("#sMode").value = state.mode;
}
$("#saveShop").onclick = async () => {
  state.shop = { ...state.shop, name: $("#sName").value.trim(), shortName: $("#sShort").value.trim(), voice: $("#sVoice").value.trim(),
    openings: $("#sOpen").value.split("\n").map((s) => s.trim()).filter(Boolean), showRanges: $("#sRanges").checked };
  state.mode = $("#sMode").value;
  try { await saveShop(state.shop); $("#saveNote").textContent = backend === "firestore" ? "✓ Saved to Firestore" : "✓ Saved in this browser"; }
  catch (e) { $("#saveNote").textContent = "Save failed: " + e.message; }
  renderCalls();
};
// ---------- boot ----------
(async function boot() {
  if (!isConfigured) banner(`<b>Setup needed:</b> this build has no Firebase project config yet, so drafting is turned off.`);
  state.sel = state.calls[0]?.id || null;
  fillSettings(); renderCalls(); renderMain(); renderStatus();
  if (configured) {
    await initStore();
    state.shop = await loadShop(state.shop);
    for (const c of state.calls) if (c.returning) c.history = await loadHistory(c.id, c.history);
    fillSettings(); renderCalls(); renderStatus();
  }
  window.addEventListener("online", renderStatus); window.addEventListener("offline", renderStatus);
})();
