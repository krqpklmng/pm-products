// Test for site/build.mjs: run with `node site/test-build.mjs`
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
execFileSync(process.execPath, [resolve(here, 'build.mjs')], { stdio: 'inherit' });
const dist = resolve(here, 'dist');
const must = ['index.html', '404.html', 'cms/index.html', 'cms/admin/index.html'];
const mustNot = ['cms/netlify.toml'];
let bad = 0;
for (const f of must) if (!existsSync(resolve(dist, f))) { console.error('MISSING', f); bad++; }
for (const f of mustNot) if (existsSync(resolve(dist, f))) { console.error('SHOULD NOT EXIST', f); bad++; }
if (bad) process.exit(1);
console.log('site build test: PASS');
