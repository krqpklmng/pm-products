const e = import.meta.env;
// demo mode never talks to a real project, whatever .env says
const DEMO = e.MODE === "demo";
export const firebaseConfig = {
  apiKey: DEMO ? "demo" : e.VITE_FIREBASE_API_KEY,
  authDomain: e.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: DEMO ? "demo-picklepos" : e.VITE_FIREBASE_PROJECT_ID,
  storageBucket: e.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: e.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: e.VITE_FIREBASE_APP_ID,
};
export const API_BASE: string = (DEMO ? "" : e.VITE_API_BASE ?? "").replace(/\/$/, "");
export const licensingConfig = {
  apiKey: DEMO ? "demo" : e.VITE_LICENSING_API_KEY,
  projectId: DEMO ? "demo-licensing" : e.VITE_LICENSING_PROJECT_ID,
  databaseURL: DEMO ? "https://demo.invalid" : e.VITE_LICENSING_DATABASE_URL,
};
export const configured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
