// Firebase AI Logic hybrid inference: Gemini Nano in Chrome when available, cloud Gemini otherwise.
import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, InferenceSource, Schema } from "firebase/ai";
import { firebaseConfig, appCheckSiteKey, cloudModel, isConfigured } from "./firebase-config.js";
import { JOBS, ISSUES } from "./prices.js";

export let app = null;
export let appCheckState = "off";
let models = null;

// Languages we ask the on-device model to support (Chrome Prompt API accepts en, es, ja, de, fr).
const LANGS = ["en", "es"];
const onDeviceCreate = {
  expectedInputs: [{ type: "text", languages: LANGS }],
  expectedOutputs: [{ type: "text", languages: LANGS }],
};

const ALL_ISSUES = [...new Set(Object.values(ISSUES).flat())];
const callSchema = Schema.object({
  properties: {
    callerName: Schema.string({ description: "Caller first name or how they were named, or empty" }),
    city: Schema.string({ description: "Texas city mentioned, or empty" }),
    job: Schema.enumString({ enum: JOBS }),
    issue: Schema.enumString({ enum: ALL_ISSUES }),
    urgency: Schema.enumString({ enum: ["urgent", "soon", "routine"] }),
    language: Schema.enumString({ enum: ["en", "es"] }),
    summary: Schema.string({ description: "Under 12 words, in English" }),
  },
});
// The same schema as plain JSON Schema for Chrome's responseConstraint.
const callJsonSchema = {
  type: "object",
  properties: {
    callerName: { type: "string" }, city: { type: "string" },
    job: { type: "string", enum: JOBS }, issue: { type: "string", enum: ALL_ISSUES },
    urgency: { type: "string", enum: ["urgent", "soon", "routine"] },
    language: { type: "string", enum: ["en", "es"] }, summary: { type: "string" },
  },
  required: ["callerName", "city", "job", "issue", "urgency", "language", "summary"],
};

export function initFirebase() {
  if (!isConfigured) return false;
  app = initializeApp(firebaseConfig);
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  if (local) self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  // Fail-soft: if App Check can't attest, the AI SDK still sends the request (with a warning).
  // With enforcement off (monitoring mode) the request succeeds; with enforcement on it would be rejected.
  try {
    initializeAppCheck(app, { provider: new ReCaptchaV3Provider(appCheckSiteKey), isTokenAutoRefreshEnabled: true });
    appCheckState = "on (monitoring)";
  } catch (e) { console.warn("App Check init failed", e); appCheckState = "failed to start"; }
  const ai = getAI(app, { backend: new GoogleAIBackend() });
  const make = (mode, extra = {}) => getGenerativeModel(ai, {
    mode,
    inCloudParams: { model: cloudModel, ...(extra.cloud || {}) },
    onDeviceParams: { createOptions: onDeviceCreate, ...(extra.device || {}) },
  });
  const jsonExtra = {
    cloud: { generationConfig: { responseMimeType: "application/json", responseSchema: callSchema, temperature: 0.1 } },
    device: { promptOptions: { responseConstraint: callJsonSchema } },
  };
  models = {
    prefer_on_device: { read: make(InferenceMode.PREFER_ON_DEVICE, jsonExtra), write: make(InferenceMode.PREFER_ON_DEVICE, { cloud: { generationConfig: { temperature: 0.4 } } }) },
    prefer_in_cloud: { read: make(InferenceMode.PREFER_IN_CLOUD, jsonExtra), write: make(InferenceMode.PREFER_IN_CLOUD, { cloud: { generationConfig: { temperature: 0.4 } } }) },
  };
  return true;
}

// Must run on a user gesture (Chrome user-activation rule). Starts the Nano download if needed.
export function warmUpDevice(onProgress) {
  if (!models) return;
  for (const m of Object.values(models)) {
    try { m.read.initializeDeviceModel?.(onProgress); m.write.initializeDeviceModel?.(onProgress); } catch (e) { console.warn(e); }
  }
}

// Direct read of Chrome's on-device model state, for the status pill only.
export async function deviceStatus() {
  if (!("LanguageModel" in self)) return "unsupported";
  try { return await self.LanguageModel.availability(onDeviceCreate); } catch { return "unavailable"; }
}

async function run(model, prompt) {
  const t0 = performance.now();
  const result = await model.generateContent(prompt);
  return {
    text: result.response.text(),
    // SDK values are InferenceSource.ON_DEVICE ("on_device") / IN_CLOUD ("in_cloud").
    source: result.response.inferenceSource === InferenceSource.ON_DEVICE ? "ON_DEVICE"
      : result.response.inferenceSource === InferenceSource.IN_CLOUD ? "IN_CLOUD" : "UNKNOWN",
    ms: Math.round(performance.now() - t0),
  };
}

function parseJson(text) {
  const m = String(text).match(/\{[\s\S]*\}/);
  return JSON.parse(m ? m[0] : text);
}

export async function readCall(note, mode) {
  const prompt = `You read missed-call notes for a Texas home-repair shop (AC, water heaters, roofing, plumbing, foundations).
Return only JSON with these fields: callerName, city, job, issue, urgency, language, summary.
job must be one of: ${JOBS.join(", ")}.
issue must be one of the issues for that job: ${Object.entries(ISSUES).map(([j, is]) => `${j}: ${is.join("|")}`).join("; ")}.
urgency: "urgent" if there is no cooling/heat with vulnerable people, active water damage, or they ask for today; "soon" if they ask for tomorrow or this week; otherwise "routine".
Pick issue by the symptom the caller reports, not the suspected cause: water coming in, a ceiling stain or dripping is "leak"; use "storm_damage" only for visible damage such as torn-off shingles or hail dents.
language: "es" if the note is mostly Spanish, else "en".
Note: """${note}"""`;
  const r = await run(models[mode].read, prompt);
  return { ...r, data: parseJson(r.text) };
}

export async function writeReply({ note, call, shop, range, slot, language, history }, mode) {
  const lang = language === "es" ? "Spanish (Mexican/Texan everyday Spanish)" : "English";
  const price = range
    ? `Typical published price range for this job in ${range.scope === "city" ? range.pageCity : "Texas"} (${range.item}): about ${range.low} to ${range.high}. You may mention it as "most jobs like this run about ${range.low}-${range.high}". Never present it as a quote.`
    : `Do not mention any price.`;
  const prompt = `Write a text message reply from ${shop.name} to a homeowner whose call we missed.
Write in ${lang}. Voice: ${shop.voice}
Facts you may use, and nothing else:
- Caller: ${call.callerName || "the caller"}
- What they said: """${note}"""
- Job: ${call.summary}
- Urgency: ${call.urgency}
- Callback time to offer: ${slot}
- ${price}
${history?.length ? `- Customer history (mention one relevant detail briefly, in its own sentence; do not link it to the price or imply a cause):\n${history.map((h) => "  * " + h).join("\n")}` : ""}
Rules: under 420 characters. Apologize briefly for missing the call. Offer the callback time and ask them to confirm.
If you mention the price range, add that the exact price is confirmed in writing before any work starts.
Do not invent technician names, discounts, guarantees, phone numbers or diagnoses. No emojis, no hashtags.
End with a blank line, then sign off with "- ${shop.shortName}". Output only the message text.`;
  return run(models[mode].write, prompt);
}
