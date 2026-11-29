import demo from "../data/demo.json";
import { initFirebase, warmUpDevice, deviceStatus, readCall, writeReply, appCheckState } from "./ai.js";
import { isConfigured, cloudModel } from "./firebase-config.js";
import { findRange, canonicalCity, money, JOB_LABEL, PAGE_COUNT, DATA_DATE } from "./prices.js";
import { initStore, loadShop, saveShop, loadHistory, saveHistory, backend } from "./store.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const state = { shop: { ...demo.shop }, calls: demo.calls.map((c) => ({ ...c })), sel: null, mode: "auto", results: {}, busy: false };
const configured = initFirebase();
let devState = "unsupported";

// ---------- status chips ----------
async function renderStatus() {
  devState = await deviceStatus();
  const devText = { available: "Gemini Nano ready", downloadable: "Gemini Nano: downloadable", downloading: "Gemini Nano: downloading", unavailable: "No Gemini Nano here", unsupported: "No Gemini Nano here" }[devState] || devState;
  $("#status").innerHTML = `
    <span class="chip ${devState === "available" ? "dev live" : ""}"><span class="dot ${devState === "available" ? "dev" : ""}"></span>${esc(devText)}</span>
    <span class="chip ${configured ? "cloud" : ""}"><span class="dot ${configured ? "cloud" : ""}"></span>${configured ? "Cloud: " + esc(cloudModel) : "Cloud: not configured"}</span>
    <span class="chip ${backend === "firestore" ? "cloud" : ""}"><span class="dot ${backend === "firestore" ? "cloud" : ""}"></span>Notes: ${backend === "firestore" ? "Firestore" : "this browser"}</span>
    ${navigator.onLine ? "" : '<span class="chip urgent"><span class="dot"></span>Offline</span>'}`;
}
function banner(html) { const b = $("#banner"); b.innerHTML = html; b.hidden = !html; }

// ---------- sidebar ----------
function renderCalls() {
  $("#shopLabel").textContent = `Missed today · ${state.shop.shortName} (demo)`;
  $("#calls").innerHTML = state.calls.map((c) => {
    const r = state.results[c.id];
    const sub = r?.call ? `${JOB_LABEL[r.call.job] || ""}${r.call.city ? " · " + esc(r.call.city) : ""}` : esc(c.note);
    return `<button class="call ${state.sel === c.id ? "on" : ""}" role="listitem" data-id="${c.id}" aria-current="${state.sel === c.id}">
      <b>${esc(c.name)}${c.returning ? '<span class="pill">returning</span>' : ""}</b><span class="time">${esc(c.time)}</span>
      <span>${sub}</span>${r?.reply ? '<span class="done" aria-label="drafted">✓</span>' : ""}</button>`;
  }).join("");
  document.querySelectorAll(".call").forEach((b) => b.onclick = () => select(b.dataset.id));
}
function select(id) { if (state.busy) return; state.sel = id; renderCalls(); renderMain(); if (innerWidth < 1000) $("#main").scrollIntoView({ behavior: "smooth" }); }

// ---------- chips ----------
const PATH = { ON_DEVICE: ["dev", "On this device"], IN_CLOUD: ["cloud", "In the cloud"], UNKNOWN: ["", "Path unknown"] };
const pathChip = (r, live = false) => { const [c, t] = PATH[r.source] || PATH.UNKNOWN; return `<span class="chip ${c} ${live && c === "dev" ? "live" : ""}"><span class="dot ${c}"></span>${t} · ${(r.ms / 1000).toFixed(1)}s</span>`; };

// ---------- range ----------
function rangePanel(rg) {
  if (!rg) return "";
  if (rg.status !== "ok") {
    const why = { no_job: "This doesn't look like a job we have published ranges for.", no_page: "No published range for this job yet.", no_row: "No matching published range." }[rg.status] || "";
    return `<section class="panel range"><div class="lbl">Fair price check</div><p class="muted">${why} The reply won't mention a price.</p></section>`;
  }
  const b = rg.band, lo = b.min, hi = b.max, span = hi - lo || 1;
  const pct = (v) => ((v - lo) / span) * 84 + 8;
  const where = rg.scope === "city" ? rg.pageCity : `Texas statewide${rg.city ? ` · no ${esc(rg.city)} page yet` : ""}`;
  return `<section class="panel range" aria-label="Typical price range">
    <div class="head"><div class="lbl">Fair price check · ${esc(where)}</div><span class="honest">Published estimates · not a quote</span></div>
    <div class="big">${money(b.typLow)}–${money(b.typHigh)}<small>${esc(rg.item)}</small></div>
    <div class="track" role="img" aria-label="Full spread ${money(lo)} to ${money(hi)}${b.plus ? " plus" : ""}; middle of published ranges ${money(b.typLow)} to ${money(b.typHigh)}">
      <div class="full" style="left:${pct(lo)}%;width:${pct(hi) - pct(lo)}%"></div>
      <div class="zone" style="left:${pct(b.typLow)}%;width:${Math.max(pct(b.typHigh) - pct(b.typLow), 2)}%"></div>
      <div class="mk" style="left:${pct(b.typLow)}%"><span>${money(b.typLow)}</span></div>
      ${b.typHigh !== b.typLow ? `<div class="mk" style="left:${pct(b.typHigh)}%;animation-delay:.7s"><span>${money(b.typHigh)}</span></div>` : ""}
    </div>
    <div class="scale"><div style="left:${pct(lo)}%"><b>${money(lo)}</b>low</div><div style="left:${(pct(b.typLow) + pct(b.typHigh)) / 2}%">typical</div><div style="left:${pct(hi)}%"><b>${money(hi)}${b.plus ? "+" : ""}</b>high</div></div>
    <div class="legend"><span><span class="sw z"></span>middle of the published ranges</span><span><span class="sw f"></span>full spread across sources</span></div>
    ${rg.service ? `<div class="fine">${esc(rg.service.item)}: usually ${money(rg.service.band.typLow)}–${money(rg.service.band.typHigh)}.</div>` : ""}
    <div class="fine">From <a href="${esc(rg.page)}" target="_blank" rel="noopener">${esc(rg.page.replace("https://", ""))}</a>, citing ${rg.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title.split(",")[0])}</a>`).join(", ") || "its listed sources"}. Matched by code, not by the AI.</div>
  </section>`;
}

// ---------- pipeline nodes ----------
function node(n, title, status, detail) { return `<div class="node ${status}"><span class="ic">${status === "done" ? "✓" : status === "fail" ? "!" : n}</span><div class="tx"><b>${title}</b><span>${detail || "&nbsp;"}</span></div></div>`; }
function pipeline(p) {
  return `<div class="pipe" aria-live="polite">
    ${node(1, "Read the note", p.read?.st || "", p.read?.d)}
    ${node(2, "Find the fair price", p.price?.st || "", p.price?.d)}
    ${node(3, "Write the reply", p.write?.st || "", p.write?.d)}</div>`;
}

// ---------- phone ----------
function phone(c, r) {
  let body;
  if (r.writing) body = `<div class="typing" aria-label="Otto is writing"><i></i><i></i><i></i></div>`;
  else if (r.reply) body = `<div class="bubble"><textarea id="reply" class="bubble-edit" aria-label="Draft reply, editable">${esc(r.reply.text.trim())}</textarea></div>
      <div class="meta"><span class="otto sm" aria-hidden="true"><i></i><b></b></span>Drafted by Otto · ${pathChip(r.reply)}</div>`;
  else body = `<div class="ph-empty">Your reply will appear here.<br>Nothing is sent until you press send.</div>`;
  return `<div class="phone" aria-label="Reply preview"><div class="screen"><div class="notch"></div>
    <div class="convo"><div class="who"><b>${esc(r.call?.callerName || c.name)}</b>${esc(c.phone || "")}</div>
      <div class="missed">Missed call · ${esc(c.time)}</div>${body}</div>
    <div class="actions"><button class="btn ghost" id="copy" ${r.reply ? "" : "disabled"}>Copy</button><a class="btn sun" id="sms" href="#" ${r.reply ? "" : 'aria-disabled="true" tabindex="-1" style="opacity:.45;pointer-events:none"'}>Open in Messages</a></div>
  </div></div><p class="sendnote">Fair Shake never sends anything. “Open in Messages” opens your texting app with this draft; you press send.</p>`;
}

// ---------- main ----------
function renderMain() {
  const c = state.calls.find((x) => x.id === state.sel);
  if (!c) {
    $("#main").innerHTML = `<div class="empty"><h1>Every missed call gets a <span class="grad">straight answer.</span></h1>
      <p>Pick a missed call. Fair Shake reads the note, checks the published Texas price for that job and city, and drafts a reply with a callback time — on this device when it can, in the cloud when it should.</p>
      <div class="howto"><div><em>1</em><span><b>Read</b><br><span class="muted">Caller, city, job, urgency, English or Spanish.</span></span></div>
      <div><em>2</em><span><b>Price</b><br><span class="muted">${PAGE_COUNT} cited Texas Repair Costs pages, bundled (extracted ${esc(DATA_DATE)}). No AI numbers.</span></span></div>
      <div><em>3</em><span><b>Reply</b><br><span class="muted">In the shop's voice. A person edits and sends.</span></span></div></div></div>`;
    return;
  }
  const r = state.results[c.id] || (state.results[c.id] = {});
  const call = r.call;
  const lang = r.langChoice || "auto";
  $("#main").innerHTML = `<div class="work">
   <div class="left">
    <div class="hero"><div><h1>${esc(call?.callerName || c.name)}${call?.city ? `<span class="muted">, ${esc(call.city)}</span>` : ""}</h1>
      <div class="sub">Missed call ${esc(c.time)}${call ? " · " + esc(JOB_LABEL[call.job]) + " · " + esc(call.summary) : ""}</div></div>
      ${call ? `<span class="chip ${call.urgency}">${{ urgent: "Urgent", soon: "Soon", routine: "Routine" }[call.urgency] || ""}</span>` : ""}</div>
    <section class="panel note"><div class="lbl">Missed-call note</div>
      <textarea id="note" rows="3" aria-label="Missed call note">${esc(c.note)}</textarea>
      ${c.returning ? `<details class="hist" ${r.historyUsed ? "open" : ""}><summary>Customer history · ${(r.history || c.history).length} notes${backend === "firestore" ? " · Firestore" : ""}</summary><textarea id="hist" rows="4" aria-label="Customer history">${esc((r.history || c.history).join("\n"))}</textarea></details>` : ""}
      <div class="controls">
        <div class="seg" role="group" aria-label="Reply language">
          ${[["auto", "Caller's language"], ["en", "English"], ["es", "Español"]].map(([v, t]) => `<button data-lang="${v}" aria-pressed="${lang === v}">${t}</button>`).join("")}
        </div>
        <button class="btn" id="draft" ${configured && !state.busy ? "" : "disabled"}>${r.reply ? "Redraft" : "Draft reply"}</button>
      </div></section>
    ${r.pipe ? pipeline(r.pipe) : ""}
    ${r.err ? `<div class="err" role="alert">${r.err}</div>` : ""}
    ${rangePanel(r.range)}
   </div>
   <div class="right">${phone(c, r)}</div>
  </div>`;
  const rep = $("#reply"); if (rep) { const fit = () => { rep.style.height = "auto"; rep.style.height = rep.scrollHeight + "px"; }; fit(); rep.addEventListener("input", fit); }
  document.querySelectorAll(".seg button").forEach((b) => b.onclick = () => { r.langChoice = b.dataset.lang; document.querySelectorAll(".seg button").forEach((x) => x.setAttribute("aria-pressed", x === b)); });
  $("#draft")?.addEventListener("click", () => draft(c));
  $("#copy")?.addEventListener("click", async () => { await navigator.clipboard.writeText($("#reply").value).catch(() => {}); const b = $("#copy"); b.textContent = "✓ Copied"; setTimeout(() => b && (b.textContent = "Copy"), 1600); });
  $("#sms")?.addEventListener("click", (e) => {
    e.preventDefault(); if (!r.reply) return;
    const num = (c.phone || "").replace(/[^\d+]/g, "");
    // Demo callers use fictional 555 numbers, so the recipient is left blank on purpose.
    location.href = `sms:${c.realNumber ? num : ""}?&body=${encodeURIComponent($("#reply").value)}`;
  });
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
  Object.assign(r, { err: null, range: null, reply: null, writing: false, pipe: { read: { st: "active", d: devState === "available" ? "Trying Gemini Nano on this device…" : "Gemini Nano not available here → cloud" } } });
  renderMain();
  try {
    const read = await readCall(note, readMode);
    const call = read.data; call.city = canonicalCity(call.city) || call.city; r.call = call;
    r.pipe.read = { st: "done", d: `${pathChip(read, true)} ${esc(JOB_LABEL[call.job])} · ${esc(call.language === "es" ? "Spanish" : "English")}` };
    const range = findRange(call); r.range = range;
    r.pipe.price = { st: "done", d: `<span class="chip data"><span class="dot data"></span>Bundled data · no AI</span> ${range.status === "ok" ? esc(range.item) : "no published range"}` };
    r.pipe.write = { st: "active", d: writeMode === "prefer_in_cloud" ? "Long customer history → cloud preferred" : "On-device first" };
    r.writing = true; renderMain(); renderCalls();
    const useRange = state.shop.showRanges && range.status === "ok";
    const language = (r.langChoice || "auto") === "auto" ? call.language : r.langChoice;
    const slot = call.urgency === "urgent" ? state.shop.openings[0] : (state.shop.openings[1] || state.shop.openings[0]);
    const reply = await writeReply({ note, call, shop: state.shop, slot, language, history: r.history,
      range: useRange ? { scope: range.scope, pageCity: range.pageCity, item: range.item, low: money(range.band.typLow), high: money(range.band.typHigh) } : null }, writeMode);
    r.reply = reply; r.historyUsed = !!r.history?.length; r.writing = false;
    r.pipe.write = { st: "done", d: `${pathChip(reply, true)} ${language === "es" ? "Español" : "English"}${r.historyUsed ? " · used history" : ""}` };
  } catch (e) {
    console.error(e);
    r.writing = false;
    for (const k of ["read", "price", "write"]) if (r.pipe[k]?.st === "active") r.pipe[k] = { st: "fail", d: "Stopped" };
    const msg = String(e.message || e);
    r.err = /App Check/i.test(msg) ? `The AI request was rejected by Firebase App Check (enforcement is on for this project). ${esc(msg)}`
      : `Couldn't draft: ${esc(msg)}${navigator.onLine ? "" : " — you're offline and Gemini Nano isn't ready on this device."}`;
  }
  state.busy = false; setListening(false);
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
  try { await saveShop(state.shop); $("#saveNote").textContent = backend === "firestore" ? "✓ Saved to Firestore" : "✓ Saved in this browser"; }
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
  if (!isConfigured) banner(`<b>Setup needed:</b> this build has no Firebase project config yet, so drafting is turned off.`);
  fillSettings(); renderCalls(); renderMain(); renderStatus();
  if (configured) {
    await initStore();
    state.shop = await loadShop(state.shop);
    for (const c of state.calls) if (c.returning) c.history = await loadHistory(c.id, c.history);
    fillSettings(); renderCalls(); renderStatus();
  }
  window.addEventListener("online", renderStatus); window.addEventListener("offline", renderStatus);
})();
