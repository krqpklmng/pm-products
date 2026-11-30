# Analytics phase 2: Investor module and monthly summaries — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the owner an Investors admin tab to record investors, capital, payouts, assets, loans, taxes, goals and venue facts, and give Analytics cheap monthly summaries (`reports/m_YYYYMM`) that later tabs read instead of raw data.

**Architecture:** Pure math lives in `packages/shared` with tests beside it: `investor.ts` (shares, depreciation, amortization) and `month.ts` (`buildMonth` and summary freshness). The app gets `data/investorWrites.ts` and `data/investorData.ts` for the module, plus `data/reports.ts` for loading and rebuilding summaries. Stale months are flagged in a separate `reportFlags` collection that any staff member may touch. The Firestore rules gain the new collections, and they're proven by emulator tests.

**Tech Stack:** React 19 + TypeScript, Zustand, Firebase Firestore (web SDK, `writeBatch`), Vitest, `@firebase/rules-unit-testing` on the Firestore emulator.

**Spec:** `docs/superpowers/specs/2026-11-26-analytics-tabs-design.md`: §1 (licensing and access), §3 (Investor module), §4 (monthly summaries), §5 (shared rules), §10 (code layout), §11 (proof).

## Global Constraints
- Money is integer centavos everywhere. Dates are `YYYY-MM-DD`, `dateKey` is `YYYYMMDD`, and months are `YYYY-MM` in the UI and `YYYYMM` in ids. All of them use Asia/Manila time (`todayISO`, `dateKey`).
- Module ids never change once used: `ownerAnalytics` ("Business Owner analytics"), `investor` ("Investors"), `growth` ("Growth analytics").
- New admin tab `a_invr`, label "Investors", icon `handshake`, module `investor`, placed right after `a_led`.
- Copy: English, sentence case, plain but expert. "Wear on courts and equipment (depreciation)". Estimates carry `est.`.
- Writes use `writeBatch` with `audit(b, …)` in the same batch (pattern: `app/src/features/expenses/data.ts`).
- Only owner and superadmin write Investor module data. Admins only read it, and they never see `investors`, `capital` or `payouts` unless `settings/main.investorAdmins == true`.
- Venue costs (`assets`, `loans`, `taxes`, `settings/goals`) can be read by any admin who has one of `analytics`, `ownerAnalytics`, `investor`, `growth`.
- Without the Ledger (`useModuleActive("ledger")` false, or no Ledger accounts), "Paid from account" is hidden, and payouts and asset purchases save with no Ledger entry.
- Every page works from 375px to 1280px with 44px touch targets. Follow `.ux-profile.md`.
- This repo folder has no git, so "Commit" steps mean: run the task's tests and type check, then append the ledger line.

## Review Focus
1. **Payout split rounding:** an odd total such as ₱1,000.01 split 50/50 must add up exactly to the total, with the extra centavo going to one line. It must never be lost or doubled. (Task 3 test `splitByShare odd centavo`.)
2. **Voiding a payout or capital entry:** voiding must reverse `settings/goals.payoutsByMonth` and `capitalTotal` exactly once. Voiding something that's already void must be refused. (Task 4 test `voidPatch refuses an already void record`.)
3. **A cashier voids an order from a closed month:** the void must still save. Stale marking must never block the real write, so the `reportFlags` rule allows any staff member. (Task 2 rules test `cashier can flag a month stale`.)
4. **A month whose rebuild fails:** it must show an error and never count as ₱0. (Task 7 test `loadMonths rejects when a month fails`.)
5. **Depreciation of an asset bought before `openedOn`, or disposed mid-life:** it must start the month after purchase and stop after disposal. The total over its life must equal its cost to the centavo. (Task 3 tests `depreciation ends exactly at cost` and `stops after disposal`.)

---

### Task 1: Modules, admin tab and access

**Files:**
- Modify: `packages/shared/src/permissions.ts` (POS_MODULES, ADMIN_TABS, TAB_MODULE, DEFAULTS); Test: `packages/shared/src/permissions.test.ts`
- Modify: `app/src/data/live.ts` (`MainSettings` gains `openedOn?: string | null; investorAdmins?: boolean`)
- Modify: `app/src/app/TabPage.tsx` (lazy route `a_invr`), `app/src/features/placeholder/ComingSoon.tsx` only if the type map requires the key
- Modify: `app/src/demo.ts`: `?admin` in the URL sets demo `claims.r = "admin"` so the admin view can be checked from Task 5 on
- Create: `app/src/features/investors/InvestorsPage.tsx`, which for now is a page shell with the section list and a "Nothing here yet" body per section, filled in by Tasks 5 and 6

**Interfaces:**
- Produces: `POS_MODULES` entries `["ownerAnalytics","Business Owner analytics","Profit, costs, goals and court use for the owner",false]`, `["investor","Investors","Investor module and the Investors analytics tab",false]`, `["growth","Growth analytics","Customers, pricing and growth findings",false]`, placed after `analytics`. `ADMIN_TABS` row `["a_invr","Investors","handshake"]` after `a_led`. `TAB_MODULE.a_invr = "investor"`. `DEFAULTS.admin.a_invr = "view"`, and owner/superadmin get `edit` through the existing `all(A,"edit")`.
- Produces: `export const AN_MODULES = ["analytics","ownerAnalytics","investor","growth"] as const;` in `permissions.ts`, used by Tasks 2 and 7.

- [ ] **Step 1: Write failing tests** in `permissions.test.ts`:
  - `access("a_invr","owner",undefined,lic({investor:future}),now)` → `"edit"`
  - the same for `"admin"` → `"view"`, and for `"cashier"` → `"hide"`
  - with no `investor` module → `"hide"` for owner
  - `POS_MODULES.map(m=>m[0])` contains the three new ids, right after `"analytics"`
  - `ADMIN_TABS` index of `a_invr` is index of `a_led` + 1
- [ ] **Step 2: Run** `npm run test -w packages/shared -- permissions`. Expected: FAIL (the `a_invr` key doesn't exist).
- [ ] **Step 3: Implement** the Interfaces above. Then add the route and the page shell. The shell has the sections "Investors and payouts", "Assets", "Loans", "Taxes", "Goals" and "Venue facts". On screens ≥ 768px they're a left list; below that, a `Segmented` row. It uses `?s=` in the URL. "Investors and payouts" is hidden for an admin when `!settings.investorAdmins`.
- [ ] **Step 4: Run** the shared tests and `npm run typecheck -w app`. Expected: PASS and exit 0. Then in the demo preview (owner), confirm the Investors tab shows after Ledger, with the six sections at 375px and 1280px.
- [ ] **Step 5: Ledger** `Task 1: complete (…)`.

**Not in this task (ruling for the ledger):** the spec's "`a_an` shows when any analytics module is present" change waits for phase 3. Until the Business Owner tab exists, a venue with only `investor` would open an empty Analytics page.

---

### Task 2: Firestore rules and emulator rules tests

**Files:**
- Modify: `firebase/pos/firestore.rules`
- Create: `firebase/pos/tests/rules.test.ts`, `firebase/pos/tests/vitest.config.ts`
- Modify: root `package.json` (devDependency `@firebase/rules-unit-testing`, and script `"test:rules": "firebase emulators:exec --config firebase/firebase.json --only firestore --project demo-pm-rules \"npx vitest run --config firebase/pos/tests/vitest.config.ts\""`)

**Interfaces:**
- Produces rules (functions sit next to `R`/`W`):
  ```
  function anyAn(c)     { return has(c,'analytics') || has(c,'ownerAnalytics') || has(c,'investor') || has(c,'growth'); }
  function seesOwners(c){ return isOwner(c) || (isAdmin(c) && get(/databases/$(database)/documents/companies/$(c)/settings/main).data.get('investorAdmins', false) == true); }
  ```
  - `reports/{id}`: read `isAdmin(c) && anyAn(c)`; write `isAdmin(c) && anyAn(c)`. Uses `has`, not `live`, so an expired module can still rebuild its cache, per spec §1.
  - `reportFlags/{id}`: read `isAdmin(c) && anyAn(c)`; create and update `isStaff(c) && request.resource.data.keys().hasOnly(['staleAt'])`; delete `false`.
  - `assets`, `loans`, `taxes`: read `isAdmin(c) && anyAn(c)`; create and update `isOwner(c) && live(c,'investor')`; delete `isOwner(c)`.
  - `investors`: read `has(c,'investor') && seesOwners(c)`; create and update `isOwner(c) && live(c,'investor')`; delete `false`.
  - `capital`, `payouts`: same read as `investors`; create and update `isOwner(c) && live(c,'investor')`; delete `false`.
  - `settings/goals`: read `isAdmin(c) && anyAn(c)`; write `isOwner(c) && live(c,'investor')`.
  - The generic `settings/{id}` read becomes `(R(c,'core') && id != 'goals') || id == 'public'`, so staff can't read costs through it.

- [ ] **Step 1: Write the harness and failing tests.** `vitest.config.ts` sets `test.include: ["firebase/pos/tests/**/*.test.ts"]` and `environment: "node"`. `rules.test.ts` calls `initializeTestEnvironment({ projectId: "demo-pm-rules", firestore: { rules: readFileSync("firebase/pos/firestore.rules","utf8") } })`. It has users with claims `{ t:"pkl", r:<role>, m:{ core:9e9, investor:9e9, analytics:9e9 } }` and seeds data with `withSecurityRulesDisabled`. Tests, named as below:
  - `owner writes investors, capital, payouts, assets, goals`: `assertSucceeds`
  - `admin cannot write any Investor module collection`: `assertFails` for each
  - `admin reads assets, loans, taxes and goals`: succeeds
  - `admin cannot read investors, capital, payouts without investorAdmins`: fails
  - `admin reads investors when settings/main.investorAdmins is true`: succeeds
  - `cashier is denied all of them`: fails for reads and writes
  - `cashier cannot read settings/goals through settings/{id}`: fails
  - `cashier can flag a month stale`: succeeds for `set(reportFlags/m_202610, {staleAt: serverTimestamp()})`, and fails with an extra key
  - `admin with only ownerAnalytics reads and writes reports`: succeeds
  - `capital cannot be deleted, even by owner`: fails
- [ ] **Step 2: Run** `npm install -D @firebase/rules-unit-testing` then `npm run test:rules`. Expected: the new tests FAIL (the collections aren't matched yet). If the emulator can't start (no Java, or no network for its first download), stop and ask: that's a side effect outside the repo.
- [ ] **Step 3: Implement the rules** above in `firestore.rules`.
- [ ] **Step 4: Run** `npm run test:rules`. Expected: all PASS. Also run `npm test` to confirm nothing else broke.
- [ ] **Step 5: Ledger.** Don't deploy rules. Add `investors, capital, payouts, assets, loans, taxes, settings/goals, reportFlags` and the widened `reports` rule to the hand-off list.

---

### Task 3: Investor math (shared)

**Files:**
- Create: `packages/shared/src/investor.ts`, `packages/shared/src/investor.test.ts`; export from `index.ts`

**Interfaces:**
- Produces:
  ```ts
  export const ASSET_CATS = ["Courts","Building","Lights","Equipment","Furniture","Tech","Other"] as const;
  export const TAX_KINDS = ["Percentage tax","VAT","Income tax","Local"] as const;
  export interface Investor { id: string; name: string; share: number; isOwner?: boolean; note?: string | null; active?: boolean }
  export interface Asset { id: string; name: string; category: string; cost: number; boughtOn: string; lifeMonths: number; disposedOn?: string | null; accountId?: string | null }
  export interface Loan { id: string; lender: string; principal: number; ratePct: number; startOn: string; termMonths: number; note?: string | null; prepay?: { date: string; amount: number }[] }
  export interface LoanMonth { ym: string; payment: number; interest: number; principal: number; balance: number }
  export const ymOf = (d: string) => string;                 // "2026-11-26" → "2026-11"
  export const ymAdd = (ym: string, n: number) => string;    // ("2026-11", 2) → "2027-01"
  export function sharesTotal(L: Investor[]): number;        // active only, rounded to 2 decimals
  export function splitByShare(total: number, L: Investor[]): { investorId: string; amount: number }[];
  export function depreciationFor(a: Asset, ym: string): number;
  export function depreciationIn(L: Asset[], ym: string): number;
  export function startupCost(L: Asset[], openedOn: string | null): number;
  export function amortize(l: Loan): LoanMonth[];
  export function loanMonth(l: Loan, ym: string): LoanMonth | null;
  export function capitalTotal(L: { amount: number; status?: string }[]): number;
  ```
- Rules the tests pin:
  - `splitByShare` uses active investors, weighted by `share ÷ sharesTotal`. Each line is the floor, and leftover centavos go one at a time to the largest shares (ties: list order).
  - Depreciation runs straight-line, starting the month after `ymOf(boughtOn)`, for `lifeMonths` months. Each month is `floor(cost/life)`, and the last month adds the remainder. A month after `ymOf(disposedOn)` gives 0.
  - `amortize`: `r = ratePct/1200`. Payment is `round(P·r/(1−(1+r)^−n))`, or `round(P/n)` when r = 0. Month 1 is the month after `startOn`. Interest is `round(balance·r)`. The last month pays off the balance exactly. A prepayment dated in a month reduces the balance after that month's payment, and the payment stays the same (shorter term).

- [ ] **Step 1: Write failing tests** (exact values):
  - `splitByShare 60/40`: `splitByShare(100000,[a60,b40])` → `[{a,60000},{b,40000}]`
  - `splitByShare odd centavo`: `splitByShare(100001,[a50,b50])` → amounts `[50001,50000]`, and the sum is `100001`
  - `splitByShare skips inactive and normalizes`: `[a30,b30,c40 inactive]` with total `60000` → `[30000,30000]`
  - `sharesTotal warns off 100`: `[a60,b30]` → `90`
  - `depreciation starts the month after purchase`: asset `{cost:120000, boughtOn:"2026-01-15", lifeMonths:12}`; `"2026-01"` → 0, `"2026-02"` → 10000
  - `depreciation ends exactly at cost`: `{cost:100000, lifeMonths:3}`, months 1–3 → `33333, 33333, 33334`, month 4 → 0
  - `stops after disposal`: disposedOn `"2026-04-10"`, then `"2026-04"` → 10000 and `"2026-05"` → 0
  - `startupCost counts assets bought on or before openedOn`: 2 of 3 assets, and `null` openedOn → 0
  - `amortize matches a known schedule`: `{principal:100000000, ratePct:12, startOn:"2026-01-05", termMonths:12}` gives month 1 `ym "2026-02"`, payment `8884879`, interest `1000000`, principal `7884879`; the last balance is `0`, and the sum of principal is `100000000`
  - `zero-rate loan`: `{principal:120000, ratePct:0, termMonths:12}` → payment `10000`, interest `0`
  - `prepayment shortens the term`: a prepayment of `50000000` in month 3 gives fewer than 12 months and ends with balance 0
  - `capitalTotal skips void`: `[{amount:5000},{amount:3000,status:"void"}]` → `5000`
- [ ] **Step 2: Run** `npm run test -w packages/shared -- investor`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `investor.ts`.
- [ ] **Step 4: Run** the shared suite. Expected: PASS.
- [ ] **Step 5: Ledger.**

---

### Task 4: Investor module writes

**Files:**
- Create: `app/src/data/investorWrites.ts`, `app/src/data/investorData.ts`
- Modify: `app/src/data/ledger.ts` (extract `entryInBatch`); `packages/shared/src/investor.ts` + test (`voidPatch`)

**Interfaces:**
- Consumes: `splitByShare`, `capitalTotal`, `ymOf` (Task 3).
- Produces (shared): `export function voidPatch(x: { status?: string }, reason: string): { status: "void"; voidReason: string }`. It throws `Error("Already voided.")` when `x.status === "void"`, and `Error("Enter a reason.")` when the trimmed reason is empty.
- Produces (app, `ledger.ts`): `export function entryInBatch(b: WriteBatch, e: NewEntry): string`. It sets a `ledgerEntries` doc in `b` and returns its id. `addEntry` now uses it.
- Produces (app, `investorWrites.ts`). Each function audits in the same batch, and money args are centavos:
  - `saveInvestor(x: Investor | null, v: Omit<Investor,"id">)`
  - `addCapital(v: { investorId; amount; date; note })`: sets `capital` with `status:"active"`, plus `settings/goals` merge `{ capitalTotal: increment(amount), capitalChangedOn: date }`
  - `voidCapital(x, reason)`: `voidPatch`, plus `capitalTotal: increment(-x.amount)`
  - `recordPayout(v: { date; total; accountId: string | null; accountName: string | null; lines: {investorId; amount}[]; note })`: refuses unless the lines sum to the total. Writes `payouts`; if `accountId`, also `entryInBatch` with `{ kind:"other", label:"Investor payout", from: accountId, to: null, amount: total, fee:0, date }`; saves the entry id on the payout as `ledgerEntryId`; and merges `settings/goals` with `{ payoutsByMonth: { [YYYYMM]: increment(total) } }`
  - `voidPayout(x, reason)`: `voidPatch`; voids the Ledger entry (`status:"void"` plus the void fields `ledgerEntries` allows) when `x.ledgerEntryId`; and applies `payoutsByMonth.{YYYYMM}: increment(-total)`
  - `saveAsset(x, v)`: on a new asset with `accountId`, also writes an `entryInBatch` `{ kind:"other", label:"Asset bought, <name>", from: accountId, to:null, amount: cost, date: boughtOn }`
  - `saveLoan(x, v)`, `addPrepay(l, { date, amount })` (`arrayUnion`), `saveTax(x, v)`, `deleteTax(x)`
  - `saveGoals(v: { monthlyIncome; utilizationPct; marginPct })`
  - `saveVenueFacts(v: { openedOn; investorAdmins })`, via the existing `saveSettings` patch
- Produces (`investorData.ts`): `useInvestorData(): { investors; capital; payouts; assets; loans; taxes; goals; seesOwners: boolean; loading; error }`. It runs live queries; ownership queries run only when `role` is owner or superadmin, or `settings.investorAdmins`.

- [ ] **Step 1: Write failing tests** for `voidPatch` in `investor.test.ts`:
  - `voidPatch refuses an already void record`: throws "Already voided."
  - `voidPatch needs a reason`: `"  "` throws "Enter a reason."
  - `voidPatch` returns `{status:"void", voidReason:"Typo"}` for `"Typo "`
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** `voidPatch`, `entryInBatch`, `investorWrites.ts` and `investorData.ts`. **Step 4: Run** the shared and app tests, plus typecheck → PASS.
- [ ] **Step 5: Ledger.** The write paths are proven in the preview in Tasks 5 and 6.

---

### Task 5: Investors and payouts section

**Files:**
- Create: `app/src/features/investors/OwnersSection.tsx`; modify `InvestorsPage.tsx`

**Interfaces:**
- Consumes: Task 4 writes and `useInvestorData`; Task 3 `sharesTotal`, `splitByShare`; `useLedgerAccounts()` and `useModuleActive("ledger")`.

- [ ] **Step 1: Build the section** (UI; no DOM test harness exists, so it's proven in the preview):
  - **Investors list:** name, share %, an "Owner" tag, capital to date (sum of active capital rows) and payouts to date. When `sharesTotal` ≠ 100, show a warning Banner: "Shares add up to {n}%. They should add up to 100%." It warns only; it doesn't block.
  - **Add or edit investor sheet:** name, share (0–100, 2 decimals), "This is the owner", note, active.
  - **Add capital sheet:** investor, amount, date (default today), note. The capital list shows a Void action (reason required).
  - **Record payout sheet:**
    - Fields: total, date, "Paid from" (Ledger accounts, hidden without the Ledger), note.
    - The lines are pre-filled by `splitByShare` and recomputed when the total changes, until a line is edited by hand.
    - The button stays off while the lines don't add up, with the message "Lines add up to ₱X. The total is ₱Y."
    - Copy: "You decide the amount. The split follows each investor's share, and you can change it."
  - **Payout history:** date, total, account, lines, plus a Void action (reason required).
  - **Admin view:** this section is hidden for an admin without `investorAdmins`. Admins never see edit buttons (tab level `view`).
- [ ] **Step 2: Verify in the demo preview** (owner) at 375px and 1280px:
  - Add two investors at 60/40, add capital, and record a ₱1,000.01 payout from GCash. Check the lines are 600.01/400.00 and a Ledger row "Investor payout" appears.
  - Void it. Check the Ledger row shows void and `settings/goals.payoutsByMonth` returns to its earlier value, by reading the doc in the console.
- [ ] **Step 3: Run** typecheck and the tests, then **Ledger**.

---

### Task 6: Assets, loans, taxes, goals and venue facts

**Files:**
- Create: `app/src/features/investors/CostsSections.tsx`; modify `InvestorsPage.tsx`, and `app/src/features/expenses/ExpensesPage.tsx` (hint)

**Interfaces:**
- Consumes: Task 3 `depreciationFor`, `amortize`, `loanMonth`, `startupCost`, `ASSET_CATS`, `TAX_KINDS`; Task 4 writes.

- [ ] **Step 1: Build:**
  - **Assets:**
    - The list shows name, category, cost, bought on, life, "Wear this month" (`depreciationFor`, `est.`) and value left.
    - The sheet has name, category chips, cost, bought on, life in months (default 60), disposed on (edit only), and "Paid from account" (Ledger only; new assets only; blank by default, with the hint "Leave blank for things bought before you opened").
    - A "How it's counted" disclosure: "Cost spread evenly over its life, starting the month after you bought it. No resale value."
  - **Loans:**
    - The list shows lender, principal, rate, term, and "This month: payment ₱X, interest ₱Y (est.)" from `loanMonth`, plus the balance left.
    - The sheet has lender, principal, yearly rate %, start date, term in months and note. "Paid early" adds a prepayment.
    - A schedule disclosure shows the `amortize` table.
  - **Taxes:** month, amount, kind chips (`TAX_KINDS`), note. The list is grouped by month, and each tax can be deleted.
  - **Goals:** "Monthly income goal" (₱), "Court use goal" (%), "Profit margin goal" (%). These are used later as target lines.
  - **Venue facts:**
    - Opened on (date), with "Start-up cost: ₱X" shown below it from `startupCost`.
    - "Let admins see who owns what" switch (`investorAdmins`), hint: "Admins can always see costs. This also shows them investors, capital and payouts."
  - **Hint card at the top of Assets, Loans and Taxes:** "Record loan payments, taxes and investor payouts here, not in Expenses, so profit isn't counted twice."
  - **Expenses page:** add the same hint as a single muted line under its category picker. `EXP_CATS` already has no loan, tax or payout categories.
- [ ] **Step 2: Verify in the demo preview** at 375px and 1280px:
  - Add a ₱120,000 asset bought last month with a 12-month life. Check "Wear this month" shows ₱10,000.
  - Add the 12%/12-month loan from Task 3. Check this month's payment is ₱88,848.79.
  - Save goals and venue facts, then reload and check they're kept.
  - As admin (`?admin` demo switch from Task 1), check there are no edit buttons.
- [ ] **Step 3: Run** typecheck and the tests, then **Ledger**.

---

### Task 7: Monthly summaries

**Files:**
- Create: `packages/shared/src/month.ts`, `packages/shared/src/month.test.ts`; export from `index.ts`
- Create: `app/src/data/reports.ts`
- Modify (stale flags): `app/src/data/writes.ts` (`voidOrder`), `app/src/features/expenses/data.ts` (`saveExpense`), `app/src/features/expenses/ExpensesPage.tsx` (expense void), `app/src/data/invWrites.ts` (restock void), `app/src/data/bookings.ts` (`drop`, `logTurnedAway`, `setNoShow`)

**Ruling (spec deviation, for the ledger):** spec §4 says to set `stale: true` on the summary in the same batch. A cashier can't write `reports`, and a batch that updates a missing doc fails. So stale state goes to `reportFlags/m_YYYYMM` as `{ staleAt: serverTimestamp() }`, which any staff member may write (Task 2). A summary is current when `v === MONTH_V` and there's no flag with `staleAt > builtAt`.

**Interfaces:**
- Produces (shared):
  ```ts
  export const MONTH_V = 1;
  export interface DayBucket {
    inc: Record<Stream, number>; incHour: number[];          // 24 entries
    orders: number; collected: Record<"cash"|"gcash"|"card"|"credit"|"other", number>;
    cogs: number; exp: Record<string, number>; restock: number;
    booked: number[]; open: number[];                         // court-hours by hour, 24 entries
    lost: Partial<Record<LostKind, { hours: number; value: number }>>; noShow: number;
    closed: Partial<Record<BlockReason, number>>;             // court-hours closed, by reason
    op: { sessions: number; players: number };
  }
  export interface MonthSummary {
    v: number; builtAt: number; month: string;                // "YYYY-MM"
    days: Record<string, DayBucket>;                          // key "01".."31"
    customers: Record<string, { visits: { d: string; spend: number }[]; firstSeen: string; streams: Stream[] }>;
    items: { productId: string; name: string; qty: number; sales: number }[];   // top 50 by sales
    pairs: { a: string; b: string; n: number }[];             // top 50 product pairs in one order
    promos: { name: string; kind: "voucher" | "discount"; uses: number; value: number }[];
    byCashier: Record<string, { voids: number; voidValue: number; discounts: number; discountValue: number }>;
  }
  export interface MonthRaw { month: string; orders: any[]; restocks: any[]; restocksAll: any[]; expenses: any[]; bookings: any[]; lost: any[]; opPaid: any[]; voucherUses: any[]; schedule: Schedule; courts: number; evCats?: EvCats }
  export function buildMonth(raw: MonthRaw, now: number): MonthSummary;
  export const monthsIn = (from: string, to: string) => string[];         // "YYYY-MM" list, inclusive
  export const monthId = (ym: string) => `m_${ym.replace("-", "")}`;
  export function isCurrent(s: { v?: number; builtAt?: number } | null, flag: { staleAt?: number } | null): boolean;
  export function staleMonth(dateKey: string, today: string): string | null; // "YYYY-MM" when the month is closed, else null
  ```
  `buildMonth` reuses `streamOf`/`lineShare`/`storeProfit`/`salesSplit`/`blockAt`/`closureAt`. Customer visits come from orders with `customerId` and `openPlayPaid` with `cid`. Open hours = courts × hours in the schedule, minus blocked court-hours. Closed hours count only blocks whose `closureAt` is rain or repair. Event and private blocks are excluded from both open and closed.
- Produces (app, `reports.ts`):
  - `loadMonths(tenant: string, from: string, to: string, onProgress?: (left: number) => void): Promise<Record<string, MonthSummary>>`. Closed months come from `reports` if current; otherwise it fetches raw data, builds, and `setDoc`s. The current month is always built live and not saved. Any failure rejects; nothing is set to zero.
  - `flagStale(b: WriteBatch, dateKey: string): void`. When `staleMonth` returns a month, it sets `reportFlags/<monthId>` with `{ staleAt: serverTimestamp() }`.
  - `rebuildMonths(tenant, from, to)` ignores freshness.

- [ ] **Step 1: Write failing tests** in `month.test.ts`:
  - `monthsIn spans a year end`: `("2026-11-20","2027-01-03")` → `["2026-11","2026-12","2027-01"]`
  - `isCurrent`: version mismatch → false; a flag newer than `builtAt` → false; an older flag → true; null → false
  - `staleMonth`: `("20261015","2026-11-26")` → `"2026-10"`; `("20261103","2026-11-26")` → `null`
  - `buildMonth income matches incomeBy` for the same orders, on day "05", including a voided order that's excluded
  - `buildMonth collected by method`: one cash, one card, one credit+GCash order
  - `buildMonth court hours`: 2 courts, schedule 7–9, one booking at 7 on court 1, and a rain block 8–9 on all courts → `open[7]=2`, `booked[7]=1`, `closed.rain=2`, `open[8]=0`
  - `buildMonth event block is neither open nor closed`
  - `buildMonth lost and no-show`: one late cancellation of 2 hours worth 100000, and one booking with `noShow` → `lost.cancelled={hours:2,value:100000}`, `noShow=1`
  - `buildMonth customers`: two orders by `c1` on different days → 2 visits, `firstSeen` is the earlier day
  - `buildMonth pairs`: an order with items A, B and C → pairs AB, AC, BC each with n 1, sorted, max 50
  - `buildMonth byCashier voids`
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** `month.ts`. **Step 4: Run** → PASS.
- [ ] **Step 5: Write a failing test** for the loader's pure part. Extract `pickMonths(ids: string[], docs: Record<string, MonthSummary | null>, flags: Record<string, {staleAt?: number} | null>, current: string): { use: string[]; rebuild: string[]; live: string | null }` into `month.ts`, with tests:
  - `current month is always live`
  - `stale or missing closed months are rebuilt`
  - `loadMonths rejects when a month fails`: a wrapper test in `month.test.ts` for `collectMonths(build: (ym)=>Promise<MonthSummary>)`, where one rejection rejects the whole call
- [ ] **Step 6: Implement** `reports.ts` on top of `pickMonths`/`collectMonths`, and add `flagStale(b, dateKey)` to each write site listed under Files, in the same batch as the write.
- [ ] **Step 7: Verify in the demo preview:**
  - Open the console and call `loadMonths` for the last 3 months. Check two `reports/m_…` docs are written to the offline cache and the current month isn't saved.
  - Void a seeded order from last month, then check `reportFlags` gets `staleAt` and the next `loadMonths` rebuilds that month.
- [ ] **Step 8: Run** the full tests and typecheck, then **Ledger**.

---

### Task 8: Demo data and final check

**Files:**
- Modify: `app/src/demo.ts`

- [ ] **Step 1: Seed the offline cache** with the same pattern as `seedMonth`, behind `disableNetwork`:
  - 3 investors: owner 60%, two partners at 25% and 15%
  - 4 capital rows totaling ₱3,000,000, with `settings/goals.capitalTotal` set to match
  - 2 payouts in the last 2 months, with `payoutsByMonth` set to match
  - 5 assets: courts, lights, a building fit-out bought before `openedOn`, a ball machine, and a POS tablet
  - 1 loan of ₱1,000,000 at 9% over 36 months
  - 3 tax rows
  - goals
  - `settings.openedOn` = 14 months ago
  - In-memory demo settings get `openedOn`.
- [ ] **Step 2: Run** `npm test`, `npm run typecheck -w app` and `npm run test:rules`. Expected: all PASS.
- [ ] **Step 3: Check in the preview** at 375px and 1280px:
  - Owner: every Investors section.
  - `?admin`: costs are visible, and "Investors and payouts" is hidden.
  - No console errors.
- [ ] **Step 4:** Don't deploy rules. List the new matches in the hand-off.
- [ ] **Step 5: Ledger**, then the final whole-change review as in phase 1.

---

## Not in this plan
- The `a_an` "any analytics module" check, and every Analytics tab: phases 3–5.
- Payback, ROI, EBITDA, break-even and forecast math in `investor.ts`: phases 3–4 add them next to this file.
- PDF export: phase 3.
