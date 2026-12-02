// Test for site/build.mjs: run with `node site/test-build.mjs`
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
execFileSync(process.execPath, [resolve(here, 'build.mjs')], { stdio: 'inherit' });
const dist = resolve(here, 'dist');
const must = ['index.html', '404.html', 'cms/index.html', 'cms/admin/index.html', 'cms/manual/index.html', 'cms/manual/sales-record/index.html'];
const mustNot = ['cms/netlify.toml'];
let bad = 0;
for (const f of must) if (!existsSync(resolve(dist, f))) { console.error('MISSING', f); bad++; }
for (const f of mustNot) if (existsSync(resolve(dist, f))) { console.error('SHOULD NOT EXIST', f); bad++; }
// Manual rendering: heading present, raw HTML escaped, template files skipped.
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { buildManual } from './manual-build.mjs';
const sales = readFileSync(resolve(dist, 'cms/manual/sales-record/index.html'), 'utf8');
if (!sales.includes('<h1>Sales Record (Point of Sale)</h1>')) { console.error('MANUAL: h1 missing'); bad++; }
if (!sales.includes('<table>')) { console.error('MANUAL: table not rendered'); bad++; }
const src = mkdtempSync(resolve(tmpdir(), 'man-src-')), out = mkdtempSync(resolve(tmpdir(), 'man-out-'));
writeFileSync(resolve(src, 'x.md'), '---\ntitle: X\nmodule: core\ntabs: []\nroles: [cashier]\n---\n# X\n<script>alert(1)</script> **bold** [l](javascript:alert(1))\n');
writeFileSync(resolve(src, '_t.md'), '# template');
buildManual(src, out);
const x = readFileSync(resolve(out, 'x/index.html'), 'utf8');
if (x.includes('<script>alert') || !x.includes('&lt;script&gt;')) { console.error('MANUAL: raw HTML not escaped'); bad++; }
if (x.includes('href="javascript:')) { console.error('MANUAL: javascript: link allowed'); bad++; }
if (existsSync(resolve(out, '_t/index.html'))) { console.error('MANUAL: template rendered'); bad++; }
if (bad) process.exit(1);
console.log('site build test: PASS');
