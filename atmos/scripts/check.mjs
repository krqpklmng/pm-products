// Static checks for V2. Run: npm run check
//  1. no old collection names or hardcoded Firebase config in src/
//  2. every function called from an inline on*="…" handler is exposed on window by that page
import { fileURLToPath } from 'node:url';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url)); // works on Windows (D:\…) and Linux
const src = join(root, 'src');
const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(src).filter(f => /\.(js|html)$/.test(f));
let failed = 0;
const fail = (msg) => { failed++; console.error('✗ ' + msg); };

// 1. forbidden strings (comments included: they mislead the next reader)
const FORBIDDEN = [
  [/['"`](pkl-queue-[\w-]+|pkl-public-[\w-]+|pkl-playoffs|pkl-checkin|pm-users|pm-umpire|sponsorShows)['"`]/, 'old collection name'],
  [/AIza[0-9A-Za-z_-]{20,}/, 'Firebase API key literal'],
  [/\.firebaseapp\.com|firebaseio\.com|firebasestorage\.app/, 'Firebase project literal'],
  [/\bmindoro\b|\bMPO\b|Mindoro Pickleball|mpo-mark|mposcreen|checkin-mpo/i, 'MPO-specific text'],
];
for (const f of files) {
  const text = readFileSync(f, 'utf8');
  text.split('\n').forEach((line, i) => {
    for (const [re, what] of FORBIDDEN) if (re.test(line)) fail(`${f.replace(root, '')}:${i + 1} ${what}: ${line.trim().slice(0, 100)}`);
  });
}

// 2. inline handlers
const BUILTIN = new Set(['if', 'return', 'confirm', 'alert', 'prompt', 'event', 'this', 'Number', 'String', 'Boolean', 'parseInt', 'parseFloat',
  'encodeURIComponent', 'decodeURIComponent', 'setTimeout', 'clearTimeout', 'open', 'print', 'history', 'location', 'document', 'window',
  'Math', 'JSON', 'Date', 'Array', 'Object', 'for', 'while', 'switch', 'function', 'typeof', 'void', 'new', 'navigator', 'console', 'isNaN']);
const pagesDir = join(src, 'pages');
for (const html of readdirSync(pagesDir).filter(f => f.endsWith('.html'))) {
  const name = basename(html, '.html'), dir = name === 'index' ? 'admin' : name;
  const js = walk(join(pagesDir, dir)).filter(f => f.endsWith('.js')).map(f => readFileSync(f, 'utf8')).join('\n');
  const all = readFileSync(join(pagesDir, html), 'utf8') + '\n' + js;
  const exposed = new Set();
  for (const m of js.matchAll(/Object\.assign\(window,\s*\{([^}]*)\}\)/g)) m[1].split(',').forEach(x => exposed.add(x.trim().split(':')[0].trim()));
  for (const m of js.matchAll(/window\.([A-Za-z_$][\w$]*)\s*=/g)) exposed.add(m[1]);
  const called = new Set();
  for (const m of all.matchAll(/\son[a-z]+=(?:"([^"]*)"|'([^']*)')/g)) {
    const code = m[1] ?? m[2];
    for (const c of code.matchAll(/(^|[^.\w$])([A-Za-z_$][\w$]*)\s*\(/g)) called.add(c[2]);
  }
  for (const fn of called) if (!BUILTIN.has(fn) && !exposed.has(fn)) fail(`${name}: inline handler calls ${fn}() but the page does not expose it`);
}

if (failed) { console.error(`\n${failed} problem(s)`); process.exit(1); }
console.log('✓ checks passed');
