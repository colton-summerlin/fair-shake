// Firebase web config. These values are not secrets (they identify the project; access is
// protected by App Check and Firebase Security Rules). Replace the placeholders after creating
// the Firebase project; see README "Firebase setup".
export const firebaseConfig = {
  apiKey: "REPLACE_ME",
  authDomain: "REPLACE_ME.firebaseapp.com",
  projectId: "REPLACE_ME",
  storageBucket: "REPLACE_ME.firebasestorage.app",
  messagingSenderId: "REPLACE_ME",
  appId: "REPLACE_ME",
};

// reCAPTCHA v3 site key registered with Firebase App Check for the hosted demo domain.
// On localhost the App Check debug provider is used instead (see README).
export const appCheckSiteKey = "REPLACE_ME";

// Cloud fallback model (Gemini Developer API, free tier). Default in JS SDK 13 is
// gemini-3.5-flash-lite; set explicitly so the README matches the code.
export const cloudModel = "gemini-3.5-flash-lite";

export const isConfigured = !Object.values(firebaseConfig).some((v) => String(v).includes("REPLACE_ME"));
