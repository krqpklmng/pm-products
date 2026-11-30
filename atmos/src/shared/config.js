/* The ONLY place the app reads Firebase credentials and app settings.
   Values come from .env (local) or the Cloudflare build variables (production).
   To move to another Firebase project, change those values — no code edits. */

export const REQUIRED_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
];

/** Returns the names of required settings that are missing or empty. */
export function assertConfig(env) {
  return REQUIRED_KEYS.filter(k => !env || !String(env[k] || '').trim());
}

/** "A@x.com, b@y.com" -> ['a@x.com', 'b@y.com'] */
export function parseEmails(v) {
  return String(v || '').split(/[,;\s]+/).map(s => s.toLowerCase().trim()).filter(Boolean);
}

export function buildConfig(env) {
  const domain = String(env.VITE_LOGIN_EMAIL_DOMAIN || 'picklemanage.app').replace(/^@/, '').trim();
  const superEmails = parseEmails(env.VITE_SUPERADMIN_EMAIL);
  return {
    firebaseConfig: {
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: env.VITE_FIREBASE_APP_ID,
    },
    APP: {
      /** Google accounts that are always superadmin (VITE_SUPERADMIN_EMAIL, comma-separated) */
      superadminEmails: superEmails,
      superadminEmail: superEmails[0] || '',
      isSuperEmail: email => !!email && superEmails.includes(String(email).toLowerCase().trim()),
      loginEmailDomain: domain,
      /** "@domain" suffix used to turn a username into a Firebase Auth email */
      emailSuffix: '@' + domain,
      /** Firebase Auth email of the umpire login for court n */
      courtEmail: n => `court${Number(n)}@${domain}`,
    },
  };
}

const env = (typeof import.meta !== 'undefined' && import.meta.env) || {};
export const missingConfig = assertConfig(env);
export const { firebaseConfig, APP } = buildConfig(env);
