// Firebase web config. These values are not secrets (they identify the project; access is
// protected by App Check and Firebase Security Rules). Replace the placeholders after creating
// the Firebase project; see README "Firebase setup".
export const firebaseConfig = {
  apiKey: "AIzaSyD5nklHXckG1VyAcaupI1eQm8V7uHWEDaw",
  authDomain: "fair-shake-a2629.firebaseapp.com",
  projectId: "fair-shake-a2629",
  storageBucket: "fair-shake-a2629.firebasestorage.app",
  messagingSenderId: "518172536293",
  appId: "1:518172536293:web:2546de941147a505da530c",
};

// reCAPTCHA v3 site key for App Check on the hosted demo. NOTE (Nov 2026): the Firebase console
// no longer accepts classic reCAPTCHA v3 secrets (only reCAPTCHA Enterprise / Fraud Defense, which
// needs a billing account), so App Check for AI Logic runs in monitoring (unenforced) mode for this
// zero-cost demo. App Check is still initialized and every request carries a token header.
// On localhost the App Check debug provider is used instead (see README).
export const appCheckSiteKey = "6Lda8DcuAAAAAEos1dVJQrX1UUog_2QgLJVx--6c";

// Cloud fallback model (Gemini Developer API, free tier). Default in JS SDK 13 is
// gemini-3.5-flash-lite; set explicitly so the README matches the code.
export const cloudModel = "gemini-3.5-flash-lite";

export const isConfigured = !Object.values(firebaseConfig).some((v) => String(v).includes("REPLACE_ME"));
