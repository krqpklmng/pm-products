# PickleManage V2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild PickleManage as a Vite multi-page app with one Firebase config (env vars), `pklmng-*` collections, locked-down rules and no MPO-specific code, deployed to Cloudflare.

**Architecture:** Each page is a Vite entry. Shared code (config, collection names, Firebase init, DOM helpers, timer, umpire logic) lives in `src/shared/`. Stage 1 ports each page's existing logic as an ES module with as few changes as possible (parity first). Stage 2 splits the admin page into tab modules and moves to the modular Firebase SDK.

**Tech Stack:** Vite 6, Firebase JS SDK 10 (compat API from npm in stage 1, modular in stage 2), Vitest, @firebase/rules-unit-testing + Firestore emulator, Cloudflare Workers static assets (wrangler).

**Spec:** `docs/2026-11-30-picklemanage-v2-refactor-design.md`

## Global Constraints

- Collection names only in `src/shared/collections.js`; every name starts with `pklmng-`.
- Firebase values only from `import.meta.env.VITE_FIREBASE_*`; no config literals anywhere else in `src/`.
- No text, theme, logo or file that is MPO/Mindoro/CCPC-specific.
- Firebase Spark + Cloudflare free only. No Cloud Functions, no Storage bucket.
- Rules default deny; no anonymous writes anywhere.
- Umpire PIN: 6 digits. Court login email: `court<N>@<VITE_LOGIN_EMAIL_DOMAIN>`.
- Only `dist/` is deployed.

## Review Focus

- Missing env var: page must show a clear "Firebase config missing: X" message, not a blank screen. → Task 1 test `assertConfig lists missing keys`.
- Inline `onclick="fn()"` handlers in ported pages: every referenced function must exist on `window` after the module runs. → Task 4 check `scripts/check-handlers.mjs`.
- Old collection names left behind in a ported page. → Task 4 check: `grep -r "pkl-queue-\|pm-users\|pm-umpire\|pkl-public\|'sponsors'" src` returns nothing.
- Umpire of court 2 writing `pklmng-umpire/1`. → Task 2 rules test `court umpire cannot write another court`.
- Expired license writing admin data. → Task 2 rules test `expired license is denied`.

---

### Task 1: Scaffold + shared config

**Files:** `package.json`, `vite.config.js`, `.env.example`, `.gitignore`, `src/shared/config.js`, `src/shared/collections.js`, `src/shared/firebase.js`, `src/shared/dom.js`, `tests/config.test.js`

**Produces:**
- `assertConfig(env): string[]` (missing keys), `firebaseConfig`, `APP = { superadminEmail, loginEmailDomain, courtEmail(n) }`
- `COL` map: buckets, matches, participants, session, sessions, logs, stats, events, snapshots, playoffs, publicSchedules, publicStatus, publicBoard, users, umpire, umpireLogins, sponsors, sponsorShows
- `firebase`, `db`, `auth`, `secondaryAuth(name)` from `firebase.js`
- `esc(s)`, `$`, `$$` from `dom.js`

- [ ] Test: `assertConfig({})` returns all 6 `VITE_FIREBASE_*` keys; `courtEmail(3)` is `court3@<domain>`; every `COL` value starts with `pklmng-`.
- [ ] Implement, `npm test` passes, `npm run build` produces `dist/`. Commit.

### Task 2: Firestore rules + emulator tests

**Files:** `firebase/firebase.json`, `firebase/.firebaserc.example`, `firebase/firestore.rules`, `firebase/firestore.indexes.json`, `tests/rules/firestore.rules.test.js`

- [ ] Tests (emulator): anon can read `pklmng-matches`, cannot write it; anon cannot read `pklmng-participants` or `pklmng-umpire-logins`; licensed user can write `pklmng-participants`; expired license denied; `court2@` can write `pklmng-umpire/2`, not `pklmng-umpire/1`; unknown collection denied for licensed user; superadmin email (Google) can write `pklmng-users`.
- [ ] Write rules, run `npm run test:rules`, all pass. Commit.

### Task 3: Login, superadmin, auth gate

**Files:** `src/shared/auth-gate.js`, `src/pages/login/*`, `src/pages/superadmin/*`

**Produces:** `startGate({ onReady(user, profile, isSuper) })` — same logic as the old `index.html` gate (license `active`, `validUntil`, Google superadmin).

- [ ] Port pages; config from `APP`; collection `COL.users`. Build passes. Commit.

### Task 4: Port remaining pages (parity)

**Files:** `src/pages/{admin,display,umpire,obs,court,checkin,scheduler,schedule,scoreboard,sponsors-tv}/`, `src/shared/{game-timer,umpire-logic,sponsor-store}.js`, `scripts/check-handlers.mjs`

- [ ] Each page: HTML + CSS + `main.js` module; Firebase init replaced with `shared/firebase.js`; collection strings replaced with `COL.*`; inline handlers exposed on `window`.
- [ ] Remove `mindoro` theme from display; `court.html` reads court from `?court=N`, title/logo from session settings.
- [ ] Check scripts pass (handlers, no old names, no config literals). Build passes. Commit.

### Task 5: Umpire sign-in via Firebase Auth

- [ ] Admin Mobile Companion creates/updates `court<N>@domain` accounts with a 6-digit PIN through `secondaryAuth`; stores `{username, pin, ver}` in `COL.umpireLogins` (admin-only).
- [ ] `umpire.html` signs in with `auth.signInWithEmailAndPassword(courtEmail(n), pin)`; "New PIN" bumps `ver` in `COL.umpire/{n}` (public) to sign the phone out.
- [ ] Rules tests from Task 2 still pass. Commit.

### Task 6: Images out of Firestore

- [ ] Sponsor/event logo fields accept a URL; default logo shipped as `src/assets/logo.png`. Upload-to-base64 path removed. Commit.

### Task 7: Cloudflare deploy + README

**Files:** `wrangler.jsonc`, `public/_headers`, `README.md`

- [ ] README: local dev, build, deploy, and the 5-step "move to another Firebase project" checklist. `npx wrangler deploy --dry-run` succeeds. Commit.

### Stage 2 (after a dry run of Stage 1)

- Task 8: Split `pages/admin/main.js` into tab modules (participants, buckets-pools, import-csv, suggestions, queue-courts, playoffs, leaderboard, sponsors, mobile-companion, obs-settings, logs, sessions, snapshots, export-dupr, scoresheet-pdf) with a shared `state.js`; unit tests for the suggestion engine.
- Task 9: Replace compat API with modular Firebase SDK page by page.
- Task 10: Parity checklist vs old app + multi-TV load test + practice-session dry run.
