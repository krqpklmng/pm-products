import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { doc, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, type Firestore } from "firebase/firestore";
import { firebaseConfig } from "@/env";

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
/** Offline-first: data is cached in IndexedDB and shared across tabs. */
export const db: Firestore = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
export const companyDoc = (tenant: string, ...path: string[]) => doc(db, "companies", tenant, ...path);
