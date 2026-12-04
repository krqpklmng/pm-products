# Consignment module — design

Date: 2026-12-04 · Status: draft for owner approval · Module code: `consignment`

## Why

Venues sell other people's goods on consignment: paddles, shoes, apparel, bags. The Paddle House Recreational Hub asked for this before going live. Today the only tool is the free-text supplier on restocks, which makes a payable when goods arrive. With consignment, nothing is owed until the item sells. Staff need to know, per consignor, what sold, what's owed, what's been paid, and what stock is still in the venue, without tallying it by hand.

## Goals

- Tag each consigned product to one consignor, with a fixed **consignor price**.
- When a consigned item is sold in Sales Record, record what the venue owes that consignor automatically. The cashier does nothing extra.
- Record deliveries, pull-outs and damaged/lost items against the consignor.
- Pay consignors through a payout that becomes an Expense, the same way Coach payouts work.
- Give staff a statement per consignor and period (PDF or print) to send by Messenger or Viber.

## Non-goals

- Commission % or mixed deals. Fixed consignor price only.
- The same product from more than one consignor. One product, one consignor. A second consignor's copy of the same model is a separate product.
- A consignor login, link or public page.
- Automatic reminders or messages to consignors.
- Recording consignment for V1 sales. Only V2 Sales Record writes ledger lines.

## Anti-goals (a failure even if it works)

- Showing a consignor price or consignor name anywhere the public can read. `products` is world-readable (`firestore.rules`: `allow read: if true`), so neither may live on the product.
- A sale or void that goes through without its consignment line, or the other way around. They go in the same batch.
- An old debt that changes because someone later edited a consignor price.
- Extra steps or slowdowns for the cashier at peak.
- Reading all orders to build a statement (free-plan read budget).

## Approaches

| | How | Trade-off |
|---|---|---|
| **A. Consignment ledger (picked)** | Every consigned sale, void, delivery, pull-out and damage writes a small `consignMoves` doc. Statements and payouts query by consignor. | Reads stay cheap and paid/unpaid is easy to mark. Checkout and void need extra writes, and V1 sales aren't covered. |
| B. Tag order lines | Add consignor and cost to order lines. Payouts scan the orders in the period. | Smallest checkout change, but it reads every order for each statement, and marking lines as paid means touching old orders. |
| C. Derive from stock | owed = delivered − pulled − on hand | Not linked to sales. Any stock miscount becomes a wrong payout. Dropped. |

The owner picked A.

## Decisions

### Owner decisions (from the conversation)
- Fixed consignor price. Owed = consignor price × qty. Discounts and price changes in Sales Record don't change it; the venue absorbs them.
- One consignor per product. Duplicates are rare.
- Statement from staff (PDF/print). No consignor login.
- Damaged or lost while in the venue: **the venue pays**. It is owed at the consignor price, like a sale, on its own line in the statement.
- Separate licensed module `consignment`, added per client in the Licensing Console.
- Built as a ledger (Approach A).
- Consigned items are sold in Sales Record like any product, **with no "Consigned" tag or other marker**. The POS Consignment tab is for stock and deliveries only.

### My calls (owner may correct)
- **Consignor list** (`consignors`) instead of free text, so sales don't split across spellings ("Juan" vs "juan ").
- **Snapshot at sale:** each sale line stores the consignor price at that moment, so later price edits never change old debts (like payroll rates).
- **Statement shows consignor price only**, never the venue's selling price or markup.
- **Doesn't need Inventory.** Consignment has its own stock view for consigned items, using the existing `products.stockQty` and `stockMovements`.
- **When the module is expired (readonly):** Sales Record keeps selling consigned items and keeps writing sale/void lines, so nothing owed is lost. Statements can be viewed and exported. No new deliveries, pull-outs, damage records or payouts. When the module is absent, products already marked consigned still write sale/void lines (harmless, and the history is ready if the module comes back).
- **Tabs:** POS tab `cons` "Consignment" (cashier: view stock, record deliveries) and admin tab `a_cons` "Consignment" (managers: consignors, consignor prices, pull-outs, damage, payouts, statements). This mirrors `inv` / `a_inv`.
- **Default levels:** cashier `cons` edit, `a_cons` hide. Stacker and coach hide both. Admin, owner and superadmin edit both.
- **"Manager" means role admin, owner or superadmin** (`isAdmin` in the rules). This matches `products` and `expenses`, which only admins can write. `a_cons` is hidden from cashiers and stackers whatever the matrix says, because it shows amounts owed and payouts, which only managers may read. `access()` caps it, and the rules refuse their reads and writes anyway.
- **Payout** follows Coach payouts. Pick a consignor and an "up to" date. Every unpaid line on or before that date is listed and ticked. Adjustments can be added. Draft or Finalize. Finalize creates one unpaid expense (category "Consignment payouts", `source: "consign_payout"`, payee = consignor name) to pay from Expenses, and stamps each included line with `payoutId`. If Expenses is off, the payout is still finalized, with a note: "Pay it outside the system." This matches Payroll.
- **When a line counts as paid:** a line with a `payoutId` is **for payment**. It counts as **paid** once the payout's expense is fully paid, or at finalize when the payout has no expense (Expenses off). Statements and the dashboard show both: "₱X owed" (no payout yet) and "₱Y for payment" (finalized, not yet paid). Reading `expenses` is fine, since only managers see `a_cons`.
- **Inventory leaves consigned products alone:** Restock hides consigned products, because restocks create a supplier payable. In Inventory, a count adjustment on a consigned product is refused with "Use Consignment for this item." Every stock change to a consigned item goes through a consignment move, so a lost item always becomes a `damage` line.
- **Marking a product consigned** writes an opening `delivery` move for its current `stockQty` (if above 0), dated today, with reason "Opening stock". This covers goods already in the venue at go-live. **Un-marking** is refused while the product has stock or unpaid lines.
- **Void after payout:** voiding a sale whose line was already paid writes a negative line (unpaid), which comes off the next payout. Paid lines are never changed.
- **Analytics:** sales count the full selling price as revenue. The payout counts as a cost through its Expense. No analytics code change.
- **Consigned products must track stock** (`trackStock: true`), set automatically when a product is marked consigned.

## Data (all under `companies/{tenant}/`, all new; nothing existing is renamed or reshaped)

**`consignors/{id}`**: `name`, `contact` (mobile/email, optional), `note`, `active`, `createdAt`, `createdBy`.

**`consignItems/{productId}`**: the private consignment link for a product. `consignorId`, `consignorName`, `cost` (centavos, the consignor price), `active`, `updatedAt`, `updatedBy`. Staff read only, never public. Staff devices load these to tag sales. There are few docs (one per consigned product).

**`consignMoves/{id}`**: the ledger, one doc per event per product.
- `type`: `sale` | `void` | `delivery` | `pullout` | `damage`
- `consignorId`, `consignorName`, `productId`, `productName`
- `qty` (positive number of items), `cost` (centavos per item, snapshot), `amount` (signed centavos owed: sale/damage = +qty×cost, void = −qty×cost, delivery/pullout = 0)
- `orderId`, `orderNo` (sale/void), `date`, `dateKey`, `reason` (pullout/damage/void)
- `payoutId` (null until paid; only `sale`/`void`/`damage` get it)
- `staffId`, `staffName`, `createdAt`

**`consignPayouts/{id}`**: `consignorId`, `consignorName`, `upTo`, `upToKey`, `moveIds[]`, `adjustments[{label, amount}]`, `linesTotal`, `total`, `status` (`draft` | `final` | `void`), `expenseId`, `voidReason`, created/finalized by and at.

Indexes: `consignMoves` on (`consignorId`, `dateKey`) and (`consignorId`, `payoutId`).

### Writes
- **Sale** (`commitSale`, `app/src/data/writes.ts`): for each stock unit (`stockUnits`, which also covers package components) whose product has an active `consignItems` entry, add one `consignMoves` `sale` doc to the same batch. Works offline like the rest of the sale.
- **Void** (`voidOrder`): for each `sale` move of that order, add a `void` move to the same batch. The sale also stores its lines on the new order as an optional `consign` array, and the void reads them from there, so it works offline with no query. The `void` must use the same `cost` as the sale.
- **Delivery / pull-out / damage:** a move doc plus the existing `products.stockQty` increment and `stockMovements` doc (types `consign_in`, `consign_out`, `consign_damage`), in one batch.
- **Payout finalize:** payout doc, an expense (as above), and `payoutId` on each move. Batches stay under 500 writes; split the payout if a consignor has more unpaid lines than that.
- **Payout void** (needs Expenses access, refused once any of its expense is paid, like Payroll): clears `payoutId` on its moves and voids the expense.
- Audit lines for consignor price changes, pull-outs, damage, and payout finalize/void.

### Rules (`firebase/pos/firestore.rules` + `tests/rules.test.ts`)
- `consignors`, `consignItems`: read by any staff with `core` (cashiers need it to tag sales). Write by managers when `live(c,'consignment')`.
- `consignMoves`: read `R(c,'core')`. Create `sale`/`void` with `W(c,'core')` and `staffId == auth.uid`, whatever the consignment license state, so sales never fail. The rule also checks `amount == qty * cost` (negative for `void`), `payoutId == null`, and that the order `orderId` exists in the same batch (`getAfter`, one read per line). A cashier can't invent a debt without a real order. Create `delivery` with `W(c,'consignment')`. Create `pullout`/`damage` by managers with `live(c,'consignment')`. Update only `payoutId` (managers, `live(c,'consignment')`). No deletes except superadmin.
- `consignPayouts`: read/write by managers with `has` / `live(c,'consignment')`.

### Screens (mockups to be approved before building)
- **POS › Consignment:** a list of consigned products with consignor and on-hand count, a search box, and "Record delivery" (pick consignor → products and qty; a new product can be created from here by a manager).
- **Admin › Consignment:** views for Consignors, Items (consignor price, mark/unmark a product consigned), Stock moves, Payouts, and Statement (consignor + date range → PDF/print, reusing the analytics PDF export).
- **Menu product sheet:** a read-only "Consigned by X" line when it applies.
- **Dashboard:** "₱X owed to consignors" when there are unpaid lines, like the unpaid-restock line.

### Statement contents
Venue name, consignor, period. Sold (date, item, qty, consignor price, amount). Damaged/lost (same). Voids. Total owed for the period, paid in the period, balance owed. Stock still in the venue per item.

## Manual steps after build
- Deploy rules and indexes (`firebase deploy` from `firebase/`).
- Add module `consignment` to the Licensing Console catalog, then to each client that buys it.
- No Worker change.

## Left to the builder
- Whether staff devices listen to `consignItems` or load it once per shift (keep reads small).
- How the void finds the order's sale moves.
- Exact layout, within the mockups the owner approves.
- Demo data: two consignors, a few items, sales, one payout.
