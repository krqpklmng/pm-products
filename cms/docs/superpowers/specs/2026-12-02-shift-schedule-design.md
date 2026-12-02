# Shift schedule (staff roster) — design

Drafted Dec 2, 2026. Mockup: `2026-12-02-shift-schedule-mockup.html` (same folder). Approved by the owner in chat ("Ayos na", "design and build").

## Why
The venue has no place to say who works when. Managers want to assign shifts to staff, and every staff member should be able to see the whole schedule. It is for running the floor (who is on duty and in what job), not for attendance or pay.

## Goals
- Managers assign shifts to people; shifts can overlap.
- Week and month calendar views; one-tap add/edit.
- Custom **duty roles** per venue (frontdesk, queueing, supervise, anything). A shift may carry one, but does not need to.
- Repeat a shift on chosen weekdays for N weeks.
- Everyone who logs in can see the whole schedule, read-only.

## Non-goals
Attendance or clock-in, payroll or hours totals, staff self-scheduling or swap requests, notifications, coverage targets ("need 2 at frontdesk"), shifts past midnight, unlimited repeats. Linking to the cash-drawer shift (`shifts` collection) is out; they are different things.

## Anti-goals
- Blocking a save because of an overlap. Overlaps only warn.
- Staff editing the schedule.
- Confusing the roster with the existing cash-drawer "Shifts" admin tab.

## Decisions
1. **Manager assigns, everyone sees.** Edit = admin, owner, superadmin (`isManager`). Everyone else, view.
2. **Times** are half-hour steps within the venue's operating hours, stored as minutes since midnight (multiples of 30, `from < to`). Dates are local `YYYY-MM-DD` (Asia/Manila).
3. **Anyone can be scheduled, no one has to be.** The person picker lists active staff logins and coach profiles; a grid row exists only for people who have a shift in the shown range (cashiers cannot read the staff list, so names are stored on each shift). *(my call)*
4. **Approach B: one record per shift.** Repeating creates one shift per matching date, linked by a `groupId`. Editing offers "this shift only / this and following / whole group". Rejected: A, series with exceptions (like coach availability), which is more code and awkward when a manager swaps one person on one day.
5. **Duty roles are a per-venue list** with a colour; a shift stores `roleId` or null. Deleting a role in use sets those shifts to "No role" after a confirm. They are labels, not permissions. Managed from a "Duty roles" sheet on the Schedule page (changed from the mockup's Settings page to save a route). *(my call)*
6. **Overlaps are allowed**; the save sheet shows a warning and the grid outlines them.
7. **Naming:** new tab is "Schedule". Collection is `roster`, because `shifts` is the cash drawer. *(my call)*
8. **Permissions:** a new tab key `sched` in the POS tab list, licensed under `core`. Defaults: cashier, stacker: view; coach role: hidden (coaches have their own app); admin, owner, superadmin: edit. Existing permission matrix can change it per role. *(my call)*
9. **Repeat limit:** up to 12 weeks, max 200 shifts per save. *(my call)*

## Data
- `companies/{t}/dutyRoles/{id}`: `name, color, createdAt`.
- `companies/{t}/roster/{id}`: `personId` (staff uid or coach id), `personName`, `personKind` ("staff"|"coach"), `date`, `from`, `to`, `roleId|null`, `groupId|null`, `note|null`, `createdBy`, `updatedAt`.
- Firestore rules: any signed-in staff of the tenant reads both; managers write both. Index on `date` (range query per week/month).

## Screens (see mockup A–E)
Week grid, month grid, add/edit sheet, duty roles sheet, read-only mobile view. Mobile = the same page at narrow width, today list on top, "You" first.

## Left to the builder
Exact copy and spacing (POS design guide), colour palette for roles, empty states, whether coach logins get the view inside the coach app (v1: no, they are only on the roster).

## Size
Project, but one module: shared helpers (+tests), rules, one data file, one page with 3 sheets, one tab entry.
