# Architecture

```
 missed-call note (typed or pasted)
          │
          ▼
 ┌──────────────────────┐   Firebase AI Logic, InferenceMode.PREFER_ON_DEVICE
 │ 1. READ  (src/ai.js) │   on-device: Chrome Prompt API (Gemini Nano), responseConstraint = JSON Schema
 │   JSON: name, city,  │   cloud:     Gemini Developer API (gemini-3.5-flash-lite), responseSchema
 │   job, issue,        │   → response.inferenceSource shown in the UI
 │   urgency, language  │
 └─────────┬────────────┘
           ▼
 ┌──────────────────────────┐  deterministic, no AI, works offline
 │ 2. LOOK UP (src/prices.js)│  city page → statewide page → none
 │   data/prices.json       │  row rules per job/issue; band = published lows/highs
 └─────────┬────────────────┘
           ▼
 ┌──────────────────────┐   PREFER_ON_DEVICE for short notes
 │ 3. WRITE (src/ai.js) │   PREFER_IN_CLOUD when customer history is attached (Auto routing)
 │   reply text, en/es  │   prompt lists the only facts allowed; price only if a range matched
 └─────────┬────────────┘
           ▼
   editable draft → Copy / Open in Messages (sms: link). A human sends it.
```

## Why two model calls instead of one

The read step returns structured fields, so the price lookup is plain code against cited data. The model never sees a price it could round, invent or "adjust." The write step gets the range as fixed text and is told it may only use the facts listed. Splitting it this way also keeps each on-device prompt short, which Gemini Nano handles well.

## Hybrid routing

- `models.prefer_on_device.read/write`: `getGenerativeModel(ai, { mode: InferenceMode.PREFER_ON_DEVICE, onDeviceParams, inCloudParams })`
- `models.prefer_in_cloud.read/write`: the same with `InferenceMode.PREFER_IN_CLOUD`
- Auto (default): read on-device-first; write on-device-first unless returning-customer history is attached, then cloud-first.
- `initializeDeviceModel()` is called on the Draft click (Chrome needs a user gesture), which starts the Nano download when needed. Until the model is `available`, `PREFER_ON_DEVICE` requests go to the cloud, and the label says so.
- `onDeviceParams.createOptions` declares `expectedInputs`/`expectedOutputs` languages `["en", "es"]`, so Spanish calls stay on-device.

## Data

`tools/extract_trc.py` fetches each slug in `data/trc-slugs.txt` from https://texasrepaircosts.com, parses the first cost table and the numbered Sources list, and writes `data/prices.json`. Ranges keep their `[n]` refs, and the UI links the page and the cited sources for the matched row.

## Storage

`src/store.js` signs in anonymously, then reads and writes `shops/{uid}` (profile) and `shops/{uid}/customers/{id}` (history). The rules in `firestore.rules` restrict each user to their own documents. Without Firestore it uses `localStorage`.

## Security

- The Firebase web config isn't secret. App Check (reCAPTCHA v3 provider) is initialized, but for this zero-cost demo AI Logic runs it in monitoring mode, so it doesn't block requests. The Spark plan's free-tier quotas cap any abuse at no cost. Production should use reCAPTCHA Enterprise with enforcement on.
- No debug token is committed or shipped.
- No message is sent by the app. The sms: link leaves the recipient blank for the fictional demo numbers.

## Hosting

`npm run build` bundles to `site/` with esbuild. `tools/deploy-worker.py` packs `site/` into a single Cloudflare Worker (static files embedded) for the live demo. Any static host works.
