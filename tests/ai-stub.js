// TEST FIXTURE ONLY (never deployed): stands in for src/ai.js so the UI can be checked
// visually on a machine with no Firebase project and no Gemini Nano. Outputs are canned and
// labeled UNKNOWN path so they can't be mistaken for real model output.
export let app = null;
export const appCheckState = "stub";
export const initFirebase = () => true;
export const warmUpDevice = () => {};
export const deviceStatus = async () => "unsupported";
const canned = {
  "El Paso": { callerName: "Maria", city: "El Paso", job: "ac_repair", issue: "not_cooling", urgency: "urgent", language: "en", summary: "AC blowing warm, baby at home" },
};
export async function readCall(note) {
  const d = canned["El Paso"];
  await new Promise((r) => setTimeout(r, 900));
  return { text: JSON.stringify(d), data: { ...d }, source: "UNKNOWN", ms: 1 };
}
export async function writeReply({ shop, slot, range }) {
  await new Promise((r) => setTimeout(r, 1200));
  return { text: `[TEST FIXTURE] Hi Maria, sorry we missed you. We can be there ${slot}. ${range ? `Most jobs like this run about ${range.low}-${range.high}; exact price in writing before work.` : ""} - ${shop.shortName}`, source: "UNKNOWN", ms: 1 };
}
