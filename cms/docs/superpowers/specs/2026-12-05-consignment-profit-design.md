# Consignment profit in Analytics

Mockup: `2026-12-05-consignment-profit-mockup.html`

## Why

The owner sold a consigned item and found nothing about it in Analytics. Consignment shipped (2026-12-04) with "no analytics change": sales count the full price as revenue and the consignor's share shows up only later, as a payout expense. The owner wants to see **profit per consignor**: what the venue keeps after paying each consignor.

There is also a gap in Store profit. Consigned items have no restock cost, so their sales fall into "store sales with no restock cost yet" and are left out of gross profit.

## Goals

- A "Consignment profit" card on the Analytics overview. One row per consignor for the selected period: units sold, sales, consignor price, profit, margin. A total row.
- Store profit uses the consignor price as the cost of a consigned item, so those sales count in gross profit.
- No extra reads.

## Non-goals

- Damaged or lost items. The venue pays the consignor for them with no sale. They are rare and already show on the consignor statement and in payouts. Leaving them out makes profit slightly high when there were damages; the card says so in one line (see Decisions).
- The Owner view and the monthly summaries (`reports/m_YYYYMM`). Approach C below. Can come later.
- Profit per item inside a consignor. The consignor statement already lists what sold.
- V1 sales. They have no `order.consign` snapshot.

## Anti-goals

- Cashiers or anyone below manager seeing consignor prices. The consignment design keeps consignor prices to managers.
- Profit that disagrees with the Sales number on the same screen (discounts handled differently, voids counted).
- Slowing the overview or adding listeners.

## Approaches

| | How | Trade-off |
|---|---|---|
| **A. Overview card from orders (picked)** | The overview already loads the period's orders. Each consigned sale carries `order.consign` (consignor, qty, consignor price at the time of sale) and the item lines (selling price). | Zero extra reads, voids drop out on their own, works for any range the overview loads. Only on the overview. |
| B. Profit view in Admin › Consignment | Read `consignMoves` for the period; add a selling-price field to sale moves. | Extra reads, sales already made have no price, and it is not where the owner looked. |
| C. Monthly summaries | Add consignor totals to `reports/m_YYYYMM` for the Owner view. | Every saved month rebuilds once (shared free-plan reads). Only needed for long comparisons. |

Owner picked A on 2026-12-05.

## Decisions

- **Where:** Analytics › Overview, a full-width card after "Net cash" and "Store profit". Printed with the overview PDF.
- **Who sees it:** shown when the tenant has the `consignment` module (active or read-only) **and** the signed-in role is admin, owner or superadmin. Others with Analytics access don't get the card. (Order docs are already readable by core staff, so this is a UI cap, same as `a_cons`.)
- **Empty period:** "No consigned items sold in this period."
- **Sales:** the item's share of what the order brought in, after order-level discounts (`lineShare`), summed over the order's lines with that `productId`. Same rule as the Income and Store numbers.
- **Consignor price:** `qty × cost` from `order.consign`, the snapshot taken at the sale. A later price edit doesn't rewrite past profit.
- **Inside a package:** a consigned part sold in a package counts at its consignor price as sales (profit 0), since the package price isn't split per part. Store profit leaves package lines as before.
- **Voids:** voided orders are skipped, as everywhere in Analytics. A sale in the period voided later simply drops out.
- **Profit** = sales − consignor price. **Margin** = profit ÷ sales, whole percent. Profit can be negative (heavy discount); shown in red.
- **Sort:** by profit, highest first. Consignor name from `order.consign` (no consignor read; a renamed consignor shows the name at the time of sale, grouped by `consignorId` using the latest name seen).
- **Store profit:** a consigned line's cost is its `order.consign` cost instead of the restock lookup. Its sales move from "no restock cost yet" into "with a known cost". `storeProfit` also feeds the monthly `cogs`; the only month with consigned sales is December 2026, the current month, which rebuilds on its own, so no `MONTH_V` bump.
- **Damages note:** under the table, one muted line: "Damaged or lost items aren't included. See each consignor's statement."
- **Mobile (375px):** each consignor is two lines: name and units; sales, consignor price and profit below. Margin next to profit.

## Data

No new fields, collections, rules or indexes. Reads only what the overview already loads:

- `orders` in the range: `status`, `subtotal`, `total`, `items[].productId`, `items[].lineTotal`, `consign[]` (`productId`, `consignorId`, `consignorName`, `qty`, `cost`).

New pure function in `packages/shared/src/consignment.ts` (with tests):

```ts
consignProfit(orders) → { consignorId, name, qty, sales, cost, profit }[]   // sorted by profit desc
```

`storeProfit` in `analytics.ts` takes the consigned cost from `o.consign` when the line's product is in it (tests updated).

## Left to the builder

- Exact markup and spacing, matching the existing overview cards.
- Rounding: round sales per consignor once, at the end, like `incomeBy`.
