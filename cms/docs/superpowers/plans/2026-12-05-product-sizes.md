# Product sizes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stock per size by grouping one-product-per-size items into one shirt on the POS, Menu, Inventory and Consignment.

**Architecture:** Each size stays a real `products` doc named "Group – Label" with a new optional `variant: { group, label }`. Pure grouping/ordering/status helpers live in `@pm/shared` (`variants.ts`). UI collapses sizes; all stock and consignment writes stay per product.

**Tech Stack:** React + Vite app, Firestore web SDK, vitest, `@pm/ui`.

**Spec:** `docs/superpowers/specs/2026-12-05-product-sizes-design.md` (mockup alongside).

## Global Constraints

- Only one new optional field: `variant?: { group: string; label: string } | null` on `MenuItem`. No rules, Worker or index changes.
- Product name of a size is exactly `${group} – ${label}` (en dash with spaces).
- Size order: XXS, XS, S, M, L, XL, 2XL, 3XL, 4XL, 5XL first (XXL = 2XL, XXXL = 3XL, case-insensitive), then others alphabetically (numeric-aware).
- A group = same `variant.group` (trimmed, case-insensitive) **and** same `categoryId`. A group with one product shows as a normal item.
- UI: `@pm/ui` primitives only, 44px targets, sentence case, works at 375px.
- No commits unless the owner asks (CLAUDE.md overrides the commit steps).

## Review Focus

- Sizes split across two categories with the same group name → two separate tiles, not one. (test in Task 1)
- Search "2xl" while browsing → the shirt tile still appears (groups built after the search filter). (Task 2 manual check)
- Tile badge when two sizes are in the cart → sum; minus opens the size sheet instead of removing an arbitrary size. (Task 2 manual check)
- Renaming the group on one size → siblings renamed in the same batch, names stay "Group – Label". (Task 3 manual check)
- Group with all sizes out → tile says "Out of stock"; only low → "Low on L". (test in Task 1)

---

### Task 1: Shared helpers

**Files:**
- Modify: `packages/shared/src/pos/cart.ts` (add `variant` to `MenuItem`)
- Create: `packages/shared/src/variants.ts`, `packages/shared/src/variants.test.ts`
- Modify: `packages/shared/src/index.ts` (export)

**Interfaces — Produces:**
- `sizeRank(label: string): number` — known sizes 0..9, others 100.
- `bySize(a: string, b: string): number` — comparator using rank then `localeCompare(…, { numeric: true })`.
- `variantName(group: string, label: string): string` → `"Group – Label"`.
- `type VariantGroup<T> = { kind: "group"; key: string; group: string; categoryId: string; sizes: T[] }`
- `groupVariants<T extends MenuItem>(list: T[]): (T | VariantGroup<T>)[]` — keeps list order; a group sits at its first size's position; sizes sorted with `bySize`; groups of one return the plain item.
- `groupStatus(sizes: MenuItem[]): { out: string[]; low: string[]; allOut: boolean }` — only `trackStock` sizes count; out = stock ≤ 0, low = stock ≤ `lowStockThreshold`.
- `statusText(s): string | null` — allOut "Out of stock"; out 1–2 "S, 2XL out"; out ≥3 "3 sizes out"; else low "Low on L" / "Low on L, XL" / "Low on 3 sizes"; else null.

- [ ] Tests: `bySize` sorts `["2XL","M","xs","Youth","S","XXL"]` → `["xs","S","M","2XL","XXL","Youth"]` (XXL ranks with 2XL, stable after); `groupVariants` merges two sizes of one group, keeps a lone sized item plain, splits same group across categories, keeps non-variant items in place; `statusText` cases above.
- [ ] Run `npm test -w packages/shared` → fail, implement, pass.

### Task 2: POS tile and size sheet

**Files:**
- Modify: `app/src/features/pos/PosPage.tsx` — `list` → `groupVariants(list)`; render `GroupCard` for groups; `sizes` state opens `SizeSheet`.
- Modify: `app/src/features/pos/ProductGrid.tsx` — add `GroupCard({ g, qty, readOnly, onOpen, onMinus })`.
- Create: `app/src/features/pos/SizeSheet.tsx` — `SizeSheet({ g, qtyOf, readOnly, onPick, onMinus, onClose })`, 3-column grid of size buttons (label, "N left"/"Out"/amber when low, price if ≠ lowest, "· N in cart"), − per size in cart.

- [ ] Tile: group name, `peso(min)` or `peso(min) – peso(max)`, "N sizes", `statusText`; badge = sum of qty; tap opens sheet; − removes from the single size in cart, else opens sheet.
- [ ] Pick → existing `add(p)`; sheet closes. Unavailable sizes hidden.
- [ ] Check in demo mode at 375px and desktop.

### Task 3: Menu sizes

**Files:** `app/src/features/admin/MenuPage.tsx`

- [ ] ItemSheet (non-package): "Item name" + "Size" fields; when both set the name field shows `variantName` read-only and saves `variant`; clearing both saves `variant: null`.
- [ ] Editing a size whose group changed with siblings → checkbox "Rename all N sizes" (default on) → one batch updating siblings' `variant.group`, `name`, `searchKeywords`.
- [ ] On a saved size: "Add sizes" panel — chips XS…3XL (existing grey/disabled), custom size input, button "Add N sizes" → one batch creating copies (category, price, memberPrice, trackStock, lowStockThreshold, modifierGroupIds, favorite, available, imageUrl), `stockQty: 0` when tracked, audit line.
- [ ] Items list shows sizes as-is (names already carry the size).

### Task 4: Inventory grouping + consignment mark all

**Files:** `app/src/features/inventory/InventoryPage.tsx`, `app/src/features/consignment/MarkSheet.tsx`, `app/src/data/consignWrites.ts`, `app/src/features/consignment/PosConsignPage.tsx`

- [ ] Inventory: run `groupVariants` on the filtered list; group row (name, total on hand, worst status, collapse toggle) then indented size rows showing the label.
- [ ] `markConsigned(ps: MenuItem[], consignor, cost)` — one batch, per product the existing writes; MarkSheet shows "Mark all N sizes" (default on) when the picked product has unconsigned siblings.
- [ ] PosConsignPage: sort by group then `bySize` so sizes sit together (names carry the size).

### Task 5: Demo, docs, verify

- [ ] `app/src/demo.ts`: replace "Dri-fit shirt, black, M" with Pickleball Shirt XS–2XL (S out, L low, 2XL ₱650), consign one.
- [ ] `docs/CMS.md` build history + POS/Menu/Inventory/Consignment lines; manual note in `docs/manual/`.
- [ ] `npm test && npm run typecheck && npm run build` pass; browser check in demo mode (POS tile, size sheet at 375px, Menu, Inventory).
