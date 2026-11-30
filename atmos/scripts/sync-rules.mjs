// Copies VITE_SUPERADMIN_EMAIL (one or more, comma-separated) and VITE_LOGIN_EMAIL_DOMAIN from .env into firebase/firestore.rules
// (rules can't read env vars). Run: npm run rules:sync
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const root = fileURLToPath(new URL('..', import.meta.url)); // works on Windows (D:\…) and Linux
const envFile = process.argv[2] || root + '.env';
if (!existsSync(envFile)) { console.error('No .env found at ' + envFile); process.exit(1); }
const env = Object.fromEntries(readFileSync(envFile, 'utf8').split(/\r?\n/)
  .map(l => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)).filter(Boolean).map(m => [m[1], m[2].replace(/^['"]|['"]$/g, '')]));
const emails = (env.VITE_SUPERADMIN_EMAIL || '').split(/[,;\s]+/).map(s => s.toLowerCase().trim()).filter(Boolean);
const domain = (env.VITE_LOGIN_EMAIL_DOMAIN || 'picklemanage.app').replace(/^@/, '').trim();
if (!emails.length) { console.error('VITE_SUPERADMIN_EMAIL is empty'); process.exit(1); }
if (/['\\]/.test(emails.join('') + domain)) { console.error('Quotes and backslashes are not allowed'); process.exit(1); }
const p = root + 'firebase/firestore.rules';
const rules = readFileSync(p, 'utf8');
const block = `    // >>> synced from .env by scripts/sync-rules.mjs — do not edit by hand
    function superEmails() { return [${emails.map(e => `'${e}'`).join(', ')}]; }
    function loginDomain() { return '${domain}'; }
    // <<<`;
const next = rules.replace(/ *\/\/ >>> synced[\s\S]*?\/\/ <<</, block);
if (next === rules) console.log('rules already match .env'); else { writeFileSync(p, next); console.log(`rules updated: superEmails=${emails.join(', ')}, loginDomain=${domain}`); }
