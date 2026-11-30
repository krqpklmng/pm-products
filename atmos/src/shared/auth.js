/* Firebase Auth, only for pages that sign in (admin, login, superadmin, scheduler, check-in, umpire). */
import 'firebase/compat/auth';
import { firebase } from './firebase.js';
import { firebaseConfig } from './config.js';

let _auth = null;
export function getAuth() { return _auth || (_auth = firebase.auth()); }

/** A separate app instance whose sign-ins don't touch the current user (used to create logins). */
export function secondaryAuth(name = 'pm-secondary-' + Date.now()) {
  const app = firebase.initializeApp(firebaseConfig, name);
  return { auth: app.auth(), dispose: () => app.delete().catch(() => {}) };
}
