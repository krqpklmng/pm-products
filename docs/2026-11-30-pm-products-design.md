# PM-PRODUCTS — one repo for picklemanage.app

## Why
picklemanage.app is bought and on Cloudflare. Two products, CMS (formerly PicklePOS V2) and ATMOS, should live in one
folder on the PC (`D:\PM-PRODUCTS`), be pushed to one GitHub repo, and deploy to Cloudflare with a production
and a staging version.

## Goals
- `cms.picklemanage.app/<venuecode>`: client login and venue pages (already supported by the app: `/:venue/login`, `/:venue/display`, `/:venue/book`)
- `atmos.picklemanage.app` plus the extra instances (atmos1 … atmos5), each with its own Firebase project
- `picklemanage.app/cms`: CMS marketing page (from `cms/marketing`)
- `picklemanage.app`: placeholder until the main marketing site is made
- `console.picklemanage.app`: Licensing Console
- `main` branch = production, `staging` branch = staging

## Non-goals
- No code changes to CMS or ATMOS beyond hosting config (Netlify → Cloudflare)
- CMS tenant/Firebase layout stays as is
- V1 PicklePOS (root of the PicklePOS repo, on Netlify) is not touched
- No new Firebase projects

## Approaches considered
- **A. One repo, `cms/` and `atmos/` folders (chosen).** One push updates everything; the 5 ATMOS instances build from the same folder with different Firebase variables.
- B. Two repos. Two pushes, no benefit since one person maintains both.
- One folder per ATMOS instance: rejected, every fix would be repeated 5 times.

## Folder layout
```
D:\PM-PRODUCTS\
  README.md          map of everything
  .gitignore         node_modules, dist, .wrangler, .env*, service-account*.json, *.log
  docs\              this file
  site\              picklemanage.app  (build copies cms\marketing → /cms)
  cms\               copy of PicklePOS\V2 (app, console, worker, marketing, packages, firebase, …)
  atmos\             copy of picklemanage-v2
```
Copied, not moved: originals stay until the new deploys are verified. CMS git history stays in the PicklePOS repo.

## Cloudflare (Workers → Import a repository, same GitHub repo each time)

| Worker | Address | Root dir | Branch | Build / deploy |
|---|---|---|---|---|
| pm-site | picklemanage.app | `/` | main | `node site/build.mjs` / `npx wrangler deploy --config site/wrangler.jsonc` |
| pm-cms | cms.picklemanage.app | `cms` | main | `npm ci && npm run build -w app` / `npx wrangler deploy --config app/wrangler.jsonc` |
| pm-console | console.picklemanage.app | `cms` | main | `npm ci && npm run build -w console` / `npx wrangler deploy --config console/wrangler.jsonc` |
| atmos, atmos1 … | atmos[N].picklemanage.app | `atmos` | main | `npm run build` / `npx wrangler deploy --name <worker>` |
| pm-cms-staging | staging-cms.picklemanage.app | `cms` | staging | same as pm-cms, `--name pm-cms-staging` |
| atmos-staging | staging-atmos.picklemanage.app | `atmos` | staging | same as atmos, `--name atmos-staging` |

- Each Worker gets its own `VITE_*` build variables (copied from that app's `.env`).
- Build watch paths: `cms/*` Workers rebuild only on `cms/**` changes, `atmos/*` only on `atmos/**`, `pm-site` on `site/**` and `cms/marketing/**`.
- `pm-platform` Worker (`cms/worker`) stays deployed by hand with `npx wrangler deploy` (it holds the service-account secrets and rarely changes). *(Claude's call)*

## Staging data
- CMS staging uses the live Firebase (`picklepos-1da7b`) and is tested only with the owner's existing demo venue. *(Owner's decision)*
- ATMOS staging uses the atmos5 Firebase project's variables. *(Claude's call; change the variables to swap)*

## Config files to add
- `cms/app/wrangler.jsonc`, `cms/console/wrangler.jsonc`: static assets from `dist`, `not_found_handling: single-page-application` (replaces Netlify + `_redirects`)
- `site/wrangler.jsonc`, `site/build.mjs`, `site/public/index.html` (placeholder)
- `cms/worker/wrangler.toml`: `ALLOWED_ORIGINS = https://cms.picklemanage.app,https://console.picklemanage.app,https://staging-cms.picklemanage.app`
- Root `README.md`, `.gitignore`
- netlify.toml files stay (harmless) until Netlify is switched off.

## Manual steps for the owner (listed in README)
1. Copy the folders (robocopy, skipping node_modules, dist, .wrangler, .git)
2. `git init`, first commit, create private GitHub repo `pm-products`, push `main`, create `staging`
3. Create the Workers above, add custom domains, add build variables
4. Firebase → Authentication → Authorized domains: add every new address in its project
5. `cd cms/worker && npx wrangler deploy` after the ALLOWED_ORIGINS change
6. Console build variable `VITE_APP_URL=https://cms.picklemanage.app`
