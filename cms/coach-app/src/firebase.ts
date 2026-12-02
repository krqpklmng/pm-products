import { initializeApp } from "firebase/app";
import { getReactNativePersistence, initializeAuth } from "@firebase/auth"; // RN build; "firebase/auth" typings omit getReactNativePersistence
import { doc, getFirestore } from "firebase/firestore";
import AsyncStorage from "@react-native-async-storage/async-storage";

const e = process.env;
const app = initializeApp({
  apiKey: e.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: e.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: e.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: e.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: e.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: e.EXPO_PUBLIC_FIREBASE_APP_ID,
});
export const auth = initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) });
export const db = getFirestore(app);
export const companyDoc = (tenant: string, ...path: string[]) => doc(db, "companies", tenant, ...path);
