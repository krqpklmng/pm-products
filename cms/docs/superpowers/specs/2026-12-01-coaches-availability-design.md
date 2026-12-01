# Coaches: availability, coach login, booking requests, payouts — design

Drafted Dec 1, 2026. Mockup: `2026-12-01-coaches-availability-mockup.html` (same folder).

## Why
Today a coach is only an option in a "Coach" modifier group. The coach can't see anything, the venue can't tell when a coach is free, and the Coaches tab only computes payouts. The owner wants coaches to have their own login, set their own availability (repeating, with per-day edits), accept or decline the bookings made with them, and see their sessions and earnings. Customers and cashiers should only be able to pick a coach who is free at that hour.

## Goals
- Coach is a person in the system (a coach profile linked to a login), not a modifier option.
- Coaches set availability on a calendar: repeating schedules with per-day edits.
- Coaching bookings (POS and public booking page) only offer coaches who are available and not already booked.
- Coach accepts or declines each booking request; staff can answer for them.
- Coach sees their own schedule, requests, availability and earnings on a phone.
- Payouts keep working as today, driven by the coach's own pay rate.

## Non-goals (for now)
- Two or more coaches in one session (head coach + assistant). One coach per booking.
- One coach login across several venues. One account per venue.
- Push notifications or SMS. Email only (invite now; request emails optional, see Left to the builder).
- Customer accounts or customer-side cancellation.
- Migrating old coach data. The owner will wipe transactional data before this ships ("Delete data, everything except items").

## Anti-goals
- A coach seeing client prices, other coaches, or whether a client has paid.
- A pending request silently expiring or auto-confirming. Nothing happens without a person (coach or staff) answering.
- Cashiers or other staff losing their current username login.
- Breaking the "one document per court-hour / coach-hour" guarantee that stops double booking.

## Decisions (made with the owner)
1. **Coach = staff login with role `coach` plus a coach profile.** No more coach modifier.
2. **Two rates per coach:** client price per hour (what the customer pays for the coach) and coach pay per hour (what the coach earns). The difference is the venue's.
3. **Request flow depends on the hours the customer picked.** Each availability schedule (and each single-day edit) is either **Auto-accept** or **Needs my confirmation**.
   - Booked inside auto-accept hours → confirmed for the coach immediately (`coachStatus: accepted`, answered by "auto").
   - Booked inside needs-confirmation hours → `pending`; the coach Accepts or Declines. Staff (manager roles) can Approve for coach / Decline at any time.
   - No auto-decline and no time-based auto-accept: a pending request waits; the slot stays held; staff see how long it has waited.
   - Payment checks are separate and stay as today: staff still verify a GCash reference. If a coach declines a request that already has a GCash payment, staff see "Declined by coach, payment to refund or move to another coach".
4. **Coach view:** a phone-first screen, separate from the POS, with 4 tabs: Schedule, Requests, Availability, Earnings (read-only).
5. **Admins can edit any coach's availability.**
6. **Coach logins have their own limit** in the license, separate from `limits.staff`.
7. **Availability = whole-hour time ranges per day** (one or more ranges), on chosen weekdays, from a start date to an end date or with no end date.
8. **Login by email.** Link `/{venue}/coach`. Admin adds a coach with name + email (no password); the coach gets an email to set their password. Coaches sign in with email + password or Continue with Google. Forgot password works on its own. Staff keep venue code + username.
9. **One account per venue.** A coach working at another venue gets a separate invite there.
10. **One coach per session.**
11. **Approach A:** coach profiles live in `companies/{t}/coaches/{coachId}` with a `uid` link to the login; `coachId` is the profile's own id (not the uid). Coaching packages pick the coach from profiles, not from a modifier.
12. **POS bookings made by staff are confirmed for the coach right away** (owner didn't answer; my call). The coach is told, not asked. Only online requests can be pending.
13. **Coach phones are exempt from device approval and the device limit** (my call). The coach login limit guards abuse.
14. **A coach profile can be linked to any login, not only role `coach`** (my call), so an owner or manager who coaches uses one login and gets a "Coach view" switch in the menu. Logins with role `coach` see only the coach view.

## Approaches considered
- **A. Coach profile with its own id, linked to the login by `uid` (chosen).** Profiles can exist before the coach accepts the invite, and admins can manage a coach who has no login yet. `busy` coach keys, bookings and payouts keep a `coachId` field the same shape as today.
- **B. Use the staff uid as the coach id.** Cleaner on paper, but ties the coach to a login from day one and would have needed a risky rewrite of old `coachId` values. Rejected (and with the data wipe, A has no migration cost either).
- **C. Keep the Coach modifier, generated from profiles.** Smallest POS change, but keeps the "name contains coach" matching, can't carry two rates cleanly, and goes against removing the modifier. Rejected.

## Who sees what (mockup screens A–H)

### Coach phone view (`/{venue}/coach`)
- Signed-in coach with role `coach` lands here; trying `/pos/...` or `/admin/...` sends them back. Staff roles opening `/{venue}/coach` get the normal app.
- **Schedule (A):** week strip with dots; day timeline showing open availability (green striped), confirmed sessions (purple), pending requests (blue), and gaps ("Not available 10 AM – 4 PM"). Tap a session: client name, product, court, hours, note.
- **Requests (B):** pending requests with When, Lesson, Court, Note, You earn (coach pay × hours). Accept / Decline (decline asks for an optional reason). "Answered" list shows who answered ("Accepted by you" / "Approved by staff (Liza)").
- **Availability (C):** month calendar; each day shows a bar per time range, coloured by its repeating schedule; edited days in amber; days off crossed out. List of repeating schedules below. Tapping a day opens a sheet: Change hours for this day only · Mark this day off · Edit this and following days · Edit the whole series.
- **Add availability (D):** optional name, weekdays, one or more hour ranges (+ Add hours), starts, ends or "No end date", live summary ("Every Mon, Wed and Fri, 6–10 AM and 6–8 PM, from Dec 7 to Feb 28. That's 36 days, 216 bookable hours."). Warns when ranges fall outside the venue's booking hours.
- **Earnings (E):** week picker; Sessions, You earned, Paid to you, Still to receive; sessions with coach pay and Paid / Not yet; own payouts. Never shows client price or client payment status.

### Admin
- **Coaches tab becomes three views: Availability · Requests · Payouts.** Payouts = today's page, unchanged in behaviour except the fee source (below).
- **Availability (F):** week grid, coaches as rows, days as columns; each cell lists booked sessions (purple), pending (blue, "?"), open ranges (green), or "Not available"/"Day off". A coach with no availability shows "Customers can't book X until his hours are set" + "Set hours for X". "Edit a coach's availability" opens the same calendar the coach uses.
- **Requests / Waiting for coach:** every pending coaching request, oldest first, with time waited; Approve for coach / Decline. Approving for a coach is audit-logged and shows on the coach's Requests list.
- **Sidebar badge on Coaches** = pending coaching requests.
- **Staff › coach (G):** role Coach; Coach profile section: Customers can book this coach (on/off), Client price per hour, Coach pay per hour, computed "Venue keeps per hour", short intro (shown on booking page), availability summary + Open calendar. Staff page header shows "Staff logins: x of y. Coach logins: x of y."

### Customer booking page and POS (H)
- **Today V2's public BookPage (`/{venue}/book`) books court rental only; coaching online is new work here** (V1 book.html had it). POS coaching today goes through `OptionsSheet` with the coach as a modifier (`isCoachMod`).
- Coaching flow: pick package → date → time → **Pick a coach**, listing only coaches who are bookable, available for every hour of the package, and not booked at those hours. Unavailable coaches appear greyed with "Not free at 7 AM. Next: Thu 6 PM". Price = package's court rental + coach's client price × package hours. After submit: "Your coach confirms the booking."
- POS coaching: same coach picker in the item flow. Manager roles (admin, owner, superadmin) may pick a coach outside availability after a confirmation ("Coach Migs isn't available at this time. Book anyway?"), mirroring blocked court hours. A coach already booked at that hour can never be double-booked.

## Data

### `companies/{t}/coaches/{coachId}` (staff read; managers write; the coach may read own doc)
`name, uid|null, email, active, bookable, clientRate (centavos/hr), payRate (centavos/hr), intro, color, createdAt, updatedAt`.

### `companies/{t}/coachAvailability/{seriesId}`
`coachId, name|null, days[0–6], ranges[{from,to}] (whole hours, from<to), autoAccept (bool), start (YYYY-MM-DD), end|null, color, exceptions: { 'YYYY-MM-DD': { off: true } | { ranges: [...], autoAccept?: bool } }, createdBy, updatedAt`.
- If two schedules overlap on the same hour, that hour is auto-accept if either says so.
- The Add availability form has a "Confirm bookings automatically" switch (default off). Calendar bars for auto-accept hours are solid; needs-confirmation hours are outlined.
- **This day only** writes an exception on that date. **Day off** writes `{off:true}` (for every series covering that date).
- **This and following days** sets the old series' `end` to the day before and creates a new series from that date with the edited values; exceptions after the split move to the new series.
- **Whole series** edits in place; exceptions stay.
- Writable by the coach for their own `coachId`, and by manager roles.

### Public availability for book.html
book.html has no login and can't read names. Proposal: `companies/{t}/coachPublic/{coachId}` with `name, intro, clientRate, bookable, color, series[{days, ranges, start, end, exceptions}]`, kept in step on every profile/availability write (same pattern as `settings/public`). No pay rate, email or uid.

### Bookings
- `courtBookings` keep `coachId, coachName`; add `coachStatus: pending|accepted|declined`, `coachAnsweredBy, coachAnsweredByName, coachAnsweredAt, declineReason`. Kind stays `coaching`.
- A coaching request holds its court-hours and coach-hours in `busy` exactly as today (`{date}_{HH}_k{coachId}`), so nobody else can take them while pending.
- **Accept** → booking moves to `reserved` (or stays as already paid for POS bookings) and `coachStatus: accepted`. **Decline** → frees court and coach slots and their `busy` docs, `coachStatus: declined`, request leaves the queue; staff see declined online requests so they can contact the customer.
- **POS bookings** made by staff with a coach are `coachStatus: accepted`, `coachAnsweredBy: "staff"` (decision 12).
- **Moving a coaching booking** re-checks the coach (inside availability and not booked); managers may override with a confirmation. A move to a new time or a different coach resets `coachStatus` to pending unless the new hours are auto-accept or a manager ticks "Approve for coach".
- **Coach-hour freedom check** = inside an active availability range for that date (series + exceptions) AND no `busy` coach-hour doc.

### Orders and payouts
- Coaching order lines store `coach: { id, name, clientRate, payRate, hours }` instead of a coach modifier.
- `coachSessions()` reads `line.coach`; session fee = `payRate × hours × qty`. The existing price-difference flag stays (client paid differently from `clientRate × hours`).
- Payouts, expenses and all payout logic stay as built.

### Packages
- A coaching package = a package product with a Court Rental component (hours = its qty, as today) and a **"Needs a coach"** flag. Its stored price covers only court rental and anything else in the package; the coach's client price is added at booking time.
- The Coach modifier group is no longer used; the owner deletes it after setup.

### Logins and license
- `LicenseMirror.limits` gains `coaches`, set per package in the Licensing Console. A missing value means 3 until the license is updated (my call). It counts **active coach profiles** (with or without a login), so a venue can't avoid it by never inviting. Worker enforces it on coach create/turn-on; `limits.staff` no longer counts role-`coach` logins.
- `/{venue}/coach` sits outside `DeviceGate` (decision 13).
- Worker `POST /coach/invite` (managers): creates the Firebase user with the coach's real email, a random password, display name; sets claims `{t, r:'coach', ...}`; writes `staff/{uid}` (role coach) and links `coaches/{coachId}.uid`; returns a password-set link or triggers Firebase's own password reset email to that address. Resend invite and turn off/on follow `/staff/update`.
- Coach login page `/{venue}/coach`: email + password, Continue with Google, Forgot password. Venue is fixed by the URL; after sign-in, the claim's tenant must match or the user is signed out with a clear message.
- **Known limit:** Firebase allows one account per email in the whole project, so the same email can't be invited at two venues. The second venue must use a different email. (Revisit with multi-venue coaches.)

### Coach-safe copies (my call)
Firestore rules can't hide single fields, and `courtBookings` carry price, payment and phone; payouts carry `clientUnpaid` and price flags. So the coach never reads those collections. Instead:
- `coachBookings/{bookingGroup}`: `coachId, date, hour, hours, court, product, clientName, note, coachStatus, answeredByName, payRate, hours` — written in the same batch as every booking write (`bkPut`/`bkDel`, approve, move, decline). The public booking page writes it too (rules allow a create with exactly these fields, `coachStatus` pending or auto-accepted only when the hours really are auto-accept, checked in the app; staff can correct).
- `coachEarnings/{payoutId}`: per payout, sessions with coach pay only, status, paid amount; written when a payout is saved, finalized, paid or voided.

### Permissions
- Role `coach` keeps no POS/admin tabs (today: Bookings View, Queuing View — removed, the coach view replaces them).
- Firestore rules: a coach (any login whose uid is on a coach profile) reads `coaches/{own}`, own `coachAvailability`, own `coachBookings`, own `coachEarnings`; writes own availability, and Accept/Decline goes through the app writing both the `coachBookings` doc and the matching `courtBookings`/`busy` docs — allowed only for own, pending bookings and only the status fields (decline deletes the held slots).
- Coach pay rate is never readable by the public; client rate is.

## Edge cases
- Coach marks a day off or shrinks hours when sessions are already booked: the sessions stay; Admin Availability and Dashboard "Needs your attention" show a warning ("Coach Migs is off on Dec 25 but has 1 session").
- Coach turned off or not bookable: hidden from pickers; existing bookings stay; pending requests remain for staff to answer.
- Availability outside venue booking hours is saved but those hours never show to customers.
- Court block (Open Play etc.) and coach availability are separate: a slot needs both a free court and a free coach.
- Times are in the venue's local time (Asia/Manila), like all bookings.

## Left to the builder
- Exact copy, layout details within POS_DESIGN_GUIDE.md and the mockup.
- Coach colours (auto-assigned from a small palette).
- Whether coach request emails ship in this version or later.
- How far ahead availability is expanded for book.html (at least the 30-day booking window).
- Splitting the work into phases (suggested: 1 profiles + logins, 2 availability, 3 picker + requests, 4 coach views, 5 payouts switch).
