---
title: Inventory
module: inventory
tabs: [inv, a_inv]
roles: [cashier, admin, owner, superadmin]
---
# Inventory

![Inventory list](img/inventory-1.png)

## What it does
Tracks stock for items you sell, what you paid for them, and what you owe suppliers.

## What you can do
1. See stock by item, with search, category and stock-status filters.
2. Restock: record a delivery with the supplier, quantities and unit cost. You can pay later in parts.
3. Adjust stock when something is broken, expired or recounted. Give a reason.
4. Open Stock history for each item.
5. Items sold in sizes show under one row with the total. Tap the row to hide or show the sizes. Restock and adjust each size on its own.
6. Void a restock that was wrong. A restock bill is paid or edited here, not in Expenses.

## Settings
| Setting | What it does | Who can change it |
|---|---|---|
| Starting stock | How many you have when you start tracking an item (Menu) | Manager |
| Warn when stock is at or below | Level that flags low stock (Menu) | Manager |
| Unit cost on a restock | What each item cost on that date | Whoever records the restock |

## Shows up in
Store profit in Analytics uses the unit cost from the latest restock on or before the sale. Items with no restock cost show as "no cost" and are left out of profit.
