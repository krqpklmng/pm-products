# Consignment profit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Consignment profit" card on Analytics › Overview (profit per consignor), and Store profit counting consigned items at their consignor price.

**Architecture:** Pure math in `@pm/shared` (`consignProfit` in `consignment.ts`, a consign-aware `storeProfit` in `analytics.ts`), fed by the orders the overview already loads. The card is UI only in `AnalyticsPage.tsx`. No new reads, fields, rules or indexes.

**Tech Stack:** TypeScript, React, Vitest, Tailwind tokens from `@pm/ui`.

**Spec:** `docs/superpowers/specs/2026-12-05-consignment-profit-design.md` (mockup: `2026-12-05-consignment-profit-mockup.html`)

## Global Constraints

- Money is integer centavos; format with `peso()`. Round each consignor's sales once, at the end.
- Sales use `lineShare(o, l)` (after order-level discount). Voided orders (`status === "void"`) are skipped.
- Consignor price = `qty × cost` from `order.consign` (snapshot at sale).
- Card shown only when `moduleState(license, "consignment", now) !== "absent"` **and** `isManager(claims.r)`.
- Copy, exactly: title "Consignment profit"; columns "Consignor", "Sold", "Sales", "Consignor price", "Profit", "Margin"; total row "Total"; empty "No consigned items sold in this period."; footnote "Sales are after discounts. Damaged or lost items aren't included. See each consignor's statement."
- Negative profit and margin in `text-danger`. Margin = `Math.round(profit / sales * 100)`, `0` when sales is 0.
- Works at 375px: two-line rows (mockup "Phone" screen); table from `sm:` up.
- No `MONTH_V` bump.

## Review Focus

- An order with the same consigned product on two lines (e.g. different modifiers): sales sum both lines, cost counted once from `consign` → test in Task 1.
- An order mixing consigned and own items with an order discount: only the consigned lines' share counts, own item still uses restock cost → test in Task 1 (`consignProfit`) and Task 2 (`storeProfit`).
- A consignor renamed between sales: one row, grouped by `consignorId`, latest name by order `dateKey` → test in Task 1.
- An order with `consign` but `subtotal: 0` (fully comped): sales 0, cost still counted, profit negative → test in Task 1.
- Old orders with no `consign` field: ignored by `consignProfit`, unchanged in `storeProfit` → test in Task 2.

---

### Task 1: `consignProfit`

**Files:**
- Modify: `packages/shared/src/consignment.ts`
- Test: `packages/shared/src/consignment.test.ts`

**Interfaces:**
- Consumes: `lineShare` from `./analytics`; existing `ConsignLine`.
- Produces:
  ```ts
  export interface ConsignProfitRow { consignorId: string; name: string; qty: number; sales: number; cost: number; profit: number }
  export function consignProfit(orders: { status: string; dateKey?: string; subtotal?: number; total?: number; items: { productId?: string; lineTotal?: number; unitPrice?: number; qty?: number }[]; consign?: ConsignLine[] }[]): ConsignProfitRow[]
  ```
  Sorted by `profit` descending.

- [ ] **Step 1: Write the failing tests** in a new `describe("consignProfit")`:
  - `"per consignor, after discount, voids skipped"`: order A `{status:"paid", dateKey:"20261201", subtotal:20000, total:18000, items:[{productId:"p1",lineTotal:15000,qty:1},{productId:"w",lineTotal:5000,qty:1}], consign:[{productId:"p1",consignorId:"c1",consignorName:"Marco",qty:1,cost:10000,productName:"x"}]}`; a void copy of A. Expect `[{consignorId:"c1",name:"Marco",qty:1,sales:13500,cost:10000,profit:3500}]`.
  - `"same product on two lines counts sales of both, cost once"`: items `[{productId:"p1",lineTotal:6000},{productId:"p1",lineTotal:6000}]`, subtotal=total=12000, consign `qty:2, cost:4000`. Expect `sales:12000, cost:8000, profit:4000, qty:2`.
  - `"renamed consignor stays one row with the latest name"`: two orders c1, dateKey `20261201` name "Old", `20261203` name "New" (given in reverse order). Expect one row, `name:"New"`.
  - `"fully comped sale is a loss"`: subtotal 0, total 0. Expect `sales:0, profit:-cost`.
  - `"sorted by profit, orders without consign ignored"`: two consignors with profits 100 and 500, plus an order with no `consign`. Expect ids in order `[high, low]`, length 2.

- [ ] **Step 2: Run** `npm test -w packages/shared -- consignment` → FAIL (`consignProfit` not exported).

- [ ] **Step 3: Implement** `consignProfit` in `consignment.ts`. For each non-void order: for each `consign` line, sales += sum of `lineShare(o, l)` over items with that `productId`; cost += `qty × cost`; qty += `qty`. Keep `name` from the order with the greatest `dateKey`. Round `sales` per row at the end; `profit = sales - cost`.

- [ ] **Step 4: Run** `npm test -w packages/shared -- consignment` → PASS.

- [ ] **Step 5: Commit** `feat: consignProfit, profit per consignor from orders`

### Task 2: `storeProfit` uses the consignor price

**Files:**
- Modify: `packages/shared/src/analytics.ts` (`O` interface, `storeProfit`)
- Test: `packages/shared/src/analytics.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: `storeProfit` signature unchanged; `O` gains optional `consign?: { productId: string; qty: number; cost: number }[]`.

- [ ] **Step 1: Write the failing tests** under `describe("analytics (V1 rules)")`:
  - `"store profit costs consigned items at the consignor price"`: one order `{status:"paid", dateKey:"20261201", subtotal:20000, total:20000, items:[{productId:"p1",name:"Paddle",qty:1,lineTotal:15000},{productId:"w",name:"Water",qty:1,lineTotal:5000}], consign:[{productId:"p1",qty:1,cost:10000}]}`, restocks with `w` at 2000 on `2026-11-01`. Expect `{withCost:20000, cogs:12000, gross:8000, noCost:0}`.
  - `"same consigned product on two lines is costed once"`: two `p1` lines (qty 1 each), consign `qty:2, cost:4000`, no restocks. Expect `cogs:8000, noCost:0`.
  - The existing `"store profit uses the cost on the sale date"` test stays green unchanged (orders without `consign`).

- [ ] **Step 2: Run** `npm test -w packages/shared -- analytics` → FAIL.

- [ ] **Step 3: Implement.** In `storeProfit`, when `o.consign` has the line's `productId`, the line counts as known cost; add that product's `qty × cost` to `cogs` once per order (on its first line), skip `costOn`. Otherwise current behaviour.

- [ ] **Step 4: Run** `npm test -w packages/shared` → all PASS (including `month.test.ts`).

- [ ] **Step 5: Commit** `fix: store profit counts consigned items at the consignor price`

### Task 3: Consignment profit card

**Files:**
- Modify: `app/src/features/analytics/AnalyticsPage.tsx` (`Overview`: memo `C`, render after the Net cash / Store profit grid)

**Interfaces:**
- Consumes: `consignProfit`, `ConsignProfitRow` (Task 1); `isManager`, `moduleState`, `peso` from `@pm/shared`; `useSession` (`claims?.r`, `license`, `now`).
- Produces: nothing.

- [ ] **Step 1: Compute** `cons: consignProfit(D.os)` inside memo `C` (pass the unfiltered `D.os`; the function skips voids). Compute `showCons = isManager(claims?.r ?? "") && moduleState(license, "consignment", now) !== "absent"` in `Overview`.

- [ ] **Step 2: Render** a `<section className={card}>` under the two-column grid when `showCons`, matching the mockup: `sm:` table with the six columns and a bold "Total" row (`border-t-2 border-ink`); below `sm`, a `<ul>` of two-line rows (name + profit/margin; "N sold" + "sales − consignor price"). Consignor price shown negative (`−₱`). Empty list → the empty copy. Footnote with `<Icon name="info" size={16} />` as in Store profit.

- [ ] **Step 3: Check in demo.** Use `preview_start` `app-demo` (port 5199), open Analytics, pick "30 days". Expect the card with the demo consignors (Marco Reyes, Court Kicks PH, Dink Apparel), totals equal to the sum of the rows, and Store profit's "no restock cost yet" note no longer counting consigned sales. Resize to 375px: two-line rows, no horizontal page scroll. No console errors.

- [ ] **Step 4: Verify** from `cms/`: `npm test && npm run typecheck && npm run build` → all pass.

- [ ] **Step 5: Docs.** In `docs/CMS.md`: add a build-history line ("2026-12-05 Consignment profit card on Analytics overview; Store profit counts consigned items at the consignor price") and a sentence in the Consignment feature section replacing "No analytics code change". In `docs/manual/consignment.md`, one short paragraph on where to see profit per consignor.

- [ ] **Step 6: Commit** `feat: consignment profit card on Analytics overview`

No Worker or rules deploy needed; ships with the staging/production site build.
