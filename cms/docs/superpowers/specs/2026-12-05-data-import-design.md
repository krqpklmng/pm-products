# Import venue data, and Delete all items

Mockup: `2026-12-05-data-import-mockup.html`

## Why

Setting up a new venue means typing its menu, consignors, coaches and customer list in by hand. Venues keep these in their own spreadsheets, not in another POS. The owner wants one Excel template to send the venue (or fill in for them), then one upload that brings it all in.

During setup a wrong file sometimes gets imported. The owner wants a clean "start over" for items, including everything consignment hangs on them.

## Goals

- **Settings › Data › Import:** download one template file, fill it in, upload it, check a preview, import.
- One template, one sheet per kind of data: **Items, Options, Consignment, Coaches, Accounts**, plus a "How to fill this in" sheet. Empty sheets are skipped.
- A preview before anything is saved: per sheet, how many rows are new, will update, or have errors (with the row number and the reason). Rows with errors are skipped; the rest can be imported.
- Uploading the same file again is safe: rows that match something already in the venue update it instead of making a duplicate. That way a file can be fixed and uploaded again.
- **Settings › Data › Delete data › Delete all items:** removes the menu and everything consignment, for starting setup over.

## Non-goals

- Importing an export from another POS (Loyverse, Utak…). Venues use their own spreadsheets.
- Staff logins. Each needs a real account through the Worker and the device limit; staff are few and quick to add by hand.
- Packages (bundles), coaching packages, coach availability, court bookings, recurring bills, vouchers, past orders and past sales. Either they're built from other items or they're history, not setup.
- Removing things that aren't in the file. Import only adds and updates.
- A CSV upload. Excel only (`.xlsx`); Google Sheets can save as `.xlsx`.

## Anti-goals

- Half an import with no way to tell what got in. The result screen says exactly what was saved, and the audit log has one line per sheet.
- Breaking the consignor ledger: stock of a consigned item never changes outside Consignment.
- Going past the shared free-plan budget (~20k writes a day for all venues) without warning.
- A delete that's easy to hit by accident.

## Approaches

| | How | Trade-off |
|---|---|---|
| **A. One template with a sheet per area (picked)** | One file, one upload, one preview with a tab per sheet, imported in order. | One file to send the venue. Consignment can point at items in the same file. A bigger file, but empty sheets are skipped. |
| B. A template and an Import button per area | Three or more separate files. | Simpler per file, but several files to send, and consignment only works once the items are already in. |
| C. Paste rows into a grid in the app | No Excel. | Venues already work in spreadsheets; copying column by column is slower and loses the dropdown help. |

Owner picked A on 2026-12-05 and asked to include other data that's easy to import. Options and Accounts were added on that basis (see Decisions).

## Decisions

### Who and where

- **Import:** a new section on Settings › Data, above Download data. Shown to anyone with the Data tab at edit (admin and superadmin by default). Each sheet also needs its module: Consignment needs `consignment` active, Coaches needs `coaches`, member columns need `membership`. Sheets for an absent or read-only module show "Skipped: Consignment isn't in your plan".
- **Delete all items:** a 7th option in the existing Delete data list (owner and superadmin, `?delete`, type DELETE to confirm).

### The template

- Made in the browser with `exceljs` (already a dependency). No file is stored anywhere.
- Every sheet: a green header row (same style as Download data), frozen; one grey example row ("Example: delete this row") that the import skips; dropdowns where there is a fixed list (Yes/No, One/Many). Required columns have `*` in the header. Amounts are in pesos.
- The template is **filled with the venue's current data** when there is any (items, consignors, coaches, accounts). That way "download, fix, upload again" works and nothing needs retyping.
- File name: `<Venue>_Import-template.xlsx`.

### Sheets and columns

`*` = required. Rows are matched to what's already in the venue by the **match key**; matching is trimmed and not case-sensitive.

**Items** (match key: the item name, with " – Size" when Size is filled)

| Column | Notes |
|---|---|
| Category* | Created if it doesn't exist. |
| Item name* | With Size filled, saved as "Item name – Size" and grouped as sizes (`variant`), per the product sizes design. |
| Size | e.g. M, 2XL. |
| Price (₱)* | 0 is allowed. |
| Member price (₱) | Blank = regular price. Only when Membership is on. |
| Track stock | Yes/No. Default No, or Yes when Stock on hand is filled. |
| Stock on hand | Whole number. See "Stock" below. |
| Warn at | Low-stock warning. Default 5 when tracked. |
| Options | Option group names, separated by commas, from the Options sheet or already in the venue. |
| Favorite, Available | Yes/No. Default No and Yes. |

**Options** (one row per choice; match key: group name + choice)

| Column | Notes |
|---|---|
| Option group* | e.g. "Sugar level". Rows with the same group form one group. |
| Choice* | e.g. "Less sugar". |
| Extra price (₱) | Default 0. |
| Pick | One/Many. Default One. Taken from the group's first row. |
| Required | Yes/No. Default No. Taken from the group's first row. |

On update, the group's choices are replaced by the file's choices for that group; choices already sold stay on past orders.

**Consignment** (match key: item)

| Column | Notes |
|---|---|
| Consignor* | Created if new (active). |
| Contact | Saved on a new consignor; updated if filled. |
| Item name*, Size | Must match an item in the Items sheet or already in the venue. |
| Consignor price (₱)* | What the venue owes per piece sold. |

New consigned item: same as Mark consigned today (`markConsigned`). Its stock on hand at that moment is recorded as opening stock from the consignor. Item already consigned to the same consignor: the consignor price is updated (`setConsignCost`). Already consigned to a **different** consignor: error "Already consigned by …; change it in Consignment".

**Coaches** (match key: coach name)

| Column | Notes |
|---|---|
| Coach name* | |
| Short intro | Up to 140 characters (shown on the booking page). |
| Email | For the coach's login. See below. |

New coaches are created through the existing Worker route `/coach/create`, one per row, so the coach limit applies. Rows past the limit get "Coach limit reached (3). Ask us to raise it." Existing coaches: the intro is updated. **Email:** the preview has an unticked "Send login emails to N new coaches" option; when ticked, each gets the existing invite (`/coach/invite`), the same as tapping Invite. No Worker change.

**Accounts** (match key: mobile number when filled, otherwise the name)

| Column | Notes |
|---|---|
| Name* | |
| Nickname, Mobile, Email, Reclub name, Level | Mobile is normalized the same way as the account form. |
| Owes (₱) | Opening charge balance (`balance`). |
| Credit (₱) | Prepaid credit (`credit`). |
| Member plan, Member until | Both or neither. Membership must be on; the plan must be a membership plan item in Menu. |

- Owes and Credit are set only on **new** accounts. On existing accounts they're ignored (with a note), because the balance changes with every sale and payment once the venue is selling.
- **Members:** a new member gets the next Member ID (same counter as a sale), `isMember`, the plan, and `expiresOn` = Member until. One `memberships` record is added with `price: 0`, `orderId: null`, `method: "import"` and `start` = today, `end` = Member until, so the account's history shows where it came from and voids never touch it. Existing members: the expiry is moved only when the file's date is later.

### Stock

- A new item with Stock on hand: one `stockMovements` record, type `correction`, reason "Imported".
- An existing item whose stock differs: one `correction` to the file's number, reason "Imported". Same as Inventory › Adjust › Counted.
- **Consigned items:** stock changes through Consignment only. If an already-consigned item's Stock on hand differs, the import skips the change with a note: "Stock of consigned items changes in Consignment."
- Order within one upload: Items (stock set) → Consignment (opening stock recorded from the stock just set). So a new consigned item's opening delivery is right in one pass.

### Preview and import

1. **Upload:** pick or drop a `.xlsx` (up to 5 MB). The file is read in the browser. Sheets are found by name; columns by header text. Extra columns are ignored. A missing required column is an error for the whole sheet.
2. **Preview:** a tab per sheet that has rows, each with counts: **New · Update · Error · Skipped**. The table shows rows with errors first, each with its row number and reason in plain words ("Row 8: Price is empty", "Row 12: Options 'Sugar' isn't in the Options sheet"). It also flags duplicates inside the file ("Row 14 has the same item as row 9; row 14 is used").
3. **Import:** one button, "Import 214 rows". Runs Options → Items → Consignment → Coaches → Accounts, in batches of up to 450 writes, with a progress line. If a batch fails, it stops and says which sheet and row it got to. Rows already saved stay saved, and uploading the same file again finishes the rest (matching makes that safe).
4. **Done:** "Imported 214 rows: 180 items, 12 options, 9 consigned items, 3 coaches, 10 accounts. 6 rows skipped." plus a link to download the skipped rows with their reasons (an Excel file, same columns + "Reason").
- **Budget:** the preview shows the number of writes. Over 5,000 writes: a warning banner suggesting splitting the file over two days.
- **Audit:** one line per sheet, for example "import: Items, 180 new, 22 updated".

### Delete all items

- Deletes: `products`, `categories`, `modifierGroups`, `stockMovements`, and all of consignment: `consignItems`, `consignors`, `consignMoves`, `consignPayouts`.
- Keeps: orders (they carry item names), restocks, expenses (a consignor payout's bill stays in Expenses), coaches, accounts, settings.
- Confirm text: "Removes every item, category and option, the stock history, and all consignment: consignors, consigned items, stock moves and payouts, including anything still owed. Orders and restocks keep the item names." Type DELETE to confirm (existing pattern).
- Uses the existing `wipe()` and audit line.

### Copy and layout

- Import section: title "Import venue data", one line: "For setting up a venue. Fill in the template and upload it. Nothing is saved until you check the preview." Buttons: **Download template** (tinted) and **Upload file** (primary).
- Works from 375px: on phones the preview tabs become a select, and the error rows stack (row number and reason on one line, values below).

## Data

No new collections, fields or rules. Uses existing writes and shapes:

| Sheet | Writes |
|---|---|
| Options | `modifierGroups` (name, selection, required, minSelect, maxSelect, options[], active) |
| Items | `categories` (new names), `products` (same shape as Menu › Item, plus `variant`), `stockMovements` (correction) |
| Consignment | `consignors`, `consignItems`, `consignMoves` (opening delivery), via `markConsigned` / `setConsignCost` |
| Coaches | Worker `/coach/create`, `/coach/invite`; `coaches` intro update |
| Accounts | `customers`; for members also `memberships`, `counters/members` |

New pure module `packages/shared/src/importer.ts` (with tests): parse rows from plain arrays (no exceljs inside shared), validate, match against current data, and return the preview:

```ts
type Row = Record<string, string | number | null>;
planImport(sheets: Record<SheetName, Row[]>, current: CurrentData, today: string)
  → { sheets: Record<SheetName, { new: Plan[]; update: Plan[]; errors: { row: number; reason: string }[]; skipped: { row: number; reason: string }[] }>; writes: number }
```

The app reads the file with `exceljs`, turns each sheet into `Row[]`, calls `planImport`, and runs the writes. The template builder lives next to `DataPage` (`importTemplate.ts`).

Rules: none changed. Every write is one an admin can already make by hand.

## Left to the builder

- Exact column widths, the instructions sheet text, and example rows.
- Batching details and progress text.
- How the skipped-rows file is laid out beyond "same columns + Reason".
- After shipping: build history and a Data line in `docs/CMS.md`, the onboarding checklist (§10), and `docs/manual/data.md`.
