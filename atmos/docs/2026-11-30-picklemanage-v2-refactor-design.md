# PickleManage V2 — Refactor design

Nov 30, 2026 · status: **draft, waiting for approval** · nothing has been built

## 1. Why

The current codebase (`pm-ccpc`, 12,900 lines across 18 pages) works, but:

- `index.html` is a single 5,924-line / 411 KB file (inline base64 logo, app code inside `<script type="text/plain">`), hard to change safely and slow to load at venues with weak internet.
- The Firebase config is hardcoded in at least three places (`firebase-config.js`, `pmCfg` in `index.html`, `display.html`). Moving to another Firebase project means hunting through files.
- Helpers are copy-pasted (`esc()` in 11 files, `initializeApp` on every page) and the heavier Firebase *compat* SDK is used everywhere.
- MPO-specific pages, themes and a second Firebase project live in the same repo.
- The deployed Firestore rules have holes: umpire PINs are publicly readable, the catch-all rule leaves `pm-umpire`, `pkl-public-*`, `pkl-playoffs` and `sponsors` world-writable (anyone can post a fake score), and a duplicate `membershipApplications` rule makes applicant data public.

V2 is a clean, efficient rebuild of the same product: same features, a smaller and clearer codebase, one Firebase project, and Firebase credentials that can be swapped without touching code.

## 2. Goals

1. **Feature parity** with today's retained pages (list in §5), minus anything MPO-specific.
2. **One place for Firebase credentials**: environment variables only. Moving to a new Firebase project = new env values + `firebase use` + deploy. No code edits.
3. **Collections renamed** from `pkl-queue-*` (and the other `pkl-*` / `pm-*` names) to `pklmng-*`, defined in one file.
4. **Secure by default**: rules committed in the repo, no open catch-all, no public secrets, umpire scoring only by the signed-in umpire of that court.
5. **Faster**: modular Firebase SDK, minified per-page bundles, images out of Firestore documents.
6. **Generic**: no MPO / Mindoro / CCPC wording, themes or logos baked in; event name and logo come from settings.

## 3. Non-goals

- Multi-club or multi-event data model (stays **one event at a time**, like today).
- Migrating existing data (**fresh start**; the old project keeps the old data).
- New features or UI redesigns. Behaviour and layout stay the same unless a change is needed to remove MPO bits or fix security.
- A React/Svelte rewrite (can be layered on top of V2 later, page by page).
- The Expo umpire app (separate project; it can reuse `shared/umpire-logic.js` later).

## 4. Anti-goals (V2 is a failure if…)

- A feature an organizer uses on event day is missing or behaves differently.
- Swapping Firebase projects still needs a code edit.
- Any collection is writable by someone who is not signed in.
- It needs a paid plan (must stay on Firebase Spark + Cloudflare free).

## 5. Scope: what moves to V2

| V2 page | From | Notes |
|---|---|---|
| `login.html` | `login.html` | Same split-screen login; superadmin email from env |
| `superadmin.html` | `superadmin.html` | License/accounts admin |
| `index.html` (admin) | `index.html` | Split into modules (§7); all 9 tabs kept |
| `display.html` (TV) | `display.html` | `mindoro` theme removed (dark/light only) |
| `umpire.html` + manifest | `umpire.html`, `umpire.webmanifest` | New sign-in (§8) |
| `obs.html` | `obs.html` | — |
| `court.html` | `mposcreen.html` | **Made generic**: full-screen scoreboard for one court, `?court=N`, event name/logo from settings, no MPO branding |
| `checkin.html` | `checkin.html` | Generic kiosk; `checkin-mpo.html` dropped |
| `scheduler.html` | `scheduler2.html` | Admin: final game order, scoresheets, publish |
| `schedule.html` | `schedule.html` | Public schedule |
| `scoreboard.html` | `scoreboard.html` | Public board |
| `sponsors-tv.html` | `tvurl.html` | Sponsors TV display |
| `shared/*.js` | `game-timer.js`, `umpire-logic.js`, `sponsor-store.js` | Plus new shared modules (§7) |
| `tests/` | `tests/*.test.js` | Kept and extended |

**Not carried over:** `checkin-mpo.html`, `mpo-display.html`, `mpo-display2.html`, `mpo-sponsors.html`, the whole `MPO LIVE/` folder (and its `mindoropickleballorg` config), `scheduler.html` (old), `x.jpg`, `x.png`, `pklbox-logo.jpg` (duplicate of `logo.png`), `revised.csv` (real player names), `Claude outputs/`, `ANALYTICS_GAP_ASSESSMENT.md`. The old repo stays as-is for reference.

## 6. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A ✅ picked** | **Vite multi-page + plain JS modules + modular Firebase SDK** | Needs a build step (`npm run build`), already familiar from PicklePOS V2. Smallest bundles, env-based config, easy to add a framework later. |
| B | No build, native `<script type="module">` | Simplest to upload, but no minify/bundling; config still a file to edit per deploy. |
| C | Full React/Svelte rewrite | Longest and riskiest; not needed for one event at a time. |

Chosen: **A**, deployed to **Cloudflare** (not Netlify).

## 7. Structure

New repo and folder (old repo untouched):

```
picklemanage-v2/
  .env.example              ← every Firebase + app setting, documented
  firebase/
    firebase.json
    .firebaserc.example
    firestore.rules         ← source of truth, deployed with the CLI
    firestore.indexes.json
  src/
    shared/
      config.js             ← reads import.meta.env, validates, fails loudly if missing
      collections.js        ← COL = { buckets:'pklmng-buckets', … } — the ONLY place names live
      firebase.js           ← initializeApp once; exports db, auth (modular SDK)
      auth-gate.js          ← login + license check (from index/scheduler/checkin)
      dom.js                ← esc(), $, toast, confirm helpers
      game-timer.js, umpire-logic.js, sponsor-store.js
      theme.css, base.css   ← shared look (fonts, colors, buttons)
    pages/
      admin/  index.html + main.js + tabs/
                participants.js, buckets-pools.js, import-csv.js,
                suggestions.js, queue-courts.js, playoffs.js,
                leaderboard.js, sponsors.js, mobile-companion.js,
                obs-settings.js, logs.js, sessions.js, snapshots.js,
                export-dupr.js, scoresheet-pdf.js
      display/, umpire/, obs/, court/, checkin/, scheduler/,
      schedule/, scoreboard/, sponsors-tv/, login/, superadmin/
    assets/ logo.png (+ default sponsor/event images)
  tests/                    ← Vitest: game-timer, umpire-logic, suggestion engine, scheduler order
  vite.config.js            ← one entry per page
  wrangler.jsonc            ← Cloudflare static-assets deploy of dist/
```

Admin modules follow the existing section headers in `index.html` (Participants, Buckets, Pools, Import, Suggestion engine, Courts & Queue, Playoffs, Logs, Sessions, Snapshots, Leaderboard, DUPR export, Scoresheet PDF, Sponsors, Mobile Companion, OBS). The inline `onclick="fn('${id}')"` handlers become event delegation, so modules don't need globals on `window`.

## 8. Firebase

**Project:** one new, dedicated Firebase project (Spark), PickleManage only. Not shared with club apps.

**Credentials:** `VITE_FIREBASE_API_KEY`, `…_AUTH_DOMAIN`, `…_PROJECT_ID`, `…_STORAGE_BUCKET`, `…_MESSAGING_SENDER_ID`, `…_APP_ID`, plus `VITE_SUPERADMIN_EMAIL` and `VITE_LOGIN_EMAIL_DOMAIN`. Set in `.env` locally and in Cloudflare build variables in production.

**Moving to another project** (documented as a 5-step checklist in the README):
1. Create the project, enable Firestore + Auth (Email/Password, Google).
2. Put its web config into `.env` / Cloudflare variables.
3. `firebase use --add` → deploy `firestore.rules` and indexes.
4. Add the Cloudflare domain to Auth → Authorized domains.
5. Rebuild/deploy and create the first superadmin.

**Collections** (all `pklmng-`, defined only in `collections.js`):

| Old | V2 |
|---|---|
| `pkl-queue-buckets` / `-matches` / `-participants` / `-session` / `-sessions` / `-logs` / `-stats` / `-events` / `-snapshots` | `pklmng-buckets` / `-matches` / `-participants` / `-session` / `-sessions` / `-logs` / `-stats` / `-events` / `-snapshots` |
| `pkl-playoffs` | `pklmng-playoffs` |
| `pkl-public-schedules` / `-status` / `-board` | `pklmng-public-schedules` / `-status` / `-board` |
| `pm-users` | `pklmng-users` |
| `pm-umpire` | `pklmng-umpire` |
| `sponsors`, `sponsorShows` | `pklmng-sponsors`, `pklmng-sponsor-shows` |
| `pkl-queue-events/umpireLogins` (PINs) | `pklmng-umpire-logins` (admin-only, see below) |

**Rules (summary):**
- Default **deny** everything; no catch-all.
- `pklmng-users`: own doc readable; superadmin writes.
- Admin data (`participants`, `logs`, `stats`, `sessions`, `snapshots`, `umpire-logins`): licensed users only.
- Display data (`buckets`, `matches`, `session`, `events`, `playoffs`, `public-*`, `sponsors`, `sponsor-shows`): public **read**, licensed **write**.
- `pklmng-umpire/{court}`: public read; write only by the umpire account of that court (or licensed admin).

**Umpire sign-in:** each court gets a real Firebase Auth account (`court1@<login domain>` …), created from the admin's Mobile Companion tab with a secondary app instance (same method `superadmin.html` already uses; works on Spark). The umpire types username + a **6-digit PIN** (Firebase passwords need 6+ characters, so the 4-digit PIN becomes 6). Rules tie the account to its court by email (`request.auth.token.email == 'court' + court + '@<login domain>'`), so no Cloud Functions or custom claims are needed. "New PIN" updates the password and bumps a version so the old phone is signed out. No PIN is ever readable by the public.

**Images:** sponsor and event logos stop being base64 inside Firestore docs. They are shipped as files under `assets/` or uploaded to a free image host (Cloudinary). The doc stores only the URL. *(Exact host: builder's call, see §11.)*

**Reads budget:** TV, OBS and court screens listen only to the small display collections, never to participants or logs. The admin keeps `logs` limited to the current session.

## 9. Hosting: Cloudflare

- GitHub repo connected to Cloudflare. Build `npm run build`, output `dist/`, served as static assets (`wrangler.jsonc`).
- Firebase values are set as Cloudflare build variables, so no secrets live in the repo.
- Only `dist/` is published. Docs, tests and CSVs never reach the site.
- Custom domain + `/umpire` PWA manifest kept.
- Security headers (`_headers`): CSP allowing only self, gstatic, Google Fonts and the image host.

## 10. Development plan (phases)

Each phase ends with something that can be opened and checked.

| # | Phase | Done when |
|---|---|---|
| 0 | **Setup**: new repo, Vite multi-page, `.env.example`, `shared/config.js`, `collections.js`, `firebase.js`, Vitest, Cloudflare deploy of a blank page | Blank page live on Cloudflare reading config from env |
| 1 | **Firebase project + rules**: new project, `firestore.rules`, indexes, rules tests on the emulator | Emulator tests prove: no anonymous writes anywhere; umpire can only write its court |
| 2 | **Login + superadmin + auth gate** | Can create a licensed account and sign in; expired license is bounced |
| 3 | **Admin, part 1**: participants, categories/pools, CSV import, sessions, logs | Can build a roster and start a session |
| 4 | **Admin, part 2**: suggestion engine, courts & queue, leaderboard, snapshots, DUPR export, scoresheet PDF | Full open-play session runs end to end |
| 5 | **TV display** (generic, dark/light) | Display matches today's behaviour from the new data |
| 6 | **Umpire + Mobile Companion + OBS + court scoreboard** (new per-court auth) | Umpire scores a game, admin records it, OBS and `court.html` follow live |
| 7 | **Playoffs** | Bracket flow and TV overlay work |
| 8 | **Sponsors + sponsors TV** (images as URLs) | Sponsors show on TV/OBS |
| 9 | **Check-in kiosk + scheduler + public schedule/scoreboard** | Kiosk adds players; published schedule visible publicly |
| 10 | **Hardening + handover**: parity checklist vs old app, load test with ~5 TVs, README "move Firebase project" checklist, a dry run on a practice session | Parity checklist all ticked |

Rough size: a large project, built in phases so the old app keeps working until V2 passes a real dry run.

## 11. Calls made (not decided by Ton — check these)

- New repo/folder `picklemanage-v2`; old `pm-ccpc` left untouched.
- **All** collections renamed to `pklmng-*` (including `pm-users`, `pm-umpire`, `pkl-public-*`, `sponsors`), not only the `pkl-queue-*` ones.
- `mposcreen.html` becomes `court.html`; `tvurl.html` becomes `sponsors-tv.html`; `scheduler2.html` becomes `scheduler.html`.
- Umpire PIN goes from 4 to **6 digits** (Firebase password minimum).
- `mindoro` TV theme removed; dark and light kept.
- Logos/sponsor images move out of Firestore; image host left to the builder (Cloudinary free or static files).
- Cloudflare static assets via Workers (`wrangler.jsonc`) rather than the older Pages setup.
- Login/license system kept as today (one superadmin, licensed accounts).

## 12. Left to the builder

Module boundaries inside each tab, CSS organisation, test coverage beyond the listed modules, exact CSP, and the choice between Cloudinary and static image files.
