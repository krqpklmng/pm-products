---
title: Data
module: core
tabs: [a_data]
roles: [superadmin]
---
# Data

![Data page](img/data-1.png)

## What it does
By default only the Superadmin sees this page. Your venue can allow other roles in Permissions.

Set up a new venue from one Excel file, download your records as an Excel file, or delete test data.

## What you can do
1. Import venue data: tap **Download template**. It has sheets for Items, Options, Consignment, Coaches and Accounts, already filled with what the venue has. Fill in the sheets you need (columns with * are required, amounts in pesos), then **Upload file**. Check the preview: each sheet shows what's new, what will update, and rows with errors and why. Tap **Import**. Rows with errors are skipped; download them, fix them and upload the file again. Matching items, consignors, coaches and accounts are updated, not added twice.
   - Owes and Credit are only set on new accounts. Stock of consigned items only changes in Consignment.
   - New coaches count toward your coach limit. Login emails are sent only if you tick the box.
2. Download data: pick the items, choose From and To dates, and optionally include voided records. You get one Excel file with a sheet for each item. Amounts are in pesos.
3. Delete data (owners and superadmin, where allowed): for testing and starting fresh. "Delete all items" removes every item, category and option, the stock history and all consignment, so you can import again. Deleted data can't be restored, so download a copy first.
4. When a module has expired, you can still view and download its data.

## Settings
| Setting | What it does | Who can change it |
|---|---|---|
| From / To | The dates included in the download | Whoever downloads |
| Include voided records | Adds cancelled records | Whoever downloads |

## Shows up in
Not in reports. It is your backup.
