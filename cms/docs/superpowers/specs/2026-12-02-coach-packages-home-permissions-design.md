# Coaching packages, venue charge, coach Home, split Coaches permissions

Date: Dec 2, 2026. Builds on `docs/superpowers/specs/2026-12-01-coaches-availability-design.md` (V2 coaches, see project doc `claude/POS_COACHES.md`).

## Intent and why

The owner sells coaching as fixed packages, not as a coach's hourly rate:

| Package | Court | Coach fee | Client pays |
|---|---|---|---|
| Private Coaching (1 hr) | ₱500 | ₱500 | ₱1,000 |
| Duo Coaching (1 hr) | ₱500 | ₱800 | ₱1,300 |
| Group of 3 Coaching (2 hrs) | ₱1,000 | ₱1,300 | ₱2,300 |

V2 put two hourly rates on each coach (client price/hr, coach pay/hr) and added `clientRate × hours` on top of the package price. That can't express "Duo pays the coach ₱800 for one hour". The package must carry its coach fee, and the package price must add up: court + coach fee.

Some venues charge their coaches for using the venue, so payouts need an automatic deduction.

Cashiers handle coaching day to day (accepting requests, setting coach hours) but only admins should add coaches or make payouts. Today one permission (`a_coach`) covers the whole Coaches page.

Coaches want to open their phone and see at a glance what today and this week look like.

A bug started this: Availability shows Coach Lark "2 booked" this week, Payouts shows 1 session. Payouts counts only order lines with `line.coach`; the 9 AM Ton booking has no order yet.

## Goals

1. Coach fee is set per package in Menu. Package price = component prices + coach fee, shown as a breakdown.
2. The whole coach fee goes to the coach by default. A venue may set a fixed charge per coaching hour, deducted automatically in payouts.
3. Payouts show booked coaching sessions that have no order yet, so the count matches Availability; they can't be paid until there is an order.
4. Coaches permissions split into four: Availability, Requests, Payouts, Coach profiles. Cashier can get Availability and Requests; Payouts and profiles default to admin, owner, superadmin.
5. The coach phone view gets a Home tab (first tab): greeting, now/next session, requests to answer, today, this week's expected earnings after the venue charge.

## Non-goals

- Different fees per coach for the same package (senior coach premium). Same fee for every coach for now.
- Percentage venue charge, or coach paying the court. Fixed ₱ per hour only.
- Push or email notifications to coaches.
- Dark theme. Light theme only, same as the main app.
- Changing how Court Rental packages without a coach are priced.

## Anti-goals

- Old orders changing their coach fee when the Menu price changes. The fee is stored on the order line at sale time.
- Paying a coach for a booked session that never happened.
- Someone losing access they have today because of the permission split.
- Coaches seeing client phone numbers or whether the client paid (unchanged rule).

## Constraints

- Money in centavos; `peso()` for display.
- Existing data: coach profiles have `clientRate`/`payRate`; old order lines have `line.coach {clientRate, payRate, hours}`; old payouts store `fee` per session. All must keep reading correctly.
- Coach role reads only coach-safe collections (`coachBookings`, `coachEarnings`, own profile and availability). Home must be built from those.
- `coachPublic` is publicly readable: no pay data that isn't already public. The coach fee is part of the public package price, so it is not secret.

## Approaches considered (owner picked A)

- **A. Coach fee field on the package (picked).** `needsCoach` packages get `coachFee`. Price = components + coach fee. Stored on the line as `line.coach.fee`. Coach profiles lose both rates. One place for the price, clear in Menu.
- **B. Coach fee as a package component** (like V1 "Coach Fee" item). Reuses components but relies on a component's name to know which part is the coach's; V1 had trouble with that. Rejected.
- **C. Keep hourly coach rates plus a per-package multiplier.** Can't express ₱800 Duo / ₱1,300 Group cleanly. Rejected.

## Design

### 1. Coaching package price (Menu)

- `MenuItem.coachFee?: number` (centavos), only when `needsCoach`.
- Menu package editor: when "Needs a coach" is on, a **Coach fee (₱)** field appears under the items. The package Price becomes `sum(component prices) + coachFee`, shown as a breakdown, e.g. "Court Rental ₱500 + Coach fee ₱800 = ₱1,300".
- Help text under the switch changes to: "A coach is picked when booking. The coach fee goes to the coach. Needs a Court Rental item for the hours."
- Save requires a coach fee (0 allowed) when Needs a coach is on.
- The fee is per package (not per hour). Package hours still come from the Court Rental component.
- Coach fee takes no stock.
- Existing `needsCoach` packages have no `coachFee`. Menu shows a banner "N coaching packages need a coach fee" listing them, and the Dashboard shows it under Needs your attention. **Until the fee is set, the package can't be booked** (owner's pick): POS shows it greyed with "Set the coach fee in Menu first", and the public booking page leaves it out.
- The old `clientRate` / `payRate` fields stay in the coach profile docs (hidden from screens, not deleted), so old order lines and old `coachBookings` copies (which stored `payRate: 0` for online bookings) still get their fee from `payRate × hours`.

### 2. Booking and the order line

- Line price = package price (already includes the fee). Remove the `clientRate × hours` addition (`coachLinePrice`).
- `LineCoach` becomes `{ id, name, fee, hours }`, `fee` = package coach fee per unit at sale time. Old lines without `fee` read as `payRate × hours`.
- `coachSessions()` fee = `fee × qty` (legacy fallback above).
- POS coach picker and public booking page: no price per coach (every coach costs the same). The package price shows once on the lesson.
- Online coaching request price = package price. `coachBookings` copy carries `fee` (replaces `payRate`), set from the package at booking time, also for public bookings.
- Coach profile sheet: remove client price and coach pay fields. `CoachPublic` drops `clientRate`.

### 3. Venue charge

- Setting `settings/main.coachVenueCharge` (centavos per coaching hour, default 0). Edited in Coaches › Coaches view (needs Coach profiles: Edit), labelled "Venue charge to coaches, per hour".
- Create payout adds an automatic deduction line `{ label: "Venue charge, 3 hrs × ₱100", amount: -30000, kind: "venue" }`, recalculated as sessions are picked (hours = Σ hours × qty of picked sessions). It can be removed like any adjustment. Rate is fixed into the payout when saved.
- Coach Earnings and Home show fees, the venue charge, and the net.

### 4. Booked sessions in Payouts (the bug)

- Payouts also reads this week's `coachBookings` with `coachStatus == "accepted"` that have no matching order session (match by coachId + date + hour).
- They show in the Sessions list greyed, right side "Booked, no order yet", with the fee from the copy. They can't be picked in Create payout.
- KPIs: Sessions counts both ("2", sub "1 with an order"); Coach fees earned counts ordered sessions only, sub "₱500 more booked". "Coaches this week" row counts both.

### 5. Permissions

- New permission keys under the Coaches tab (not new nav items): `a_coach_avail`, `a_coach_req`, `a_coach_pay`, `a_coach_prof`. Module `coaches`.
- Coaches shows in the nav when any of the four is not hidden. The page shows only the views the role can see, in order Availability, Requests, Payouts, Coaches; each view respects its own View/Edit.
- Permissions page lists the four as rows under Coaches.
- Defaults:

| Key | Cashier | Stacker | Coach | Admin | Owner | Superadmin |
|---|---|---|---|---|---|---|
| Availability | Edit | Hidden | Hidden | Edit | Edit | Edit |
| Requests | Edit | Hidden | Hidden | Edit | Edit | Edit |
| Payouts | Hidden | Hidden | Hidden | Edit | Edit | Edit |
| Coach profiles | Hidden | Hidden | Hidden | Edit | Edit | Edit |

- Saved matrices with `a_coach` and none of the new keys: each new key takes the higher of the saved `a_coach` and its new default. (Builder call: saving the Permissions page stores every key, so a stored admin `a_coach: "view"` can't be told apart from the old default; taking the higher keeps admins able to add coaches and make payouts as the owner decided, and no one loses access. The owner can lower it afterwards.)
- Firestore rules and Worker endpoints must follow. The rules already read the matrix with defaults (`permMatrix()` / `acctEdit()` pattern); add a `coachEdit(c, key)` helper the same way. Today `coachAvailability` and `coachPublic` writes are `isAdmin` only: allow roles with Edit on `a_coach_avail`, still limited to `series`/`updatedAt` on `coachPublic`. Answering requests as staff follows `a_coach_req`. `coachPayouts`, `coachEarnings` writes and the Worker's `/coach/create|invite|link|update` follow `a_coach_pay` / `a_coach_prof` (admin/owner/superadmin by default). Rules tests in `firebase/pos/tests` cover each.

### 6. Coach Home (phone view)

New first tab, Home, light theme, matching the existing coach view (header style, bottom tab bar now 5 tabs). Mockup approved in chat Dec 2.

- "Wednesday, Dec 2" / "Hello, Coach Lark" / one line: "2 sessions today. 1 request needs your answer." (or "No sessions today.")
- Now / Next card: session in progress ("Now, until 8 AM") or the next one today ("Next at 9 AM, in 1 hr"); hidden when nothing is left today.
- Waiting for your answer: pending requests with Accept / Decline inline (same transaction as the Requests tab).
- Today: sessions in time order plus open hours not booked ("1–4 PM Open for booking").
- This week (Mon–Sun): sessions, hours, open hours left; Coach fees, "Venue charge, N hrs × ₱X", **You'll receive**. Includes accepted booked sessions, labelled "if all sessions happen". Last payout status from `coachEarnings`.
- Data only from `coachBookings` (accepted), the coach's availability, `coachEarnings`, and the venue charge setting (needs a coach-readable copy, e.g. on `coachPublic` or a small public settings doc).

## Decided by the owner

- Approach A; package price must add up court + coach fee.
- Packages without a coach fee can't be booked until the fee is set.
- Whole coach fee to the coach; venue charge is a fixed ₱ per hour.
- Same fee for every coach.
- Cashier can accept requests and set availability; only admin (and owner/superadmin) adds coaches and makes payouts.
- Booked-not-ordered sessions show in Payouts but aren't payable.
- Home content as in the mockup; expected earnings include booked sessions with an "if all happen" label; light theme only.

## Left to the builder

- Sales split and reports: how the coach fee share of a package is categorised (it has no component category).
- Exact match rule between a coach booking and an order session.
- Where the coach-readable venue charge lives.
