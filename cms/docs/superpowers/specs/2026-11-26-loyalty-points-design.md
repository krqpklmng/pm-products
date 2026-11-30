# Loyalty Points: design (for approval)

## Intent
A digital stamp card per customer account. Every paid Open Play earns a stamp; a full card gives one free Open Play voucher. Sold as its own licensed module.

## Decided by the owner
- New licensed module, with its own On/Off and settings, **separate from Membership**.
- Number of Open Plays per voucher is customizable (default 10).
- Stamp is earned **when paid**, not at check-in.
- Cash, GCash/Maya and **account credit** count. Free passes and vouchers don't.
- Everyone starts at **zero** when it is turned on; old Open Plays don't count.
- Off: card hidden, no new stamps. Saved stamps and issued vouchers stay.
- Anyone with edit on Accounts (cashiers included) can generate, no PIN, audit-logged.
- A +1 guest's stamp goes to the guest's own account.
- The account shows a small one-line card; a full card shows a Generate voucher button.

## Approaches
1. **Mark the order (recommended).** Open Play orders sold while loyalty is on get `loyalty: true`. Stamps = marked orders that are fully paid and not cancelled, minus `loyaltyUsed` on the account. The account sheet already loads these orders, so no extra reads for the count. Settling by any route, reversals, voids, cancellations, transfers and merges correct themselves. Trade-off: the count shows inside an account, not on every row of the Accounts list.
2. **Counter on the account.** Can show in the list, but about eight money paths must each add or subtract correctly, so it can drift.
3. **Count `openPlayPaid` slots by date.** No mark needed, but slots aren't updated when paid through Accounts › Receive payment, and Off periods can't be excluded.

## Design (approach 1)
**Module:** `loyalty`, "Loyalty Points". Needs Accounts and Open Play. Vouchers module not required. Existing Licensing Console catalogs need the module added.

**Settings:** new tab `a_loy`, its own item right below Membership. Default access: owner and superadmin. Fields in `settings/main`:
- `loyaltyEnabled`
- `loyaltyEvery` (1-50, default 10; changes apply to current stamps)
- `loyaltyVoucherDays` (default 30; 0 = never expires)

**Earning:** mark the order when the module is active, loyalty is on, the method isn't voucher, and the total is above zero. Settle later is marked too and counts once fully paid.

**Account card:**
```
Loyalty  ●●●●●●●○○○  7 of 10
Loyalty  ●●●●●●●●●●  Free Open Play ready  [Generate voucher]
Unused voucher LP-7K3QX, expires Dec 26, 2026  [Copy]
```
Above 10, a progress bar replaces the dots. Unused codes stay listed here because a client may not have the Vouchers tab.

**Generate:** confirm, then one online transaction: check the latest stamps and `loyaltyUsed`, create the voucher (`LP-`, one use, customer name as label, `customerId`, `source: "loyalty"`), add `loyaltyEvery` to `loyaltyUsed`, write the audit entry. Extra stamps carry over. Two devices can't issue twice.

**Redeem:** existing Open Play › Free pass flow. Voiding a voucher doesn't return its stamps. If a counted order is cancelled after generating, the next stamps make up for it (never shown below 0).

**Merge:** `loyaltyUsed` is added together; vouchers move to the kept account.

**Rules:** new `vouchers` create path for licensed loyalty staff: source `loyalty`, one use, and the same write must raise that account's `loyaltyUsed`. Deployed once to the shared `pos` Firebase project (all clients live under `companies/{c}`).

## Non-goals
Manual stamp editing, customer-facing card, points for POS items or bookings, blocking redemption by another person, stamps on the Accounts list.

## Testing
Unit tests for stamp counting, merge and permissions; browser check in demo mode at 375px and desktop; rules check before deployment.
