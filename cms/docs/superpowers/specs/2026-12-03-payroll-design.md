# Payroll (hours, OT, holiday pay, payouts, payslips) — design

Drafted Dec 3, 2026. Mockup: `2026-12-03-payroll-mockup.html` (same folder). Approved by the owner in chat ("Approve design"), Dec 3, 2026.

## Why
Venues pay staff by the hour, plus coaches who take duty shifts (queueing, front desk). This pay is separate from their coaching fee. Today pay is worked out by hand, outside the system. The owner wants actual hours worked recorded, split into regular, overtime, and holiday hours, priced with each person's rate and multipliers, and turned into a payout and a payslip the same way Coach payouts work.

## Goals
- Each person on payroll (staff login or coach profile) has an **hourly duty rate** and **multipliers**. Multipliers default to PH Labor Code values, and a venue can change any of them, including to 1× (small venues exempt from holiday pay).
- Record **actual hours** as daily time entries (time in, time out, break), pre-filled from the Staff Schedule and corrected by a manager.
- The system splits each day itself into regular, OT, rest day, special day, regular holiday, and night hours, then computes pay.
- **Payroll run per pay period**: draft → finalize → one expense per person (category "Payroll"), paid in Expenses.
- A **payslip** per person per run: print or save as PDF.
- Permission-controlled, licensed as its own module.

## Non-goals (this version)
- **Government deductions** (SSS, PhilHealth, Pag-IBIG, withholding tax), 13th month, leave balances. These come later as a separate add-on; the payslip leaves room for them.
- **Time clock / kiosk punches** with photos. This is a separate module built next (see "Time clock hook").
- Staff seeing their own payslips in the app, emailing payslips.
- Daily or monthly salaried staff (hourly only).
- Shifts that start one day and end after 6 AM the next.

## Anti-goals
- Rates or pay visible to anyone without the Payroll permission. Cashiers, stackers, and coaches never see anyone's rate, including other coaches' rates.
- A finalized payroll that changes on its own when a time entry is edited later.
- Silent rounding that takes money from workers. Minutes are paid exactly.
- Hard-coding PH multipliers so a venue can't change them.
- Mixing coaching fees into payroll. Coaching stays in Coaches › Payouts.

## Approaches (owner picked A)
- **A. Daily time entries (chosen).** One record per person per day with in/out times. The system classifies OT and holidays. "Copy from schedule" pre-fills it, and the future time clock writes the same record, so nothing is reworked later.
- B. Period totals typed by hand (reg/OT/holiday hours). Fastest, but the manager does the math, nothing can be checked per day, and the time clock would need a second data shape.
- C. Person × day hours grid. Quick to type, but there are no in/out times, so no night differential and nothing to match against clock punches later.

## Decisions
1. **Module `payroll`** (new code, never renamed). Console catalog line: "Payroll — Hours, overtime, holiday pay and payslips". Existing clients get it added by hand.
2. **Two new tabs, both licensed under `payroll`:**
   - `a_pay` "Payroll" (admin nav, icon `request_quote`): time entries, runs, payslips.
   - `a_payset` "Payroll" in Settings (icon `request_quote`): venue multipliers, pay period, holidays, per-person rates.
   - Defaults: owner and superadmin **edit**. Admin, cashier, stacker, and coach **hide**. The Permissions matrix can raise any role (e.g. admin view of `a_pay` to enter hours). *(my call: pay is confidential, so admin starts hidden)*
   - Expired license = view and print payslips, no writes (`access()` + rules).
3. **Who is on payroll:** any active staff login or coach profile that has a rate record. Settings › Payroll lists everyone with an "Add to payroll" action. A coach's duty rate is separate from their coaching pay rate.
4. **Rates per person:** hourly rate (centavos), rest days (weekdays, optional), and multipliers that either "Use venue defaults" or are custom per person.
5. **Venue default multipliers** (PH Labor Code / DOLE; all editable):

   | Day type | First 8 hours | Overtime |
   |---|---|---|
   | Ordinary day | 1.00 | 1.25 |
   | Rest day | 1.30 | day rate × 1.30 (= 1.69) |
   | Special non-working day | 1.30 | day rate × 1.30 (= 1.69) |
   | Special day on rest day | 1.50 | day rate × 1.30 (= 1.95) |
   | Regular holiday | 2.00 | day rate × 1.30 (= 2.60) |
   | Regular holiday on rest day | 2.60 | day rate × 1.30 (= 3.38) |
   | Night shift (10 PM–6 AM) | +10% of the hour's rate | +10% |

   Stored as `dayMult` per day type, `otOrdinary` (1.25), `otPremium` (1.30), `nightMult` (1.10), `otAfterMin` (480), and `nightFrom`/`nightTo` (1320/360).
6. **Holidays:** a venue list `{date: "regular" | "special"}`, pre-filled with that year's PH proclaimed holidays from a built-in list in `@pm/shared`. The venue adds or removes days (local holidays, changed proclamations). "Special working day" is not a holiday, so it is left off the list.
7. **Unworked regular holiday pay:** not automatic in v1. The run sheet has a one-tap **"Add holiday pay (not worked)"** line per person (hours × rate). *(my call, confirm: the law's eligibility rules depend on attendance the day before)*
8. **Pay period** (venue setting): Weekly (Mon–Sun) or Semi-monthly (1–15, 16–end). Default semi-monthly. *(my call)*
9. **Time entries:** one record per stint. A person may have several per day (split shift). Times are exact minutes since midnight; time out may go up to 1800 (6 AM next day). Each stint belongs to its start date. Break minutes are unpaid and deducted from that day's regular time first. OT = paid minutes in a day past `otAfterMin`, across all of that person's stints that day.
10. **"Copy from schedule"** creates entries from `roster` shifts in the period for people on payroll. Shifts that already have an entry (same person, date, and from-time, `source: "schedule"`) are skipped. The manager then fixes times, deletes absences, and adds unscheduled work. Entries keep `source` ("manual" | "schedule" | "clock"), and edits keep the previous times plus a reason for the audit log.
11. **Computation is pure** (`packages/shared/src/payroll.ts`, tested). Pay per bucket is `round(minutes × rate × mult / 60)` in centavos, rounded per bucket per day. The night bonus is `(nightMult − 1)` × that hour's applicable rate. *(my call: break is not placed on the timeline, so night minutes are counted from clock times)*
12. **Payroll run:** one run per venue per period, holding a **snapshot** per person of buckets, minutes, rates, multipliers, amounts, and adjustments (label + signed amount, e.g. "Holiday pay (not worked)", "Cash advance"). Draft runs recompute from entries when opened. **Finalize** freezes the snapshot, stamps `runId` on that period's entries (they lock), and creates one expense per person (`category: "Payroll"`, `source: "payroll"`, `runId`). Paying happens in Expenses, as with coach payouts. Voiding the run, or a person's expense, unlocks those entries. Hours found after finalize go into the next period as an adjustment. *(my call)*
13. **Payslip:** a printable view per person (half A4 / Letter friendly) and "Print all" for a run. It shows the venue name, period, person, buckets with hours × rate × multiplier = amount, adjustments, gross, a "Deductions: none" placeholder row, net pay, the paid status from the expense, and "Prepared by". Uses browser print / Save as PDF, the same way as the existing Export PDF.
14. **Designation, not app role.** Settings › Staff gets an optional free-text **Designation** field (actual job title, e.g. Front desk, Court marshal, Queue marshal, Operations manager) on every staff login, coaches included. Payroll, Settings › Payroll, and payslips show the designation and never the app role (cashier, stacker, admin…). If it's empty, nothing is shown under the name. The run snapshot copies the designation at finalize, so old payslips keep the title they were paid under. *(owner asked)*
15. **Checks before finalize** (warn, never block): a day over 14 hours, overlapping stints, entries edited after copy, people on the schedule with no entry, and entries on a holiday the person has no multiplier for (rate 1×). *(my call, matches the "highlight, don't block" direction)*

## Data (all under `companies/{t}/`, new collections; nothing existing changes)
- `staff/{uid}.designation` (new optional string, max 40 chars, existing docs stay valid). Edited in Settings › Staff, saved through the Worker's `/staff/create` and `/staff/update`. A coach profile without a login falls back to an empty designation.
- `payroll/settings` (own collection, because `settings/{id}` is readable by every crew member): `period: "weekly"|"semi"`, `mult: { ordinary, rest, special, specialRest, regular, regularRest }`, `otOrdinary`, `otPremium`, `nightMult`, `nightFrom`, `nightTo`, `otAfterMin`, `holidays: { "YYYY-MM-DD": "regular"|"special" }`, `updatedAt`. Staff devices never read it.
- `payRates/{personId}`: `personKind: "staff"|"coach"`, `personName`, `rate` (centavos/hour), `restDays: number[]`, `mult: null | {...same shape}`, `active`, `updatedAt`, `updatedBy`.
- `timeEntries/{id}`: `personId`, `personKind`, `personName`, `date`, `from`, `to`, `breakMin`, `source`, `rosterId|null`, `note|null`, `runId|null`, `edited: [{from,to,breakMin,by,at,reason}]|null`, `createdBy`, `updatedAt`. Index: `date` range (+ `personId`, `date`).
- `payrollRuns/{id}`: `periodStart`, `periodEnd`, `status: "draft"|"final"|"void"`, `lines: [{personId, personName, designation, rate, mult, buckets: [{key, minutes, mult, amount}], adjustments: [{label, amount}], gross, net, expenseId|null}]`, `total`, `finalizedBy`, `finalizedAt`. About 2 KB per person, so it stays under 1 MB for any venue.
- `expenses`: existing shape, plus `source: "payroll"`, `runId`, `personId`.

**Rules:** read `payroll/settings`, `payRates`, `timeEntries`, and `payrollRuns` only if `payroll` is present and `lvl(c,'a_pay')` or `lvl(c,'a_payset')` isn't hide (superadmin always). Writes need `live(c,'payroll')` plus edit on `a_pay` (entries, runs, payroll expenses) or `a_payset` (settings, rates). Entries with `runId` set can't be edited unless the run is void. Coaches and public pages get nothing. Rules tests for each.

**Read budget:** the Payroll page queries one period of `timeEntries` (≈10 people × 15 days ≈ 150–300 docs, once, no listener) and one run. No listeners on big collections.

## Screens (mockup A–F)
- **A. Payroll › Hours:** period picker, person list with hours by type and estimated pay, "Copy from schedule", warnings.
- **B. Person's hours:** compact timesheet table, one 44px line per day for the whole period (Date, In, Out, Break, Hours, OT, Night, Day, Pay, source S/M/✎). Days off are thin rows with "+". Edit In/Out/Break in the row, and a reason row appears before Save. Split shift = a second line on the same day. Hours shown as h:mm. *(owner asked for compact, table style)*
- **C. Run review:** per-person totals, adjustments, Finalize (confirm).
- **D. Payslip:** printable.
- **E. Settings › Payroll:** pay period, default multipliers (with "Reset to PH defaults"), holidays list, people & rates.
- **F. Phone (375px):** the same pages stacked.
- **G. Settings › Staff:** edit form with the new Designation field above App role.

## Time clock hook (next module, not built here)
The time clock writes `timeEntries` with `source: "clock"` and a local photo id. Payroll needs no change except a "from clock" badge and the photo shown on the paired device.

## Left to the builder
Exact copy and spacing (`.ux-profile.md`), empty states, demo data (`demo.ts`: rates, two weeks of entries including a holiday, OT, and night), print CSS, the built-in holiday list for 2026–2027.

## Size
A project, one module: shared calculator (+tests), rules (+tests), two data files, the Payroll page with 3 sheets, the Settings page, payslip print view, tab and module entries, Console catalog line, and demo data. Needs a manual **rules deploy** and a **Worker deploy** (staff edits go through `/staff/update`, which must accept `designation`).
