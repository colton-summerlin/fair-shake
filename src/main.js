import demo from "../data/demo.json";
import { initFirebase, warmUpDevice, deviceStatus, readCall, writeReply } from "./ai.js";
import { isConfigured, cloudModel } from "./firebase-config.js";
import { findRange, canonicalCity, money, JOB_LABEL, PAGE_COUNT, DATA_DATE } from "./prices.js";
import { initStore, loadShop, saveShop, loadHistory, saveHistory, backend } from "./store.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const state = { shop: { ...demo.shop }, calls: demo.calls.map((c) => ({ ...c })), sel: null, mode: "auto", results: {} };
const configured = initFirebase();

// ---------- status ----------
async function renderStatus() {
  const dev = await deviceStatus();
  const devText = { available: "ready on this device", downloadable: "can download (click Draft to start)", downloading: "downloading", unavailable: "not available here", unsupported: "not in this browser" }[dev] || dev;
  $("#status").innerHTML = `
    <div><span class="dot ${dev === "available" ? "green" : "grey"}"></span>Gemini Nano: ${esc(devText)}</div>
    <div><span class="dot ${configured ? "teal" : "grey"}"></span>Cloud fallback: ${configured ? esc(cloudModel) : "not configured"}</div>
    <div><span class="dot ${backend === "firestore" ? "teal" : "grey"}"></span>Saved notes: ${backend === "firestore" ? "Cloud Firestore" : "this browser"}</div>`;
}

function banner(html) { const b = $("#banner"); b.innerHTML = html; b.hidden = !html; }

// ---------- sidebar ----------
function renderCalls() {
  $("#shopLabel").textContent = `Missed today · ${state.shop.shortName} (demo)`;
  $("#calls").innerHTML = state.calls.map((c) => {
    const r = state.results[c.id];
    const sub = r?.call ? `${JOB_LABEL[r.call.job] || ""}${r.call.city ? " · " + esc(r.call.city) : ""}` : esc(c.note.slice(0, 46)) + "…";
    return `<button class="call ${state.sel === c.id ? "on" : ""}" data-id="${c.id}">
      <b>${esc(c.name)}${c.returning ? ' <span class="pill">returning</span>' : ""}</b>
      <span>${sub} · ${esc(c.time)}</span>${r?.reply ? '<span class="done">drafted</span>' : ""}</button>`;
  }).join("");
  document.querySelectorAll(".call").forEach((b) => b.onclick = () => select(b.dataset.id));
}

function select(id) { state.sel = id; renderCalls(); renderMain(); }

// ---------- range bar ----------
function rangeBar(rg) {
  if (!rg || rg.status !== "ok") {
    const why = { no_job: "This doesn't look like a job we have published ranges for.", no_page: "No published range for this job yet.", no_row: "No matching published range." }[rg?.status] || "";
    return `<div class="card"><div class="lbl">Typical price range</div><p class="muted">${why} The reply won't mention a price.</p></div>`;
  }
  const b = rg.band, lo = b.min, hi = b.max, span = hi - lo || 1;
  const pct = (v) => ((v - lo) / span) * 86 + 7; // keep 7% padding on both ends
  const where = rg.scope === "city" ? rg.pageCity : `Texas statewide${rg.city ? ` (no ${esc(rg.city)} page yet)` : ""}`;
  return `<div class="card">
    <div class="lbl">Typical range · ${esc(where)} · ${esc(rg.item)}</div>
    <div class="bar">
      <div class="full" style="left:${pct(lo)}%;width:${pct(hi) - pct(lo)}%"></div>
      <div class="zone" style="left:${pct(b.typLow)}%;width:${Math.max(pct(b.typHigh) - pct(b.typLow), 2)}%"></div>
      ${b.typLow !== lo ? `<div class="tl" style="left:${pct(b.typLow)}%">${money(b.typLow)}</div>` : ""}
      ${b.typHigh !== hi ? `<div class="th" style="left:${pct(b.typHigh)}%">${money(b.typHigh)}</div>` : ""}
    </div>
    <div class="ends"><span style="left:${pct(lo)}%">${money(lo)}</span><span style="left:${pct(hi)}%">${money(hi)}${b.plus ? "+" : ""}</span></div>
    <div class="legend"><span class="sw z"></span>middle of the published ranges <span class="sw f"></span>full spread across sources</div>
    ${rg.service ? `<div class="fine">${esc(rg.service.item)}: usually ${money(rg.service.band.typLow)}–${money(rg.service.band.typHigh)}.</div>` : ""}
    <div class="fine">Published estimates, not a quote. From <a href="${esc(rg.page)}" target="_blank" rel="noopener">${esc(rg.page.replace("https://", ""))}</a>, citing ${rg.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title.split(",")[0])}</a>`).join(", ") || "its listed sources"}.</div>
  </div>`;
}

const PATH = { ON_DEVICE: ["green", "on this device"], IN_CLOUD: ["teal", "in the cloud"], UNKNOWN: ["grey", "unknown path"] };
const pathBadge = (r) => { const [c, t] = PATH[r.source] || PATH.UNKNOWN; return `<span class="badge"><span class="dot ${c}"></span>${t} · ${(r.ms / 1000).toFixed(1)}s</span>`; };

// ---------- main card ----------
function renderMain() {
  const c = state.calls.find((x) => x.id === state.sel);
  if (!c) {
    $("#main").innerHTML = `<div class="empty"><h1>Pick a missed call</h1><p>Fair Shake reads the note, finds the published Texas price range for that job and city, and drafts a reply with a callback time. You decide what gets sent.</p><p class="muted">${PAGE_COUNT} cost pages from texasrepaircosts.com bundled (extracted ${esc(DATA_DATE)}). Works offline when Gemini Nano is ready in Chrome.</p></div>`;
    return;
  }
  const r = state.results[c.id] || {};
  const call = r.call;
  $("#main").innerHTML = `
    <div class="top"><div><h1>${esc(call?.callerName || c.name)}${call?.city ? ", " + esc(call.city) : ""}</h1>
      <div class="sub">Missed call ${esc(c.time)}${call ? " · " + esc(JOB_LABEL[call.job]) + " · " + esc(call.summary) : ""}</div></div>
      ${call ? `<span class="chip ${call.urgency}">${{ urgent: "Urgent", soon: "Soon", routine: "Routine" }[call.urgency] || ""}</span>` : ""}</div>
    <div class="note"><textarea id="note" rows="3" aria-label="Missed call note">${esc(c.note)}</textarea></div>
    ${c.returning ? `<details class="hist" ${r.historyUsed ? "open" : ""}><summary>Customer history (${(r.history || c.history).length} notes${backend === "firestore" ? ", Firestore" : ""})</summary><textarea id="hist" rows="4">${esc((r.history || c.history).join("\n"))}</textarea></details>` : ""}
    <div class="row">
      <label class="lang">Reply in <select id="lang"><option value="auto">Caller's language</option><option value="en">English</option><option value="es">Español</option></select></label>
      <button class="btn" id="draft" ${configured ? "" : "disabled"}>${r.reply ? "Redraft" : "Draft reply"}</button>
    </div>
    <div id="steps" class="steps">${r.steps || ""}</div>
    ${r.range ? rangeBar(r.range) : ""}
    ${r.reply ? `<div class="card">
      <div class="lbl">Draft reply · you send it</div>
      <textarea id="reply" class="reply" rows="5">${esc(r.reply.text.trim())}</textarea>
      <div class="foot2"><div class="badge-row"><span class="otto" aria-hidden="true"><i></i></span>Drafted by Otto ${pathBadge(r.reply)}</div>
      <div><button class="btn ghost" id="copy">Copy</button><a class="btn" id="sms" href="#">Open in Messages</a></div></div>
      <div class="fine">Nothing is sent automatically. "Open in Messages" opens your phone's texting app with this draft; you press send.</div>
    </div>` : ""}`;
  if ($("#lang")) $("#lang").value = r.langChoice || "auto";
  $("#draft")?.addEventListener("click", () => draft(c));
  $("#copy")?.addEventListener("click", async () => { await navigator.clipboard.writeText($("#reply").value); $("#copy").textContent = "Copied"; });
  $("#sms")?.addEventListener("click", (e) => {
    e.preventDefault();
    const num = (c.phone || "").replace(/[^\d+]/g, "");
    // Demo callers use fictional 555 numbers, so the recipient is left blank on purpose.
    location.href = `sms:${c.realNumber ? num : ""}?&body=${encodeURIComponent($("#reply").value)}`;
  });
}

function stepLine(label, res, extra = "") { return `<div class="step"><span>${label}</span>${res ? pathBadge(res) : '<span class="spin"></span>'}${extra}</div>`; }

// ---------- the pipeline ----------
async function draft(c) {
  warmUpDevice((p) => { const s = $("#status"); if (s) s.dataset.dl = Math.round(p * 100); });
  const r = (state.results[c.id] = state.results[c.id] || {});
  const note = $("#note").value.trim();
  c.note = note;
  r.langChoice = $("#lang").value;
  r.history = c.returning ? $("#hist").value.split("\n").map((s) => s.trim()).filter(Boolean) : null;
  if (c.returning) saveHistory(c.id, r.history).catch(() => {});
  const btn = $("#draft"); btn.disabled = true; btn.textContent = "Working…";
  const steps = $("#steps");
  // Routing: short notes stay on-device; drafts that carry long customer history prefer the cloud.
  const writeMode = state.mode !== "auto" ? state.mode : (r.history?.length ? "prefer_in_cloud" : "prefer_on_device");
  const readMode = state.mode !== "auto" ? state.mode : "prefer_on_device";
  try {
    steps.innerHTML = stepLine("Reading the note");
    const read = await readCall(note, readMode);
    const call = read.data;
    call.city = canonicalCity(call.city) || call.city;
    r.call = call;
    const range = findRange(call);
    r.range = range;
    let rangeLine = range.status === "ok" ? `<span class="muted"> matched “${esc(range.item)}”</span>` : '<span class="muted"> no published range</span>';
    steps.innerHTML = stepLine("Read the note", read) + `<div class="step"><span>Looked up Texas range</span><span class="badge"><span class="dot green"></span>bundled data, no AI</span>${rangeLine}</div>` + stepLine(writeMode === "prefer_in_cloud" ? "Writing the reply (with customer history)" : "Writing the reply");
    const useRange = state.shop.showRanges && range.status === "ok";
    const language = r.langChoice === "auto" ? call.language : r.langChoice;
    const slot = call.urgency === "urgent" ? state.shop.openings[0] : (state.shop.openings[1] || state.shop.openings[0]);
    const reply = await writeReply({
      note, call, shop: state.shop, slot, language, history: r.history,
      range: useRange ? { scope: range.scope, pageCity: range.pageCity, item: range.item, low: money(range.band.typLow), high: money(range.band.typHigh) } : null,
    }, writeMode);
    r.reply = reply; r.historyUsed = !!r.history?.length;
    r.steps = stepLine("Read the note", read) + `<div class="step"><span>Looked up Texas range</span><span class="badge"><span class="dot green"></span>bundled data, no AI</span>${rangeLine}</div>` + stepLine(r.historyUsed ? "Wrote the reply (used customer history)" : "Wrote the reply", reply);
  } catch (e) {
    console.error(e);
    r.steps = `<div class="err">Couldn't draft: ${esc(e.message || e)}. ${navigator.onLine ? "" : "You're offline and Gemini Nano isn't ready on this device yet."}</div>`;
  }
  renderCalls(); renderMain(); renderStatus();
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
  try { await saveShop(state.shop); $("#saveNote").textContent = backend === "firestore" ? "Saved to Firestore" : "Saved in this browser"; }
  catch (e) { $("#saveNote").textContent = "Save failed: " + e.message; }
  renderCalls();
};
$("#newCallBtn").onclick = () => {
  const id = "c" + Date.now();
  state.calls.unshift({ id, name: "New caller", phone: "", time: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), note: "" });
  select(id); $("#note")?.focus();
};

// ---------- boot ----------
(async function boot() {
  if (!isConfigured) banner(`<b>Setup needed:</b> this build has no Firebase project config yet, so drafting is turned off. The price data and UI are live; see the README's “Firebase setup”.`);
  if (configured) {
    await initStore();
    state.shop = await loadShop(state.shop);
    for (const c of state.calls) if (c.returning) c.history = await loadHistory(c.id, c.history);
  }
  fillSettings(); renderCalls(); renderMain(); renderStatus();
  window.addEventListener("online", renderStatus); window.addEventListener("offline", renderStatus);
})();
