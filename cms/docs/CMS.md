# CMS — Court Management System (PickleManage)

The full reference for CMS (formerly PicklePOS V2): what it is, what's built, how it's put together, how to set it up and deploy it, and how to onboard a venue.

Compiled 2026-12-02 from the old `README.md`, `SETUP.md`, `CUTOVER.md`, the Tagalog step-by-step setup guide, and the specs in `docs/superpowers/specs/`. The specs and plans are still there as design history. This file is the current summary.

---

## 1. What it is

CMS is a multi-tenant POS and venue-management app for pickleball venues. Every venue uses the same link. Each venue (a **tenant**, identified by a **venue code** such as `pkl`) gets **modules** licensed from a central **Licensing Service** that only the owner controls.

| Address | What |
|---|---|
| `cms.picklemanage.app/<venuecode>/login` | Staff app (POS + admin) |
| `cms.picklemanage.app/<venuecode>/book` | Public online booking page |
| `cms.picklemanage.app/<venuecode>/display` | TV queue display (no sign-in) |
| `cms.picklemanage.app/<venuecode>/join` | Public first-visit sign-up page |
| `cms.picklemanage.app/<venuecode>/coach` | Coach phone view (web) |
| `console.picklemanage.app` | Licensing Console (owner only) |
| `picklemanage.app/cms` | Marketing page (from `cms/marketing`) |
| `staging-cms.picklemanage.app` | Staging build of the app (`staging` branch) |
| PickleManage Coach (Android) | Expo app in `coach-app/` with push notifications |

V1 PicklePOS lives in the old PicklePOS repo (on Netlify) and is not touched. V1 and CMS read and write the **same Firestore data** (`companies/{venue}/...`), so a venue can switch either way without migrating anything.

## 2. Repository layout

The git root is `D:\PM-PRODUCTS` (one repo: `site/`, `cms/`, `atmos/`, `docs/`; see the root `README.md` for branches and Cloudflare setup). Inside `cms/`:

| Folder | What it is |
|---|---|
| `app/` | Staff app (React 19 + Vite + TypeScript + Tailwind, react-router, zustand, zod, Firebase). Also the public pages and the embeddable SDK (`app/embed/` → `/sdk/v1`, `/sdk/demo`). |
| `console/` | Licensing Console (owner only): clients, packages, modules with expiry, renewals, payments, live devices, usage. |
| `worker/` | `pm-platform` Cloudflare Worker: applies licenses (claims + mirror), creates staff and coach logins within limits, device sessions, Reclub scraping, coach push, usage sync. |
| `packages/shared/` | `@pm/shared`: pure, tested logic (money, Manila dates, licensing, roles and permissions, POS math, queue engine, analytics, bookings, coaches, roster). |
| `packages/ui/` | `@pm/ui`: design tokens (`tokens.css`) and components; icons are Material Symbols Rounded. |
| `firebase/` | Firestore rules and indexes for the POS project (`firebase/pos/`) and the `pm-licensing` project (`firebase/licensing/`), plus rules tests. |
| `coach-app/` | PickleManage Coach, Expo/React Native Android app. **Not** an npm workspace: run `npm install` inside it. |
| `marketing/` | CMS marketing page, copied into `site/` on build. `marketing/admin/` is its content editor. |
| `client-template/` | Standalone booking/TV pages for clients who host their own pages (uses `/sdk/v1`). See §9. |
| `tphrc/` | A client copy of `client-template/`. |
| `scripts/` | `sync-claude-usage.mjs` (token monitoring, §8). |
| `docs/manual/` | User manual: one plain-language page per module, with demo-mode screenshots. Built to `picklemanage.app/cms/manual` by `site/build.mjs`; each app tab's "?" links to its page. Check with `npm run manual:check`, refresh the help map with `npm run manual:helpmap`, retake screenshots with `npm run manual:shots` (needs the app and console demo servers). |
| `docs/superpowers/` | Design specs and implementation plans (history). |

npm workspaces: `packages/*`, `app`, `console`, `worker`. Node 22+.

## 3. Architecture

```
          ┌────────────── pm-licensing (Firebase) ──────────────┐
Console ─►│ Firestore: products, packages, clients, subscriptions,│
 (Google  │            payments, audit                            │
  sign-in)│ RTDB: live device sessions                            │
          └───────────────────────▲───────────────────────────────┘
                                  │ service account
                       ┌──────────┴──────────┐
 Console / app / ────► │ pm-platform Worker  │ ──► POS project (picklepos-1da7b)
 public pages          │ (Cloudflare)        │     custom claims + license mirror
                       └──────────┬──────────┘
                                  │ service account
          ┌──────────── POS Firebase project ───────────────────┐
App ─────►│ Auth (username/email logins, custom claims)          │
          │ Firestore: companies/{tenant}/...  (all venue data)  │
          └──────────────────────────────────────────────────────┘
```

- **Tenant = venue code.** Each login belongs to exactly one tenant. Its custom claims carry the tenant (`t`), role (`r`) and a compact copy of the license. Security rules enforce tenant isolation and module state from those claims, so dev tools can't unlock anything.
- **License mirror.** Applying a license writes `companies/{t}/license/current` in the POS project and refreshes every staff login's claims. The app reads the mirror for banners and gating.
- **Module states:** `active`, `readonly` (expired: data visible and exportable, no adding or editing), `absent` (hidden).
- **Limits:** staff logins, courts, simultaneous devices, coach logins (default 3). Staff, courts and coaches are enforced strictly. Devices are counted at sign-in through RTDB sessions (`/sessions/claim`, `/sessions/release`). Coach phones skip the device gate.
- **Free plans.** Firebase Spark, Cloudflare Workers Free. Moving to Blaze is a config change.
- **Read budget.** Long analytics ranges use monthly summaries (`reports/m_YYYYMM`): closed months are computed once and saved, the current month is computed live.

### Worker routes (`worker/src/index.ts`)

| Route | Who | What |
|---|---|---|
| `GET /` | anyone | Health: `{"service":"pm-platform","ok":true}` |
| `GET /reclub?url=` | anyone | Reads a Reclub meet or club page (Open Play sessions) |
| `POST /owner/claim` | Console | One-time owner setup with `OWNER_SETUP_KEY` |
| `/license/apply`, `/tenant/bootstrap` | owner | Write the license mirror and claims; create a venue's first login |
| `/claims/refresh` | staff | Refresh claims (also activates V1 accounts on first V2 sign-in) |
| `/staff/create`, `/staff/update`, `/staff/delete` | managers (delete: superadmin) | Staff logins within the staff limit. Delete removes the Auth user and keeps a tombstone doc so names still resolve. |
| `/coach/create`, `/coach/invite`, `/coach/link`, `/coach/update` | managers | Coach logins within the coach limit |
| `/coach/push-token` | coach | Register an Expo push token (up to 5 phones) |
| `POST /coach/notify` | public booking page | Push "request waiting" to the coach, once per pending request |
| `/sessions/claim`, `/sessions/release` | staff | Device slots |
| `/usage/sync`, `/usage/report` | script / owner | Token usage and Firebase usage monitoring |

## 4. Roles, tabs and modules

**Roles:** cashier, stacker, coach, admin, owner, superadmin. "Managers" = admin, owner, superadmin. Each tab has a default level per role (`hide`, `view`, `edit`), and the venue can change it in Settings › Permissions (a matrix ported from V1 `js/perms.js`). A tab is shown only if the role allows it **and** its module isn't absent (`access()` in `packages/shared/src/permissions.ts`).

**POS tabs:** Point of Sale, Open Play, Queuing, Court Bookings, Accounts, Orders, Vouchers, Inventory, Schedule.
**Admin tabs:** Dashboard, Analytics, Orders, Accounts, Shifts, Inventory, Coaches, Expenses, Ledger, Investors.
**Settings:** General, Menu, Open Play, Membership, Loyalty Points, Staff, Permissions, Audit log, Data (Download data; Delete data for owners).

**Modules** (codes never change once a client uses them; the Console can rename how they're shown):

| Code | Name | Covers |
|---|---|---|
| `core` | Core POS | Sales, orders, shifts, menu, staff, settings, staff Schedule |
| `accounts` | Accounts & Charge | Customer accounts, pay-later charges, settlements |
| `membership` | Membership | Plans, Member IDs, member prices |
| `loyalty` | Loyalty Points | Open Play stamps that earn free vouchers |
| `openPlay` | Open Play | Reclub sync, payments, check-in |
| `queuing` | Queuing | Court queue and matchmaking |
| `display` | TV display | Queue display for a TV |
| `bookings` | Court Bookings | Court and coaching schedule |
| `publicBooking` | Online booking page | Customers request bookings online |
| `vouchers` | Vouchers | Free pass codes and logs |
| `inventory` | Inventory | Stock, restocks, suppliers |
| `consignment` | Consignment | Consignors, consigned items, payouts, statements |
| `coaches` | Coaches | Coach profiles, availability, requests, payouts |
| `expenses` | Expenses | Bills, recurring expenses, payments |
| `ledger` | Ledger | Accounts, money movement, reimbursements |
| `analytics` | Analytics | Overview and Open Play reports |
| `ownerAnalytics` | Business Owner analytics | Profit, costs, goals, court use |
| `investor` | Investors | Investor module and the Investors analytics tab |
| `growth` | Growth analytics | Customers, pricing, growth findings |
| `payroll` | Payroll | Hours, overtime, holiday pay, runs and payslips |

## 5. Features

### Build history

| Phase / date | What |
|---|---|
| 0–1 | Foundation; licensing (Console, Worker, claims, device limit) |
| 2 | POS: menu, cart, options, packages, price change with PIN, cash, GCash/Maya, receipt, orders and void, shifts, Z-report, daily PIN, Settings |
| 3 | Accounts, Charge with credit limit, settle and reverse; Membership (plans, member prices, renewals) |
| 4 | Open Play (Reclub sessions, payments, free passes, credit, settle later, check-in with level), Vouchers, Queuing (V1 engine), TV display |
| 5 | Court Bookings (POS court-time picker, day/list/month, reserve, move, approve, pay, schedule blocks), public booking page |
| 6 | Dashboard, Analytics, Inventory and restocks, Expenses and recurring bills, Coaches and payouts, Data (Excel download, test-data delete) |
| 7 | Cutover checklist (§10) |
| Nov 25 | Booking page redesign (themes, court map, venue images) |
| Nov 26 | Analytics data capture, Investor module, monthly summaries, Business Owner / Investors / Growth tabs, PDF export; Open Play analytics; Loyalty Points |
| Nov 30 | Moved to the PM-PRODUCTS repo and Cloudflare hosting |
| Dec 1 | Sign-up page (`/join`); coaches availability, coach login, requests, coach picker |
| Dec 2 | User manual (`docs/manual/`, web at `/cms/manual`, "?" help link on every tab); demo `?superadmin` |
| Dec 2 | Coaching packages with coach fee, venue charge, coach Home, split Coaches permissions; staff shift Schedule (roster) with day timeline; coach Android app with push; superadmin can delete turned-off staff logins |
| Dec 3 | Payroll: hours, OT, holiday pay, runs and payslips; staff designation |
| Dec 3 | Queuing: move or swap a game between courts, assign a next match to a chosen free court, game timers count up |
| Dec 3 | Queuing while matchmaking is stopped: Cancel or recall (next, called, or everyone incl. Rest/Hold) and Make a match (staff pick 4 players) |
| Dec 4 | Consignment: consignors, consigned items, delivery/pull-out/damage, sale/void ledger, payouts via Expenses, statement |
| Dec 4 | Coaches › Upcoming: booked and waiting coaching sessions for the next 14 days, by day |
| Dec 4 | TV call pop-up and Call again (spec `2026-12-04-tv-call-popup-design.md`) |
| Dec 4 | Queue: Mark as last game, auto-replace in lined-up and called matches (spec `2026-12-04-queue-last-game-design.md`) |
| Dec 5 | TV display Auto court layout: 2 side by side, 4 as 2x2, 3 and 5 as one column of wide rows (mockup `2026-12-04-tv-court-layout-mockup.html`) |
| Dec 5 | Queue Standings sheet and Show on TV (spec `2026-12-05-queue-standings-design.md`) |
| Dec 5 | Consignment profit card on Analytics overview; Store profit counts consigned items at the consignor price (spec `2026-12-05-consignment-profit-design.md`) |
| Dec 5 | Import venue data from one Excel template, and Delete all items (spec `2026-12-05-data-import-design.md`) |
| Dec 5 | Product sizes: stock per size, one POS tile with a size sheet, Add sizes in Menu, grouped Inventory, Mark all sizes in Consignment (spec `2026-12-05-product-sizes-design.md`) |

### Point of Sale, Orders, Shifts (`core`)
Menu with categories, modifier groups and options, packages (bundles), price change protected by the daily PIN (`priceLog`), cash and GCash/Maya with reference, receipt, orders with void, cash-drawer shifts with Z-report. Staff need an open shift to sell.
- **Sizes:** each size is its own product ("Group – Label") with optional `variant: { group, label }`; same group + category show as one POS tile with a size sheet (`groupVariants`, `variants.ts`), one Inventory group row, and "Mark all sizes" in Consignment. Stock and consignment stay per product. Spec: `2026-12-05-product-sizes-design.md`.

### Accounts, Membership, Loyalty
- **Accounts:** customer accounts with credit limit, Charge (pay later), receive payment, settle and reverse, merge accounts. "Same person" hints link a sign-up to an existing account (by mobile, email, Reclub ID or exact name). Cashiers mark "Same person" or "Not the same", managers can Merge, and Accounts has a "To merge" filter.
- **Membership:** plans, Member IDs, member prices, renewals, dues payments.
- **Loyalty Points:** a stamp card per account. Each paid Open Play earns a stamp (cash, GCash/Maya, account credit; not free passes or vouchers). A full card (default 10) generates a one-use `LP-` voucher. Stamps are counted from orders marked `loyalty: true`, not from a counter. Settings in `settings/main` (`loyaltyEnabled`, `loyaltyEvery`, `loyaltyVoucherDays`).

### Open Play, Queuing, TV display
- **Open Play:** sessions come from the venue's Reclub club link (Settings › Open Play) through the Worker. Records payments, free passes, credit, settle later, and check-in with level.
- **Queuing:** the V1 matchmaking engine (`packages/shared/src/queue/`). One device is set as "This device runs the queue" and publishes the display. A game can move to a free court or swap courts with another game (icon next to the court name); players and timer go with it, and a closing court left empty closes. Next matches are assigned to a free court the staff picks. Game timers count up; timed games show "of N min", turn amber 3 minutes before and red past the limit (staff and TV). While matchmaking is stopped, **Cancel or recall** cancels lined-up matches (or also called ones; or also brings Rest/Hold players back), with games playing left alone, and **Make a match** lets staff pick 4 players (first 2 = team 1) as a `manual: true` match first in line. Manual matches skip level and team-mode checks, so resuming matchmaking keeps them. **Mark as last game** (player sheet, while waiting or playing) makes the player Left when their next or current game ends; a "Last game" chip shows on the Queue page (`queuePlayers.lastGame`). **Auto-replace:** while matchmaking runs, a player who is Left, Resting, On hold or no longer checked in, in a lined-up or called match, is replaced by the top pick of the Replace ranking. A called match is then called again (TV pop-up). If no one fits, the match is cancelled. Each replacement is logged. **Standings** (Queue page, shown when Record results is on): this session's ranking so far from games with a result (most wins, then fewer games; ties share a rank), with W–L, games and win %. Games without a result count for nobody. **Show on TV** puts the top 10 on the TV for 20 seconds (`openPlayActive.boardUntil`; the queue device adds `board` and `boardUntil` to `public/display`). Call pop-ups still show over it.
- **TV display:** `/{venue}/display`, no sign-in. When a match is called (auto or by staff), the TV shows a 6-second "Now calling" pop-up: court number and players. Several calls show one after another. It is driven by each court's `calledAt` in `public/display`, so the TV needs no extra reads, and a TV that loads or reconnects doesn't replay old calls. **Call again** on a called court (Queue page) stamps a new `calledAt` and shows the pop-up again. The button rests 5 s after a tap. TV settings has "Pop-up when players are called" (`public/tv.callPopup`, on when missing). **Court layout Auto:** 2 courts side by side, 4 courts 2 by 2, 3 or 5 courts one column where each court is a wide row (court and timer, team 1, vs, team 2); other counts fit the screen. With 2 courts the names are bigger. Rows and Columns are unchanged.
- **Open Play analytics:** a per-session report (fair play, level match, courts and hours, retention) plus date-range trends and suggestions backed by numbers. End session auto-checks-out players and shows a short summary. Reports are computed when opened, from events stored on `queueMatches`, `queuePlayers`, `openPlayActive`, `openPlayPaid`.

### Court Bookings and public booking
- POS court-time picker; day, list and month views; reserve, move, approve, pay; schedule blocks (stored in `settings/public`). One document per court-hour (and coach-hour, in `busy`) prevents double booking.
- **Public booking page** `/{venue}/book` (module `publicBooking`): steps Time → Details → Payment → "Booking request sent". Limits: 4 hours for a single court, 8 court-hours per request. Venue theme in `settings/public.bookingPage` (6 presets or a brand color, headline, phone), images in `bookingMedia/{logo|hero|bg}`. Also offers coaching packages with a coach picker when coaches are bookable.
- Lost bookings (declined, expired and so on) go to `bookingLost` for analytics.

### Coaches (`coaches`)
- A coach is a staff login with role `coach` plus a coach profile (`coaches`, public part in `coachPublic`). Coach logins have their own license limit.
- **Availability:** whole-hour ranges on chosen weekdays, from a start date to an optional end date, with per-day edits. Each range is Auto-accept or Needs my confirmation. Admins can edit any coach's availability.
- **Requests:** bookings inside auto-accept hours are confirmed right away. Others are `pending` until the coach (or staff, "Approve for coach") answers. Nothing expires or auto-confirms. Declining a booking that already has a GCash payment flags it for refund.
- **Coaching packages:** the coach fee is set per package in Menu, so package price = components + coach fee. A venue can set a fixed venue charge per coaching hour that is deducted in payouts. Payouts list booked sessions that have no order yet (they can't be paid until there is one).
- **Upcoming** (first Coaches view): booked and waiting sessions for the next 14 days, grouped by day, finished ones dropped. Uses the Availability permission.
- **Permissions** are split into four: Availability, Requests, Payouts, Coach profiles. Cashiers can get the first two.
- **Coach view** (web `/{venue}/coach`, and the Android app): Home (now/next, requests, today, this week's expected earnings), Schedule, Requests, Availability, Earnings. Coaches never see client prices, other coaches, or whether a client paid.
- **Push:** the public booking page calls `/coach/notify` after saving a pending request. The Worker sends one Expo push to the coach's registered phones.

### Staff Schedule (roster) (`core`, tab `sched`)
Managers assign shifts (half-hour steps within operating hours, stored as minutes since midnight) with optional per-venue **duty roles** (colored labels, not permissions). Repeat on weekdays for up to 12 weeks (200 shifts per save), linked by `groupId` and editable as this shift / this and following / whole group. Overlaps warn but never block. Week, month and day-timeline views (overlap lanes, coverage strip). Everyone can view; coaches don't see the tab. Collection `roster` (not `shifts`, which is the cash drawer).

### Payroll (`payroll`)
- **Hours** (tab `a_pay`): per person and pay period (semi-monthly or weekly), as time entries (`manual`, or copied from the staff Schedule with "Copy from schedule", which skips shifts already copied). Entries have a break; edits keep a history with a reason. Staff and coaches without a login are both paid from here.
- **Pay rules** (settings tab `a_payset`): hourly rate and rest days per person, with multipliers for rest day, special and regular holidays, overtime after 8 paid hours, and night shift (10 PM to 6 AM). Defaults are the DOLE rates; the PH holiday list for 2026 and 2027 is built in and editable. Rates are copied into each run line, so later changes never rewrite old payslips.
- **Runs:** a period has one draft run (adjustments such as a cash advance are typed per person), then **Finalize**: it locks the entries (`runId`), writes the lines, and creates one unpaid expense per person with net pay above zero (category Payroll, `source: "payroll"`) to pay from Expenses. No expenses are made when the Expenses module is off or the user isn't admin, owner or superadmin; the hours still lock. Payroll expenses can't be voided from Expenses ("Void it from Payroll."). **Void** (with a reason, needs Expenses access) frees the entries and voids the expenses; it is refused once any pay is paid out. Entries in a final run can't be edited.
- **Who sees pay:** payroll expenses are visible to anyone who can open Expenses (admins have it hidden by default), and their payments show in the ledger as "Payroll, <period>" without the person's name. The audit log records who changed a rate or finalized a period, never the amounts.
- **Payslips:** printable per person from a final run. Staff get a **designation** (job title, Staff page) that shows on the payslip.
- **Permissions:** `a_pay` (hours, runs, payslips) and `a_payset` (rates, multipliers, holidays), both under module `payroll`; owners and superadmins by default, other roles hidden until the owner grants them in Permissions. Rules gate writes by license.
- **Manual steps:** deploy the rules and the Worker (§7), and add module `payroll` in the Licensing Console for each client that buys it.

### Consignment (`consignment`)
- **What it is:** goods other people leave to sell. Each consigned product has one consignor and a fixed **consignor price** (`consignItems/{productId}`, never on the public `products` doc). Nothing is owed until it sells. Spec: `docs/superpowers/specs/2026-12-04-consignment-design.md`.
- **Ledger:** every sale, void, delivery, pull-out and damage writes one `consignMoves` doc. Sales Record adds `sale` lines in the same batch as the order (the order keeps a `consign` snapshot, so a void reverses the same price, offline too). Sale/void lines are written whatever the license state, so sales never fail. The rules check the order is created (or voided) in the same batch. Damaged or lost items are paid by the venue at the consignor price.
- **Who sees prices:** consignor prices are hidden in the cashier UI, but staff devices load `consignItems` (needed to record sales offline). The rules keep them away from the public.
- **Tabs:** POS `cons` (consigned stock, record a delivery) and admin `a_cons` (consignors, items and prices, stock moves, pull-outs, damage, payouts, statements). `a_cons` is managers only (admin, owner, superadmin) whatever the matrix says.
- **Payouts:** pick a consignor and an "up to" date, tick lines, add adjustments, save a draft or **Finalize**. Finalize stamps `payoutId` on the lines and creates one unpaid expense (category "Consignment payouts", `source: "consign_payout"`) to pay from Expenses. A line is "for payment" until that expense is fully paid. With Expenses off, the payout counts as paid. Consignment expenses can't be edited or voided from Expenses ("Void it from Consignment."). Voiding a payout is refused once any of it is paid.
- **Statement:** per consignor and period, print or save as PDF. Shows the consignor price only, never the selling price.
- **Analytics:** Overview has a "Consignment profit" card for managers (per consignor: sold, sales after discounts, consignor price at the time of sale, profit, margin; damaged or lost items not included). Store profit costs consigned items at their consignor price. Built from the orders the overview already loads (`consignProfit`, `order.consign`). Spec: `2026-12-05-consignment-profit-design.md`.
- **Elsewhere:** Dashboard shows "owed to consignors" (owed plus for payment) to managers. Menu shows "Consigned by X". Inventory hides Restock and Adjust for consigned items. Data download has a Consignment set.
- **Manual steps:** deploy rules and indexes (`cd firebase`, then `firebase deploy --only firestore`), and add module `consignment` (name "Consignment") in the Licensing Console, then to each client that buys it. No Worker deploy.

### Inventory, Expenses, Ledger
- **Inventory:** stock, restocks, suppliers, adjustments, stock history (`stockMovements`, needs its index).
- **Expenses:** bills, recurring expenses, payments.
- **Ledger:** money accounts, entries, openings, reimbursements.

### Dashboard and Analytics
- **Dashboard:** today at a glance.
- **Analytics** tabs on one page, each with its own module: Overview, Open Play, **Business Owner** (profit after all costs, EBITDA, depreciation, goals, court use), **Investors** (shares, capital, payouts, payback, ROI; the owner's view, shared by PDF, with no investor login), **Growth** (customers, pricing, findings). Export PDF on every tab.
- **Investor module** (admin tab): investors, capital, payouts (the owner decides each amount), assets, loans, taxes, goals, venue facts.

### Sign-up page (`/join`)
Public first-visit form, off until a manager turns it on (Settings › General › Sign-up page). Phone mode, or tablet mode (`?tablet`, clears itself). It collects name, nickname, mobile or email, Reclub username, DUPR ID, level, play preference and source. It shows a Data Privacy Act (RA 10173) notice using the venue's DPO details, and has a marketing opt-in that is never pre-ticked. It creates a walk-in account (`signup: true`). The rules allow create-only with an exact field set.

### Staff and Data
- Staff logins: create, edit, turn off. A superadmin can delete a turned-off login, which frees the email, Google sign-in and username and keeps a tombstone for history. Google account linking is supported.
- Audit log of sensitive actions.
- Data: Excel download (exceljs); owners can delete test data, including "Delete all items" (menu, stock history and all consignment).
- **Import venue data** (Settings › Data): one Excel template (Items, Options, Consignment, Coaches, Accounts), prefilled with the venue's data; upload → preview (new / update / unchanged / error per sheet) → import. Matching names (accounts: mobile) update instead of duplicating. Planner `planImport` (`importer.ts`), file I/O `importFile.ts`, writes `importRun.ts`. Coaches go through `/coach/create` (coach limit). Spec: `2026-12-05-data-import-design.md`.

## 6. Data model (POS project)

Everything lives under `companies/{tenant}/`:

| Area | Collections / docs |
|---|---|
| License and settings | `license/current`, `settings/main`, `settings/public` (public-readable: schedule, booking page, join toggle), `secrets`, `counters`, `daily` |
| Payroll | `payroll/settings`, `payRates/{personId}`, `timeEntries`, `payrollRuns` |
| Staff | `staff/{uid}` (optional `designation`), `auditLog`, `roster`, `dutyRoles`, `usage` |
| Sales | `orders`, `shifts`, `settlements`, `priceLog`, `products`, `categories`, `modifierGroups` |
| Customers | `customers`, `memberships`, `membershipPlans`, `duesPayments`, `vouchers`, `voucherUses` |
| Open Play and queue | `openPlayActive`, `openPlayPaid`, `openPlayManual`, `queuePlayers`, `queueMatches`, `queueLogs`, `public` (display feed) |
| Bookings | `courtBookings`, `busy`, `bookingMedia`, `bookingLost` |
| Coaches | `coaches`, `coachPublic`, `coachAvailability`, `coachBookings`, `coachEarnings`, `coachPayouts`, `payouts` |
| Consignment | `consignors`, `consignItems/{productId}`, `consignMoves`, `consignPayouts`; orders get an optional `consign` snapshot |
| Stock and money | `stockMovements`, `restocks`, `expenses`, `recurringExpenses`, `expensePayments`, `ledgerAccounts`, `ledgerEntries`, `ledgerOpenings` |
| Investor and reports | `investors`, `capital`, `assets`, `loans`, `taxes`, `reports` (monthly summaries), `reportFlags` |

Money is stored in **centavos** (integers). Dates are Asia/Manila `YYYY-MM-DD`. The licensing project holds products, packages, clients, subscriptions (per product: package, status, limits, per-module grants with source `package|addon|free` and expiry), payments and its own `auditLog`. Its RTDB holds device sessions.

## 7. Setup (one time)

Free plans throughout. Run commands from `cms/` unless a step says otherwise.

### Tools
Node.js 22+, Java 21 (Firestore emulator for rules tests), Firebase CLI (`npm install -g firebase-tools`, then `firebase login`), a Cloudflare account, a Google account with access to `picklepos-1da7b`.

### 1. Install and test
```
npm install
npm test
```
Demo mode needs no Firebase: `npm run dev -w app -- --mode demo` → `http://localhost:5173/pos` (TV: `/pkl/display`). Console demo: `npm run dev -w console -- --mode demo`.

### 2. Licensing project (`pm-licensing`)
In the Firebase console: Add project `pm-licensing` (Analytics off) → Firestore (production, `asia-southeast1`) → Realtime Database (Singapore, locked; copy its URL) → Authentication → Google → enable → register a Web app "Console" (copy its config) → Service accounts → generate a private key (keep it outside the repo; `service-account*.json` is git-ignored). Generate a service-account key in `picklepos-1da7b` too. A `picklepos-dev` project is recommended for testing.

### 3. Rules and indexes
```
cd firebase
cp .firebaserc.example .firebaserc
firebase deploy --config firebase.licensing.json --project licensing --only firestore,database
firebase deploy --only firestore --project pos-dev     # try on dev first
firebase deploy --only firestore --project pos         # live: rules + indexes
```
Wait for the indexes (such as `stockMovements`) to show "Enabled". The POS rules replace V1's but keep V1 staff working. Check them first with `npm run test:rules` (from `cms/`).

### 4. Platform Worker (`pm-platform`)
Deploy it by hand, because it holds the secrets:
```
cd worker
npx wrangler login
npx wrangler secret put LICENSING_SA      # whole pm-licensing service-account JSON
npx wrangler secret put POS_SA            # whole picklepos service-account JSON
npx wrangler secret put OWNER_SETUP_KEY   # long random text, 12+ chars
npx wrangler deploy
```
`wrangler.toml` vars: `LICENSING_DB_URL`, `PRODUCTS` (`{"pos": {"projectId": "picklepos-1da7b", "saSecret": "POS_SA"}}`), `ALLOWED_ORIGINS` (cms., console., staging-cms. and localhost:5173/5174). Opening the Worker URL should return `{"service":"pm-platform","ok":true}`.

### 5. Env files
- `app/.env` (from `app/.env.example`): POS Firebase web config, `VITE_API_BASE` (Worker URL), `VITE_LICENSING_API_KEY`, `VITE_LICENSING_PROJECT_ID`, `VITE_LICENSING_DATABASE_URL`.
- `console/.env`: pm-licensing web config and DB URL, `VITE_API_BASE`, `VITE_APP_URL=https://cms.picklemanage.app`.
- `coach-app/.env`: `EXPO_PUBLIC_*` POS Firebase config and `EXPO_PUBLIC_API_BASE`.

### 6. Owner setup
1. Open the Console and **Sign in with Google** → **Finish owner setup** → enter `OWNER_SETUP_KEY`.
2. Delete the key: `cd worker && npx wrangler secret delete OWNER_SETUP_KEY`.
3. **Products & modules → Add PicklePOS** (seeds every module). Existing catalogs need new modules added by hand (for example `loyalty`, `ownerAnalytics`, `investor`, `growth`).
4. **Packages → New package** (for example *POS Basic*: Core + Accounts; *POS Pro*: everything).
5. **Clients → New client**. The venue code must match the V1 company id (`pkl` for your own venue).
6. Open the client → **Assign a package**. This writes the license and refreshes every staff login.
7. For a new client: **Create first login**, then send them the app link, venue code, username and password.

### 7. Hosting (Cloudflare — live)
All sites build from the `pm-products` GitHub repo through Cloudflare Workers Builds (full table in the root `README.md`):

| Worker | Root | Build | Deploy | Domain |
|---|---|---|---|---|
| `pm-cms` | `cms` | `npm ci && npm run build -w app` | `npx wrangler deploy --config app/wrangler.jsonc` | `cms.picklemanage.app` |
| `pm-console` | `cms` | `npm ci && npm run build -w console` | `npx wrangler deploy --config console/wrangler.jsonc` | `console.picklemanage.app` |
| `pm-cms-staging` | `cms` | same as `pm-cms` | `... --name pm-cms-staging` (branch `staging`) | `staging-cms.picklemanage.app` |
| `pm-platform` | — | — | `npx wrangler deploy` by hand from `cms/worker` | `*.workers.dev` |

Each build Worker needs `NODE_VERSION=22` and the `VITE_*` values from its `.env`. Add the domains to **Authentication → Authorized domains** in both Firebase projects (and to any API-key website limits). The app is a single-page app (`not_found_handling: single-page-application`).

**Branches:** work on `staging` → push (staging rebuilds) → merge into `main` → push (production rebuilds).

**Netlify is retired** for CMS. The leftover `app/public/_redirects`, `console/public/_redirects` and `netlify.toml` files can be deleted once the Netlify sites are switched off. Cloudflare ignores them.

### 8. Coach Android app
```
cd coach-app
npm install
npx expo start                         # dev
npx eas-cli@latest build --profile preview      # installable APK
npx eas-cli@latest build --profile production   # Play Store bundle
```
Package `com.picklemanage.coach`. Push needs `google-services.json` (Firebase Android app with FCM; keep it out of git) and the EAS project. Read `coach-app/AGENTS.md` before touching Expo APIs.

## 8. Monitoring and limits

**Token monitoring:** `npx wrangler secret put USAGE_SYNC_KEY` (24+ chars) and deploy. Create `cms/.env.usage` with `PM_API_BASE` and `PM_USAGE_KEY`, then run `npm run usage:sync` regularly (`npm run usage:preview` shows the counts without sending). Firebase usage needs the Cloud Monitoring API on in both projects and **Monitoring Viewer** for the Worker's service account. Dollar values are at API list prices (`packages/shared/src/usage.ts`), not an invoice.

**Free-plan limits:**
- 100 simultaneous device connections across all clients (Console → Devices & system). Upgrade only `pm-licensing` to Blaze before you reach it.
- The POS Firestore quota is shared by every client: about 50k reads and 20k writes a day, resetting around 4 PM Philippine time.

## 9. Standalone client pages (`client-template/`)

For clients who host their own booking or TV pages. Copy the folder, edit `config.js` (SDK address, tenant, Firebase web config, which pages are custom), and upload it to any HTTPS host. Custom designs go in `custom/*.html` with `pages: { booking: "custom/booking.html" }`.

SDK (`pmReady.then((PM) => ...)`):
- `PM.booking.watch(date, cb)` → `status` is `loading | not-found | error | ready`. When ready, it returns `venue, note, date, courts, price (centavos), maxHours, gcash, slots[]` (`court, hour, state: free|taken|event|past, reason`).
- `PM.booking.send({ date, slots, contact: { name, phone, email?, note? }, payment: "venue"|"gcash", reference? })` → a promise. On failure, show `error.message`.
- `PM.display.watch(cb)` → `loading | error | idle | needs-reload | live`.
- `PM.format.peso`, `PM.format.hour`, `PM.format.day`, `PM.levels`.

Rules: render customer text with `textContent`, never `innerHTML`. `npm run build -w app` builds `/sdk/v1` and `/sdk/demo`. **Never break `/sdk/v1`**: make `/sdk/v2` instead.

## 10. Onboarding a venue (cutover checklist)

Do one venue at a time. It's reversible: staff just use the other link.

**Before the first venue:** deploy the rules and indexes, the Worker and the sites. Create the client, assign a package, and check that `companies/{venue}/license/current` exists. Sign in once as the venue owner (V1 accounts get claims on first sign-in).

**Per venue:**
- [ ] Settings › Data › Import: download the template, fill in (or have the venue fill in) Items, Options, Consignment, Coaches and Accounts, upload, check the preview, import
- [ ] Settings › Open Play has the Reclub club link
- [ ] Settings › General: the courts count matches the license (bookings, queue and the public page use the smaller of the two)
- [ ] Menu: an "Open Play" product with session options ("morning", "evening 1"…)
- [ ] Menu: a "Court Rental" product; coaching packages include it and carry a coach fee
- [ ] Coaches: profiles and logins created, availability set
- [ ] Court Bookings › Schedule: opening hours and blocks
- [ ] Settings › General: daily PIN generated; sign-up page and DPO details if used
- [ ] Staff can sign in with the venue code; the device limit behaves
- [ ] TV opens `/{venue}/display`, and one device runs the queue
- [ ] `/{venue}/book` shared (needs `publicBooking`)

**Parity run (one day side by side):** sell, void, charge, settle, reverse, renew a membership, record Open Play (cash, GCash, free pass, credit, settle later), check in and out, run the queue, book and pay court time, reserve and move, approve an online booking, restock, adjust stock, add and pay an expense, finalize a coach payout, close the shift. Compare the Z-report, Dashboard and Analytics with V1.

**Known gaps (V1 still covers them):** voiding an Open Play order whose slot was later cancelled and credited; a date and hour picker for coach-only items with no court time; V1's net worth view.

**Rollback:** tell staff to use the V1 link. No data moves.

## 11. Troubleshooting

| Problem | Check |
|---|---|
| "App not configured" screen | `app/.env` or `console/.env` missing or empty |
| Rules won't compile | Run `npm run test:rules` (needs Java). Don't deploy until it passes. |
| "Permission denied" on a page | Rules deployed? Module in the client's package? Claims refreshed (sign out and in)? |
| Empty stock history / Payments list error | The Firestore index is still building, or not deployed |
| No Open Play sessions | Reclub link in Settings › Open Play; the Worker is reachable |
| TV display frozen | One device must have "This device runs the queue" on |
| Staff can't sign in | Venue code; package assigned; device limit |
| "Account not activated for V2" | The login has no claims: assign the package or refresh claims |
| Worker call blocked (CORS) | The origin must be in `ALLOWED_ORIGINS`; redeploy the Worker |
| Coach gets no push | Coach signed in on the app (token saved)? `coaches` module active? Request actually `pending`? |

## 12. Design docs

Specs (`docs/superpowers/specs/`): licensing service, V2 architecture, booking page redesign, analytics tabs, loyalty points, open play analytics, coaches availability, join page, coach packages/home/permissions, shift schedule, staff delete. Plans for each are in `docs/superpowers/plans/`. The architecture spec also refers to V1's `POS_*.md` feature specs in the old PicklePOS repo. Visual rules: `cms/.ux-profile.md`.
