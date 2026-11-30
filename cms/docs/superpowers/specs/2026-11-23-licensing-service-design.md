# PickleManage Licensing Service — Design

Status: **draft for owner approval** · Date: 2026-11-23
Related: `2026-11-23-v2-architecture-design.md` (PicklePOS V2, first product to use this service).
Items marked **(my call)** were decided by Claude and can be changed.

---

## 1. Intent

The owner sells several apps (PicklePOS first; later others such as the queue app, scheduler, tournament sites) to venues. He wants **one central place** to decide, per client:
- which **products** they have,
- which **modules** inside each product they can use,
- **limits** (staff accounts, courts, simultaneous devices),
- **until when** each module is valid,
- and a simple record of **payments and renewals**.

Packages (cheaper tier = fewer modules) make selling simple, but the owner must be able to add modules to a single client (e.g. free), each with its **own expiration date**.

## 2. Decisions from the owner

| Topic | Decision |
|---|---|
| Scope | One Licensing Service for **all** the owner's apps |
| Clients | **One client record, many products** |
| Assigning modules | **Package + per-client customization**: add modules (e.g. free), each with its own expiry |
| Editing a package | **Existing clients don't change**: a package's contents are copied to the client when assigned |
| Limits | Staff accounts, courts, devices |
| Device limit meaning | **Simultaneous logged-in devices** |
| Expired module | **Read-only**: data visible and exportable, no adding/editing |
| Payments | **Simple** payment log + renewal reminders |
| Data store | **Separate Firebase project** (Firestore) for licensing |

## 3. Goals, non-goals, anti-goals

**Goals**
- Catalog of products → modules; packages as templates.
- Per-client subscription per product with per-module source (package / add-on / free) and expiry.
- Limits enforced: staff and courts strictly; simultaneous devices at login.
- Owner-only Licensing Console.
- Integration contract any of the owner's apps can follow.
- ₱0 on Spark while small.

**Non-goals (v1)**
- Client self-signup, online card/GCash checkout, automatic subscription charging.
- Generated invoices / emailed reminders (console reminders and in-app banners only).
- Reseller/agent accounts.

**Anti-goals**
- A client unlocks a module or extends expiry from the browser.
- One client sees another client's licensing data.
- A venue stops selling because the licensing service is briefly unreachable.
- Changing a package silently changes what existing clients have.

## 4. Approaches considered (data store)

| | Approach | Trade-off | Decision |
|---|---|---|---|
| A | Cloudflare Worker + D1 (SQL) | Separate free quota, cheap heartbeats, resets 8 AM PH; different platform from Firebase, console not realtime | Recommended by Claude |
| B | **Separate Firebase project** (Firestore + Realtime Database) | Familiar, realtime console; Spark Firestore writes limited, Spark RTDB max 100 simultaneous connections | **Chosen by owner** |
| C | Inside each app's own Firebase | Not central | Rejected |

Consequence of B, handled in §7: simultaneous-device tracking uses **Realtime Database presence** (no repeated writes), with a hard ceiling of **100 connected devices across all clients** on Spark. Past that, upgrade only the licensing project to Blaze (RTDB is billed by storage/bandwidth, small for presence).

## 5. Architecture

```
 Licensing Console (owner only)          Product apps (PicklePOS V2, others later)
   console.<domain>                        app.<domain>
        │ Firebase Auth (owner)                 │ own Firebase project (e.g. picklepos-1da7b)
        ▼                                       │  - reads license MIRROR + token claims
 ┌─────────────────────────────┐                │  - holds a device session slot
 │ Firebase project            │◄──────────────┤ (RTDB presence in licensing project)
 │ "pm-licensing"  (Spark)     │                │
 │  Firestore: catalog,        │                ▼
 │   packages, clients,        │      Cloudflare Worker "pm-platform"
 │   subscriptions, payments   │◄───── - service accounts for pm-licensing
 │  Realtime DB: sessions      │       and for each product's Firebase project
 │  Auth: owner account only   │       - applies licenses: claims + mirror docs
 └─────────────────────────────┘       - creates staff users (enforces staff limit)
                                       - grants device session slots
                                       - signed license tokens for non-Firebase apps
                                       - Reclub scraping (POS)
```

- **Source of truth:** `pm-licensing` Firestore.
- **Apps never read the licensing project's Firestore.** The Worker pushes what each app needs into that app's own project (custom claims + a mirror doc). This keeps clients isolated and keeps licensing reads tiny.
- **Resilience:** if the licensing project or Worker is unreachable, apps keep running on the claims already in the user's token and the cached mirror. Only *changes* (new license, new staff, new device slot) wait.

## 6. Data model (`pm-licensing` Firestore)

```
products/{productId}                      e.g. "pos"
  name, active
  modules: [{ id, name, description, core: bool }]   // core = always included (e.g. pos.core)
  limitTypes: ["staff","courts","devices"]

packages/{packageId}                      template only
  productId, name ("POS Basic"), active, sortOrder
  modules: ["core","accounts"]
  limits: { staff: 5, courts: 4, devices: 2 }
  defaultTermDays: 30, listPrice (centavos, display only), notes

clients/{clientId}
  name, slug (= tenantId in product apps, e.g. "pkl"), status: active|suspended
  contact: { person, mobile, email }, notes, createdAt

clients/{clientId}/subscriptions/{productId}
  packageId, packageName            // snapshot of what was assigned
  status: trial|active|suspended
  limits: { staff, courts, devices } // copied from package, editable per client
  modules: {
    core:       { source: "package", startsAt, expiresAt },
    accounts:   { source: "package", startsAt, expiresAt },
    inventory:  { source: "free",    startsAt, expiresAt, note: "promo until Jan" }
  }
  version                            // bumped on every change
  updatedAt, updatedBy

clients/{clientId}/payments/{paymentId}
  date, amountCentavos, method (cash|gcash|bank|other), reference,
  productId, covers: { packageId?, modules?: [], periodFrom, periodTo }, notes

auditLog/{id}                        who changed what, before/after (owner actions)
```

Rules:
- **Assigning a package** copies its modules (all with the same `expiresAt` = start + term) and limits into the subscription. Later package edits never touch existing subscriptions.
- **Changing package** on a client replaces package-sourced modules; `free`/`addon` modules stay.
- **Renewing** = set new `expiresAt` for chosen modules (default: all package modules) and optionally record a payment in the same step.
- A module is **active** when `now < expiresAt`, **read-only** when expired, **absent** when removed.
- Subscription `suspended` → every module read-only regardless of dates.

## 7. Simultaneous device limit (Realtime Database presence)

```
RTDB  /sessions/{slug}/{productId}/{deviceId}       (slug = venue code; built: keyed by slug, not clientId)
        { uid, userName, deviceLabel, startedAt }
```
1. After sign-in, the app calls Worker `POST /sessions/claim` with its ID token and a stable `deviceId` (stored on the device).
2. Worker counts current nodes for that client+product. If below `limits.devices` (or this device already has a slot), it writes the node and returns OK. Otherwise it returns the list of devices in use.
3. The Worker returns a **custom token for `pm-licensing`** (claims `c` slug, `p` product, `d` device) because product users don't exist in the licensing project's Auth. The app signs in with it on a secondary Firebase app, connects to RTDB and sets **`onDisconnect().remove()`** on its own node. RTDB removes it automatically when the tab closes or the connection drops (no heartbeat writes).
4. When full, the app shows "2 of 2 devices in use" with the device names; an owner/admin role can sign out another device (Worker removes that node; that device's app sees its node gone and returns to login).
5. **Offline (my call):** a device that loses internet keeps working up to **12 hours** on its existing session; its slot frees on disconnect, so on reconnect it must claim again (and may find the limit full).

RTDB rules: a signed-in product user may read/remove only its own node; only the Worker (service account) creates nodes; the owner reads all.

Ceiling: **100 simultaneous connections on Spark for all clients combined.** The console shows the live total with a warning at 80.

## 8. How product apps receive licenses

### 8.1 Firebase-based apps (PicklePOS V2 and similar)
When a subscription changes, the Worker:
1. Writes a **mirror** doc in the product project: `companies/{tenantId}/license/current`
   `{ status, packageName, modules: {id: {expiresAt}}, limits, version }` (client-readable, Worker-only write).
2. Sets **custom claims** on every staff user of that tenant (list from `companies/{t}/staff`):
   ```json
   { "t": "pkl", "r": "cashier", "lv": 12,
     "m": { "core": 1798732800, "accounts": 1798732800, "inventory": 1801324800 },
     "lim": { "courts": 4 } }
   ```
   `m` = module → expiry (unix seconds). Fits well under the 1,000-byte claims limit.
3. The app listens to the mirror; when `version > lv` it forces a token refresh.

Firestore rules in the product then check, with **no extra reads**:
```
function active(mod) { return mod in request.auth.token.m
                         && request.time.toMillis() < request.auth.token.m[mod] * 1000; }
function visible(mod){ return mod in request.auth.token.m; }  // includes expired = read-only
// read:  inTenant(t) && visible('inventory')
// write: inTenant(t) && active('inventory') && role checks
```
- Expired modules become read-only **automatically at the expiry time** (no scheduled job).
- Court limit: rules on the courts settings doc require `courts.size() <= request.auth.token.lim.courts`.
- Staff limit: enforced by the Worker when creating staff users (it counts `companies/{t}/staff`).

### 8.2 Non-Firebase apps (future)
`GET /license?client=&product=` returns a **signed license token** (Ed25519 JWT with the same `m`/`lim` fields, short expiry). The app verifies it with the Worker's public key and caches it for offline use.

## 9. Licensing Console (`console.<domain>`, owner only)

| Screen | Content |
|---|---|
| Clients | Name, products, status, next module expiry, last payment, live devices |
| Client detail | Contact; per product: package, limits (editable), module table (module, source, start, expiry, state), live device sessions with "sign out", payments list, audit history |
| Assign / change package | Pick package → preview modules & limits → start date & term → optional payment |
| Add module | Pick module → source (free / add-on) → expiry → note |
| Renew | Choose modules (default all package modules) → new expiry → record payment (amount, method, reference) |
| Expiring soon | All modules expiring within 14 days (configurable), overdue in red |
| Catalog | Products and their modules (add/rename/deactivate; a module id never changes once used) |
| Packages | Templates per product: modules, limits, term, list price |
| Payments | All payments, filter by client/product/month, export CSV |
| System | Live RTDB connection count vs 100, Worker status |

Built with the same stack as PicklePOS V2 (React + Vite + TS + Tailwind + shadcn/ui), Apple-native look.

**Client-side reminders (in product apps):** owner/admin roles see a banner when any module expires within 7 days; everyone sees a read-only notice inside an expired module.

## 10. Security
- `pm-licensing` Firestore rules: read/write only for the owner account (`pa: true` claim); everything else via the Worker's service account.
- Worker secrets: service-account keys for `pm-licensing` and each product project; Ed25519 private key.
- Worker endpoints called by product apps require a valid ID token from that product's project; the Worker derives `clientId` from the token's tenant claim, never from the request body.
- Every owner change is written to `auditLog`.

## 11. Cost & limits (Spark)
| Resource | Expected use | Limit |
|---|---|---|
| Licensing Firestore writes | Owner edits, payments: dozens/day | 20k/day |
| Licensing Firestore reads | Console + Worker lookups on claim/refresh | 50k/day |
| RTDB connections | 1 per logged-in device | **100 total (hard)** |
| Worker requests | Session claims, refreshes, Reclub | 100k/day |

Upgrade path: move only `pm-licensing` to Blaze when nearing 100 devices.

## 12. Folder layout (my call)
Inside the PicklePOS repo for now, movable to its own repo later:
```
V2/
├─ app/          PicklePOS V2
├─ console/      Licensing Console (React)
├─ worker/       pm-platform Worker (licensing + POS endpoints + Reclub)
├─ firebase/
│  ├─ pos/       firestore.rules for picklepos
│  └─ licensing/ firestore.rules, database.rules.json for pm-licensing
└─ docs/
```

## 13. Phases
| # | Phase | Output |
|---|---|---|
| L1 | Licensing core | `pm-licensing` project, data model, rules + emulator tests, Worker: apply license (claims + mirror), staff create with limit |
| L2 | Console | Clients, client detail, catalog, packages, assign/add module/renew |
| L3 | POS integration | Mirror + claims in PicklePOS V2, module/role guards, read-only mode, expiry banners |
| L4 | Devices | Session claim endpoint, RTDB presence, "devices in use" screen, admin sign-out |
| L5 | Payments & reminders | Payment log, expiring-soon list, CSV export, signed tokens for future apps |

L1–L3 come before PicklePOS V2 Phase 2 (POS core) so every V2 feature is built behind its module from day one.

## 14. As built (Nov 23, 2026)
- Worker writes staff claims **before** the mirror, and apps refresh their token once per mirror version (then at most every 60 s), so a license change never causes a refresh loop.
- `POST /claims/refresh` activates existing V1 staff on their first V2 sign-in (proved by their own staff doc), so no migration script is needed.
- `POST /owner/claim` with the `OWNER_SETUP_KEY` Worker secret marks the console owner once.
- A device that starts offline keeps working and claims its slot when it's back online (no hard 12-hour cutoff yet).
- "Usable until <day>" = `expiresAt` at Manila midnight after that day.

## 15. Left to the builder
- Exact module list for POS (start from: core, accounts, membership, openPlay, queuing, bookings, publicBooking, display, inventory, coaches, expenses, analytics, vouchers).
- Worker routing, JWT signing, service-account token caching.
- Console visual design (follow `POS_DESIGN_GUIDE.md`).
- Domain names (placeholders `app.<domain>`, `console.<domain>`).
