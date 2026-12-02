---
title: Orders
module: core
tabs: [ord, a_ord]
roles: [cashier, admin, owner, superadmin]
---
# Orders

![Orders list](img/orders-1.png)

## What it does
Orders is the list of every sale. Use it to look something up, finish a payment that was left for later, or void a mistake.

## What you can do
1. Pick which orders to see (this shift, or a date range with From).
2. Search by order number, customer or item, or filter by how it was paid.
3. Open an order to see what was sold, who paid and how.
4. Receive payment on an order that was charged ("settle later").
5. Void an order that was a mistake. Voiding needs today's PIN.
6. Reprint the receipt.

Cashiers see their own shift. Managers (the admin version of this tab) see all dates.

## Settings
| Setting | What it does | Who can change it |
|---|---|---|
| Daily PIN | Required to void an order | Manager (Settings › General) |
| Tab access | Whether a role can view or edit Orders | Manager (Settings › Permissions) |

## Shows up in
Voided orders are left out of income. Orders from earlier shifts that are settled later are not counted in the current shift's sales.
