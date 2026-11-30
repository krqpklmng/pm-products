# PicklePOS V2 — Foundation & Licensing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (owner chose: Claude builds everything natively and decides). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A working V2 monorepo: shared tested logic (money, dates, licensing, permissions), the PicklePOS V2 app shell (login by venue code, module/role-gated navigation, license mirror), the Licensing Console, the platform Worker, and Firebase rules — ready for the feature phases (POS core onward).

**Architecture:** npm workspaces under `V2/`: `packages/shared` (pure TS, no Firebase), `app` (PicklePOS V2), `console` (Licensing Console), `worker` (Cloudflare Worker `pm-platform`), `firebase` (rules). Apps depend on `@pm/shared`; Worker uses Google REST APIs with service accounts.

**Tech Stack:** Node 22, TypeScript 5 strict, Vite 8, React 19, Tailwind CSS 4, React Router 7, Zustand, Zod 4, Firebase JS SDK 12, Vitest 4, Wrangler 4.

**Spec:** `docs/superpowers/specs/2026-11-23-v2-architecture-design.md`, `docs/superpowers/specs/2026-11-23-licensing-service-design.md`

## Global Constraints
- Money is integer centavos; display with `Intl.NumberFormat("en-PH", {style:"currency", currency:"PHP"})`.
- Dates for business logic use Asia/Manila; date keys `YYYYMMDD`, ISO days `YYYY-MM-DD`.
- Staff email = `${username}@${tenantId}.pos`.
- Claims shape: `{ t, r, lv, m: {moduleId: expiryUnixSeconds}, lim: {courts} }`; owner `{ pa: true }`; ≤ 1000 bytes.
- Expired module = read-only; suspended subscription = every module read-only.
- Package assignment copies modules/limits (snapshot); later package edits never change subscriptions; free/addon modules survive package changes.
- Design tokens from `POS_DESIGN_GUIDE.md` (white, accent `#15803D`, Inter, Material Symbols Rounded, 44px targets, sentence case).
- Firestore tenant root stays `companies/{tenantId}`.
- V1 must keep working: POS rules accept claims OR V1 staff doc.

## Review Focus
1. A user with no claims yet (V1 account before migration) logs into V2 → sees "Account not activated for V2" with clear text, not a crash. (Task 6 test `guards.noClaims`)
2. Module expiring exactly now → treated as read-only (`now >= expiresAt`). (Task 3 test)
3. Venue code typed with capitals/spaces (" PKL ") → normalized to `pkl`. (Task 6 test `toStaffEmail`)
4. Claims payload over 1000 bytes (many modules) → `buildClaims` throws a clear error instead of Worker failing silently. (Task 3 test)
5. Worker called with tenant in body different from token tenant → ignored; token tenant wins. (Task 7 test)

---

### Task 1: Workspace scaffold
**Files:** Create `V2/package.json` (workspaces), `V2/tsconfig.base.json`, `V2/.gitignore`, `V2/.prettierrc`, `V2/README.md`, `V2/packages/shared/{package.json,tsconfig.json,vitest.config.ts,src/index.ts}`
- [ ] `npm install` at `V2/` succeeds; `npm test -w @pm/shared` runs (0 tests OK).

### Task 2: Money & dates (port of V1 `calc.js`, membership date helpers)
**Files:** `packages/shared/src/money.ts`, `dates.ts`, tests `money.test.ts`, `dates.test.ts`
**Produces:** `peso(c:number):string`, `lineTotal(l:CartLine):number`, `subtotal(items)`, `discountAmount(sub, d?:Discount)`, `total(items, d?)`, `change(received, due)`; `dateKey(d?:Date):string`, `todayISO(d?)`, `isoPlus(iso, n)`, `planEnd(start, n, unit:"days"|"months")`.
- [ ] Tests: `lineTotal({unitPrice:15000, qty:2, modifiers:[{priceDelta:2000}]}) === 34000`; percent discount rounds half up (`discountAmount(999, {type:"percent", value:50}) === 500`); fixed discount clamps to subtotal; `planEnd("2026-01-31",1,"months")==="2026-02-28"`; `planEnd("2026-11-19",1,"months")==="2026-12-18"`; `dateKey(new Date("2026-11-23T17:00:00Z"))==="20261124"`.
- [ ] Implement, run, pass.

### Task 3: Licensing logic
**Files:** `packages/shared/src/licensing/{types.ts,entitlements.ts,claims.ts}`, tests.
**Produces:** types `Product, ModuleDef, Package, Limits, ModuleGrant{source:"package"|"addon"|"free", startsAt:number, expiresAt:number, note?}, Subscription, Claims, LicenseMirror`; functions `assignPackage(sub: Subscription|null, pkg: Package, startsAt:number, termDays?:number): Subscription`, `addModule(sub, moduleId, grant)`, `removeModule(sub, moduleId)`, `renew(sub, moduleIds:string[], expiresAt:number)`, `moduleState(sub|mirror, moduleId, nowMs): "active"|"readonly"|"absent"`, `buildClaims({tenantId, role, sub}): Claims`, `toMirror(sub): LicenseMirror`, `expiringSoon(sub, nowMs, days)`. Times are ms in Subscription, seconds in Claims.
- [ ] Tests: assignPackage keeps a `free` module and replaces package modules; editing the package object afterward doesn't change the returned subscription (deep copy); `moduleState` at `now === expiresAt` → readonly; suspended → readonly; buildClaims seconds conversion; suspended claims set every module expiry to 0; >1000 bytes throws `ClaimsTooLargeError`.

### Task 4: Permissions (port of V1 `perms.js`) + module mapping
**Files:** `packages/shared/src/permissions.ts`, test.
**Produces:** `ROLES`, `POS_TABS`, `ADMIN_TABS`, `DEFAULTS`, `perm(matrix, role, key)`, `TAB_MODULE: Record<TabKey, ModuleId>`, `access(tab, role, matrix, license, nowMs): "hide"|"view"|"edit"` (module absent → hide; readonly → min(perm, view)).
- [ ] Tests: superadmin always edit when module active; inventory expired caps cashier at view; module absent hides even for superadmin.

### Task 5: Firebase rules
**Files:** `firebase/pos/firestore.rules`, `firebase/licensing/firestore.rules`, `firebase/licensing/database.rules.json`, `firebase/firebase.json`, `firebase/.firebaserc.example`
- POS rules = V1 rules with `isStaff/role` from claims when `token.t == c`, else V1 staff doc; module gates via `visible/active` for claim users; `license/*` worker-only.
- [ ] Rules compile check deferred to `firebase emulators` on owner's machine (documented in SETUP.md).

### Task 6: PicklePOS V2 app shell
**Files:** `app/` Vite project: `src/main.tsx`, `src/app/{router.tsx,AppShell.tsx,guards.tsx}`, `src/firebase/{init.ts,auth.ts}`, `src/stores/session.ts`, `src/features/auth/LoginPage.tsx`, `src/features/placeholder/ComingSoon.tsx`, `src/components/ui/*`, `src/styles/index.css` (Tailwind 4 `@theme` tokens), `src/lib/staffEmail.ts` + tests.
**Consumes:** `@pm/shared` access/moduleState/permissions.
**Produces:** routes `/login`, `/:tenant/login`, `/pos`, `/pos/:tab`, `/admin/:tab`, `/:tenant/book`, `/:tenant/display`; `useSession()` → `{user, claims, license, matrix, status}`.
- [ ] Tests: `toStaffEmail(" PKL ", "Juan")==="juan@pkl.pos"`; `guardState({user, claims:null})==="no-claims"`.
- [ ] `npm run build -w app` succeeds.

### Task 7: Platform Worker
**Files:** `worker/src/{index.ts,router.ts,google/{serviceAccount.ts,idToken.ts,firestore.ts,identity.ts},routes/{reclub.ts,license.ts,staff.ts,sessions.ts}}`, `worker/wrangler.toml`, tests.
**Produces:** `POST /license/apply {clientId, productId}` (owner token from pm-licensing), `POST /staff/create {username, password, role, displayName}` (tenant admin token; staff limit), `POST /sessions/claim {deviceId, deviceLabel}`, `POST /sessions/release {deviceId}`, `GET /reclub?url=|club=` (V1 behavior).
- [ ] Tests: Firestore value encode/decode round-trip; `tenantFromToken` ignores body tenant; staff limit reached → 409 `{error:"staff_limit"}`; session claim when full → 409 with device list.

### Task 8: Licensing Console
**Files:** `console/` Vite project: pages Clients, ClientDetail, Catalog, Packages, Expiring, Payments; data layer on pm-licensing Firestore; calls Worker `/license/apply` after every subscription change.
- [ ] `npm run build -w console` succeeds; pure helpers covered by shared tests.

### Task 9: Setup docs & env
**Files:** `V2/SETUP.md`, `app/.env.example`, `console/.env.example`, `app/netlify.toml`, `console/netlify.toml`.
- [ ] SETUP lists owner steps: create `pm-licensing` + `picklepos-dev`, enable Auth/Firestore/RTDB, service accounts, `wrangler secret put`, deploy rules, Netlify sites, seed POS catalog.

## Later plans (one per phase, written when reached)
Phase 2 POS core · Phase 3 Accounts & Membership · Phase 4 Open Play & Queuing · Phase 5 Bookings · Phase 6 Admin · Phase 7 Cutover; Licensing L4 device UI and L5 payments polish ride along.
