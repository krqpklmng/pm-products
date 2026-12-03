// Builds picklemanage.app into site/dist:
//   site/public/*      -> /
//   cms/marketing/**   -> /cms   (CMS marketing page; netlify.toml is skipped)
//   cms/docs/manual/** -> /cms/manual (user manual, rendered)
//   atmos/marketing/** -> /atmos (ATMOS marketing page)
// Run from anywhere: node site/build.mjs
import { rmSync, mkdirSync, cpSync } from 'node:fs';
import { resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildManual } from './manual-build.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, 'dist');
const skip = new Set(['netlify.toml']);

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(resolve(here, 'public'), dist, { recursive: true });
cpSync(resolve(here, '..', 'cms', 'marketing'), resolve(dist, 'cms'), {
  recursive: true,
  filter: (src) => !skip.has(basename(src)),
});
buildManual(resolve(here, '..', 'cms', 'docs', 'manual'), resolve(dist, 'cms', 'manual'));
cpSync(resolve(here, '..', 'atmos', 'marketing'), resolve(dist, 'atmos'), { recursive: true });
console.log('site built ->', dist);
