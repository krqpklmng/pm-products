# Analytics phase 3: Business Owner tab and PDF export — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the Business Owner tab to Analytics, unlocked by the `ownerAnalytics` module. Add Export PDF (browser print) to every Analytics view.

**Architecture:**
- The tab reads monthly summaries (`loadMonths`, phase 2) for the range, the comparison ranges and a 12-month look-back. Summaries go to schema v2, which adds the per-day detail this tab needs.
- All math is pure, with tests beside it, in `packages/shared`: `owner.ts` holds range cutting, profit and the card rows, and `findings.ts` holds the "What stands out" rules.
- The app gets `data/ownerData.ts`, which loads everything for one range, and `features/analytics/owner/`, which holds the cards.
- Print is a stylesheet plus a print-only header. No PDF library.

**Tech Stack:** React 19 + TypeScript, Zustand, Firebase Firestore web SDK, Vitest, Tailwind v4, `@pm/ui`.

**Spec:** `docs/superpowers/specs/2026-11-26-analytics-tabs-design.md`. This plan covers §1 (the `a_an` any-module rule, tab order), §5 (shared rules), §6 (Business Owner tab), §9 (PDF export), §10 (code layout) and §11 (proof). The mockup is `docs/superpowers/specs/2026-11-26-analytics-tabs-mockup.html`, lines 75–158. Card titles, subtitles and "How it's counted" text are copied from it.

## Global Constraints
- **Units:** money is integer centavos. Dates are `YYYY-MM-DD` and `dateKey` is `YYYYMMDD`, all Asia/Manila (`todayISO`, `isoPlus`). Weekday index is 0 = Sunday, as `Date.getDay()` gives.
- **Profit (§5):**
  - Income = non-void sales by the order's `dateKey`, the same as Overview.
  - Operating costs = store COGS + all non-void expenses.
  - EBITDA = income − operating costs.
  - Net profit ("Profit after all costs") = EBITDA − depreciation − loan interest − taxes.
  - Margin = net ÷ income, or `null` when income is 0.
- **Module gating:** the tab shows only when `ownerAnalytics` is present. Expired means read-only: view and export still work.
- **Expensive reads:** no card reads raw orders for the whole range. Raw reads are allowed only for the Store card (last 30 days of `orders`) and the Open Play queue card (the range, through the existing `loadReports`, only when `useOpReportOn()`).
- **Copy:**
  - English, sentence case.
  - Estimates carry `est.`.
  - Every card has a `<details>` "How it's counted" disclosure. It opens on click, not as a tooltip.
  - Compared periods are said in words, e.g. "compared with Oct 1 – 26 and Nov 2025".
- **Layout:** works from 375px to 1280px. Touch targets are 44px. Skeletons while loading, and "Try again" on errors. Follow `.ux-profile.md` and the existing Overview styling (`rounded-[var(--radius-card)] border border-border p-4`).
- **Failures:** a month that fails to load shows an error and is never counted as ₱0. `loadMonths` already rejects, and the view must not swallow that.
- **No git:** this folder has no git. A "Commit" step means: run the task's tests and typecheck, then append a line to `.superpowers/sdd/2026-11-26-analytics-phase3-business-owner-and-pdf/progress.md`.

## Review Focus
1. **A range that starts or ends mid-month:** income, costs, court use and lost hours must count only the days in range. Depreciation, interest and taxes are monthly, so they're prorated by days in range ÷ days in that month. (Task 3 tests `sumRange cuts a month at the range edges` and `profitOf prorates monthly costs`.)
2. **A comparison period with no data (venue opened less than a year ago):** "vs Nov 2025" must show "—", never "▲ ∞%" or "▲ 100%". (Task 3 test `pctChange is null against zero`.)
3. **Findings on a short range:** under 14 days, "What stands out" shows "Pick a range of 14 days or more to see findings." and no rule fires. (Task 4 test `no findings under 14 days`.)
4. **Old v1 summaries saved in phase 2:** they lack the new fields. They must be rebuilt, never read as zeros. (Task 2 test `isCurrent rebuilds a v1 summary`.)
5. **The schedule hasn't loaded when months build** (phase 2 deferred minor): a closed month built from the default schedule saves the wrong open hours forever. `loadMonths` must wait for `settings/public`. (Task 2 Step 6, verified in the preview.)

---

### Task 1: Analytics access by any analytics module, and the view switcher

**Files:**
- Modify: `packages/shared/src/permissions.ts`; Test: `packages/shared/src/permissions.test.ts`
- Modify: `app/src/features/analytics/AnalyticsPage.tsx` (view switcher only)
- Create: `app/src/features/analytics/owner/OwnerView.tsx`. For now this is a placeholder `export default function OwnerView()` that renders "Business Owner" in a card. Task 5 replaces it.

**Interfaces:**
- Produces (shared):
  - `export const TAB_ANY: Partial<Record<TabKey, readonly string[]>> = { a_an: AN_MODULES };`
  - `access()`: when `TAB_ANY[tab]` exists, it uses the best state among those modules (`active` > `readonly` > `absent`) instead of `moduleState(license, TAB_MODULE[tab])`.
- Produces (shared): `export type AnView = "overview" | "openplay" | "owner";` and `export function anViews(state: (mod: string) => "active" | "readonly" | "absent"): AnView[]`.
  - The order is Overview (`analytics`), Open Play (`openPlay` and `queuing` both not absent), then Business Owner (`ownerAnalytics`).
  - A view whose module is absent is left out.
  - Phases 4 and 5 add `"investors"` and `"growth"` to this list.
- `AnalyticsPage`:
  - The URL is `?view=overview|openplay|owner`.
  - An unknown view, or one that isn't licensed, falls back to the first entry of `anViews`.
  - The `Segmented` shows only when there are 2 or more views.
  - The Business Owner view is lazy-loaded from `./owner/OwnerView`.

- [ ] **Step 1: Write failing tests** in `permissions.test.ts`:
  - `a_an shows with only ownerAnalytics`: `access("a_an","owner",undefined,lic({core:f, ownerAnalytics:f}),now)` → `"edit"`
  - `a_an is view when every analytics module expired`: `lic({analytics:past, ownerAnalytics:past})` → `"view"`
  - `a_an hides with none of the four`: `lic({core:f})` → `"hide"`
  - `anViews order`: all present → `["overview","openplay","owner"]`; only `ownerAnalytics` → `["owner"]`; `openPlay` without `queuing` → no `"openplay"`
- [ ] **Step 2: Run** `npm run test -w packages/shared -- permissions`. Expected: FAIL (`anViews` isn't defined, and `a_an` hides).
- [ ] **Step 3: Implement** the Interfaces. In `AnalyticsPage`, build `anViews` from `useSession` `license` and `now` with `moduleState`.
- [ ] **Step 4: Run** the shared tests and `npm run typecheck -w app`. Expected: PASS. In the demo preview, `/admin/a_an?view=owner` shows the placeholder, and `?view=bogus` shows Overview.
- [ ] **Step 5: Commit** (ledger line).

---

### Task 2: Monthly summary v2

**Files:**
- Modify: `packages/shared/src/month.ts`; Test: `packages/shared/src/month.test.ts`
- Modify: `app/src/data/reports.ts` (`fetchRaw` reads `shifts`, passes `groups` and `rate`, waits for the schedule)
- Modify: `app/src/data/bookings.ts` (a `pubReady: boolean` flag in `useBK`, set on the first `settings/public` snapshot or error)

**Interfaces:**
- Produces (shared). `MONTH_V = 2`. `DayBucket` gains these fields (older fields unchanged):
  ```ts
  visits: number;                      // non-void orders with customerId or openPlay
  closedHour: number[];                // 24 entries: court-hours closed for rain or repair, by hour
  late: { n: number; hours: number; value: number };   // cancelled with leadHours < 24 (isLate)
  full: { n: number; value: number };  // turned_away, plus declined whose reason matches /full/i
  noShowValue: number;                 // noShow count × raw.rate
  staff: Record<string, { sales: number; orders: number; voids: number; voidValue: number; discounts: number; discountValue: number; refunds: number; refundValue: number }>;
  coach: Record<string, { sessions: number; income: number }>;
  ```
  - `lost` values gain `n` (one per doc).
  - `MonthRaw` gains `shifts: { id: string; closedAt?: unknown }[]`, `groups: { id: string; name: string }[]` and `rate: number`.
  - `MonthSummary.byCashier` stays for old readers but isn't used by this phase.
- Rules the tests pin:
  - Staff key: `cashierName || cashierId || "Unknown"`. A void counts on the order's day.
  - Refund: a void whose `voidedAt` is later than the `closedAt` of its `shiftId` shift. This is the Ledger's definition (`ledger.ts:97-102`). `refundValue` is the order `total`.
  - Coach: for each line where `coachOf(l.modifiers, raw.groups)` is set, the key is the coach option's `name`, `sessions += l.qty ?? 1` and `income += lineShare(o,l)`, rounded per day.

- [ ] **Step 1: Write failing tests** in `month.test.ts`:
  - `isCurrent rebuilds a v1 summary`: `isCurrent({v:1,builtAt:1}, null)` → `false`
  - `buildMonth visits counts customer and Open Play orders`: one order with `customerId`, one with `openPlay`, one walk-in, one void with `customerId` → `visits = 2`
  - `buildMonth closedHour`: 2 courts with a rain block 8–9 → `closedHour[8] = 2`, `open[8] = 0`
  - `buildMonth late and full`:
    - A `cancelled` doc with `leadHours: 5`, `hours: 2`, `value: 100000` → `late = {n:1,hours:2,value:100000}`.
    - One with `leadHours: 30` → not late.
    - A `turned_away` doc with `courts: 2`, `value: 80000`, plus a `declined` doc with reason "Courts full" → `full = {n:2, value: 80000 + its value}`.
  - `buildMonth noShowValue`: 3 booked slots with `noShow` and `rate: 50000` → `noShowValue = 150000`
  - `buildMonth staff sales, voids, refunds`:
    - Ana has 2 paid orders (100000 + 50000) and 1 void inside her shift.
    - Jun has 1 void with `voidedAt` after his shift's `closedAt`.
    - Expected: Ana `{sales:150000, orders:2, voids:1, refunds:0}`, Jun `{voids:1, refunds:1, refundValue: total}`.
  - `buildMonth coach income`: a line with a modifier `{groupId:"g1", name:"Coach Ben"}`, where group g1 is named "Coach", `qty 2`, `lineTotal 200000`, and an order discount that halves the total → `coach["Coach Ben"] = {sessions:2, income:100000}`
- [ ] **Step 2: Run** `npm run test -w packages/shared -- month`. Expected: FAIL.
- [ ] **Step 3: Implement** in `buildMonth`.
- [ ] **Step 4: Run** the shared suite. Expected: PASS. Fix any older `month.test.ts` fixtures that now need `shifts: [], groups: [], rate: 0`.
- [ ] **Step 5: Update `fetchRaw`:**
  - Read `shifts` where `dateKey` is between the month's first and last day. Map each to `{ id, closedAt: ms(closedAt) }`. Any staff may read shifts with `core`, so this is always read.
  - Pass `groups: useLive.getState().groups` and `rate: courtRate()` (from `./bookings`).
- [ ] **Step 6: Wait for the schedule** in `loadMonths`, before building:
  - If `!useBK.getState().pubReady`, await a `useBK.subscribe` promise that resolves when it turns true, or after 5 s.
  - On timeout, reject with "Court hours haven't loaded yet. Try again."
  - Set `pubReady: true` in both the snapshot and the error callback of the `settings/public` listener, and in demo start.
- [ ] **Step 7: Verify in the demo preview:**
  - In the console, run `loadMonths` for the last 3 months.
  - Check the saved `reports/m_…` docs have `v: 2` and the new fields.
  - Reload: closed months aren't rebuilt.
- [ ] **Step 8: Commit.**

---

### Task 3: Business Owner math

**Files:**
- Create: `packages/shared/src/owner.ts`, `packages/shared/src/owner.test.ts`; export from `index.ts`

**Interfaces:**
- Consumes: `MonthSummary`, `DayBucket` (Task 2); `depreciationIn`, `loanMonth`, `Asset`, `Loan` (`investor.ts`); `isoPlus`, `mondayOf`, `STREAMS`, `Stream`, `OpReport`.
- Produces:
  ```ts
  export type OwnerPreset = "today" | "week" | "month" | "last" | "90" | "custom";
  export interface Range { from: string; to: string }
  export function ownerRange(p: OwnerPreset, today: string, custom?: Range): Range;
  export function compareRanges(r: Range): { before: Range; lastYear: Range };
  export function loadSpan(r: Range): Range;                  // { from: isoPlus(r.from, -365), to: r.to }
  export const rangeDays = (r: Range) => number;              // inclusive
  export const MAX_CUSTOM_DAYS = 366;
  export interface RangeTotals {
    days: number; inc: Record<Stream, number>; income: number; orders: number; visits: number;
    collected: Record<"cash" | "gcash" | "card" | "credit" | "other", number>;
    cogs: number; exp: Record<string, number>; expTotal: number;
    booked: number[][]; open: number[][]; closed: number[][];   // [weekday 0-6][hour 0-23]
    bookedAll: number; openAll: number;
    lost: { noShow: { n: number; value: number }; late: { n: number; hours: number; value: number }; rain: number; repair: number; full: { n: number; value: number } };
    op: { sessions: number; players: number };
    staff: DayBucket["staff"]; coach: DayBucket["coach"];
  }
  export function sumRange(months: Record<string, MonthSummary>, r: Range, today: string): RangeTotals;
  export interface VenueCosts { assets: Asset[]; loans: Loan[]; taxes: { month: string; amount: number }[] }
  export function profitOf(t: RangeTotals, c: VenueCosts, r: Range): { opCosts: number; ebitda: number; depreciation: number; interest: number; taxes: number; net: number; margin: number | null };
  export const usePct = (t: RangeTotals) => number | null;    // bookedAll ÷ openAll, 0–1
  export const spendPerVisit = (t: RangeTotals) => number | null;   // income ÷ visits
  export const pctChange = (a: number, b: number) => number | null; // null when b is 0
  export function lastSeenOf(months: Record<string, MonthSummary>): Record<string, string>;   // customer id → latest visit date
  export function playersIn(months: Record<string, MonthSummary>, r: Range, span: Range): { first: number; back: number; top: { id: string; visits: number; spend: number }[] };
  export function cashierRows(t: RangeTotals): { name: string; sales: number; voids: number; discountValue: number; refundValue: number; high: { voids: boolean; discounts: boolean; refunds: boolean } }[];
  export const TRACKING_FROM = "2026-11-26";
  export function storeRows(products: { id: string; name: string; price: number; stockQty?: number | null; lastCost?: number | null }[], orders30: { status: string; items: { productId?: string; name?: string; qty?: number; pkg?: { productId: string; qty?: number }[] }[] }[]): { best: { productId: string; name: string; qty: number }[]; low: { productId: string; name: string; left: number; days: number }[]; idle: { productId: string; name: string; stockValue: number }[] };
  export function winBack(customers: { id: string; name: string; memberId?: string | null; expiresOn?: string | null; planName?: string | null }[], lastSeen: Record<string, string>, today: string): { id: string; name: string; plan: string | null; why: "expires" | "away"; date: string }[];
  export const coachRows = (t: RangeTotals) => { name: string; sessions: number; income: number }[];  // by income, descending
  export function queueStats(reports: OpReport[], days: number): { avgWaitMs: number | null; gamesPerPlayerWeek: number | null; playersPerSession: number | null };
  ```
- Rules the tests pin:
  - **`ownerRange`:**
    - `week` runs from `mondayOf(today)` to today.
    - `month` runs from the 1st to today. `last` is the whole previous month.
    - `90` runs from `isoPlus(today,-89)` to today.
    - `custom` is clamped so `to >= from`, `to <= today`, and the span is at most `MAX_CUSTOM_DAYS`.
  - **`compareRanges`:**
    - `before` has the same length and ends the day before `from`.
    - `lastYear` is the same dates minus one year. Feb 29 maps to Feb 28.
  - **`sumRange`:**
    - Uses only days `from..min(to,today)`.
    - Throws `Error("Missing month YYYY-MM")` when a month in range isn't in `months`.
    - Weekday comes from the day's date.
    - `rain` and `repair` come from `closed.rain` and `closed.repair` summed. `closed[w][h]` comes from `closedHour`.
  - **`profitOf`:** for each month overlapping the range, `f = overlapDays ÷ daysInMonth`.
    - `depreciation += depreciationIn(assets, ym) × f`
    - `interest += (loanMonth(l, ym)?.interest ?? 0) × f` over all loans
    - `taxes += Σ taxes[month === ym].amount × f`
    - Each is rounded once at the end.
  - **`playersIn`:**
    - A customer with a visit in range counts once.
    - `first`: their earliest visit in `span` is on or after `r.from`. Otherwise they count in `back`.
    - `top` is the 5 highest by spend in range, ties broken by visits.
  - **`cashierRows`:** `high.x` is true when the value is more than 2× the average across cashiers in the rows. With only one cashier it's never high.
  - **`storeRows`:**
    - Only products with a numeric `stockQty` (stock tracked, as `stockStatus` assumes) count for `low` and `idle`.
    - Pace = qty sold in `orders30` ÷ 30. Package components count too, as `soldBy` (`inventory.ts`) does.
    - `low` means `days = floor(stockQty ÷ pace) <= 7`, sorted by days.
    - `idle` means 0 sold and `stockQty > 0`. `stockValue = stockQty × (lastCost ?? 0)`.
    - `best` is the top 5 by qty.
  - **`winBack`:**
    - Only members (`memberId` set).
    - `expires`: `today <= expiresOn <= today+30`, with date `expiresOn`.
    - Otherwise `away`: `lastSeen` is more than 21 days before today, with date `lastSeen`. A member never seen counts as away with date `""`.
    - Sorted by date.
  - **`queueStats`:**
    - `avgWaitMs`: the average of each report's `avgWaitMs`, weighted by that report's player count.
    - `gamesPerPlayerWeek` = Σ games played ÷ distinct `person` ÷ (days ÷ 7).
    - `playersPerSession` = mean `checkedIn`.
    - Each is `null` with no reports.

- [ ] **Step 1: Write failing tests** in `owner.test.ts` (name and assertions):
  - `ownerRange presets`: today `"2026-11-26"` (a Thursday):
    - week → `{2026-11-23, 2026-11-26}`
    - month → `{2026-11-01, …26}`
    - last → `{2026-10-01, 2026-10-31}`
    - 90 → from `"2026-08-29"`
    - custom `{2026-12-01, 2025-01-01}` → `to` clamps to the 26th, and the length is ≤ 366
  - `compareRanges`: `{2026-11-01,2026-11-26}` → before `{2026-10-06,2026-10-31}`, lastYear `{2025-11-01,2025-11-26}`. `{2028-02-29,2028-02-29}` → lastYear `{2027-02-28,2027-02-28}`.
  - `sumRange cuts a month at the range edges`:
    - A summary for 2026-10 with court income 1000 on days 01, 15 and 31.
    - Range `{2026-10-15, 2026-11-02}`, with Nov days 01–02 at 500 each → `income = 2000 + 1000 = 3000`.
  - `sumRange throws on a missing month`
  - `sumRange heat by weekday`: 2026-11-02 is a Monday, with open[9] 4 and booked[9] 1 → `open[1][9] = 4`, `booked[1][9] = 1`
  - `profitOf prorates monthly costs`:
    - Range is Nov 1–15 (15 of 30 days).
    - Costs: an asset with 30000/month depreciation, a loan with interest 10000 that month, and a tax of 6000 for 2026-11.
    - Expected: depreciation 15000, interest 5000, taxes 3000.
    - With income 100000, cogs 20000 and expenses 30000: ebitda 50000, net 27000, margin 0.27.
  - `profitOf margin null with no income`
  - `pctChange is null against zero`: `pctChange(500, 0)` → `null`; `pctChange(110,100)` → `0.1`
  - `playersIn first and back`: c1 visited 2026-06-01 and 2026-11-05, c2 only 2026-11-10, with range Nov → `first 1, back 1`
  - `cashierRows flags over 2x the average`:
    - Three cashiers with voids 1, 1 and 7: the average is 3, so 7 > 6 is high.
    - Voids 2, 2 and 5: 5 isn't over 6, so it's not high.
    - A single cashier is never high.
  - `storeRows low, idle, best`:
    - Product A has stock 6 and 45 sold in 30 days: pace 1.5, so `days 4` and it's low.
    - Product B has stock 4 and 0 sold, with lastCost 600 → idle with stockValue 2400.
    - Product C has `stockQty: null` and isn't listed in low or idle.
  - `winBack`:
    - A member expiring in 7 days → `expires`.
    - A member last seen 26 days ago → `away`.
    - A member seen 3 days ago → none.
    - A non-member → none.
  - `queueStats weighted wait`: reports with (players 10, avgWait 10 min) and (players 30, avgWait 20 min) → 17.5 min
- [ ] **Step 2: Run** `npm run test -w packages/shared -- owner`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `owner.ts`.
- [ ] **Step 4: Run** the shared suite. Expected: PASS.
- [ ] **Step 5: Commit.**

---

### Task 4: "What stands out" findings

**Files:**
- Create: `packages/shared/src/findings.ts`, `packages/shared/src/findings.test.ts`; export from `index.ts`

**Interfaces:**
- Consumes: `RangeTotals`, `cashierRows`, `usePct` (Task 3).
- Produces:
  ```ts
  export type FindingId = "goal" | "noshow" | "full" | "voids" | "slow" | "dead";
  export interface Finding { id: FindingId; icon: string; text: string; action: string }
  export interface FindingsInput {
    t: RangeTotals; days: number; today: string; range: { from: string; to: string };
    idle: { name: string; stockValue: number }[];
    goals: { monthlyIncome?: number; utilizationPct?: number };
  }
  export function ownerFindings(i: FindingsInput): Finding[];   // at most 5, in FindingId order
  ```
- Rules: there are no findings when `days < 14`. "Worst first" is the fixed order of `FindingId` (ruling: impact in pesos isn't comparable across rules). Copy, with `{}` filled in:
  - **`slow`** (`trending_down`):
    - Trigger: a single weekday with a run of 3 or more consecutive hours that each have `open > 0` and `booked/open < 0.25`. Pick the run with the lowest combined share; ties go to the longer run.
    - Text: "{Tuesday}s, {1}–{4 PM} courts are only {18}% booked, the slowest block of the week."
    - Action: "Try an off-peak rate or a daytime Open Play."
  - **`noshow`** (`event_busy`):
    - Trigger: `lost.noShow.n >= 5`.
    - Text: "{14} no-shows cost about {₱9,800} in court time."
    - Action: "Ask for a deposit on prime-time bookings."
  - **`full`** (`block`):
    - Trigger: `lost.full.n >= 5`.
    - Text: "{22} booking requests were turned away because courts were full."
    - Action: "Demand is there. Consider a higher peak rate."
  - **`dead`** (`inventory_2`):
    - Trigger: `idle.length >= 3`.
    - Text: "{6} store items haven't sold in 30 days, {₱7,400} tied up in stock."
    - Action: "Bundle or discount them."
  - **`goal`** (`flag`):
    - Income pace = `income ÷ days × 30` compared with `monthlyIncome`. Court use is `usePct × 100` compared with `utilizationPct`. Either one under 90% of its goal fires.
    - Income text: "At this pace income reaches {₱405,000} a month, {10}% under the {₱450,000} goal."
    - Court-use text: "Courts are {52}% used, under the {60}% goal."
    - Show the income one if both fire.
    - Action: "Check the slow blocks below and this month's promos."
  - **`voids`** (`report`):
    - Trigger: a cashier with `high.voids && voids >= 5`, or `high.discounts` with 5 or more discounts.
    - Text: "{Jun} has {11} voids, over twice the team average."
    - Action: "Review them with {Jun}."
- Hours are written like "1 PM" and the run end is exclusive ("1–4 PM" means 13:00–16:00). Money uses `peso()`.

- [ ] **Step 1: Write failing tests**, one pair per rule just under and just over its threshold:
  - `no findings under 14 days`: a 13-day input that would fire every rule → `[]`
  - `slow fires at 3 hours under 25%` and `slow ignores 2 hours`, `slow ignores 25% exactly`
  - `noshow 4 vs 5`, `full 4 vs 5`, `dead 2 vs 3`
  - `goal income at 89% fires, 90% doesn't`; `goal utilization at 53% of a 60% goal fires`
  - `voids needs both 2x and 5+`: a cashier with 4 voids at 2.5× the average → none
  - `at most 5, in order`: everything fires → ids `["goal","noshow","full","voids","slow"]`
  - `slow text`: Tuesday 13–16 at 18% → text exactly "Tuesdays, 1–4 PM courts are only 18% booked, the slowest block of the week."
- [ ] **Step 2: Run** `npm run test -w packages/shared -- findings`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the shared suite. Expected: PASS.
- [ ] **Step 5: Commit.**

---

### Task 5: Owner data loader, shared parts and the first cards

**Files:**
- Create: `app/src/data/ownerData.ts`
- Create: `app/src/features/analytics/parts.tsx`
- Replace: `app/src/features/analytics/owner/OwnerView.tsx`
- Create: `app/src/features/analytics/owner/MoneyCards.tsx` (top numbers, What stands out, Where the money comes from, How people pay)
- Create: `app/src/features/analytics/owner/CourtCards.tsx` (Busiest times, Court time lost)

**Interfaces:**
- Consumes: `loadMonths` and `rebuildMonths` (`reports.ts`); Tasks 3 and 4; `useInvestorData` (assets, loans, taxes, goals); `useLive` (products, customers, settings).
- Produces (`ownerData.ts`):
  ```ts
  export interface OwnerData { r: Range; cmp: { before: Range; lastYear: Range }; months: Record<string, MonthSummary>;
    t: RangeTotals; before: RangeTotals; lastYear: RangeTotals | null;   // null when no month of lastYear has any day built
    orders30: any[]; }
  export function useOwnerData(r: Range, tick: number): { data: OwnerData | null; left: number | null; error: string | null };
  ```
  - It loads `loadMonths(tenant, loadSpan(r).from, r.to, setLeft)` and the last 30 days of `orders`.
  - `tick` changes on "Try again" and after Rebuild.
  - `lastYear` is null when `sumRange` throws or when it has 0 orders.
- Produces (`parts.tsx`):
  - `Card({ title, sub, how, children, className })` renders `<section>` with `h2`, the muted `sub` line, children, and the `How` disclosure when `how` is given.
  - `How({ children })` is a `<details class="how">` with summary "How it's counted".
  - `Est()` renders the `est.` tag.
  - `Kpi({ label, value, notes })`.
  - `HBar({ label, share, value, color })`.
  - `Stack({ parts: { key, share, color }[] })`.
  - `Delta({ v, unit: "pct" | "pts" })` renders ▲ / ▼ with up/down colors, and "—" for null.
  - `Skeleton` is re-exported from `./openplay/parts`.
- `OwnerView` layout:
  - **Range bar:** chips Today, This week, This month (default), Last month, Last 90 days, Custom (two date fields). State lives in the URL as `?view=owner&r=month` (`&from=&to=` for custom).
  - **Compared-with line:** for example "Nov 1 – 26, 2026 · compared with Oct 6 – 31 and Nov 2025".
  - **⋯ menu:** "Rebuild" (`rebuildMonths` for the span, then `tick++`).
  - **Export PDF** button (wired in Task 7).
  - **Loading:** "Updating {n} months…" while `left > 0`, then skeleton cards.
  - **Error:** an error Banner with "Try again".
- The cards follow the mockup copy:
  - **Top numbers:**
    - Income, with a delta vs before ("vs last period") and vs last year.
    - "Profit after all costs" (`profitOf(...).net`), with "{margin}% of income kept · goal {marginPct}%".
    - "Courts used" (`usePct`), with the delta in pts and "goal {utilizationPct}%".
    - "Average spend per visit", with a delta vs before.
    - The profit card's How text: "Income minus store cost of goods, expenses, wear on courts and equipment (depreciation), loan interest and taxes. Monthly costs are split by days when the range is part of a month."
  - **What stands out:**
    - `ownerFindings` items with their icon and action. `idle` comes from `storeRows(...).idle`.
    - With no findings: "Nothing stands out in this range." Under 14 days: "Pick a range of 14 days or more to see findings."
  - **Where the money comes from:** `Stack` plus a row per stream (`STREAMS` order by ₱ descending) with ₱ and share. Streams at ₱0 are hidden.
  - **How people pay:**
    - Rows: GCash / Maya, Cash, Card, On account, Other, each as a share of `Σ collected`.
    - Sub: "Share of money collected at the till".
    - How: "Payments taken with each sale. Account payments made later are in Overview."
  - **Busiest times:**
    - A 7×24 grid limited to hours where any day has `open > 0`, with rows Mon–Sun.
    - Cell color comes from the booked share (`booked ÷ open`), shaded from `#e8f3ec` to `#15803d`. Cells with `open = 0` and `closed > 0` get the hatched pattern from the mockup, line 110.
    - Every cell has an `aria-label`, e.g. "Tuesday 1 PM, 18% booked".
    - At 375px the grid scrolls sideways inside the card, not the page.
  - **Court time lost:**
    - HBars: No-shows (`n` h · ₱), Late cancellations (h · ₱), Closed: rain (h), Closed: repairs (h).
    - Turned away: "{n} requests turned away because courts were full: {₱} left on the table."
    - How text is from mockup line 118.
    - When `r.from < TRACKING_FROM`, add "Tracking started Nov 26, 2026." `TRACKING_FROM = "2026-11-26"` is the phase 1 release date, exported from `owner.ts`.

- [ ] **Step 1: Build** the loader, parts, view and cards. There's no DOM test harness; the pure parts are covered by Tasks 3 and 4.
- [ ] **Step 2: Run** `npm run typecheck -w app` and `npm test`. Expected: PASS.
- [ ] **Step 3: Verify in the demo preview** at 1280px and 375px, on `/admin/a_an?view=owner`:
  - Each range chip changes the numbers and the compared-with line.
  - Income for "This month" equals Overview's sales for the same range.
  - The heat grid scrolls inside its card at 375px.
  - No console errors.
  - Rebuild shows the progress text.
- [ ] **Step 4: Commit.**

---

### Task 6: Remaining cards and drill-down to Orders

**Files:**
- Create: `app/src/features/analytics/owner/PeopleCards.tsx` (Players, Open Play queue, Staff and shifts, Store, Members to win back, Coaches)
- Modify: `app/src/features/analytics/owner/OwnerView.tsx`
- Modify: `app/src/features/orders/OrdersPage.tsx` (initial state from the URL)

**Interfaces:**
- Consumes: Task 3 `playersIn`, `cashierRows`, `storeRows`, `winBack`, `lastSeenOf`, `coachRows`, `queueStats`; `loadReports` (`data/opReport.ts`); `useOpReportOn`, `useMembershipOn`, `useModuleActive`.
- Produces (Orders): `OrdersPage` reads these on first render, and only when `admin`:
  - `from`, `to` (`YYYY-MM-DD`)
  - `cashier` (exact `cashierName` match, shown as a removable chip "Cashier: Jun")
  - `status` (`void` shows only voided orders, with the chip "Voided only")
- Cards (copy from the mockup, lines 127–156):
  - **Players:**
    - "first-timers" and "came back" from `playersIn`, plus "Top players" (name from `useLive.customers`, "{visits} visits · {₱}").
    - Sub: "With a customer record".
    - How: "Counts sales and Open Play slots that have a customer attached. A first-timer had no visit in the 12 months before this range."
    - When `visits ÷ orders < 0.4`, add the muted line "Most sales have no customer attached, so these numbers are partial."
  - **Open Play queue:**
    - Shown only when `useOpReportOn()`. It calls `loadReports(tenant, fromKey, toKey)` once per range.
    - Rows: "Average wait for a game", "Games per player per week", "Players per session".
    - Footer link "Full detail per session is in the Open Play tab." goes to `?view=openplay`.
  - **Staff and shifts:**
    - Table columns: Cashier, Sales, Voids, Discounts, Refunds. A value with `high` gets amber text (`#9A3412`, AA on white) and an `aria-label` that ends "over twice the team average".
    - Voids and Discounts numbers link to `/admin/a_ord?from&to&cashier=<name>&status=void`, or without `status` for discounts.
    - Footer: "Tap a number to see each order and the reason given."
    - How: "Refunds are orders voided after their shift closed."
  - **Store** (always the last 30 days, sub "Last 30 days"):
    - Best sellers: "{qty} sold".
    - Running low: "{left} left · ~{days} days", in amber.
    - Not moving: "0 sold in 30 days · {₱} in stock".
    - Shown only when `inventory` is present; otherwise only Best sellers.
  - **Members to win back:**
    - Shown only when `useMembershipOn()`. Rows read "{name} · {plan}" plus "expires {Mon D}" or "last visit {n} days ago" ("not seen yet" when the date is empty).
    - At most 10 rows, each linking to the account at `/admin/a_acct`.
  - **Coaches:** shown only when `coaches` is present. Rows read "{sessions} sessions · {₱}".
  - An empty card says what's missing in one line, for example "No coaching sessions in this range."

- [ ] **Step 1: Build** the cards and the Orders URL params.
- [ ] **Step 2: Run** typecheck and `npm test`. Expected: PASS.
- [ ] **Step 3: Verify in the demo preview** at 1280px and 375px:
  - Tap a cashier's Voids number: Orders opens on the same range with "Cashier: …" and "Voided only", and lists only those orders.
  - The Open Play card shows numbers on a range with demo sessions.
  - Members to win back lists seeded members.
  - No console errors.
- [ ] **Step 4: Commit.**

---

### Task 7: Export PDF (print)

**Files:**
- Create: `app/src/features/analytics/print.css` (imported once by `AnalyticsPage.tsx`)
- Create: `app/src/features/analytics/ExportPdf.tsx`
- Modify: `AnalyticsPage.tsx`, Overview (inside `AnalyticsPage.tsx`), `openplay/OpenPlayView.tsx`, `owner/OwnerView.tsx`
- Modify: `app/src/styles/index.css`. The receipt print rule is scoped to `body.print-receipt`, so it no longer hides the report (see Step 1).

**Interfaces:**
- Produces:
  - `ExportPdf({ tab, range, compared }: { tab: string; range: string; compared: string | null })`.
  - It renders the "Export PDF" button (icon `picture_as_pdf`) and a print-only header: venue name (`useSession` `branding.name`, else the tenant), tab name, range, "Compared with …", and "Prepared on {Nov 26, 2026}".
  - On click: add `body.print-report`, open every `details.how`, call `window.print()`, then on `afterprint` restore each `details` to its earlier state and remove the class.
- `print.css` rules apply under `@media print` with `body.print-report`, and also on screen under `body.print-preview`. In demo mode, `?printpreview` in the URL sets `print-preview` and opens every `details.how`, so the print layout can be checked in the preview pane. The pane can't show a print dialog.
- What the print layout does:
  - Hide `nav`, the app header, chips, `button`, `[role=tablist]` and `.no-print`.
  - Show `.print-only`.
  - Cards get `break-inside: avoid`. `@page { margin: 12mm }`.
  - Colors print exactly (`print-color-adjust: exact`).
  - The heat grid stays in one piece (`overflow: visible`) and shrinks to fit the width.

- [ ] **Step 1: Check the receipt still prints.** Today, `index.css` hides `body *` except `#receipt` for every print. Scope that rule under `body:not(.print-report)`. That keeps the receipt behavior unchanged, because receipts never set `print-report`.
- [ ] **Step 2: Build** `ExportPdf` and add it to the Overview, Open Play and Business Owner views.
- [ ] **Step 3: Verify in the preview:**
  - Open `/admin/a_an?view=owner&printpreview` and confirm the header shows, buttons, chips and nav are hidden, and every "How it's counted" is open.
  - Do the same for Overview and Open Play.
  - Read `index.css` and confirm the receipt rule is still the only one that applies to a print without `print-report`.
  - Check at 375px and 1280px.
- [ ] **Step 4: Run** typecheck and `npm test`. Expected: PASS. **Commit.**

---

### Task 8: Demo data and final check

**Files:**
- Modify: `app/src/demo.ts`

- [ ] **Step 1: Seed the offline cache.** Extend `seedMonth` to 400 days, behind `disableNetwork`:
  - `cashierName` on orders (Ana, Jun, Bea), and Jun gets 11 voids in the current month.
  - Shifts with `closedAt`, and 1 late void (a refund) for Jun.
  - `customerId` on about 60% of orders, using demo customers `c1`–`c40`.
  - A coach modifier on coaching lines (Coach Ben and Coach Ria, group "Coach").
  - 14 no-shows, 6 late cancellations and 22 `turned_away` docs this month.
  - A rain block and a repair block.
  - Members expiring in 7 days and members last seen 26 days ago.
  - 6 tracked products with stock: one running low, three not moving.
  - Demo license includes `ownerAnalytics` (it already does).
  - Keep `seedMonth`'s current shape. Only add fields and docs.
- [ ] **Step 2: Run** `npm test`, `npm run typecheck` and `npm run test:rules`. Expected: all PASS.
- [ ] **Step 3: Check in the preview** at 375px and 1280px:
  - Every Business Owner card shows data.
  - "What stands out" shows the no-show, turned-away, voids and dead-stock findings.
  - Last month, Last 90 days and Custom work.
  - Print preview looks right.
  - With `ownerAnalytics` removed from the demo license, the tab disappears and Overview stays.
  - No console errors.
- [ ] **Step 4:** Don't deploy. Hand-off: no rules changes in this phase. Saved v1 summaries rebuild once on first open (expect "Updating N months…").
- [ ] **Step 5: Commit**, then do the final whole-change review as in phase 2.

---

## Not in this plan
- The Investors and Growth tabs (phases 4 and 5), and `"investors"` and `"growth"` in `anViews`.
- Drill-down from heat cells and lost hours to Bookings. The Bookings page has no range filter yet, so for now those cards only show the numbers.
- Merging adjacent weekdays into one slow-block finding ("Tue–Thu") as the mockup shows. This phase names one weekday.
