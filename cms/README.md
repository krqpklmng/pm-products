# PickleManage V2

Rewrite of PicklePOS as a multi-tenant product: one link for every venue, with modules licensed per client from a central Licensing Service.

| Folder | What it is |
|---|---|
| `app/` | PicklePOS V2 (React + Vite + TypeScript + Tailwind). Venue-code login, module/role-gated navigation, license banners, device limit. |
| `console/` | Licensing Console (owner only): clients, packages, modules with expiry, renewals, payments, live devices. |
| `worker/` | `pm-platform` Cloudflare Worker: applies licenses (claims + mirror), creates staff within limits, device sessions, Reclub scraping. |
| `packages/shared/` | Pure, tested logic: money, Manila dates, licensing, roles and permissions. |
| `packages/ui/` | Design tokens and components from `POS_DESIGN_GUIDE.md`. |
| `firebase/` | Security rules for the PicklePOS project and the `pm-licensing` project. |
| `docs/superpowers/` | Design docs and implementation plans. |

**Setup:** see [SETUP.md](SETUP.md).

```bash
npm install
npm test                 # all workspaces
npm run dev -w app       # PicklePOS V2 on :5173
npm run dev -w console   # Licensing Console on :5174
```

## Status

All V1 tabs are rebuilt (Phases 0–6). Phase 7 (cutover) is a checklist the owner runs: see [CUTOVER.md](CUTOVER.md).

| Phase | What |
|---|---|
| 0–1 | Foundation, licensing (Console, Worker, claims, device limit) |
| 2 | POS: menu, cart, options, packages, price change with PIN, cash, GCash/Maya, receipt, orders and void, shifts, Z-report, daily PIN, Settings |
| 3 | Accounts, Charge with credit limit, settle and reverse, Membership (plans, member prices, renewals) |
| 4 | Open Play (Reclub sessions, payments, free passes, credit, settle later, check-in with level), Vouchers, Queuing (V1 engine), TV display `/:venue/display` |
| 5 | Court Bookings (POS court-time picker, day/list/month, reserve, move, approve, pay, schedule blocks), public booking `/:venue/book` |
| 6 | Dashboard, Analytics, Inventory and restocks, Expenses and recurring bills, Coaches and payouts, Data (Excel download, test-data delete) |

V1 in the repo root keeps running on the same Firestore data the whole time.
