# PM-PRODUCTS Repo and Cloudflare Hosting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn `D:\PM-PRODUCTS` (already holding `cms\` and `atmos\` copies) into one repo that deploys picklemanage.app, cms., console., atmos* and staging sites on Cloudflare.

**Architecture:** Hosting config only. Each address is a Cloudflare Worker with static assets, built from the same GitHub repo with its own root dir, branch and `VITE_*` variables. A small `site/build.mjs` assembles picklemanage.app and copies `cms/marketing` to `/cms`.

**Tech Stack:** Cloudflare Workers static assets (wrangler 4), Node 22, Vite builds already in cms and atmos.

**Spec:** `docs/2026-11-30-pm-products-design.md`

## Global Constraints
- No code changes in `cms/` or `atmos/` except `cms/app/wrangler.jsonc`, `cms/console/wrangler.jsonc` (new) and `ALLOWED_ORIGINS` in `cms/worker/wrangler.toml`.
- Never commit `.env*` (except `.env.example`), `service-account*.json`, `node_modules`, `dist`, `.wrangler`, `*.log`.
- `compatibility_date = "2026-11-01"` (matches existing configs).
- Domains: `picklemanage.app`, `cms.`, `console.`, `atmos[N].`, `staging-cms.`, `staging-atmos.` under picklemanage.app.

## Review Focus
- `picklemanage.app/cms` without trailing slash must redirect to `/cms/` so relative `shots/…` images load → `html_handling: auto-trailing-slash` in site config; checked in Task 2.
- Deep links like `cms.picklemanage.app/pkl/display` opened directly must load the app, not 404 → SPA fallback; checked in Task 3.
- `cms/marketing/netlify.toml` must not be published → excluded in build; checked in Task 2.
- `.env` files in cms/app, cms/console, atmos must not reach GitHub → root `.gitignore`; checked in Task 1 with `git check-ignore`.
- Console's "venue sign-in link" must point to the new address → `VITE_APP_URL=https://cms.picklemanage.app` listed in README Task 1.

---

### Task 1: Root repo files

**Files:** Create `.gitignore`, `README.md`

- [ ] `.gitignore`: the Global Constraints list plus `.superpowers/`, `.dev.vars`.
- [ ] `README.md`: folder map, Cloudflare Worker table from the spec, owner steps 1–6 from the spec as exact clicks/commands, branch workflow (work on `staging`, merge to `main`).
- [ ] Verify (owner's PC after `git init`): `git check-ignore cms/app/.env atmos/.env` prints both paths.

### Task 2: picklemanage.app site

**Files:** Create `site/build.mjs`, `site/wrangler.jsonc`, `site/public/index.html`

- [ ] `site/build.mjs`: empties `site/dist`, copies `site/public/*` → `site/dist/`, copies `cms/marketing/**` → `site/dist/cms/` skipping `netlify.toml`. Paths resolved from the script's own folder. Node built-ins only (`fs.cpSync` with filter).
- [ ] `site/wrangler.jsonc`: name `pm-site`, assets dir `./dist`, `html_handling: auto-trailing-slash`, `not_found_handling: 404-page`.
- [ ] `site/public/index.html`: placeholder "PickleManage" page, links to `/cms/`, `https://cms.picklemanage.app`, `https://atmos.picklemanage.app`; plus `site/public/404.html`.
- [ ] Verify: run build against a sample `cms/marketing`; expect `dist/index.html`, `dist/cms/index.html`, `dist/cms/admin/index.html`, no `dist/cms/netlify.toml`. `npx wrangler deploy --dry-run --config site/wrangler.jsonc` succeeds.

### Task 3: CMS app and console on Cloudflare

**Files:** Create `cms/app/wrangler.jsonc`, `cms/console/wrangler.jsonc`; Modify `cms/worker/wrangler.toml` (`ALLOWED_ORIGINS`)

- [ ] app: name `pm-cms`, assets `./dist`, `not_found_handling: single-page-application`.
- [ ] console: name `pm-console`, same SPA setting.
- [ ] `ALLOWED_ORIGINS = "https://cms.picklemanage.app,https://console.picklemanage.app,https://staging-cms.picklemanage.app"`.
- [ ] Verify: `npx wrangler deploy --dry-run --config app/wrangler.jsonc` (and console) with a stub `dist/index.html` succeeds.
- [ ] Commit all tasks (owner runs first commit and push per README).
