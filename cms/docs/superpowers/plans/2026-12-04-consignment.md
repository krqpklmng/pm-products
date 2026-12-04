# Consignment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a licensed `consignment` module. Consigned products sold in Sales Record record what the venue owes each consignor. Staff record deliveries, pull-outs and damage, pay consignors through Expenses, and print a statement per consignor.

**Architecture:** A ledger collection `consignMoves` gets one doc per sale, void, delivery, pull-out or damage, written in the same batch as the order or stock change. Consignor prices live in the staff-only `consignItems/{productId}`, never on the public `products`. Pure math (lines, amounts, totals, statement) goes in `@pm/shared/consignment.ts`. Screens follow Coach payouts and Inventory.

**Tech Stack:** React + Vite (`app/`), Firestore web SDK (batched writes), Zustand live store, Vitest, Firestore rules emulator tests.

**Spec:** `docs/superpowers/specs/2026-12-04-consignment-design.md` · **Mockup:** `docs/superpowers/specs/2026-12-04-consignment-mockup.html` (approved)

## Global Constraints

- Module code `consignment`; tab keys `cons` (POS, label "Consignment", icon `storefront`) and `a_cons` (admin, label "Consignment", icon `storefront`). These never change once shipped.
- Money is integer centavos (`toCentavos`, `peso`). Business dates use `todayISO()` and `dateKey` `YYYYMMDD`.
- Consignor price and consignor name must never be written to `products` (it is world-readable).
- No existing field is renamed or reshaped. The only change to existing docs is a new optional `consign` array on new orders.
- A sale or void and its consignment lines go in the same `writeBatch`.
- UI uses `@pm/ui` components only. Copy is sentence case, short and plain. Targets are 44px. Layouts work from 375 to 1280px. Destructive actions get an explicit confirm. Material Symbols Rounded only. Read `.ux-profile.md` before UI tasks.
- The cashier never sees consignor prices, amounts owed or payouts. There is no "Consigned" tag in Sales Record.
- Batches stay ≤ 500 writes: `PAYOUT_MAX_LINES = 495`.
- Done means `npm test && npm run typecheck && npm run test:rules && npm run build` all pass, run from `cms/`.

## Review Focus

1. **A package containing a consigned component** (a bundle with a consigned paddle): the sale must write a line for the component, with qty = component qty × package qty. The pinned test is in Task 2 (`consignLines` package case).
2. **Voiding an order after its sale line was paid out:** the `void` line is new and unpaid, negative, uses the sale's cost, and the paid sale line is untouched. Pinned in Task 2 (`voidLines`) and Task 3 (rules refuse `payoutId` set on create).
3. **A consignor price edited between sale and void:** the void must use the cost snapshotted on the order, not the current `consignItems.cost`. Pinned in Task 2 (`voidLines` reads only the order snapshot).
4. **An offline sale:** the consignment lines must go in the same batch, with no reads at sale time. `consignItems` come from the live store. Task 5 uses no `await` in `commitSale`. The reviewer checks that.
5. **A cashier forging a debt:** creating a `sale` line with no matching order, or with `amount ≠ qty × cost`, must be refused. Pinned in Task 3.

---

### Task 1: Module, tabs and permissions

**Files:**
- Modify: `packages/shared/src/permissions.ts`
- Modify: `packages/shared/src/permissions.test.ts`
- Modify: `app/src/app/nav.ts` only if needed (`navItems` already iterates both tab lists, so probably nothing)
- Modify: `app/src/demo.ts:170` (add `"consignment"` to demo `mods`)

**Interfaces:**
- Produces: `POS_TABS` entry `["cons","Consignment","storefront"]` after `inv`. `ADMIN_TABS` entry `["a_cons","Consignment","storefront"]` after `a_inv`. `TAB_MODULE.cons = TAB_MODULE.a_cons = "consignment"`. `POS_MODULES` entry `["consignment","Consignment","Consigned items, consignor payouts and statements",false]` after `inventory`.

- [ ] **Step 1: Write failing tests** in `permissions.test.ts`:
```ts
it("consignment tabs", () => {
  const lic = mirror({ core: FAR, consignment: FAR });   // use the file's existing license helper
  expect(access("cons", "cashier", undefined, lic, NOW)).toBe("edit");
  expect(access("a_cons", "cashier", undefined, lic, NOW)).toBe("hide");
  expect(access("a_cons", "cashier", { cashier: { a_cons: "edit" } }, lic, NOW)).toBe("hide"); // capped: managers only
  expect(access("a_cons", "stacker", { stacker: { a_cons: "view" } }, lic, NOW)).toBe("hide");
  expect(access("a_cons", "admin", undefined, lic, NOW)).toBe("edit");
  expect(access("cons", "stacker", undefined, lic, NOW)).toBe("hide");
  expect(access("cons", "admin", undefined, mirror({ core: FAR }), NOW)).toBe("hide");          // absent
  expect(access("cons", "cashier", undefined, mirror({ core: FAR, consignment: PAST }), NOW)).toBe("view"); // expired
});
```
- [ ] **Step 2:** Run `npm test -w packages/shared -- permissions`. Expected: FAIL.
- [ ] **Step 3:** Add the tab, module and `TAB_MODULE` entries. Defaults: cashier `cons: "edit"` (already from `all(P,"edit")`). Admin gets `a_cons: "edit"` (add it to the admin line). Owner and superadmin are covered. In `access()`, before the license check: `if (tab === "a_cons" && !isManager(role)) return "hide";` (move `isManager` above `access` or inline the role list).
- [ ] **Step 4:** Run `npm test -w packages/shared && npm run typecheck`. Expected: PASS. (Typecheck will flag `TAB_MODULE` and the `TabPage` `PAGES` type if anything is missing; `PAGES` is `Partial`, so it's fine.)
- [ ] **Step 5:** Commit: `feat: consignment module and tabs`

### Task 2: Pure consignment logic

**Files:**
- Create: `packages/shared/src/consignment.ts`
- Create: `packages/shared/src/consignment.test.ts`
- Modify: `packages/shared/src/index.ts` (re-export)

**Interfaces:**
- Consumes: `stockUnits` output shape `{ productId: string; qty: number }[]` (`pos/cart.ts:75`).
- Produces:
```ts
export type ConsignMoveType = "sale" | "void" | "delivery" | "pullout" | "damage";
export const OWED_TYPES: ConsignMoveType[] = ["sale", "void", "damage"];
export const PAYOUT_MAX_LINES = 495;
export interface Consignor { id: string; name: string; contact: string | null; note: string | null; active: boolean }
export interface ConsignItem { consignorId: string; consignorName: string; cost: number; active: boolean }
/** Snapshot stored on the order (`order.consign`) and turned into sale/void moves. */
export interface ConsignLine { productId: string; productName: string; consignorId: string; consignorName: string; qty: number; cost: number }
export interface ConsignMove { id: string; type: ConsignMoveType; consignorId: string; consignorName: string; productId: string; productName: string;
  qty: number; cost: number; amount: number; orderId: string | null; orderNo: string | null; date: string; dateKey: string; reason: string | null;
  payoutId: string | null; staffId: string; staffName: string | null }
export interface ConsignPayout { id: string; consignorId: string; consignorName: string; upTo: string; upToKey: string; moveIds: string[];
  adjustments: { label: string; amount: number }[]; linesTotal: number; total: number; status: "draft" | "final" | "void"; expenseId: string | null }
export function moveAmount(type: ConsignMoveType, qty: number, cost: number): number;
export function consignLines(units: { productId: string; qty: number }[], items: Record<string, ConsignItem>, names: Record<string, string>): ConsignLine[];
export function voidLines(orderConsign: ConsignLine[] | undefined): ConsignLine[];
export function unpaidMoves(moves: ConsignMove[], upToKey: string): ConsignMove[];
export function payoutState(p: ConsignPayout, paidExpenseIds: Set<string>): "for_payment" | "paid" | null;
export function consignorTotals(moves: ConsignMove[], payouts: ConsignPayout[], paidExpenseIds: Set<string>): Record<string, { owed: number; forPayment: number; paid: number }>;
export function statement(moves: ConsignMove[], payouts: ConsignPayout[], paidExpenseIds: Set<string>, consignorId: string, fromKey: string, toKey: string): Statement;
export interface Statement { sold: ConsignMove[]; damaged: ConsignMove[]; voids: ConsignMove[]; adjustments: { label: string; amount: number; upTo: string }[];
  total: number; paid: number; forPayment: number; balance: number; delivered: number; soldQty: number; pulled: number; damagedQty: number }
export function unmarkBlock(stockQty: number, unpaidCount: number): string | null;
```

Rules the functions follow:
- `moveAmount`: sale/damage `+qty*cost`; void `-qty*cost`; delivery/pullout `0`.
- `consignLines`: skips units with qty 0 or no active item, and merges the same productId (sums qty).
- `voidLines`: returns the order's snapshot unchanged. It never reads `consignItems`.
- `unpaidMoves`: `OWED_TYPES`, `payoutId == null`, `dateKey <= upToKey`, sorted by dateKey.
- `payoutState`: `final` + (no expenseId or expenseId in the paid set) → `"paid"` (no expense means Expenses was off); `final` + unpaid expense → `"for_payment"`; draft/void → `null`.
- `consignorTotals`: `owed` = unpaid owed-type amounts (payoutId null, or pointing at a draft or void payout). `forPayment` / `paid` = sums of `total` of final payouts by state.
- `statement`: moves of the consignor with `fromKey ≤ dateKey ≤ toKey`. Adjustments come from non-void final payouts with `upToKey` in range. `total` = Σ owed-type amounts + Σ adjustments. `paid` / `forPayment` = the same lines and adjustments split by their payout's state. `balance = total − paid − forPayment`. The counts are qty sums per type.
- `unmarkBlock`: stock > 0 → `"Pull out or sell the remaining stock first."`; unpaid > 0 → `"Pay this consignor's open lines first."`; else `null`.

- [ ] **Step 1: Write failing tests** `consignment.test.ts`, at least:
```ts
const IT = { p1: { consignorId: "c1", consignorName: "Marco", cost: 300000, active: true }, p2: { consignorId: "c2", consignorName: "Dink", cost: 40000, active: false } };
it("moveAmount", () => { expect(moveAmount("sale", 2, 300000)).toBe(600000); expect(moveAmount("void", 1, 300000)).toBe(-300000); expect(moveAmount("delivery", 5, 300000)).toBe(0); expect(moveAmount("damage", 1, 40000)).toBe(40000); });
it("consignLines merges, skips inactive, non-consigned and qty 0 (package header)", () => {
  expect(consignLines([{ productId: "pk", qty: 0 }, { productId: "p1", qty: 1 }, { productId: "p1", qty: 2 }, { productId: "p2", qty: 1 }, { productId: "x", qty: 1 }], IT, { p1: "Perseus" }))
    .toEqual([{ productId: "p1", productName: "Perseus", consignorId: "c1", consignorName: "Marco", qty: 3, cost: 300000 }]);
});
it("consignLines covers a consigned package component", () => { expect(consignLines([{ productId: "pk", qty: 0 }, { productId: "p1", qty: 4 }], IT, { p1: "Perseus" })[0]!.qty).toBe(4); });
it("voidLines uses the order snapshot, not today's price", () => { const snap = [{ productId: "p1", productName: "Perseus", consignorId: "c1", consignorName: "Marco", qty: 1, cost: 250000 }]; expect(voidLines(snap)).toEqual(snap); expect(voidLines(undefined)).toEqual([]); });
it("unpaidMoves", () => { /* sale 20261201 unpaid, sale 20261205 unpaid, damage paid, delivery → only first with upTo 20261204 */ });
it("payoutState", () => { /* final+no expense → paid; final+unpaid expense → for_payment; final+paid expense → paid; draft → null */ });
it("consignorTotals: owed / forPayment / paid; a line on a draft payout counts as owed", () => {});
it("statement: matches the mockup numbers", () => {
  // Marco: sold 2×3000 (Nov12, payout P1 final, expense unpaid), 1×3000 Nov28, 2×4800 Dec1, 1×3000 Dec4; deliveries 10
  // expect total 2160000, paid 0, forPayment 600000, balance 1560000, delivered 10, soldQty 6
});
it("unmarkBlock", () => { expect(unmarkBlock(1, 0)).toMatch(/stock/); expect(unmarkBlock(0, 2)).toMatch(/open lines/); expect(unmarkBlock(0, 0)).toBeNull(); });
```
Fill in the commented cases with concrete fixtures and exact expected numbers.
- [ ] **Step 2:** Run `npm test -w packages/shared -- consignment`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `consignment.ts` per the interfaces and rules above, and re-export it from `index.ts`.
- [ ] **Step 4:** Run `npm test -w packages/shared`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: consignment ledger math`

### Task 3: Firestore rules and indexes

**Files:**
- Modify: `firebase/pos/firestore.rules` (new block after `restocks`)
- Modify: `firebase/pos/firestore.indexes.json`
- Modify: `firebase/pos/tests/rules.test.ts` (new `describe("Consignment rules")`)

**Interfaces:**
- Produces the collections `consignors`, `consignItems`, `consignMoves`, `consignPayouts` with these rules:
```
match /consignors/{id}    { allow read: if R(c,'core'); allow write: if isAdmin(c) && live(c,'consignment'); }
match /consignItems/{id}  { allow read: if R(c,'core'); allow write: if isAdmin(c) && live(c,'consignment'); }
match /consignMoves/{id} {
  allow read: if R(c,'core');
  allow create: if request.resource.data.staffId == request.auth.uid && request.resource.data.payoutId == null
    && request.resource.data.qty is int && request.resource.data.qty > 0 && request.resource.data.cost is int && request.resource.data.cost >= 0
    && ( (request.resource.data.type == 'sale' && W(c,'core') && saleOk(c, 1))
      || (request.resource.data.type == 'void' && W(c,'core') && saleOk(c, -1))
      || (request.resource.data.type == 'delivery' && W(c,'consignment') && request.resource.data.amount == 0)
      || (request.resource.data.type == 'pullout' && isAdmin(c) && live(c,'consignment') && request.resource.data.amount == 0)
      || (request.resource.data.type == 'damage' && isAdmin(c) && live(c,'consignment') && request.resource.data.amount == request.resource.data.qty * request.resource.data.cost) );
  allow update: if isAdmin(c) && live(c,'consignment') && only(['payoutId']);
  allow delete: if isSuper(c);
}
match /consignPayouts/{id} { allow read: if isAdmin(c) && has(c,'consignment'); allow create, update: if isAdmin(c) && live(c,'consignment'); allow delete: if isSuper(c); }
```
`saleOk(c, sign)`: `amount == sign * qty * cost` and `existsAfter(/…/companies/$(c)/orders/$(request.resource.data.orderId))`. Define it next to `only()`.

- [ ] **Step 1: Write failing tests** with `MODS = ["core","consignment","expenses"]`:
  - cashier creates a `sale` move in a batch with its order → succeeds; the same move without the order → fails; with `amount` ≠ qty×cost → fails; with `payoutId: "x"` → fails.
  - cashier creates a `sale` move with `consignment` expired (`m: { core: FAR, consignment: 1 }`) → succeeds; a `delivery` with it expired → fails.
  - cashier creates a `delivery` → succeeds; a `pullout` or `damage` → fails; an admin `damage` with the right amount → succeeds.
  - cashier reads `consignItems` → succeeds; cashier writes `consignItems` → fails; admin writes → succeeds.
  - cashier reads `consignPayouts` → fails; admin reads and creates → succeeds.
  - admin updates a move's `payoutId` → succeeds; admin updates `amount` → fails.
  - another tenant's owner reads `consignMoves` → fails.
- [ ] **Step 2:** Run `npm run test:rules`. Expected: the new tests FAIL.
- [ ] **Step 3:** Add the rules above. Add indexes `consignMoves (consignorId ASC, dateKey ASC)` and `consignMoves (consignorId ASC, payoutId ASC, dateKey ASC)`.
- [ ] **Step 4:** Run `npm run test:rules`. Expected: all PASS.
- [ ] **Step 5:** Commit: `feat: consignment rules`

### Task 4: Live store and consignment writes

**Files:**
- Modify: `app/src/data/live.ts` (add a listener in `startLive`, and state `consign: Record<string, ConsignItem>` and `consignors: Consignor[]`)
- Create: `app/src/data/consignWrites.ts`
- Create: `app/src/data/consignData.ts` (hooks for admin reads)

**Interfaces:**
- Consumes: Task 2 types, `moveAmount`, `PAYOUT_MAX_LINES`, `unmarkBlock`. `audit`, `col`, `ref`, `me`/`staffName` pattern from `invWrites.ts`.
- Produces:
```ts
// consignWrites.ts
export function saveConsignor(ex: Consignor | null, f: { name: string; contact: string; note: string; active: boolean }): Promise<void>;
export function markConsigned(p: MenuItem, consignor: Consignor, cost: number): Promise<void>;   // consignItems doc + products.trackStock=true if needed + opening "delivery" move ("Opening stock") when stockQty>0 + audit
export function setConsignCost(productId: string, productName: string, cost: number): Promise<void>; // audit "consignor price ₱a → ₱b: name"
export function unmarkConsigned(p: MenuItem, unpaidCount: number): Promise<void>;                // throws unmarkBlock() message; sets consignItems.active=false
export function recordStock(type: "delivery" | "pullout" | "damage", consignor: Consignor, lines: { product: MenuItem; qty: number }[], reason: string | null, date: string): Promise<void>; // moves + products.stockQty ± + stockMovements (consign_in | consign_out | consign_damage) + audit for pullout/damage
export function savePayout(ex: ConsignPayout | null, consignor: Consignor, upTo: string, moves: ConsignMove[], adjustments: { label: string; amount: number }[], final: boolean, expensesOn: boolean): Promise<void>;
export function voidPayout(p: ConsignPayout, reason: string): Promise<void>; // reads the expense itself; refuses when any of it is paid
// consignData.ts
export function useConsignMoves(consignorId: string | null, fromKey: string, toKey: string): ConsignMove[];  // all consignors when null
export function useConsignPayouts(consignorId: string | null): ConsignPayout[];
export function usePaidExpenseIds(expenseIds: string[]): Set<string>;  // getDoc per id, status === "paid"
```
- `savePayout(final)` stamps `payoutId` on each move. It creates the expense only when `expensesOn` (category `"Consignment payouts"`, `source: "consign_payout"`, `payoutId`, `payee` = consignor name, `description` = `Consignment up to <date>, <n> lines`, same shape as `PayoutsView.tsx:136`). It throws if `moves.length > PAYOUT_MAX_LINES` ("Too many lines for one payout. Pick an earlier Up to date."). A draft stores `moveIds` only.
- `voidPayout` clears `payoutId` on its moves, sets status `void` and voids the expense (`status: "void"`), with audit.
- `recordStock("pullout"|"damage")` throws if qty > `stockQty`: "Only N in stock."

- [ ] **Step 1:** Add the `consignItems` and `consignors` listeners in `startLive`. Both are small sets, like `coaches`. Errors are ignored (`() => {}`) so a tenant without the module still works.
- [ ] **Step 2:** Implement `consignWrites.ts` and `consignData.ts` per the interfaces. All amounts come from `moveAmount`.
- [ ] **Step 3:** Run `npm run typecheck`. Expected: PASS.
- [ ] **Step 4:** Commit: `feat: consignment data layer`

### Task 5: Sale and void write consignment lines

**Files:**
- Modify: `app/src/data/writes.ts` (`commitSale` ~L79–83, `voidOrder` ~L107–113)

**Interfaces:**
- Consumes: `consignLines`, `voidLines`, `moveAmount` (Task 2) and `useLive.getState().consign` (Task 4).
- Produces: new orders carry optional `consign: ConsignLine[]`, present only when non-empty.

- [ ] **Step 1:** In `commitSale`, compute `const cl = consignLines(stockUnits(sale.items), consign, Object.fromEntries(products.map(p => [p.id, p.name])))`. Spread `...(cl.length ? { consign: cl } : {})` into the order `b.set`. For each line, `b.set(doc(col(t,"consignMoves")), { type:"sale", ...line, amount: moveAmount("sale", line.qty, line.cost), orderId: oref.id, orderNo: no, date: todayISO(), dateKey: dk, reason: null, payoutId: null, staffId: me(), staffName: staffName || null, createdAt: serverTimestamp() })`. Keep it synchronous: no awaits.
- [ ] **Step 2:** In `voidOrder`, for each `voidLines((o as {consign?: ConsignLine[]}).consign)` line, write a `void` move with the same cost, a negative amount, `reason`, and `orderId: o.id`.
- [ ] **Step 3:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 4:** Manual check in demo mode (`npm run dev -w app -- --mode demo`): sell a demo consigned item, and confirm that a `sale` move appears in Admin › Consignment › Stock moves (after Task 7). Void it, and confirm the negative line.
- [ ] **Step 5:** Commit: `feat: record consignment lines on sale and void`

### Task 6: Inventory leaves consigned items alone

**Files:**
- Modify: `app/src/data/invWrites.ts:78` (`adjustStock`)
- Modify: `app/src/features/inventory/RestockSheet.tsx:36`

- [ ] **Step 1:** At the top of `adjustStock`: `if (useLive.getState().consign[p.id]?.active) throw new Error("This item is consigned. Use Consignment for pull-outs and damaged or lost items.");`. The caller already shows thrown errors (check the call site and add a toast if not).
- [ ] **Step 2:** In `RestockSheet`, filter `tracked` with `&& !consign[p.id]?.active`.
- [ ] **Step 3:** Run `npm run typecheck`. Expected: PASS.
- [ ] **Step 4:** Commit: `fix: keep consigned items out of restock and count adjust`

### Task 7: POS Consignment page and delivery sheet

**Files:**
- Create: `app/src/features/consignment/PosConsignPage.tsx`
- Create: `app/src/features/consignment/StockSheet.tsx` (shared by delivery, pull-out and damage; `type` prop)
- Modify: `app/src/app/TabPage.tsx` (`cons: () => <PosConsignPage />`, imported directly like `InventoryPage`)

**Interfaces:**
- Consumes: `useLive` `consign`, `consignors`, `products`. `recordStock` (Task 4). `useTabLevel` for edit vs view.
- Produces: `<StockSheet type="delivery"|"pullout"|"damage" consignor? onClose />`, reused in Task 8.

Matches mockup screens 1, 2 and 5. The list shows active consigned products with consignor name and on-hand count (low stock when ≤ 1, reusing Inventory's status chip if one exists), plus search and "Record delivery" (hidden at view level). The sheet has consignor select, date, item rows (only that consignor's items) with qty, and "Add item". The save button reads "Save delivery, N items" / "Record pull-out, N items" / "Record, owe ₱X". The damage sheet shows the warning banner with the amount. **The POS page never renders `cost` or amounts.** Empty state: "No consigned items yet. A manager adds them in Admin › Consignment."

- [ ] **Step 1:** Build both components with `@pm/ui` `Sheet`, `Field`, `Select`, `Button` and `Banner`.
- [ ] **Step 2:** Run `npm run typecheck`, then check in demo mode at 375px and 1280px.
- [ ] **Step 3:** Commit: `feat: POS consignment page and delivery`

### Task 8: Admin Consignment page

**Files:**
- Create: `app/src/features/consignment/AdminConsignPage.tsx` (Segmented: Consignors, Items, Stock moves, Payouts)
- Create: `app/src/features/consignment/ConsignorSheet.tsx`, `MarkSheet.tsx`, `PayoutSheet.tsx`, `ConsignorView.tsx` (one consignor: items, moves, payouts, "Create payout", "Statement")
- Modify: `app/src/app/TabPage.tsx` (`a_cons: () => <AdminConsignPage />`, lazy)

**Interfaces:**
- Consumes: Task 2 `consignorTotals`, `unpaidMoves`, `payoutState`. Task 4 writes and hooks. `StockSheet` (Task 7). `useModuleActive("expenses")` for `expensesOn`.

Matches mockup screens 3, 4, 5 and 6:
- **Consignors:** the three KPIs (owed, for payment, stock count and value at consignor price), a table, "Add consignor".
- **Items:** consignor price, selling price, on hand, "Mark a product consigned" (`MarkSheet` with the opening-stock banner), tap to edit price or unmark (unmark asks for confirmation and shows the `unmarkBlock` message).
- **Stock moves:** the last 30 days, with "Pull-out" and "Damaged or lost" buttons.
- **Payouts:** a list with a status chip: Draft / For payment / Paid / Void. Voiding needs a reason and Expenses access, and is refused once the expense is paid ("Already paid in Expenses. Reverse the payment there first.").
- **PayoutSheet:** "Up to" date, ticked lines from `unpaidMoves`, an adjustment row (`toSignedCentavos`), "Finalize ₱X payout" (blocked when total ≤ 0), "Save draft". When `!expensesOn`, the toast says "Payout finalized. Pay it outside the system."; otherwise "Payout finalized. Pay it in Expenses."

- [ ] **Step 1:** Build the page and sheets.
- [ ] **Step 2:** Run `npm run typecheck`, then check in demo mode: create a payout, finalize it, and see the expense in Expenses.
- [ ] **Step 3:** Commit: `feat: admin consignment page and payouts`

### Task 9: Statement

**Files:**
- Create: `app/src/features/consignment/Statement.tsx` (+ print CSS, following `payroll/payslip.css`)
- Modify: `ConsignorView.tsx` ("Statement" button opens it)

**Interfaces:**
- Consumes: `statement()` (Task 2), `useConsignMoves`, `useConsignPayouts`, `usePaidExpenseIds`, products `stockQty`, venue name from `settings/main.venueName`.

Matches mockup screen 7. A period picker, "Print" (`window.print()`, as in `Payslip.tsx`), and "Download PDF" (reuse the helper in `analytics/ExportPdf.tsx`; if it only takes analytics views, use print-to-PDF via the same print CSS and label the button "Print or save as PDF"). Sections: Sold, Damaged or lost (paid by the venue), Voids (only when present), Adjustments (only when present), Summary (Total, Paid, For payment, Balance), Still in the venue, and the counts line. **No selling price anywhere.**

- [ ] **Step 1:** Build it.
- [ ] **Step 2:** In demo mode, compare the numbers with the mockup fixture (Task 2 test) and print preview at A4.
- [ ] **Step 3:** Commit: `feat: consignment statement`

### Task 10: Dashboard, Menu, Expenses, Permissions, demo, docs

**Files:**
- Modify: `app/src/features/dashboard/DashboardPage.tsx:62` (an "owed to consignors" line, managers with `a_cons` only, linking to `/admin/a_cons`)
- Modify: `app/src/features/admin/MenuPage.tsx` (read-only "Consigned by X. Change it in Consignment." in the product sheet)
- Modify: `app/src/features/expenses/ExpensesPage.tsx:157` (`consign_payout` behaves like `coach_payout`: no Edit, plus "Void it from Consignment.")
- Modify: `app/src/demo.ts` (2–3 consignors, consignItems for 4 products, deliveries, 4 sales, one damage, one final payout with an unpaid expense, matching the mockup numbers)
- Modify: `docs/CMS.md` (module table, build-history line, a feature section "Consignment (`consignment`)", data model row), `docs/manual/consignment.md` (new, same format as `inventory.md`), plus `HELP_MAP` entries for `cons` / `a_cons` in `app/src/lib`
- Check: `app/src/features/data/DataPage.tsx` (add `consignMoves`, `consignPayouts`, `consignors`, `consignItems` to the Excel download and to `EVERYTHING` for test-data delete)

- [ ] **Step 1:** Make the edits above.
- [ ] **Step 2:** Run `npm test && npm run typecheck && npm run test:rules && npm run build`. Expected: all PASS.
- [ ] **Step 3:** In demo mode, open every screen from the mockup at 375px and 1280px, and confirm nothing is empty.
- [ ] **Step 4:** Commit: `feat: consignment dashboard, docs and demo data`

## After merge (tell the owner)

- Deploy rules and indexes: `cd firebase` then `firebase deploy --only firestore`.
- Licensing Console › Products & modules: add module `consignment` (name "Consignment"). Then add it to The Paddle House under their client.
- No Worker deploy needed.
