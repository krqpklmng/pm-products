const e = import.meta.env;
export const firebaseConfig = {
  apiKey: e.VITE_FIREBASE_API_KEY,
  authDomain: e.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: e.VITE_FIREBASE_PROJECT_ID,
  databaseURL: e.VITE_FIREBASE_DATABASE_URL,
  appId: e.VITE_FIREBASE_APP_ID,
};
export const API_BASE: string = (e.VITE_API_BASE ?? "").replace(/\/$/, "");
/** Link handed to each client's staff. */
export const APP_URL: string = (e.VITE_APP_URL ?? "").replace(/\/$/, "");
export const configured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
