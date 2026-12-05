# Product sizes (stock per size)

Mockup: `2026-12-05-product-sizes-mockup.html`

## Why

A venue sells a Pickleball Shirt in XS, S, M, L, XL and 2XL. The owner's first idea was a Size modifier, but a modifier option has no stock (`ModifierOption { id, name, priceDelta }`), so all six sizes would come out of one `stockQty`. Nobody would know that M sold out while 2XL is still in the box. Consignment has the same gap: consignment items, moves, statements and payouts are keyed by `productId`.

Venues already work around this by making one product per size (the demo has "Dri-fit shirt, black, M"). Stock and consignment then work per size, but the POS shows six tiles per shirt and Inventory shows six loose rows.

## Goals

- Stock per size: sales, voids, restocks, spoilage, corrections and low-stock alerts per size.
- Consigned shirts tracked per size: what was delivered, sold, pulled out, damaged and owed for each size.
- One tile per shirt on the POS. Tapping it shows the sizes with what's left of each.
- Sizes grouped under the shirt in Inventory, with a total.
- Each size can have its own price (for example 2XL at ₱50 more) and its own consignor price.

## Non-goals

- Two-way variants (size × color). Make each color its own size group ("Shirt, black" and "Shirt, white"). Can come later.
- A package with "a shirt, any size". Package components still point at one product.
- Delivering several sizes in one step on the consignor stock sheet. A delivery is still one entry per size.
- Analytics grouping. Top sellers and the monthly summaries list each size on its own row ("Pickleball Shirt – M").
- Turning sizes that already exist as a Size modifier into products automatically.

## Anti-goals

- Changing how stock, voids, restocks or the consignment ledger work. Those are the risky parts, and they stay as they are.
- A product doc that V1 can't read or would sell the wrong way.
- Stock that gets out of sync between a "parent" and its sizes.
- Extra reads or listeners. Products are already loaded on staff devices.

## Approaches

| | How | Trade-off |
|---|---|---|
| A. One product per size, nothing else | What venues can do today. | Works now, with no code. 6 tiles and 6 loose rows per shirt; each size marked as consigned on its own. |
| B. Stock on the modifier option | `variantStock: { M: 4 }` on the product, size picked as a modifier. | Rewrites the stock path: `stockUnits`, sale and void writes, restock items, stock movements, adjustments, stock status, Inventory, consignment lines and moves, statements, rules. V1 keeps taking stock off `stockQty` and ignores sizes. |
| **C. One product per size, grouped (picked)** | Each size stays a real product. A new optional `variant` field groups them so the POS, Menu, Inventory and Consignment can show them as one item. | All the stock and consignment logic stays as it is; only how sizes are shown changes. A size group has no doc of its own, so the shirt's name lives on each size. |

Owner picked C on 2026-12-05.

## Decisions

### Data

- Each size is a normal `products` doc with a full name, "Pickleball Shirt – M". Receipts, cart lines, orders, stock movements, restocks, consignor statements, reports and V1 all show the right name without any change.
- New optional field on `MenuItem`: `variant?: { group: string; label: string } | null`.
  - `group`: the shirt's name, "Pickleball Shirt". Sizes with the same `group` in the same category are one shirt.
  - `label`: the size, "M".
- There is no parent doc. That way there's nothing V1 can't read, and no parent stock that could drift. Old products have no `variant` and stay as they are.
- **Size order:** a known list first (XXS, XS, S, M, L, XL, 2XL, 3XL, 4XL, 5XL; XXL counts as 2XL), then other labels alphabetically ("Youth", "28", "30"). New pure helper in `@pm/shared` with a test.
- **Rules:** none. Admins can already update any product field (`products/{id}`, `isAdmin && live('core')`), and stock writes don't change. No Worker change.

### Menu (Admin › Menu)

- The product form gets a "Sizes" section with two optional text fields: "Item name" (`variant.group`) and "Size" (`variant.label`). When both are filled, the product name is set to "Item name – Size", and the name field can't be edited.
- On a product that has sizes, the "Add sizes" button opens a sheet. The admin types or taps more sizes (chips for XS…2XL, plus a custom size) and saves. One batch creates one product per new size, copying the category, price, track stock, low-stock threshold, modifier groups, image and keywords. Stock starts at 0, filled in by a restock.
- An existing product becomes the first size by filling in the two fields.
- **Rename:** changing "Item name" on one size offers "Rename all 6 sizes" (on by default), done in one batch.
- **Removing a size:** the usual delete or set inactive, per size. If the size is consigned, it follows the existing unmark rules.

### POS

- After the existing filters (category, search, membership), products with `variant` are collected into one tile per `group` + `categoryId`.
- **Tile:** the group name; the lowest price, or "₱450 – ₱500" when sizes differ; the first size's image. The quantity badge is the sum of all sizes in the cart. Status line:
  - every size out: "Out of stock" (red)
  - some sizes out: "M, 2XL out" (amber, up to 2 sizes named, otherwise "3 sizes out")
  - only low: "Low on L" (amber)
- Search matches sizes by their full name, so "shirt" and "2XL" both find the shirt tile.
- **Tapping the tile** opens the size sheet: one 44px+ row or button per size showing its label, price when different, and stock left ("5 left", "Out", "2 left" in amber when low). Inactive or unavailable sizes are hidden.
- **Picking a size** goes through the existing `add(p)` for that size's product: if it has modifier groups (for example "Print name"), the options sheet opens next. The size sheet closes after a pick.
- An out-of-stock size can still be picked, the same as an out-of-stock single product today (stock can go negative and Inventory shows it). The row is shown in red as "Out".
- **Minus on the tile:** with only one size in the cart, it removes one. With more, it opens the size sheet, with a − on each size row that's in the cart.
- A shirt with a single size, or a size whose group has only one active product, shows as a normal tile.

### Inventory

- Sizes of one shirt show under a group row: the shirt name, total stock and the worst status (out > low > ok). The size rows are indented and show the size label only. Expanded by default; tapping the group row collapses it.
- Filters (low, out) apply per size. A group shows if any of its sizes match.
- Restock and adjustments are unchanged: the pickers list "Pickleball Shirt – M" as they do today.

### Consignment

- **Admin › Consignment › Mark:** picking a size that belongs to a group shows "Mark all 6 sizes" (on by default). Same consignor and the same consignor price for every size; the price can be changed per size afterwards, as today. One batch writes one `consignItems/{productId}` per size.
- Everything else is unchanged and already works per size: sale and void moves, deliveries, pull-outs, damage, statements, payouts, and the profit card. Each line reads "Pickleball Shirt – M".
- The consignor stock list (POS › Consignment) shows sizes under the shirt, the same way as Inventory.

### Demo

- Replace "Dri-fit shirt, black, M" in `app/src/demo.ts` with a "Pickleball Shirt" group in XS–2XL (mixed stock: one out, one low; 2XL at ₱50 more), one size group marked as consigned.

## Data

| Field | Where | Notes |
|---|---|---|
| `variant` `{ group: string; label: string }` (optional) | `companies/{t}/products/{id}` | New. Missing or null = not a size. |

No new collections, indexes or rules. No Worker change. Reads are unchanged: products are already loaded live on staff devices.

New pure helpers in `packages/shared/src/` (with tests), e.g. in `pos/cart.ts` or a new `variants.ts`:

```ts
sizeRank(label) → number                                           // known sizes first, then alphabetical
groupVariants(products) → (MenuItem | { group, categoryId, sizes: MenuItem[] })[]   // tiles in grid order
groupStatus(sizes) → { out: string[]; low: string[]; allOut: boolean }
```

## Left to the builder

- Exact markup and spacing, matching `ProductCard` and the existing sheets.
- Where the group tile sits in the grid: the position of its first size by `sortOrder`.
- The chip set in "Add sizes" and the custom-size input.
- After shipping: a line in the build history in `docs/CMS.md`, the Menu, POS, Inventory and Consignment sections, and the manual (`docs/manual/`).
