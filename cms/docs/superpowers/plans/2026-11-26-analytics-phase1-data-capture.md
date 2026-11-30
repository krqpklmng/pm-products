# Analytics Phase 1: Data Capture Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Start recording the data the new Analytics tabs need: lost bookings, no-shows, closure reasons, card payments, customers at checkout with their source, price changes, and Membership and Events as separate income streams.

**Architecture:** Pure rules go in `packages/shared` with Vitest tests beside them. Firestore writes go in `app/src/data`, in the same batch as the action they record. UI changes go in the existing sheets. Phase 1 adds no analytics screens. Overview picks up the two new streams automatically.

**Tech Stack:** React 19 + TypeScript, Zustand, Firebase Firestore (web SDK), Vitest, Tailwind tokens from `@pm/ui`.

**Spec:** `docs/superpowers/specs/2026-11-26-analytics-tabs-design.md` (§2, plus the rules in §1 for the new collections).

**Repo note:** `V2/` is untracked in the parent git repo (`git status` shows `?? ./`). The commit steps below assume the owner has set up git for V2. Until then, treat each "Commit" step as a checkpoint: tests and the type check must pass. Git lives at `%LOCALAPPDATA%\GitHubDesktop\app-3.6.11\resources\app\git\cmd\git.exe` (not on PATH).

## Global Constraints

- Money is integer centavos everywhere (`peso()` formats it).
- Dates: `date` is `YYYY-MM-DD`, `dateKey` is `YYYYMMDD`, Asia/Manila.
- UI copy is English, sentence case, no jargon. Follow `.ux-profile.md`: Material Symbols via `<Icon>`, 44px targets (`min-h-11`), AA contrast, usable from 375px.
- Every write that changes money or bookings adds an `audit(b, ...)` line in the same batch, as the existing writes do.
- Old documents stay valid: every new field is optional, and readers treat it as absent.
- Demo mode (`useBK.getState().demo` / `useLive` demo) must not call Firestore; mirror state changes locally the way `demoVerify` does.
- Commands: shared tests `npm run test -w packages/shared`; app tests `npm run test -w app`; types `npm run typecheck`.

## Review Focus

1. **A booking cancelled in demo mode, or while offline:** `bookingLost` must be written in the same batch as the delete, so a booking is never deleted without its log, and never logged without being deleted. → Task 5 tests `drop` builds both writes from one `lostDocs()` call.
2. **Card selected with account credit covering part of the order:** `buildOrder` must accept card as the "rest" method, the same way it accepts GCash. → Task 3 test `credit + card`.
3. **A walk-in customer whose phone matches an existing full account:** checkout must link the existing account, not create a duplicate light one. → Task 8 test `matchCustomer` matches by phone ignoring spaces, dashes and `+63`/`0` prefixes.
4. **A no-show on a booking spanning several hours:** every hour of it must be marked, and undo must clear every hour. → Task 6 test `noShowPatch(L)` returns one patch per slot.
5. **A price edited from ₱60 to ₱60.00 (same centavos), or a brand-new item:** no `priceLog` entry. → Task 9 test `priceChanged`.

---

### Task 1: Membership and Events income streams

**Files:**
- Modify: `packages/shared/src/analytics.ts:4-20`
- Test: `packages/shared/src/analytics.test.ts`

**Interfaces:**
- Produces: `STREAMS` gains `["mem", "Membership", "#8b5cf6"]` and `["ev", "Events and tournaments", "#db2777"]`, appended after `store`. `type Stream = "court" | "coach" | "op" | "store" | "mem" | "ev"`.
- Produces: `streamOf(o, l, evCats?: ReadonlySet<string>): Stream`. Line type `L` gains `categoryId?: string; plan?: unknown`.
- Produces: `incomeBy(orders, evCats?)` returns all 6 keys. `storeProfit(orders, restocks, evCats?)` passes it through.

- [ ] **Step 1: Write failing tests**

```ts
describe("streamOf, new streams", () => {
  it("membership plan lines are mem", () => expect(streamOf({}, { name: "Gold 1 month", plan: { id: "p" } })).toBe("mem"));
  it("membership category is mem", () => expect(streamOf({}, { name: "Renewal", categoryId: "membership" })).toBe("mem"));
  it("event category is ev", () => expect(streamOf({}, { name: "Tournament fee", categoryId: "c9" }, new Set(["c9"]))).toBe("ev"));
  it("without evCats, the same line is store", () => expect(streamOf({}, { name: "Tournament fee", categoryId: "c9" })).toBe("store"));
  it("open play still wins over an event category", () => expect(streamOf({ openPlay: {} }, { name: "x", categoryId: "c9" }, new Set(["c9"]))).toBe("op"));
  it("incomeBy has all six keys", () => expect(Object.keys(incomeBy([]))).toEqual(["court", "coach", "op", "store", "mem", "ev"]));
});
```

- [ ] **Step 2: Run** `npm run test -w packages/shared -- analytics` and expect the new tests to FAIL.
- [ ] **Step 3: Implement.** Order of checks in `streamOf`: op → mem (`l.plan` or `categoryId === MEM_CAT`, imported from `./pos/membership`) → ev (`evCats?.has(categoryId)`) → coach → court → store. Build the `incomeBy` zero record from `STREAMS` so the keys follow its order.
- [ ] **Step 4: Run** the shared tests (all PASS) and `npm run typecheck`. Fix every `Record<Stream, …>` the type check flags (`AnalyticsPage.tsx`, `TodayView.tsx`) by building them from `STREAMS`.
- [ ] **Step 5: Commit** `feat(analytics): membership and events income streams`

### Task 2: "Count as events income" on categories

**Files:**
- Modify: the category editor in `app/src/features/admin/MenuPage.tsx` (category sheet)
- Modify: `app/src/data/live.ts` (category type + selector)
- Modify: `app/src/features/analytics/AnalyticsPage.tsx`, `TodayView.tsx` (pass `evCats`)

**Interfaces:**
- Consumes: `streamOf(o, l, evCats)` from Task 1.
- Produces: category doc field `stream?: "events" | null`; `useEventCats(): ReadonlySet<string>` exported from `app/src/data/live.ts` (memoized from `s.categories`).

- [ ] **Step 1: Add a switch** "Count as events income" to the category sheet, with help text "Sales in this category show as Events and tournaments in Analytics." It saves `stream: on ? "events" : null`.
- [ ] **Step 2: Add `useEventCats()`** and pass its result into every `streamOf`, `incomeBy` and `storeProfit` call in Analytics.
- [ ] **Step 3: Verify** in the preview (demo): mark a category as events, sell an item from it, and check that Analytics › Overview shows "Events and tournaments" with that amount. No console errors.
- [ ] **Step 4: Commit** `feat(menu): mark a category as events income`

### Task 3: Card payment method (shared rules)

**Files:**
- Modify: `packages/shared/src/pos/order.ts:4,31,36,46`
- Modify: `packages/shared/src/pos/shift.ts`
- Modify: `packages/shared/src/ledger.ts` (`LShift.totals`, `buildLedger` input, `LVoid` refund account)
- Test: `packages/shared/src/pos/order.test.ts`, `pos/credit.test.ts`, `ledger.test.ts`

**Interfaces:**
- Produces: `PayMethod` adds `"card"`. `buildOrder` requires `referenceNo` for card (error: "Enter the card approval code or last 4 digits.") and allows card with `creditUsed`.
- Produces: `ShiftTotals` gains optional `cardSales?: number; cardSettlements?: number; cardReversals?: number`, present only when non-zero (like `creditSales`). Card is not cash: `expected` is unchanged.
- Produces: `cardIn(t: LShift["totals"]): number` in `ledger.ts`. `LedgerInput` gains `cardAccount?: string | null`. At shift close, `buildLedger` adds row id `${s.id}_k`, label `${when}, card`, into `cardAccount` when it is set and known. Voiding a card order after its shift refunds from `cardAccount`.

- [ ] **Step 1: Write failing tests**

```ts
it("card needs a reference", () => expect(() => buildOrder({ ...base, method: "card", received: 50000, referenceNo: null })).toThrow(/approval code/));
it("card order", () => expect(buildOrder({ ...base, method: "card", received: 50000, referenceNo: "1234" }).payment).toMatchObject({ method: "card", referenceNo: "1234", change: 0 }));
it("credit + card", () => expect(buildOrder({ ...base, method: "card", received: 35000, referenceNo: "1234", creditUsed: 15000 }).payment).toMatchObject({ method: "card", creditUsed: 15000 }));
it("shift totals card, not in expected cash", () => {
  const r = shiftTotals(0, [{ status: "paid", total: 50000, payment: { method: "card" } }]);
  expect(r.totals.cardSales).toBe(50000); expect(r.expected).toBe(0);
});
it("no card key when there is none", () => expect("cardSales" in shiftTotals(0, []).totals).toBe(false));
it("ledger: card sales go to the card account", () => { /* buildLedger with cardAccount "bdo" and a closed shift with totals.cardSales 50000 → one row id `${shift}_k`, to "bdo", amount 50000 */ });
```

- [ ] **Step 2: Run** the shared tests and expect FAIL.
- [ ] **Step 3: Implement** the interfaces above. In `order.ts:31`, the credit-combination error becomes "Credit can be combined with cash, GCash / Maya or card only."
- [ ] **Step 4: Run** the shared tests (PASS) and the type check.
- [ ] **Step 5: Commit** `feat(pos): card payment method in order, shift and ledger rules`

### Task 4: Card payment method (screens and settings)

**Files:**
- Modify: `app/src/features/pos/PaymentSheet.tsx` (lines 28, 43, 48, 63, 76, 84, 117-128)
- Modify: `app/src/features/orders/payKind.tsx` (add `card: ["Card", "credit_card", "var(--color-pay-card)"]`), `packages/ui/src/tokens.css` (`--color-pay-card: #0f766e`)
- Modify: `app/src/features/pos/Receipt.tsx`, `app/src/features/orders/OrderPaySheet.tsx`, `app/src/data/accountWrites.ts` (`settleAccount` method type adds `"card"`), `app/src/features/accounts/AccountsPage.tsx` (settle sheet)
- Modify: the Settings payments section (`app/src/features/admin/GeneralPage.tsx`): "Accept card" switch → `settings.cardEnabled`, and "Card payments go to" Ledger account picker → `settings.cardAccountId` (shown only when the Ledger is on)
- Modify: `app/src/data/ledger.ts` `useLedgerData` (pass `cardAccount: settings.cardAccountId ?? null`), and the `writes.ts` shift close (pass card settlements and reversals to `shiftTotals`)
- Modify: `app/src/features/analytics/AnalyticsPage.tsx:60` ("Money collected" includes `card`)

**Interfaces:**
- Consumes: Task 3.
- Produces: `settings.cardEnabled?: boolean`, `settings.cardAccountId?: string | null`.

- [ ] **Step 1: PaymentSheet.** Show the `["card", "Card"]` segment only when `settings.cardEnabled`. It uses the same reference input as GCash, labeled "Approval code or last 4 digits", with the prompt "Run <b>{peso(rest)}</b> on the card terminal, then enter the approval code." The "pay the rest with" choice adds Card. The done screen says "Card".
- [ ] **Step 2: The rest of the screens.** payKind chip, receipt line ("Card, ref 1234"), OrderPaySheet and settle-account method choice (same switch), and the Settings fields.
- [ ] **Step 3: Verify** in the preview (demo) at 375px and 1280px: turn card on, sell with card, check the receipt, Orders chip, shift summary and Analytics "Money collected". Turn card off: the segment disappears and existing card orders still display. No console errors.
- [ ] **Step 4: Run** `npm run test` and `npm run typecheck` (PASS).
- [ ] **Step 5: Commit** `feat(pos): accept card payments`

### Task 5: Lost bookings log (cancel and decline)

**Files:**
- Create: `packages/shared/src/lost.ts`; Test: `packages/shared/src/lost.test.ts`; export from `packages/shared/src/index.ts`
- Modify: `app/src/data/bookings.ts:138-143` (`drop`)
- Modify: `app/src/features/bookings/BookingSheets.tsx:99-100` (reason chips instead of `window.confirm`)
- Modify: `firebase/pos/firestore.rules` (new match)

**Interfaces:**
- Produces (shared):
  ```ts
  export type LostKind = "cancelled" | "declined" | "turned_away";
  export interface LostDoc { kind: LostKind; date: string; dateKey: string; hour: number; hours: number; court: number | null; courts?: number;
    customerId: string | null; customerName: string | null; source: "walk-in" | "online" | "phone"; reason: string | null;
    leadHours: number; value: number; orderId: string | null }
  export function lostDocs(L: SlotLike[], kind: LostKind, reason: string | null, now: Date, rate: number): LostDoc[]
  export const isLate = (d: Pick<LostDoc, "kind" | "leadHours">) => d.kind === "cancelled" && d.leadHours < 24;
  export const CANCEL_REASONS = ["Rain", "Customer cancelled", "Double booking", "Other"] as const;
  ```
  `SlotLike` = `{ date; hour; court; group?; customerId?; customerName?; source?; orderId? }`. Groups slots by `group ?? id` into one doc per run (consecutive hours, same court). `hours` = slots in the run. `leadHours` = (start of the run, Asia/Manila) − `now`, in hours, rounded to 1 decimal. `value` = `rate × hours`. `source` = `"online"` if `source === "online"`, else `"walk-in"`.
- Produces (app): `drop(L: Slot[], kind: "cancelled" | "declined", reason: string | null)` (the `why` text is now derived from `kind`); `courtRate(): number` in `bookings.ts` = lowest price of active court-rental products (the `isCourtRentalName` rule `BookPage.tsx:40` uses), 0 if none.
- Firestore: `bookingLost/{auto}` = `LostDoc` + `at: serverTimestamp(), by, byName`. Rules: `allow read: if R(c,'bookings'); allow create: if W(c,'bookings') && request.resource.data.by == request.auth.uid; allow update: if false; allow delete: if isSuper(c);`

- [ ] **Step 1: Write failing tests** in `lost.test.ts`:

```ts
const s = (hour: number, court = 1, group = "g") => ({ date: "2026-12-01", hour, court, group, customerName: "Ana", source: "online" });
it("one doc per run", () => expect(lostDocs([s(18), s(19)], "cancelled", "Rain", new Date("2026-12-01T10:00:00+08:00"), 50000)).toEqual([
  expect.objectContaining({ kind: "cancelled", date: "2026-12-01", dateKey: "20261201", hour: 18, hours: 2, court: 1, reason: "Rain", leadHours: 8, value: 100000, source: "online" })]));
it("two groups give two docs", () => expect(lostDocs([s(18, 1, "a"), s(18, 2, "b")], "declined", null, new Date(), 0)).toHaveLength(2));
it("late under 24 hours", () => { expect(isLate({ kind: "cancelled", leadHours: 23.9 })).toBe(true); expect(isLate({ kind: "cancelled", leadHours: 24 })).toBe(false); expect(isLate({ kind: "declined", leadHours: 1 })).toBe(false); });
it("negative lead when cancelled after start", () => expect(lostDocs([s(9)], "cancelled", null, new Date("2026-12-01T10:30:00+08:00"), 0)[0]!.leadHours).toBe(-1.5));
```

- [ ] **Step 2: Run** and expect FAIL. **Step 3: Implement** `lost.ts`. **Step 4: Run** and expect PASS.
- [ ] **Step 5: Wire up `drop`.** In the same batch: `lostDocs(...)` → `b.set(doc(col(T(), "bookingLost")), { ...d, at: serverTimestamp(), by: me(), byName: meName() })` for each, then `bkDel` as today, then the audit line (`reservation cancelled` / `online booking declined`, plus `, reason: X` when given). In demo mode, skip the writes and only update local state, as today.
- [ ] **Step 6: Replace the two `window.confirm` calls** with a small confirm sheet: the title "Cancel {name}'s reservation?" (or "Decline {name}'s booking?"), the existing GCash warning text, reason chips from `CANCEL_REASONS` (optional, single choice), and a danger button "Cancel reservation" / "Decline booking".
- [ ] **Step 7: Add the rules match,** then run `npm run test` and the type check. Check in the preview (demo) that cancel and decline still free the slot.
- [ ] **Step 8: Commit** `feat(bookings): keep a log of cancelled and declined bookings`

### Task 6: No-show and turned away

**Files:**
- Modify: `packages/shared/src/lost.ts`, `lost.test.ts`
- Modify: `app/src/data/bookings.ts` (add `markNoShow`, `undoNoShow`, `logTurnedAway`), `Slot` type gains `noShow?: { at: unknown; by: string; byName: string | null } | null`
- Modify: `app/src/features/bookings/BookingSheets.tsx` (No-show action and badge), the Bookings day view toolbar (`BookingsPage.tsx`: "Log turned away" button + sheet)

**Interfaces:**
- Produces (shared): `noShowPatch(L: { id: string }[], on: boolean, by: string, byName: string | null): { id: string; patch: { noShow: object | null } }[]`; `canNoShow(x: { date: string; hour: number; status: string }, now: Date): boolean` = the start has passed, the status isn't `pending`, and it's the same day or later (Asia/Manila); `canUndoNoShow(at: Date, now: Date)` = the same Manila date.
- Produces (app): `markNoShow(L: Slot[])`, `undoNoShow(L: Slot[])`, `logTurnedAway(v: { date: string; hour: number; courts: number; name: string | null; source: "walk-in" | "phone" })` (writes `lostDocs`-shaped `{ kind: "turned_away", court: null, courts, hours: 1, value: rate × courts, leadHours: computed }`).

- [ ] **Step 1: Write failing tests:** `noShowPatch` returns one entry per slot, and `noShow: null` when `on` is false; `canNoShow` is false before the start and for `pending`, and true after the start; `canUndoNoShow` is false the next day.
- [ ] **Step 2: Run** (FAIL) → **implement** → **run** (PASS).
- [ ] **Step 3: Booking sheet.** When `canNoShow`, show a tinted button "Mark as no-show". After it's marked, show a red "No-show" tag in the status line, plus "Undo no-show" while `canUndoNoShow`. Audit: `booking no-show: Court 2 2026-12-01 6 PM (Ana)`.
- [ ] **Step 4: Turned-away sheet** from the day view: date (default: the day shown), start hour (from the schedule hours), courts wanted (1–4 stepper), name (optional), source (Walk-in / Phone). Button: "Log turned away". Toast: "Logged. It shows in Analytics as demand you couldn't serve."
- [ ] **Step 5: Verify** both in the preview (demo) at 375px. Run the tests and type check.
- [ ] **Step 6: Commit** `feat(bookings): no-shows and turned-away requests`

### Task 7: Closure reasons on schedule blocks

**Files:**
- Modify: `packages/shared/src/bookings.ts:2-3` (types), add `closureAt`; Test: `packages/shared/src/bookings.test.ts`
- Modify: `app/src/features/bookings/BookingSheets.tsx:186-255` (schedule sheet: weekly blocks and "event or closure" rows), and `groupOnce`/`expandOnce` to carry `reason`

**Interfaces:**
- Produces: `type BlockReason = "rain" | "repair" | "event" | "private" | "other"`; `Block.reason?: BlockReason`; `OnceBlock.reason?: BlockReason`; `BLOCK_REASONS: [BlockReason, string][] = [["rain","Rain"],["repair","Repairs"],["event","Event"],["private","Private use"],["other","Other"]]`; `guessReason(label: string): BlockReason` (`/rain|bagyo|typhoon|flood/i` → rain, `/repair|maint|fix|resurfac/i` → repair, `/tourn|event|clinic|league/i` → event, `/private|exclusive/i` → private, else other); `closureAt(s: Schedule, d: string, h: number, c?: number): BlockReason | null` = the reason of the block `blockAt` would return (its `reason ?? guessReason(label)`), null when there's none.

- [ ] **Step 1: Write failing tests:** `guessReason("Rain delay")` → rain, `guessReason("Court resurfacing")` → repair, `guessReason("Open Play")` → other; `closureAt` returns an explicit `reason` over the guessed one; a once block wins over a weekly block.
- [ ] **Step 2: Run** (FAIL) → **implement** → **run** (PASS).
- [ ] **Step 3: Editor.** Each weekly block and each event/closure row gets a "Reason" chip row from `BLOCK_REASONS`. New rows start from `guessReason(label)` as the label is typed, until the user picks one. `expandOnce`/`groupOnce` keep `reason` (part of `same()` in `bookings.ts:57`).
- [ ] **Step 4: Verify** in the preview (demo): save a "Rain" closure, reopen it, and the reason is kept. Run the tests and type check.
- [ ] **Step 5: Commit** `feat(bookings): reason on blocks and closures`

### Task 8: Customer at checkout and "where they heard about us"

**Files:**
- Create: `packages/shared/src/customerMatch.ts`; Test: `customerMatch.test.ts`; export from index
- Modify: `packages/shared` `Account` type (add `light?: boolean; source?: CustomerSource | null`)
- Modify: `app/src/data/accountWrites.ts:12-25` (`AccountInput` adds `source`; `createLightAccount`)
- Modify: `app/src/features/accounts/AccountForm.tsx` (source select), `AccountsPage.tsx` (a "Walk-in" tag; light accounts can't charge or take a credit limit until edited), `AccountPicker.tsx` (no change; reused)
- Modify: `app/src/features/pos/PaymentSheet.tsx` (Customer field), `GeneralPage.tsx` ("Ask for a customer at checkout" → `settings.askCustomer`)

**Interfaces:**
- Produces (shared):
  ```ts
  export const CUSTOMER_SOURCES = ["Friend", "Facebook", "Instagram", "TikTok", "Reclub", "Walked by", "Event", "Other"] as const;
  export type CustomerSource = (typeof CUSTOMER_SOURCES)[number];
  export const normPhone = (p: string) => string; // digits only; "+63 917-123 4567", "0917 123 4567" and "9171234567" all → "9171234567"
  export function matchCustomer(q: string, list: { id: string; name: string; phone?: string | null; active?: boolean }[]): { exact: string | null; options: string[] }
  ```
  When `q` normalizes to 10 digits, `exact` is the active account with that `normPhone`. Otherwise `options` = up to 6 ids whose name contains every word of `q` (case-insensitive).
- Produces (app): `createLightAccount(v: { name: string; phone: string | null; source: CustomerSource | null }): string` → customer doc `{ name, phone, light: true, source, balance: 0, creditLimit: 0, active: true, ... }`.

- [ ] **Step 1: Write failing tests:** the three phone formats normalize the same way; `matchCustomer("0917 123 4567")` finds the account saved as `+639171234567`; an inactive account is never `exact`; `matchCustomer("ana cruz")` matches "Cruz, Ana Marie"; at most 6 options.
- [ ] **Step 2: Run** (FAIL) → **implement** → **run** (PASS).
- [ ] **Step 3: PaymentSheet.** When the cart has no customer, show a "Customer (optional)" row above the methods. Collapsed, it reads "Add a name or phone", with one tap to open; it shows open when `settings.askCustomer`. The input calls `matchCustomer`. An exact phone match auto-links (showing "Ana Cruz, linked"); options appear as chips; "Add as new" opens name, phone and "How did they hear about us?" (`CUSTOMER_SOURCES` chips). Saving calls `createLightAccount` and links it. The linked id and name pass to `commitSale` as `account` and `customerName`, so `orders.customerId` is set. Charge and credit stay hidden for light accounts.
- [ ] **Step 4: AccountForm** gets the same source chips (new accounts only; editable later). AccountsPage shows a "Walk-in" tag for `light`. Editing a light account into a full one sets `light: false` and the default credit limit (owner rule unchanged).
- [ ] **Step 5: Verify** in the preview (demo) at 375px and 1280px: a sale with a new walk-in, a sale matching an existing phone, and a sale with no customer (unchanged). Run the tests and type check.
- [ ] **Step 6: Commit** `feat(pos): attach a customer at checkout; customer source`

### Task 9: Price history

**Files:**
- Modify: `app/src/features/admin/MenuPage.tsx:90-108`, `app/src/features/admin/MembershipPage.tsx:~82`
- Create: helper `priceChanged` in `packages/shared/src/pos/cart.ts` (or a new `price.ts`); Test beside it
- Modify: `firebase/pos/firestore.rules`

**Interfaces:**
- Produces: `priceChanged(before: { price: number } | null, after: number): boolean` (false for a new item or equal centavos). Firestore `priceLog/{auto}` = `{ productId, name, categoryId, from, to, at: serverTimestamp(), by, byName }`. Rules: `allow read: if isAdmin(c); allow create: if isAdmin(c) && W(c,'core'); allow update, delete: if false;`

- [ ] **Step 1: Write failing tests:** `priceChanged(null, 6000)` → false; `priceChanged({ price: 6000 }, 6000)` → false; `priceChanged({ price: 6000 }, 7000)` → true.
- [ ] **Step 2: Run** (FAIL) → **implement** → **run** (PASS).
- [ ] **Step 3: Write `priceLog`** after a successful save when `priceChanged(item, price)`, with `addDoc` and an audit line `price changed: Drink ₱60 → ₱70`. My call: a separate write right after `save()`, since `save()` doesn't expose its batch. A failed log only shows a toast and never blocks the item save. The same applies in MembershipPage when a plan's price changes.
- [ ] **Step 4: Add the rules match,** run the tests and type check, and verify in the preview (demo) that editing a price saves.
- [ ] **Step 5: Commit** `feat(menu): log price changes`

### Task 10: Demo data and final check

**Files:**
- Modify: `app/src/demo.ts`, `app/src/demoOpenPlay.ts` if needed

- [ ] **Step 1: Demo data.** Seed: 2 card orders; 1 membership sale; 1 events category with 1 sale; 3 `bookingLost` docs in local demo state (a late cancellation, a declined request, a turned-away request); 1 no-show booking; 1 once-block with `reason: "rain"`; 2 light accounts with sources; 1 `priceLog` entry. These feed phases 3 to 5.
- [ ] **Step 2: Run** `npm run test` and `npm run typecheck`, and expect everything to PASS.
- [ ] **Step 3: Check in the preview** at 375px and 1280px: POS payment (cash, GCash, card, credit + card), the Bookings sheet (cancel with reason, decline, no-show, turned away), the schedule editor, Accounts, and Analytics › Overview (6 streams in the legend). No console errors.
- [ ] **Step 4: Deploy the rules** only when the owner says so (`firebase deploy --only firestore:rules` from `firebase/pos`). List the new matches in the hand-off: `bookingLost`, `priceLog`.
- [ ] **Step 5: Commit** `chore: phase 1 demo data`

---

## Not in this plan (later phases, one plan each)
Phase 2: Investor module + monthly summaries (`reports/m_YYYYMM`, rules for the four analytics modules, `investorAdmins`). Phase 3: Business Owner tab + PDF export. Phase 4: Investors tab. Phase 5: Growth tab.
