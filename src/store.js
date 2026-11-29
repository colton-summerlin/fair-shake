// Shop profile and returning-customer notes. Uses Firebase Anonymous Auth + Cloud Firestore
// when the project has them enabled; otherwise falls back to this browser's localStorage.
import { getAuth, signInAnonymously } from "firebase/auth";
import { getFirestore, doc, getDoc, setDoc } from "firebase/firestore";
import { app } from "./ai.js";

let db = null, uid = null;
export let backend = "local";

export async function initStore() {
  if (!app) return backend;
  try {
    const auth = getAuth(app);
    const cred = await signInAnonymously(auth);
    uid = cred.user.uid;
    db = getFirestore(app);
    await getDoc(doc(db, "shops", uid)); // probe rules
    backend = "firestore";
  } catch (e) {
    console.info("Firestore not available, using localStorage:", e?.code || e?.message);
    db = null; backend = "local";
  }
  return backend;
}

export async function loadShop(fallback) {
  try {
    if (db) { const s = await getDoc(doc(db, "shops", uid)); if (s.exists()) return { ...fallback, ...s.data().profile }; }
    const l = localStorage.getItem("fs.shop"); if (l) return { ...fallback, ...JSON.parse(l) };
  } catch (e) { console.warn(e); }
  return fallback;
}

export async function saveShop(profile) {
  localStorage.setItem("fs.shop", JSON.stringify(profile));
  if (db) await setDoc(doc(db, "shops", uid), { profile, updatedAt: Date.now() }, { merge: true });
}

export async function loadHistory(customerId, fallback = []) {
  try {
    if (db) { const s = await getDoc(doc(db, "shops", uid, "customers", customerId)); if (s.exists()) return s.data().history || fallback; }
    const l = localStorage.getItem("fs.hist." + customerId); if (l) return JSON.parse(l);
  } catch (e) { console.warn(e); }
  return fallback;
}

export async function saveHistory(customerId, history) {
  localStorage.setItem("fs.hist." + customerId, JSON.stringify(history));
  if (db) await setDoc(doc(db, "shops", uid, "customers", customerId), { history, updatedAt: Date.now() }, { merge: true });
}
