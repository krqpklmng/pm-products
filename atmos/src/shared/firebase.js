/* One Firebase init for every page (Firestore). Sign-in lives in auth.js so TV pages don't download it.
   Stage 1 uses the compat API (bundled from npm) so the ported page logic runs unchanged.
   Stage 2 will move pages to the modular API one at a time. */
import firebase from 'firebase/compat/app';
import 'firebase/compat/firestore';
import { firebaseConfig, missingConfig } from './config.js';

function showConfigError(keys) {
  const box = document.createElement('div');
  box.setAttribute('role', 'alert');
  box.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:#111;color:#fff;font:16px/1.5 system-ui,sans-serif;padding:24px;text-align:center';
  box.innerHTML = `<div><b>Firebase config missing</b><br>Set these values in <code>.env</code> or the Cloudflare build variables, then rebuild:<br><code>${keys.join('<br>')}</code></div>`;
  (document.body || document.documentElement).appendChild(box);
}

if (missingConfig.length) {
  if (typeof document !== 'undefined') {
    if (document.body) showConfigError(missingConfig);
    else document.addEventListener('DOMContentLoaded', () => showConfigError(missingConfig));
  }
  throw new Error('Firebase config missing: ' + missingConfig.join(', '));
}

if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);

export const db = firebase.firestore();
try { db.settings({ experimentalAutoDetectLongPolling: true, merge: true }); } catch (e) { /* already set */ }

/** Offline cache across tabs (admin pages). Safe to call once per page. */
export function enableOffline() {
  return db.enablePersistence({ synchronizeTabs: true })
    .catch(err => console.warn('Offline persistence is off:', err.code || err.message));
}

export { firebase };

// Ported page logic still refers to the global `firebase` namespace (FieldValue, Timestamp…).
if (typeof window !== 'undefined') window.firebase = firebase;
