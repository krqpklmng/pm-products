# PM-PRODUCTS

One repo for everything on **picklemanage.app**. Hosted on Cloudflare, pushed to GitHub.

| Folder | What it is | Addresses |
|---|---|---|
| `site/` | Main website (placeholder for now) + CMS marketing page at `/cms` (copied from `cms/marketing` on build) | `picklemanage.app` |
| `cms/` | CMS — Court Management System (formerly PicklePOS V2): `app`, `console`, `worker`, `marketing` | `cms.picklemanage.app/<venuecode>`, `console.picklemanage.app` |
| `atmos/` | ATMOS — Automated Tournament Management and Operations System | `atmos`, `atmos1` … `atmos5` `.picklemanage.app` |
| `docs/` | Design and plan for this repo | — |

Details per product: `cms/README.md`, `cms/docs/CMS.md`, `atmos/README.md`.

## Branches

| Branch | Goes to |
|---|---|
| `main` | Production (all live addresses) |
| `staging` | `staging-cms.picklemanage.app`, `staging-atmos.picklemanage.app` |

Daily work:

```
git checkout staging
# ...make changes, test on your PC...
git add -A
git commit -m "what changed"
git push                       # → staging sites rebuild; test there

git checkout main
git merge staging
git push                       # → production rebuilds
git checkout staging
```

Only the sites whose folder changed rebuild (see *Build watch paths*).

## Run on your PC

Needs Node.js 22+. Run `npm install` once per folder (and again after pulling new dependencies).

| What | Commands | Open |
|---|---|---|
| CMS app | `cd cms` → `npm install` → `npm run dev -w app` | `http://localhost:5173/<venuecode>/login` |
| Licensing Console | `cd cms` → `npm run dev -w console` | `http://localhost:5174` |
| ATMOS | `cd atmos` → `npm install` → `npm run dev` | `http://localhost:5173/login.html` |
| Main site | `node site/build.mjs` → `npx wrangler dev --config site/wrangler.jsonc` | `http://localhost:8787` and `/cms/` |

If two are running at once, Vite moves the second one to the next free port: use the address the terminal prints.
The `.env` files (Firebase keys) stay on your PC; `.gitignore` keeps them out of GitHub.

## First-time setup

### 1. Git and GitHub

```
cd D:\PM-PRODUCTS
git init -b main
git add -A
git status                     # check: no .env, no node_modules, no service-account files listed
git commit -m "PM-PRODUCTS: cms, atmos and site in one repo"
```

GitHub → **New repository** → name `pm-products` → **Private** → no README. Then:

```
git remote add origin https://github.com/<your-account>/pm-products.git
git push -u origin main
git checkout -b staging
git push -u origin staging
```

### 2. Cloudflare Workers (one per address)

For each row: Cloudflare → **Workers & Pages → Create application → Import a repository** → pick `pm-products`.
Fill in the name, **Build command**, **Deploy command**, and under *Advanced settings* the **Root directory**. Save and deploy.

| Worker name | Root directory | Build command | Deploy command | Branch |
|---|---|---|---|---|
| `pm-site` | `/` | `node site/build.mjs` | `npx wrangler deploy --config site/wrangler.jsonc` | main |
| `pm-cms` | `cms` | `npm ci && npm run build -w app` | `npx wrangler deploy --config app/wrangler.jsonc` | main |
| `pm-console` | `cms` | `npm ci && npm run build -w console` | `npx wrangler deploy --config console/wrangler.jsonc` | main |
| `atmos` | `atmos` | `npm ci && npm run build` | `npx wrangler deploy --name atmos` | main |
| `atmos1` … `atmos5` | `atmos` | `npm ci && npm run build` | `npx wrangler deploy --name atmos1` (etc.) | main |
| `pm-cms-staging` | `cms` | `npm ci && npm run build -w app` | `npx wrangler deploy --config app/wrangler.jsonc --name pm-cms-staging` | staging |
| `atmos-staging` | `atmos` | `npm ci && npm run build` | `npx wrangler deploy --name atmos-staging` | staging |

Then, in each Worker's **Settings**:

- **Build → Branch control**: production branch = the *Branch* column. Turn off builds for other branches.
- **Build → Build watch paths** (include):
  - `pm-site`: `site/*`, `cms/marketing/*`
  - CMS Workers: `cms/*`
  - ATMOS Workers: `atmos/*`
- **Build → Variables and secrets**: add `NODE_VERSION` = `22`, and every `VITE_*` line from that app's `.env`:
  - `pm-cms`, `pm-cms-staging`: from `cms/app/.env` (live Firebase; on staging use only your demo venue)
  - `pm-console`: from `cms/console/.env`, plus `VITE_APP_URL=https://cms.picklemanage.app`
  - each `atmos*`: that instance's Firebase project values; `atmos-staging` uses **atmos5**'s values
- **Domains & Routes → Add → Custom domain**:

| Worker | Custom domain |
|---|---|
| `pm-site` | `picklemanage.app` |
| `pm-cms` | `cms.picklemanage.app` |
| `pm-console` | `console.picklemanage.app` |
| `atmos` … `atmos5` | `atmos.picklemanage.app` … `atmos5.picklemanage.app` |
| `pm-cms-staging` | `staging-cms.picklemanage.app` |
| `atmos-staging` | `staging-atmos.picklemanage.app` |

### 3. Firebase: allow the new addresses

Firebase console → each project → **Authentication → Settings → Authorized domains → Add domain**:

- PicklePOS project (`picklepos-1da7b`): `cms.picklemanage.app`, `staging-cms.picklemanage.app`
- `pm-licensing`: `console.picklemanage.app`, `cms.picklemanage.app`, `staging-cms.picklemanage.app`
- each ATMOS project: its own `atmosN.picklemanage.app`; atmos5's project also `staging-atmos.picklemanage.app`

If a Firebase API key is limited to certain websites (Google Cloud → Credentials), add the same addresses there.

### 4. CMS platform Worker (`pm-platform`)

`cms/worker/wrangler.toml` now allows calls only from `cms.`, `console.`, `staging-cms.picklemanage.app` and your PC (`localhost:5173`, `localhost:5174`); before it was `*` (anyone).
If the old Netlify CMS addresses are still in use, add them to `ALLOWED_ORIGINS` until Netlify is switched off, or deploy this step only after cutover.
Deploy it by hand (it holds the service-account secrets):

```
cd cms\worker
npx wrangler deploy
```

### 5. Check

- `picklemanage.app` and `picklemanage.app/cms` (images load; `/cms/admin/` opens)
- `cms.picklemanage.app/<demo venue>/login`, then sign in; `/<demo venue>/display` opens directly
- `console.picklemanage.app` → Google sign-in
- `atmos.picklemanage.app/login.html` on each instance

When everything works on the new addresses, the Netlify sites for CMS V2 can be switched off. After that, `cms/app/public/_redirects`,
`cms/console/public/_redirects` and the `netlify.toml` files can be deleted; Cloudflare ignores them (it prints a harmless warning about `_redirects`).
V1 PicklePOS stays in the old PicklePOS repo on Netlify and is not affected.
