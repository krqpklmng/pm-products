# Phase 2 — POS Core Implementation Plan

> **For agentic workers:** executed natively (superpowers:executing-plans). Owner delegated all decisions.

**Goal:** Sell in V2: menu, cart with modifiers/packages/price override, discounts, Cash and GCash/Maya payment, receipt, orders with void, shifts with Z-report, daily PIN, and the admin pages needed to run it (General, Menu, Staff, Permissions, Audit log, Orders, Shifts).

**Architecture:** Pure, tested domain logic in `@pm/shared` (`pos/cart`, `pos/order`, `pos/shift`, `pos/pin`). The app keeps live Firestore data in one Zustand store (`app/src/data/live.ts`), writes through small functions in `app/src/data/writes.ts` (batches not awaited, so it works offline), and screens live in `app/src/features/*`.

**Spec:** V1 behavior (`index.html`, `admin.html`) + `POS_FUNCTIONAL_SPEC.md`, `POS_GUI_SPEC.md`, `POS_DESIGN_GUIDE.md`, `POS_V2_ARCHITECTURE.md`.

## Global Constraints
- **Same Firestore documents as V1** (field names and values): orders, shifts, products, categories, modifierGroups, stockMovements, counters, auditLog, settings/main, settings/dailyPin, secrets/dailyPin. V1 and V2 must run side by side.
- Payment method keys: `cash`, `gcash_maya` (V1 values). Order status `paid` | `void`.
- Order number `${dateKey}-${deviceCode}-${seq4}`; V2 deviceCode = first 4 chars of the device id, upper-case.
- Daily PIN: PBKDF2-SHA256, 100,000 iterations, salt = UUID, hex — identical to V1.
- Money integer centavos; `peso()` for display.
- Out of Phase 2: Charge/accounts and membership (Phase 3), Open Play (4), court-rental/coaching bookings (5). Products that need them are shown but disabled with a one-line reason.

## Review Focus
1. Cash received less than total → confirm disabled, "Short ₱x" shown. (Task 1 `cashChange`)
2. Price override to ₱0 is allowed (free item) but negative is not. (Task 1 test)
3. Package line deducts stock per component × qty, never the package itself. (Task 1 `stockUnits`)
4. Wrong PIN 5 times → locked 60 s. (Task 3 `PinGuard`)
5. Two devices selling on the same day get different order numbers. (Task 2 `orderNumber` with device codes)

### Task 1: Cart logic — `packages/shared/src/pos/cart.ts`
`Product`, `ModifierGroup`, `CartLine`, `mkLine`, `lineSig`, `addLine`, `setQty`, `overridePrice`, `stockUnits`, `cashChange`, `productBlock(p)` (→ `"booking" | "membership" | null`), `needsOptions(p, groups)`.

### Task 2: Order + shift logic — `pos/order.ts`, `pos/shift.ts`
`orderNumber(dateKey, deviceCode, n)`, `buildOrder(input) → OrderDoc` (V1 shape minus server timestamps), `shiftTotals(openingCash, orders) → { totals, expected }` (cash/gcash sales, discounts, voids; settlement/dues fields 0 until Phase 3).

### Task 3: Daily PIN — `pos/pin.ts`
`hashPin(pin, salt)`, `newPin()`, `PinGuard` (5 tries → 60 s lock), `isPinForToday(doc, dateKey)`.

### Task 4: Live data + writes (app)
Store of categories, products, modifier groups, settings, daily PIN, open shift, shift orders; `commitSale`, `openShift`, `closeShift`, `voidOrder`, `generatePin`, `audit`.

### Task 5: POS screen
Category chips (Favorites, All, categories), search, product grid with stepper and stock tags, options sheet, cart panel (qty, override pen, discount, customer name), shift pill, payment sheet, success + receipt.

### Task 6: Orders + Shifts screens
Orders: this shift / date range, list, detail sheet, void with PIN. Shift: open, live summary, close with count, variance note, Z-report. Admin Shifts list.

### Task 7: Admin pages
General (venue, receipt footer, quick cash, GCash QR link, discount presets, daily PIN), Menu (categories, products incl. packages, modifier groups), Staff (Worker), Permissions matrix, Audit log.

### Task 8: Verify
All tests, typecheck, builds, demo-mode screenshots of POS, payment, orders, shift, menu at 1280 and 390 px.
