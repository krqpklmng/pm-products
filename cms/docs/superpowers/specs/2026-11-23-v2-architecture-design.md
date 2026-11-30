# PicklePOS V2 — Architecture Design (multi-tenant SaaS)

Status: **draft for owner approval** · Date: 2026-11-23
Companion specs (feature behavior, unchanged unless noted): `POS_FUNCTIONAL_SPEC.md`, `POS_DATA_MODEL.md`, `POS_GUI_SPEC.md`, `POS_ADMIN_SPEC.md`, `POS_ROLES_PERMISSIONS.md`, `POS_MEMBERSHIP_SPEC.md`, `POS_OPEN_PLAY_*`, `POS_QUEUING_SPEC.md`, `POS_COURT_BOOKINGS.md`, `POS_INVENTORY_SPEC.md`, `POS_COACHES_EXPENSES.md`, `POS_DASHBOARD_SPEC.md`, `POS_REPORTS_SPEC.md`, `POS_DESIGN_GUIDE.md`.
This doc replaces `POS_TECH_STACK.md` for V2. Items marked **(my call)** were decided by Claude and can be changed.

---

## 1. Intent

V1 works but is hard to maintain: `index.html` and `admin.html` are ~340 KB single files, with drifting copies (`index2`, `admin2`, `adminpro`, `schedule2`, `scheduler2`, `demo`). Each business needs its own edited `js/config.js`.

The owner wants to **sell PickleManage POS to other venues as a tenant-based product**:
- **One link for everyone**, one deploy, every client updated at once.
- Each client is a **tenant** with its own settings, branding and **license** (which features they paid for, until when) that only the owner controls.
- A cleaner, more professional codebase.

APK is **not** required.

## 2. Goals, non-goals, anti-goals

**Goals**
- Single app URL; tenant decided at login, not in a config file.
- Per-tenant **module licensing** (packages + per-client modules, each with its own expiry; limits on staff, courts, simultaneous devices), managed by the central **PickleManage Licensing Service** — see `2026-11-23-licensing-service-design.md`.
- React + TypeScript codebase organized by feature, with tested money math.
- Runs on the **free Spark plan** now; moving to Blaze later is a config/deploy change, not a rewrite.
- Same feature set as V1 (parity), same data, so V1 and V2 can run side by side during the switch.

**Non-goals (V2.0)**
- APK / native app.
- Self-service signup and online subscription payments (the owner onboards and invoices clients manually).
- One staff login belonging to several venues (each login belongs to exactly one tenant).
- Custom domains per client (`pos.theirvenue.com`).
- A Firebase project per client.

**Anti-goals (failure even if it "works")**
- A tenant can see or change another tenant's data.
- A tenant can unlock an unpaid feature or extend their license from the browser dev tools.
- The app stops mid-session because of a shared quota without warning.
- V1 at PKL breaks while V2 is being built.

## 3. Constraints

- Firebase **Spark** plan: no Cloud Functions; Firestore ≈ 50k reads / 20k writes per day **shared by all tenants**, resetting at midnight US Pacific (≈ 4 PM Manila).
- Existing Firebase project `picklepos-1da7b`; data already lives under `companies/{id}/...` (PKL = `companies/pkl`).
- Offline-first POS (Firestore persistent cache) must keep working.
- Existing Cloudflare Worker (Reclub scraper) is already deployed by the owner.
- Hosted on Netlify today.

## 4. Approaches considered

### 4.1 Data isolation
| | Approach | Trade-off | Decision |
|---|---|---|---|
| A | One Firebase project, `companies/{tenantId}/...` per tenant | Cheapest, one deploy; isolation depends on rules | **Chosen** |
| B | One Firebase project per tenant | Strongest isolation; N projects to set up and deploy rules to | Rejected: too heavy past a few clients |
| C | Move to Supabase/Postgres | Better SQL reporting; loses Firestore offline cache, full migration | Rejected |

### 4.2 Backend / cost
| | Approach | Trade-off | Decision |
|---|---|---|---|
| 1 | Spark + Cloudflare Worker as backend, forever | ₱0, but shared quota caps growth | — |
| 2 | Blaze now with guardrails | Scales; small overage risk (Firestore has no spend cap) | — |
| 3 | **Spark + Worker now, built so Blaze is a switch** | ₱0 while small; upgrade when paying clients cover it | **Chosen by owner** |

### 4.3 Front-end stack
React + Vite + TypeScript was the owner's suggestion; alternatives (Next.js, SvelteKit) add server rendering the POS doesn't need. **Chosen: React + Vite + TS (my call on the libraries below).**

## 5. Architecture overview

```
                 app.<domain>  (one Netlify site, one build)
 ┌──────────────────────────────────────────────────────────────┐
 │ /login                    venue code + username + password   │
 │ /:tenant/login            same, venue code pre-filled        │
 │ /pos/...                  cashier app (menu, order, payment) │
 │ /admin/...                admin sections (role-gated)        │
 │ /:tenant/book             public booking page                │
 │ /:tenant/display          TV queue display                   │
 └──────────────┬──────────────────────────────┬────────────────┘
                │ Firebase JS SDK              │ fetch (ID token)
                ▼                              ▼
     Firestore + Firebase Auth        Cloudflare Worker "platform"
     (Spark, offline cache)           - create/disable staff users
                                      - set custom claims (tenant, role, license)
                                      - applies licenses from pm-licensing (see Licensing doc)
                                      - Reclub scraping (merged in)
                                      uses a Firebase service account (secret)
```

### 5.1 Why a Worker
Without Cloud Functions, the browser can't safely create users or put tenant/role into the login token. The Worker holds a Firebase **service account** (stored as a Worker secret) and calls Google's Identity Toolkit REST API to create users and set **custom claims**. Cloudflare's free tier is hard-limited (it rejects past the limit, never bills), so there is no surprise cost.

When moving to Blaze, the same endpoints can be ported to Cloud Functions or kept on the Worker; the app only knows an `API_BASE` URL.

## 6. Tenancy

### 6.1 Tenant identity
- `tenantId` = short slug (`pkl`), also the URL slug and the Firestore folder: `companies/{tenantId}`. **Keep the name `companies`** so V1 keeps working (my call).
- Staff login email stays `username@{tenantId}.pos` (V1 convention). The venue code on the login screen builds the email, so usernames are unique per tenant automatically.
- Last-used venue code is remembered on the device; `/:tenant/login` pre-fills it. This is the link the owner gives each client.

### 6.2 Custom claims (in every staff login token)
Defined by the Licensing Service (§8.1 of its doc):
```json
{ "t": "pkl", "r": "cashier", "lv": 12,
  "m": { "core": 1798732800, "accounts": 1798732800, "inventory": 1801324800 },
  "lim": { "courts": 4 } }
```
- `t` tenant, `r` role, `m` module → expiry (unix seconds), `lim` limits rules need, `lv` license version.
- Owner account: `{ "pa": true }` (platform admin), no tenant.
- Claims let Firestore rules check tenant, role, module and expiry **without extra document reads** (V1 rules do a `get()` on the staff doc each time; that costs reads).
- When a license changes, the Worker rewrites claims for that tenant's users and updates the mirror `companies/{t}/license/current` (bumping `version`). The app listens to the mirror and forces a token refresh when `version` > `lv`.

### 6.3 Firestore layout (additions to V1)
```
companies/{tenantId}/license/current    MIRROR from the Licensing Service (Worker-only write):
                                         status, packageName, modules {id: {expiresAt}}, limits, version
companies/{tenantId}/settings/branding   name, logo, accent color, receipt header
companies/{tenantId}/settings/...        existing V1 settings (unchanged)
companies/{tenantId}/staff/{uid}         existing; role mirrored into claims by Worker
companies/{tenantId}/public/{doc}        data the public pages may read (booking
                                         availability, queue display state)
companies/{tenantId}/usage/{yyyy-mm-dd}  approx. reads/writes per device per day
```
- `membership_license` in `config.js` is replaced by the `membership` module.
- Clients, packages, payments and device sessions live in the separate `pm-licensing` project, not here.
- Feature on/off **inside** a licensed feature (e.g. tenant turns Membership off) stays in tenant settings, as in V1.

### 6.4 Security rules (shape)
```
function signedIn()    { return request.auth != null; }
function platform()    { return signedIn() && request.auth.token.pa == true; }
function inTenant(t)   { return signedIn() && request.auth.token.t == t; }
function active(mod)   { return mod in request.auth.token.m
                           && request.time.toMillis() < request.auth.token.m[mod] * 1000; }
function visible(mod)  { return mod in request.auth.token.m; }   // expired = read-only
function roleIn(rs)    { return request.auth.token.r in rs; }

// one block per collection group, mapped to its module, e.g. inventory:
match /companies/{t}/stockMovements/{id} {
  allow read:   if platform() || (inTenant(t) && visible('inventory'));
  allow create: if inTenant(t) && active('inventory') && roleIn([...]);
}
match /companies/{t}/public/{doc}       { allow read: if true; }
match /companies/{t}/license/{doc}      { allow read: if platform() || inTenant(t); allow write: if false; } // Worker only
```
- **Rules enforce:** tenant isolation, module access per collection (expired module = read-only), court limit, coarse role groups on sensitive collections (staff, settings, expenses, payouts, license mirror).
- **UI enforces:** the fine-grained per-tab Hidden / View / Edit permission matrix from `POS_ROLES_PERMISSIONS.md` (editable per tenant; reading it in rules would cost reads). **(my call)**
- Existing V1 immutability rules (paid orders, stock movements create-only, closed shifts) carry over.
- Public booking page: unauthenticated `create` on `companies/{t}/bookingRequests` with shape validation and only if `publicBooking` is licensed (checked via a field mirrored into `companies/{t}/public/config`).

### 6.5 License states in the app (per module)
| State | Behavior |
|---|---|
| active | Normal |
| ≤ 7 days to expiry | Banner for owner/admin roles |
| expired | Module is read-only: view and export, no adding/editing (enforced by rules at the expiry time) |
| not licensed | Module hidden from navigation |
| subscription suspended | Every module read-only |
| device limit reached at login | "2 of 2 devices in use" screen; admin can sign out another device |

## 7. Licensing Console
Moved out of the POS: the owner-only console (clients, packages, modules, renewals, payments, devices) is part of the **Licensing Service** at `console.<domain>`. The POS has no `/console` route. Creating a new POS tenant = creating a client + POS subscription in the console; the Worker seeds `companies/{slug}` (default settings, categories) and the first owner login.

## 8. Front-end

### 8.1 Stack (my calls)
| Area | Choice |
|---|---|
| Build | Vite, TypeScript `strict` |
| UI | React 19, Tailwind CSS v4, shadcn/ui (Radix) restyled to the Apple-native look in `POS_DESIGN_GUIDE.md`; Material Symbols Rounded stays the only icon set |
| Routing | React Router (data routers, lazy routes so cashiers never download admin/console code) |
| State | Zustand (cart/draft order, session, sync status) |
| Data | Firebase modular SDK, `persistentLocalCache` multi-tab; small typed repository per collection; Zod schemas validate every document read |
| Forms | React Hook Form + Zod |
| PWA | `vite-plugin-pwa` (app shell offline, safe update prompt — never reload mid-payment) |
| Quality | Vitest (money math, allocation, coach payouts, booking conflicts), ESLint, Prettier |
| Money | Integer centavos everywhere; `Intl.NumberFormat("en-PH")` |

### 8.2 Folder structure
```
V2/
├─ app/                         Vite React app
│  ├─ src/
│  │  ├─ app/                   router, providers, layouts, guards (auth, tenant, license, permission)
│  │  ├─ components/ui/         shadcn-based primitives (Button, Sheet, Dialog, Keypad, Toast…)
│  │  ├─ lib/                   money, calc (pure), dates (Asia/Manila), ids, permissions
│  │  ├─ firebase/              init, auth, claims helpers
│  │  ├─ data/                  schemas/ (Zod) + repos/ (one per collection)
│  │  ├─ features/
│  │  │  ├─ pos/ accounts/ membership/ openPlay/ queuing/ bookings/
│  │  │  ├─ inventory/ coaches/ expenses/ dashboard/ analytics/ vouchers/
│  │  │  └─ settings/ staff/ publicBooking/ display/
│  │  └─ main.tsx
│  └─ tests/
├─ console/                     Licensing Console (see Licensing doc)
├─ worker/                      Cloudflare Worker (TypeScript, wrangler): licensing, staff users, sessions, reclub
├─ firebase/                    pos/ and licensing/ rules, indexes, rules tests (emulator)
└─ docs/
```
- `index.html` (POS) and `admin.html` merge into one app; admin screens are routes gated by role + license.
- All money math lives in `lib/calc` as pure, tested functions. UI never does arithmetic.

## 9. Cost controls (Spark now, Blaze later)
- Realtime listeners only on small, stable sets (products, categories, settings, current shift, today's queue).
- Lists always paged/limited and indexed.
- **Daily summary docs** (`companies/{t}/daily/{date}`) updated in the same batch as each order, so Dashboard/Analytics read a few docs instead of every order.
- Offline cache serves repeat reads.
- Approximate usage counter per device, written once per day to `companies/{t}/usage/{date}` (shown later in the Licensing Console).
- **Switch-to-Blaze checklist** (when paying clients justify it): enable Blaze, alerts-only budget at a chosen ₱ amount, auto-disable-billing script on budget notification, optional move of Worker endpoints to Cloud Functions with a spend cap.

## 10. Hosting & environments
- One Netlify site for V2 (my call: start as a **separate** site/preview so V1 production is untouched; cut over by pointing the domain at it).
- Two Firebase projects: `picklepos-dev` (new, for building/testing) and `picklepos-1da7b` (prod). `API_BASE` and Firebase config chosen by build mode.
- Note: the current repo `netlify.toml` points to a `vite-app/` folder that doesn't exist; it will be replaced by a V2 config at cutover.

## 11. Migration from V1
1. V2 reads/writes the same `companies/pkl/...` data.
2. Transitional rules accept **either** claims (V2) **or** the V1 staff-doc check, so V1 keeps working.
3. In the Licensing Console: create client PKL (slug `pkl`) with a POS subscription (all modules, owner sets expiry); the Worker writes the mirror and sets claims on every existing PKL staff user.
4. Reclub scraping moves into the platform Worker; V1's worker URL keeps working until cutover.
5. Parity checklist per feature; run V2 alongside V1 at PKL; cut over; then remove V1 rules branch.

## 12. Phases
| # | Phase | Output |
|---|---|---|
| 0 | Foundation | Vite/TS/Tailwind app, design tokens, router + guards, Firebase init, `lib/calc` ported with tests, dev Firebase project |
| 1 | Licensing (L1–L3 of the Licensing Service doc) | `pm-licensing` project, Worker, Licensing Console, license mirror + claims in POS, login with venue code, module guards, rules + emulator tests. Device sessions (L4) and payments (L5) can follow in parallel with Phase 2+ |
| 2 | POS core | Menu, order panel, payment (Cash/GCash/Maya/Charge), packages & modifiers, price override, orders page, shifts |
| 3 | Accounts & Membership | Accounts DB, transactions, Charge/settlement/reversal, membership plans & member prices |
| 4 | Open Play & Queuing | Reclub sync, payments/vouchers, check-in, queuing, TV display |
| 5 | Bookings | Court Bookings (list/day/month), schedule blocks, public booking page |
| 6 | Admin | Dashboard, Analytics, Inventory/Restock, Coaches payouts, Expenses, Settings (menu, staff, permissions, audit log, download/delete data) |
| 7 | Cutover | Parity checklist, run side by side at PKL, switch domain, onboard the second tenant |

## 13. Left to the builder
- Exact component designs (follow `POS_DESIGN_GUIDE.md` and the frontend-design skill).
- Exact Zod schemas (derive from `POS_DATA_MODEL.md` and current V1 documents).
- Worker endpoint naming and JWT/service-account plumbing.
- Domain name (placeholder `app.<domain>` until the owner picks one).
