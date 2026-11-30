import { initializeApp } from "firebase/app";
import { doc, getFirestore, type Firestore } from "firebase/firestore";

/** Replaces src/firebase/init in the embed builds: the project comes from the client's config.js, and there is no sign-in. */
export interface PMConfig { tenant: string; firebase: { apiKey: string; projectId: string; appId?: string } }
const DEMO = import.meta.env.MODE === "demo";
const given = (globalThis as { PM_CONFIG?: PMConfig }).PM_CONFIG;
export const config: PMConfig = DEMO ? { tenant: "pkl", firebase: { apiKey: "demo", projectId: "demo-picklepos" } } : given!;

if (!config?.tenant || !config.firebase?.apiKey || !config.firebase.projectId) throw new Error("config.js needs tenant, firebase.apiKey and firebase.projectId.");

export const app = initializeApp(config.firebase);
export const db: Firestore = getFirestore(app);
// only so shared modules link; nothing here signs in
export const auth = { currentUser: null };
export const companyDoc = (tenant: string, ...path: string[]) => doc(db, "companies", tenant, ...path);
