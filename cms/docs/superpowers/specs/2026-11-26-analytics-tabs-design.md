# Analytics tabs (Business Owner, Investors, Growth) and Investor module: design

Date: 2026-11-26. Status: waiting for owner approval. Nothing is built yet.
Mockup: `2026-11-26-analytics-tabs-mockup.html` (same folder). Source of the needs: `pm-ccpc/ANALYTICS_GAP_ASSESSMENT.md` (67 items, three personas).

## Why
The venue owner needs to see the numbers that three kinds of people ask about: the owner running the venue, the investors who put money in (or might), and a business consultant looking for growth. Today Analytics has an Overview and an Open Play report. Many of the 67 items have data but no view, and 14 have no data at all.

## Goals
1. Three new Analytics tabs: **Business Owner**, **Investors**, **Growth**. They sit next to Overview and Open Play, on the same page.
2. Each tab has its own license module. A tab whose module is absent is hidden.
3. A new **Investor module** (admin tab) where the owner records what the POS can't know: investors, capital, payouts, assets, loans, taxes, goals and venue facts.
4. Fix the data gaps so the tabs show real numbers, not guesses.
5. **Export PDF** on every Analytics tab, so the owner can share a report.
6. Copy in English. Plain words, but it should read as expert: "Profit after all costs", "Operating profit (EBITDA)", "Wear on courts and equipment (depreciation)".

**Non-goals:** investor logins or an investor role; automatic profit-sharing rules ("40% of profit every quarter"); dynamic or peak pricing; staff timesheets and productivity; branch comparison; auto-emailed reports; ML models; a public API.
**Would make it a failure:** numbers that disagree between tabs for the same range; estimates shown as facts; a tab that costs tens of thousands of reads each time it opens; investor ownership leaking to staff who shouldn't see it; customer charts that look precise when most sales have no customer.

## Decided by the owner
- No investor login. The Investors tab is the owner's view of what investors ask about, shared by PDF.
- It covers both current investors (shares, capital, payouts) and a pitch view (payback, ROI, growth).
- Payouts: the owner decides the amount each time. The system records them, and does not compute what is "due".
- Each tab is a separate license, but they share one Analytics page.
- Build all three tabs and the Investor module, as in the mockup.

## Approaches (for loading long ranges)
- **A. Compute from raw data each time the tab opens**, like Overview. Simple, but 12 months of a busy venue is tens of thousands of reads per open.
- **B. Monthly summaries. Chosen (my call, the owner handed over the how).** When a closed month is needed and has no current summary, the app computes it once from raw data and saves it to `reports/m_YYYYMM`. The current month is always computed live. A 12-month view reads about 12 small docs plus this month's raw data.
- **C. Running counters updated on every write.** Dropped: every sale, void and expense path would change, and counters drift.

## Build order
Each phase ships on its own and is useful alone.
1. **Data capture fixes** (Bookings, POS, Menu, Accounts, schedule).
2. **Investor module** and **monthly summaries**.
3. **Business Owner tab** and PDF export.
4. **Investors tab.**
5. **Growth tab.**

---

## 1. Licensing and access

| Tab | Module | Notes |
|---|---|---|
| Overview | `analytics` | Unchanged |
| Open Play | `openPlay` + `queuing` | Unchanged |
| Business Owner | `ownerAnalytics` (new) | |
| Investors | `investor` (new) | Also unlocks the Investor module admin tab |
| Growth | `growth` (new) | |

- Add the three ids to the POS module list in `packages/shared/src/permissions.ts` (`["ownerAnalytics", "Business Owner analytics", ...]`, etc.) and to the licensing catalog. Module ids never change once used.
- The Analytics admin tab (`a_an`) shows when **any** of `analytics`, `ownerAnalytics`, `investor`, `growth` is present. Today `TAB_MODULE.a_an = "analytics"`; change the tab check to "any of these". The first tab shown is the first licensed one in order.
- Expired module: the tab stays visible and read-only (view and export). Building a missing monthly summary still runs, since it only reads raw data and writes a derived cache.
- New admin tab `a_invr` **Investors** (icon `handshake`), module `investor`, placed after Ledger.
- **Who sees what (decided by the owner):**
  - **Venue costs** (`assets`, `loans`, `taxes`, `settings/goals`, `openedOn`) can be read by any admin with one of the four analytics modules, so profit, EBITDA, payback and ROI work for everyone with Analytics access. Only the owner writes them.
  - **Ownership** (`investors`, `capital`, `payouts`) can be read only by the owner, or by admins when `settings/main.investorAdmins == true` (Venue facts › "Let admins see who owns what"). Only the owner writes it.
  - Payback and ROI need the total capital, which comes from `capital`. So the owner's writes to `capital` also keep a non-personal total at `settings/goals.capitalTotal` (and the date it was last changed) in the same batch. Admins read that total, never the per-investor rows. Payouts in cash position appear for admins as one "Investor payouts" total, from the same doc's `payoutsByMonth` map.
  - An admin without the flag sees the Investors tab with no Ownership table or "Show ownership" switch, and sees the Investor module tab without the "Investors and payouts" section.
- The `reports` rule widens from `has(c,'analytics')` to any of the four analytics modules.

## 2. Data capture fixes (phase 1)

### 2.1 Lost bookings
A court booking's doc id is its slot (date, hour, court), and its existence blocks the slot, so a cancelled booking can't stay in `courtBookings`. Instead:

- New collection **`bookingLost`**. One doc per cancelled, declined or turned-away run: `{ kind: "cancelled" | "declined" | "turned_away", date, dateKey, hour, hours, court|null, courts?: number (turned_away), customerId|null, customerName|null, source: "walk-in" | "online" | "phone", reason|null, leadHours (start time minus now, can be negative), value (court rate × hours at that hour, centavos), orderId|null, at, by, byName }`.
- `drop(L, why)` writes one `bookingLost` doc in the same batch, then deletes as today. Cancel asks for an optional reason (chips: "Rain", "Customer cancelled", "Double booking", "Other").
- Decline of an online request writes `kind: "declined"` with its reason.
- **Turned away:** a "Log turned away" action in the Bookings day view: date, hour, how many courts, optional name. For walk-ins and calls that couldn't be fit.
- **No-show:** a booking whose start has passed gets a **No-show** action. It sets `noShow: { at, by, byName }` on each of its `courtBookings` docs (the slot stays, since the time is past) and audits it. Undo is allowed the same day.
- A late cancellation is one with `leadHours < 24`.

### 2.2 Closure reasons
`Block` and `OnceBlock` gain `reason?: "rain" | "repair" | "event" | "private" | "other"`. The block editor shows reason chips, defaulting to the label's best match or "other". Rain and repair count as **closed** hours in lost time. Event and private don't (they are planned use). Capacity math already skips blocked hours, and stays as is.

### 2.3 Card payments
Add the `card` payment method with a required reference (approval code or last 4 digits). It is handled like `gcash_maya` everywhere that method appears: `buildOrder`, shift totals (non-cash), the receipt, `payKind`, the PaymentSheet, OrderPaySheet, settlements and Ledger mapping. Card settles to a Ledger account picked in Settings › Payments (like GCash). Off by default: Settings toggle "Accept card".

### 2.4 Customer at checkout
- PaymentSheet gains an optional **Customer** field: type a phone or name. It matches an existing account by phone (exact) or name (pick from results). "Add as new" creates a light account `{ name, phone, light: true, source }`.
- Light accounts show in Accounts with a "Walk-in" tag. They can't charge to account or carry a credit limit until edited into a full account.
- **Where they heard about us:** an optional `source` on every new account: Friend, Facebook, Instagram, TikTok, Reclub, Walked by, Event, Other.
- Nothing becomes required. A Settings toggle "Ask for a customer at checkout" makes the field show expanded instead of collapsed.

### 2.5 Price history
When a product's `price` changes in MenuPage (or MembershipPage), write `priceLog` `{ productId, name, categoryId, from, to, at, by }` in the same save.

### 2.6 Income streams
`STREAMS` grows from 4 to 6: add `mem` "Membership" (`#8b5cf6`) and `ev` "Events and tournaments" (`#db2777`).
- `streamOf` maps membership products (the membership category) to `mem` instead of Store.
- Categories gain `stream?: "events"`, set in Menu › category › "Count as events income". Those lines map to `ev`.
- Overview picks up the two new streams automatically.

### 2.7 Things derived, not stored
- **Steady income** = membership income + court bookings by customers with 3+ bookings in the previous 60 days. Everything else is one-off.
- **New vs returning player** = first order or Open Play slot ever for that customer id.

## 3. Investor module (phase 2)

Admin tab **Investors**, with a left list of sections. On phones the list becomes a segmented row.

| Section | Collection | Fields | Notes |
|---|---|---|---|
| Investors and payouts | `investors` | `name, share (0–100), isOwner, note, active` | Shares must total 100%, or a warning shows (not a block) |
| | `capital` | `investorId, amount, date, note, status` | "Add capital". Several per investor. Void with a reason, never deleted |
| | `payouts` | `date, total, accountId, accountName, lines: [{investorId, amount}], note, status, voidReason` | "Record payout": total, Ledger account, split pre-filled by share (each line editable, lines must add up to the total). Writes a Ledger outflow entry ("Investor payout") in the same batch. Void reverses the entry |
| Assets | `assets` | `name, category (Courts, Building, Lights, Equipment, Furniture, Tech, Other), cost, boughtOn, lifeMonths, disposedOn, accountId?` | Depreciation = cost ÷ lifeMonths per month, from the month after `boughtOn` until fully spent or disposed (straight line, no salvage). Optional "Paid from account" writes a Ledger outflow; leave it blank for assets bought before opening |
| Loans | `loans` | `lender, principal, ratePct (yearly), startOn, termMonths, note` | Monthly payment and interest come from a standard amortization schedule, labeled est. Optional "Paid early" entries reduce the balance |
| Taxes | `taxes` | `month (YYYY-MM), amount, kind (Percentage tax, VAT, Income tax, Local), note` | |
| Goals | `settings/goals` | `monthlyIncome, utilizationPct, marginPct` | Used as target lines and "goal" captions |
| Venue facts | `settings/main` | `openedOn, investorAdmins` (owner writes, like the rest of `settings/main`) | Start-up cost is the sum of assets bought on or before `openedOn` |

- All writes are audited like expenses.
- **Without the Ledger (my call):** when `ledger` is absent or not set up, "Paid from account" is hidden and payouts and asset purchases are recorded without a Ledger entry. Cash position then shows them as "out" from the module's own records.
- **Who writes:** only the owner (and superadmin) writes Investor module data, since payouts write Ledger entries and Ledger account rules are owner-only. Admins only read it, as §1 allows.
- Don't put loan payments, taxes or investor payouts in Expenses. The Investor module shows this hint, and the Expenses category list doesn't offer them.

## 4. Monthly summaries (phase 2)

- `reports/m_YYYYMM` holds one month, computed by a pure `buildMonth(raw)` in `packages/shared`: income by stream; sales count; collected by method; voids, discounts and refunds by cashier; restock spend; store COGS; expenses by category; court capacity and booked hours by weekday × hour; lost hours by kind and value; closed hours; Open Play sessions and players; per-customer `{ visits, spend, firstSeen, streams }`; top items by qty and sales; voucher and discount uses by name with value; product pair counts (top 50).
- Saved with `v` (schema version) and `builtAt`. A summary is **current** when `v` matches and it isn't `stale`.
- **Granularity (my call):** the summary keeps daily buckets so any range can be cut exactly, with no raw reads for closed months: income by day × stream, income by day × hour, booked and open court-hours by day × hour, lost hours by day × kind, and per customer the list of visit dates with spend per date. RFM, cohorts, promo baselines and unusual days are all computed from these. Expected demand reads raw `courtBookings` for the next 7 days and the last 4 weeks, since it needs lead times. Size stays far under Firestore's 1 MB per doc for a single venue. If a month ever goes over 800 KB, the per-customer part splits into `reports/m_YYYYMM_c`.
- Writes dated in a closed month (order void, expense save or void, `bookingLost`, no-show) set `stale: true` on that month's summary in the same batch, if it exists. Investor module writes don't touch `reports`.
- A missing or stale month is rebuilt on open, showing "Updating 3 months…". If rebuilding fails, show an error and never treat the month as zero.
- A **Rebuild** item in each tab's ⋯ menu rebuilds every month in the range.
- Investor module data (assets, loans, taxes, capital, payouts) is small and read in full. It isn't summarized.

## 5. Shared rules

- Ranges and comparisons use Asia/Manila dates. Each tab shows "compared with" in words.
- Profit for these tabs: **Income** = non-void sales by the order's `dateKey`, the same as Overview, so the tabs never disagree for the same range (my call). **Operating costs** = store COGS + all non-void expenses. **Operating profit (EBITDA)** = Income − operating costs. **Net profit** = EBITDA − depreciation − loan interest − taxes. **Margin** = net profit ÷ income. Overview's cash-basis "Net cash" stays as is, and the two are labeled differently so they don't look like they disagree.
- Every estimate carries an `est.` tag. Every card has a "How it's counted" disclosure (click to open, not a tooltip).
- Every chart number can be tapped to open the matching Orders, Bookings or Expenses list filtered to it, where such a list exists (drill-down).
- Customer charts use only sales with a customer. Growth shows the data health banner above them, and below 40% they show "Not enough customer data yet" instead of the chart.
- Follow `.ux-profile.md`: current Analytics styling, sentence case, Material Symbols, AA contrast, 44px targets, usable from 375px, skeleton loading, "Try again" on errors.

## 6. Business Owner tab (phase 3)
Ranges: Today, This week, This month (default), Last month, Last 90 days, Custom. Compared with the period before and the same dates last year.

| Card | Content |
|---|---|
| Top numbers | Income (vs period before, vs last year), Profit after all costs (margin, vs goal), Courts used % (vs goal), Average spend per visit (income ÷ orders with a customer or Open Play slot) |
| What stands out | Up to 5 rule-based findings, worst first, each with a next step. Rules below |
| Where the money comes from | 6 streams: stacked bar plus rows with ₱ and share |
| Busiest times | Weekday × hour grid of booked share. Closed (rain/repair) cells hatched |
| Court time lost | Hours and ₱ for no-shows, late cancellations, closed for rain, closed for repairs, and turned away (count and ₱) |
| How people pay | Share of money collected by method |
| Players | First-timers vs came back; top 5 by spend with visits |
| Open Play queue | Average wait, games per player per week, players per session, from the Open Play report functions |
| Staff and shifts | Per cashier: sales, voids (count), discounts (₱), refunds (₱). Values above 2× the cashier average are amber |
| Store | Best sellers, running low (days of stock left at the 30-day pace), not moving (0 sold in 30+ days, with ₱ in stock) |
| Members to win back | Expiring in 30 days, or not seen in 21. Only with membership on |
| Coaches | Sessions and income per coach |

**Findings rules** (5 at most, each needs 14+ days in range):
- **Slow block:** a weekday-hour block of 3+ hours under 25% booked → "Try an off-peak rate or a daytime Open Play."
- **No-shows:** 5+ in range → their ₱ value, "Ask for a deposit on prime-time bookings."
- **Turned away:** 5+ turned away or declined for "full" → "Demand is there. Consider a higher peak rate."
- **Dead stock:** 3+ items with 0 sold in 30 days → "Bundle or discount them."
- **Below goal:** income or utilization pace under 90% of goal → how far behind, at the current pace.
- **Voids:** one cashier's voids or discounts over 2× the average and 5+ → "Review with them."

## 7. Investors tab (phase 4)
Ranges: Last 3, 6 or 12 months (default), Since opening. "Show ownership" switch, off by default.

| Card | Content |
|---|---|
| Payback band | Earned back (cumulative net profit since opening, before payouts) of capital put in; % recovered; projected payback month at the last 6 months' average net profit (est.); ROI per year = last 12 months' net profit ÷ capital; margin; income growth vs the same months a year before |
| Income and profit by month | Bars of income with profit inside, margin % above |
| From income to profit | Income → operating costs → EBITDA → depreciation → interest → taxes → net profit, each with a plain caption |
| Break-even | Court use needed to cover all monthly costs = (monthly costs − non-court income) ÷ (court income per booked hour × open court-hours). Shows the cushion against the current use |
| Each court-hour | Income per open court-hour, cost per open court-hour, and what's kept |
| Court use vs goal | Monthly bars with the goal line |
| Cash position | Per month: start, in, out (expenses, restocks, payouts, asset purchases), end. Start comes from Ledger balances when the Ledger is set up; otherwise "in minus out" only, labeled as such |
| Next 3 months (est.) | Low–high range: confirmed bookings and active memberships + the 8-week average of everything else ± its weekly spread |
| Steady vs one-off income | §2.7 |
| Player base | Active members and other active players (30 days), with change |
| Risks to watch | Top 10 customers' share of income; top coach's share of coaching; fastest-rising cost category (3 months vs the 3 before) |
| Events income | Shown in the income chart's stream split |
| Ownership | Only when the switch is on and the user may see investor data: share, put in, paid out, earned back % |

## 8. Growth tab (phase 5)
Ranges: Last 30 days, Last 90 days (default), Last 12 months, Custom. Compare with the period before or the same period last year.

| Card | Rule |
|---|---|
| Data health | % of sales (₱) with a customer; goal 80% |
| Why income changed | Price-volume-mix on order lines by product: volume = Δqty × old price; price = Δprice × new qty; mix = the remainder. Shown as a waterfall |
| Customer groups | Recency, frequency and spend scored 1–5 by quintile. Champions: R≥4, F≥4, M≥4. Loyal: F≥4. Promising: first seen in the last 60 days with 2+ visits. Slipping: F≥3 and no visit in 21+ days. Gone: no visit in 90 days. Each customer gets the first group that matches |
| Do new players stay? | Cohorts by first-visit month: % with any visit in month 1, 2, … (up to 6) |
| Player journey | Of first-time customers in range: joined Open Play, booked a court, became a member (any time after the first visit). Names the biggest drop |
| Likely to stop coming (est.) | Customers with 4+ visits whose days since their last visit are over 2× their usual gap. Shows a downloadable list (CSV) |
| Did the promos pay off? | Per voucher or discount name: uses, cost (value given), extra income = income in the promo's weekdays and hours minus the same weekdays and hours averaged over the 4 weeks before, and return = extra ÷ cost. Labeled est. |
| Price changes | From `priceLog`: qty and income in the 4 weeks before vs after |
| Buys extras with a booking | % of orders with a court line that also have a store line (same order, or same customer the same day); top 5 pairs |
| Where players come from | `source` split of new customers; cost to win one = Marketing expenses ÷ new customers; worth over a year = average spend of customers in their first 12 months (est. while history is short) |
| Unusual days | A day whose income is 40%+ off the average of the same weekday over the previous 8 weeks, with a likely cause (closure, event, rain block) |
| Expected demand next week (est.) | Per day: booked court-hours so far + the average extra booked by the same lead time in the last 4 weeks |
| Idle gaps | Single unbooked hours between two bookings on the same court |

## 9. PDF export
- **Export PDF** opens the browser's print dialog using a print stylesheet: Save as PDF works on every device and needs no library.
- Print adds a header (venue name, tab name, range, compared with, "Prepared on <date>"), hides the nav, chips and buttons, expands every "How it's counted", and avoids page breaks inside cards.
- The Investors tab's button is called "Export investor report". Ownership is included only when the switch is on.

## 10. Code layout
- `packages/shared/src/analytics/`: `month.ts` (`buildMonth`), `owner.ts`, `investor.ts` (payback, EBITDA, depreciation, amortization, break-even, forecast), `growth.ts` (PVM, RFM, cohorts, journey, churn, promo, elasticity, attach, anomalies, demand), `findings.ts`. All pure, with tests beside them.
- `app/src/data/reports.ts`: summary load, rebuild and stale marking. `app/src/data/investorWrites.ts`.
- `app/src/features/analytics/`: `AnalyticsPage` becomes a 5-option Segmented control (URL `?view=owner|investors|growth|openplay`), each new view lazy-loaded from `owner/`, `investors/`, `growth/`. Shared `parts.tsx` (Kpi, Card, How, Est, HBar, Stack, Heat, Waterfall), `print.css`.
- `app/src/features/investors/` for the admin tab.
- Edits: `bookings.ts` (drop, decline, no-show, turned away), the schedule block editor, PaymentSheet/order/shift/receipt (card, customer), MenuPage/MembershipPage (priceLog, category stream), `analytics.ts` (STREAMS, streamOf), `permissions.ts`, `firestore.rules` (new collections and the reports rule), `demo.ts` (12+ months of demo data for every new card).

## 11. Proof
- Tests first for every pure function: each findings rule just under and over its threshold, depreciation start and end months, amortization against a known schedule, PVM sums equal the total change, RFM edges, cohorts with gaps, payback with negative months, stale and current summaries, the card method in shift totals.
- Rules tests: `investors`, `capital` and `payouts` denied to admins unless `investorAdmins` is on; `assets`, `loans`, `taxes` and `settings/goals` readable by admins with an analytics module; every Investor module write denied to non-owners; cashiers denied everything.
- Every tab checked at 375px and 1280px with no console errors, including print preview. Full test suite and type check pass.

## Known limits
- Customer charts are only as good as how often staff attach a customer.
- History before phase 1 has no lost bookings, closure reasons, card payments, price changes or sources. Those cards say "Tracking started <date>".
- Seasonality needs 12+ months of data. Forecasts are ranges, not promises.
- The PDF look depends on the browser's print engine.

## My calls (the owner can change these)
Monthly summaries (B); `bookingLost` as a separate collection; no-show kept on the booking; late cancellation under 24 hours; rain and repair count as lost, event and private don't; card off by default; light accounts for walk-ins; the source options list; 6 streams with membership and events split out; Events as a category flag; steady income rule; straight-line depreciation with no salvage; loan interest by amortization; capital and payout totals kept on `settings/goals` for admins; monthly summaries with daily detail; income by order date; Investor module usable without the Ledger; EBITDA built on sales plus COGS plus expenses; every threshold above; print-to-PDF instead of a PDF library.
