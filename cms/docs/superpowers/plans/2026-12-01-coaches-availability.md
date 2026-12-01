# Coaches: availability, coach login, requests — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn coaches from a modifier option into people with logins, a repeating availability calendar, an accept/decline request flow, a phone coach view, and payouts driven by their own pay rate.

**Architecture:** Pure rules (availability expansion, auto-accept, fees, limits) live in `packages/shared` with Vitest tests. Firestore holds coach profiles, availability series, a public coach mirror for the booking page, and coach-safe copies of bookings and payouts so a coach login never reads prices or phone numbers. The Worker creates coach logins (real email) and enforces the coach limit. The app adds a `/:tenant/coach` phone view outside `DeviceGate`, a coach picker in POS and the public BookPage, and splits admin Coaches into Availability · Requests · Payouts.

**Tech Stack:** React 19 + TypeScript + Tailwind v4 (`@pm/ui`), Zustand, Firebase 12 (Auth, Firestore), Cloudflare Worker (`worker/`), Vitest, `@firebase/rules-unit-testing`.

**Spec:** `docs/superpowers/specs/2026-12-01-coaches-availability-design.md` · Mockup: `docs/superpowers/specs/2026-12-01-coaches-availability-mockup.html`

## Global Constraints

- Follow `.ux-profile.md` and `packages/ui/src/tokens.css`: Inter, one green accent `#15803d`, Material Symbols Rounded only, sentence case, 44×44 px targets, visible focus ring, WCAG 2.1 AA. Load the `frontend-design` skill before any UI task (project rule).
- Money is integer centavos everywhere (`clientRate`, `payRate`, fees).
- Dates `YYYY-MM-DD` in venue local time; hours are whole integers 0–24 (`to` exclusive), matching `courtBookings.hour`.
- One coach per booking. One coach account per venue. Firebase allows one auth account per email project-wide.
- Coach logins never read `courtBookings`, `orders`, `customers`, `coachPayouts`, or `coaches.payRate` of others; client price and client payment status are never shown to a coach.
- No auto-decline and no time-based auto-accept. Only hours inside an `autoAccept` schedule confirm by themselves.
- POS bookings made by staff are `coachStatus: "accepted"`, `coachAnsweredBy: "staff"`.
- Coach limit: `limits.coaches`, default **3** when missing; counts active coach profiles (with or without login). `limits.staff` no longer counts role `coach`.
- `/:tenant/coach` is outside `DeviceGate`; coach phones need no device approval.
- Module gate: everything coach-related needs license module `coaches`; online coaching also needs `publicBooking`.
- Commit after every task: `git add <files> && git commit -m "<type>: <msg>"` ending with the session attribution lines.

## Review Focus

1. **Overlapping schedules and exceptions on one date** (two series cover Wed; Wed has an exception on one) → hours are the union; an hour is auto-accept if any covering range is auto-accept; `{off:true}` exception removes only that series' hours. Test in Task 1.
2. **Booking that spans the edge of availability** (2-hr package at 9 AM when coach is open 6–10 AM) → not open; never offered online. Test in Task 1 (`isCoachOpen`).
3. **Two people grab the same coach-hour at once** (POS + online) → second write is refused because `busy/{date}_{HH}_k{coachId}` already exists. Test in Task 4 (rules) and kept by `bkPut`.
4. **Coach answers a request staff already answered** (or a stale phone) → Accept/Decline only applies while `coachStatus == "pending"`; otherwise shows "Already answered by …". Test in Task 4 (rules) and Task 8.
5. **Owner who also coaches** (role `owner` with a linked coach profile) → keeps full POS/admin, gets "Coach view" switch; never counted twice. Test in Task 2 (`coachLimitUsed`) and Task 7 (guard).

---

## Phase 1 — Shared rules

### Task 1: Availability engine

**Files:**
- Create: `packages/shared/src/coachAvail.ts`, `packages/shared/src/coachAvail.test.ts`
- Modify: `packages/shared/src/index.ts` (export)

**Interfaces:**
- Produces:
  - `interface AvailRange { from: number; to: number }`
  - `type AvailException = { off: true } | { ranges: AvailRange[]; autoAccept?: boolean }`
  - `interface AvailSeries { id: string; coachId: string; name: string | null; days: number[]; ranges: AvailRange[]; autoAccept: boolean; start: string; end: string | null; color: string; exceptions: Record<string, AvailException> }`
  - `hoursOn(series: AvailSeries[], date: string): Map<number, { auto: boolean }>` — hour → open, auto
  - `isCoachOpen(series: AvailSeries[], date: string, hour: number, hours: number): boolean`
  - `autoAcceptAt(series: AvailSeries[], date: string, hour: number, hours: number): boolean` — true only if every hour is open and auto
  - `splitSeries(s: AvailSeries, from: string, patch: Partial<Pick<AvailSeries, "days" | "ranges" | "autoAccept" | "name">>, newId: string): [AvailSeries, AvailSeries]`
  - `seriesSummary(s: Pick<AvailSeries, "days" | "ranges" | "start" | "end">): { days: number; hours: number }` (`end: null` → counts 0, caller shows "no end date")
  - `rangeError(ranges: AvailRange[]): string` — "" when valid
  - `nextOpen(series: AvailSeries[], takenCoach: Set<string>, coachId: string, from: { date: string; hour: number }, hours: number, horizonDays: number): { date: string; hour: number } | null`

- [ ] **Step 1: Write failing tests** in `coachAvail.test.ts`:

```ts
const A: AvailSeries = { id: "a", coachId: "m", name: "Weekday mornings", days: [1, 3, 5], ranges: [{ from: 6, to: 10 }, { from: 18, to: 20 }], autoAccept: true, start: "2026-12-07", end: "2027-02-28", color: "g", exceptions: {} };
const B: AvailSeries = { ...A, id: "b", name: null, days: [3, 6, 0], ranges: [{ from: 9, to: 12 }], autoAccept: false, start: "2026-12-01", end: null, exceptions: {} };
it("summary: Dec 7–Feb 28 M/W/F 6h/day", () => expect(seriesSummary(A)).toEqual({ days: 36, hours: 216 }));
it("not before start / after end / wrong weekday", () => { expect(hoursOn([A], "2026-12-02").size).toBe(0); expect(hoursOn([A], "2027-03-01").size).toBe(0); expect(hoursOn([A], "2026-12-08").size).toBe(0); });
it("union of overlapping series; auto if any covering range is auto", () => {
  const h = hoursOn([A, B], "2026-12-09"); // Wed
  expect([...h.keys()].sort((x, y) => x - y)).toEqual([6, 7, 8, 9, 10, 11, 18, 19]);
  expect(h.get(9)!.auto).toBe(true); expect(h.get(10)!.auto).toBe(false);
});
it("exception ranges replace that series' day; off removes it", () => {
  const e = { ...A, exceptions: { "2026-12-23": { ranges: [{ from: 8, to: 10 }], autoAccept: false }, "2026-12-25": { off: true as const } } };
  expect([...hoursOn([e], "2026-12-23").keys()]).toEqual([8, 9]); expect(hoursOn([e], "2026-12-23").get(8)!.auto).toBe(false);
  expect(hoursOn([e], "2026-12-25").size).toBe(0);
});
it("multi-hour must fit inside open hours", () => { expect(isCoachOpen([A], "2026-12-09", 8, 2)).toBe(true); expect(isCoachOpen([A], "2026-12-09", 9, 2)).toBe(false); });
it("auto-accept only when every hour is auto", () => { expect(autoAcceptAt([A, B], "2026-12-09", 9, 1)).toBe(true); expect(autoAcceptAt([A, B], "2026-12-09", 9, 2)).toBe(false); });
it("split ends old series the day before and moves later exceptions", () => {
  const s = { ...A, exceptions: { "2026-12-09": { off: true as const }, "2026-12-23": { off: true as const } } };
  const [old, nu] = splitSeries(s, "2026-12-16", { ranges: [{ from: 7, to: 9 }] }, "n");
  expect(old).toMatchObject({ end: "2026-12-15", exceptions: { "2026-12-09": { off: true } } });
  expect(nu).toMatchObject({ id: "n", start: "2026-12-16", end: "2027-02-28", ranges: [{ from: 7, to: 9 }], exceptions: { "2026-12-23": { off: true } } });
});
it("range errors", () => { expect(rangeError([{ from: 10, to: 6 }])).toMatch(/end after/); expect(rangeError([{ from: 6, to: 10 }, { from: 9, to: 12 }])).toMatch(/overlap/); expect(rangeError([{ from: 6, to: 10 }])).toBe(""); });
it("next open skips booked coach-hours", () => expect(nextOpen([A], new Set([coachKey("2026-12-09", 6, "m")]), "m", { date: "2026-12-09", hour: 0 }, 1, 30)).toEqual({ date: "2026-12-09", hour: 7 }));
```

- [ ] **Step 2: Run** `npm test -w @pm/shared -- coachAvail` → FAIL (module not found).
- [ ] **Step 3: Implement** `coachAvail.ts`. Weekday from `new Date(\`${date}T00:00\`).getDay()`; date compare as strings. `rangeError` copy: "Pick an end time after the start time." / "These hours overlap. Combine them into one." `nextOpen` walks `horizonDays` days from `from`, hours ascending, skipping hours `< from.hour` on the first day and any `coachKey` in `takenCoach`.
- [ ] **Step 4: Run** `npm test -w @pm/shared -- coachAvail` → PASS.
- [ ] **Step 5: Commit** `feat(shared): coach availability engine`.

### Task 2: Coach profile, fees, limits, role defaults

**Files:**
- Create: `packages/shared/src/coachProfile.ts`, `packages/shared/src/coachProfile.test.ts`
- Modify: `packages/shared/src/coaches.ts` (+ `coaches.test.ts`), `packages/shared/src/pos/cart.ts`, `packages/shared/src/licensing/types.ts`, `packages/shared/src/permissions.ts` (+ `permissions.test.ts`), `packages/shared/src/index.ts`

**Interfaces:**
- Produces:
  - `interface CoachProfile { id: string; name: string; uid: string | null; email: string; active: boolean; bookable: boolean; clientRate: number; payRate: number; intro: string; color: string }`
  - `interface CoachPublic { name: string; intro: string; clientRate: number; bookable: boolean; color: string; series: Omit<AvailSeries, "coachId">[] }`
  - `toCoachPublic(p: CoachProfile, series: AvailSeries[]): CoachPublic` (drops `payRate`, `email`, `uid`)
  - `interface LineCoach { id: string; name: string; clientRate: number; payRate: number; hours: number }`; `CartLine.coach?: LineCoach`; `MenuItem.needsCoach?: boolean`; `LineBooking.coachStatus?: CoachStatus`
  - `type CoachStatus = "pending" | "accepted" | "declined"`
  - `coachLinePrice(base: number, c: Pick<LineCoach, "clientRate" | "hours">): number` = base + clientRate × hours
  - `Limits.coaches?: number`; `coachLimit(l: Partial<Limits> | null | undefined): number` (default 3)
  - `coachLimitUsed(coaches: Pick<CoachProfile, "active">[]): number`
  - `COACH_COLORS: string[]` (6 hex values, AA against white text not required — used as bars)
- Consumes: `AvailSeries` (Task 1).

- [ ] **Step 1: Write failing tests:**
  - `coachProfile.test.ts`: `toCoachPublic` result has no `payRate`/`email`/`uid` keys; `coachLinePrice(40000, { clientRate: 100000, hours: 1 }) === 140000`; `coachLimit({ staff: 5 }) === 3`, `coachLimit({ staff: 5, coaches: 10 }) === 10`; `coachLimitUsed([{active:true},{active:false},{active:true}]) === 2`.
  - `coaches.test.ts` (replace modifier cases): an order line with `coach: { id: "m", name: "Coach Migs", clientRate: 100000, payRate: 70000, hours: 2 }`, `qty: 1`, `booking: { date: "2026-12-09", hour: 16, hours: 2 }` → session `{ coachId: "m", fee: 140000, hours: 2 }`; a line without `coach` yields no session; the price flag still fires when the client paid less than `unitPrice`.
  - `permissions.test.ts`: `perm(undefined, "coach", k) === "hide"` for every POS and admin tab.
- [ ] **Step 2: Run** `npm test -w @pm/shared` → new tests FAIL.
- [ ] **Step 3: Implement.** `coachSessions(orders)` drops the `groups` parameter and reads `line.coach`; fee = `payRate × hours × qty`; remove `coachOf`, `coachFee`, `isCoachMod`, `noteWhen`. Set `DEFAULTS.coach` to all hide.
- [ ] **Step 4: Update callers:** `grep -rn "coachSessions\|coachOf\|coachFee" app/src` and change each call to `coachSessions(orders)` (no groups); `OptionsSheet.tsx` keeps its own local `isCoachMod` until Task 9.
- [ ] **Step 5: Run** `npm test && npm run typecheck` → PASS.
- [ ] **Step 6: Commit** `feat(shared): coach profile, line coach, coach limit`.

## Phase 2 — Logins, profiles, rules

### Task 3: Worker coach routes and coach limit

**Files:**
- Create: `worker/src/routes/coaches.ts`
- Modify: `worker/src/routes/staff.ts` (staff limit excludes role `coach`), `worker/src/routes/http.ts` (`EMAIL` regex), `worker/src/context.ts` (`listCoaches`, `writeCoach`, `getCoach`), `worker/src/index.ts` (routes), `worker/test/routes.test.ts`

**Interfaces:**
- Produces (POST, managers `owner|superadmin|admin`):
  - `/coach/create` body `{ name, email?, clientRate, payRate, intro?, color? }` → `{ coachId }`; writes `coaches/{coachId}` with `uid: null`, `active: true`, `bookable: false`. Error `coach_limit` when `coachLimitUsed >= coachLimit`.
  - `/coach/invite` body `{ coachId, email }` → `{ uid }`; creates auth user (real email, random 24-char password, display name), claims `buildClaims({ tenantId, role: "coach", sub: mirror })`, writes `staff/{uid}` `{ role: "coach", active: true, name, email }`, sets `coaches/{coachId}.uid/email`. Errors `email_taken` (EMAIL_EXISTS), `bad_email`, `already_linked`.
  - `/coach/link` body `{ coachId, uid }` → links an existing staff login (owner who coaches); no claims change. Error `already_linked`.
  - `/coach/invite` and `/coach/link` also write `staff/{uid}.coachId = coachId` (the rules in Task 4 and `session.coachId` in Task 7 read it).
  - `/coach/update` body `{ coachId, active? }` → turning on checks `coach_limit`; turning off also disables its role-`coach` login (`setDisabled`) and clears claims.
  - `ProductCtx.listCoaches(t): Promise<{ id: string; active: boolean; uid: string | null }[]>`, `getCoach(t, id)`, `writeCoach(t, id, data)`
- Consumes: `coachLimit`, `coachLimitUsed` (Task 2).

- [ ] **Step 1: Write failing tests** in `worker/test/routes.test.ts` with the existing fake ctx: create succeeds under limit and fails `409 coach_limit` at 3 with no `limits.coaches`; invite sets claims `r: "coach"` and `staff/{uid}.role == "coach"`; invite with EMAIL_EXISTS → `409 email_taken`; cashier caller → `403 not_allowed`; `/staff/create` with 5 active staff of which 2 are role `coach` and `limits.staff: 4` succeeds.
- [ ] **Step 2: Run** `npm test -w worker` → FAIL.
- [ ] **Step 3: Implement** `worker/src/routes/coaches.ts` and wire routes in `index.ts` `routes` map. Coach routes allow `["admin","owner","superadmin"]`.
- [ ] **Step 4: Run** `npm test -w worker` → PASS.
- [ ] **Step 5: Commit** `feat(worker): coach create, invite, link, update with coach limit`.

### Task 4: Firestore rules for coaches

**Files:**
- Modify: `firebase/pos/firestore.rules`, `firebase/pos/tests/rules.test.ts`

**Interfaces:**
- Produces rule helpers: `isCrew(c)` = `isStaff(c) && role(c) != 'coach'`; `R`/`W` now use `isCrew`; `coachIdOf(c)` = `get(.../staff/$(uid)).data.get('coachId', null)` (written by `/coach/invite` and `/coach/link` — add `coachId` to the staff doc in Task 3).
- Collections:
  - `coaches/{id}`: read `isCrew && has('coaches')` or own (`resource.data.uid == request.auth.uid`); write `isAdmin && live('coaches')` except `uid`, `email`, `active` (Worker only).
  - `coachAvailability/{id}`: read crew or own; create/update/delete by admin, or by owner of `coachId` (`coachIdOf(c) == request.resource.data.coachId`), `live('coaches')`.
  - `coachPublic/{id}`: read `true`; write same as `coachAvailability`.
  - `coachBookings/{group}`: read crew or own; create by crew `W('bookings')`, or public when `publicBookingOn(c)` with keys exactly `['coachId','date','hour','hours','court','product','clientName','note','coachStatus','answeredBy','answeredByName','answeredAt','payRate','createdAt']` and `coachStatus in ['pending','accepted']`; update by crew, or by own coach only `affectedKeys().hasOnly(['coachStatus','answeredBy','answeredByName','answeredAt','declineReason'])` when `resource.data.coachStatus == 'pending'`.
  - `courtBookings/{id}`: own coach may update only `['coachStatus','coachAnsweredBy','coachAnsweredByName','coachAnsweredAt','declineReason','status']` while `resource.data.coachStatus == 'pending'` and `resource.data.coachId == coachIdOf(c)`; `status` may only go `pending → reserved`. Coach may delete own pending slots and their `busy` docs (decline). Public create additionally allows `kind == 'coaching'` with `coachId is string`.
  - `coachEarnings/{id}`: read crew admin or own; write `isAdmin && live('coaches')`.
- [ ] **Step 1: Write failing tests** (`describe("Coach rules")`, coach context `as("coach", ["core","coaches","bookings"])` with `staff/u-coach { role: "coach", active: true, coachId: "m" }`):
  - coach cannot read `orders/o1`, `customers/c1`, `coachPayouts/p1`, `courtBookings/x` ✗; reads `coachBookings/g1` with `coachId: "m"` ✓ and `coachId: "r"` ✗
  - coach writes `coachAvailability/s1` with `coachId: "m"` ✓, `coachId: "r"` ✗
  - coach updates own pending `coachBookings/g1` `coachStatus: "accepted"` ✓; same doc when already `accepted` ✗; changing `payRate` ✗
  - public creates `coachBookings/g2` with `coachStatus: "pending"` ✓ and with extra key `price` ✗
  - cashier still reads `orders/o1` ✓ (regression); owner reads `coaches/m` ✓
  - two creates of `busy/2026-12-09_07_km` — second ✗ (Review Focus 3)
- [ ] **Step 2: Run** `npm run test:rules` → FAIL.
- [ ] **Step 3: Implement** rules as above.
- [ ] **Step 4: Run** `npm run test:rules` → PASS (all existing suites too).
- [ ] **Step 5: Commit** `feat(rules): coach collections and coach-safe access`.

### Task 5: Coach profiles in Staff, licensing console field

**Files:**
- Create: `app/src/data/coaches.ts`, `app/src/features/admin/CoachProfileSheet.tsx`
- Modify: `app/src/features/admin/StaffPage.tsx`, `app/src/data/live.ts` (live `coaches` list in `useLive`), `console/src/pages/PackagesPage.tsx` and `console/src/pages/ClientPage.tsx` (Coaches limit input next to Staff)

**Interfaces:**
- Produces (`app/src/data/coaches.ts`):
  - `useLive` gains `coaches: CoachProfile[]` (live `coaches` collection, crew only)
  - `createCoach(input: { name: string; email: string; clientRate: number; payRate: number; intro: string }): Promise<string>` → `/coach/create` then, if email, `inviteCoach`
  - `inviteCoach(coachId: string, email: string): Promise<void>` → `/coach/invite`, then `sendPasswordResetEmail(auth, email, { url: \`${location.origin}/${tenant}/coach\` })`
  - `linkCoachToLogin(coachId: string, uid: string): Promise<void>`
  - `saveCoach(id: string, patch: Partial<Pick<CoachProfile, "name" | "bookable" | "clientRate" | "payRate" | "intro" | "color">>): Promise<void>` — batch: update `coaches/{id}`, rewrite `coachPublic/{id}` via `syncCoachPublic`, audit line
  - `syncCoachPublic(b: WriteBatch, p: CoachProfile, series: AvailSeries[]): void`
- UI (mockup screen G): Staff list shows coaches under a "Coaches" heading with "Coach logins: x of y"; "Add coach" sheet (name, email, client price per hour, coach pay per hour, intro); profile sheet fields per mockup incl. "Venue keeps per hour", Resend invite, Turn off coach, "Link to a staff login" select (non-coach staff). Errors map: `coach_limit` → "Your plan allows {limit} coaches. Turn one off or ask PickleManage for more.", `email_taken` → "That email already has a PickleManage login. Use another email."
- [ ] **Step 1: Write failing test** `app/src/data/coaches.test.ts`: `syncCoachPublic` writes a doc without `payRate`, `email`, `uid` (mock batch records `set` payload).
- [ ] **Step 2: Run** `npm test -w app -- coaches` → FAIL.
- [ ] **Step 3: Implement** data functions and sheets (load `frontend-design`; follow `StaffPage` patterns: `Sheet`, `Field`, `Button`, `toast`).
- [ ] **Step 4: Run** `npm test -w app && npm run typecheck -w app && npm run typecheck -w console` → PASS. Manual: `npm run dev -w app`, add a coach with an email, confirm the reset email arrives and the coach doc has `uid`.
- [ ] **Step 5: Commit** `feat: coach profiles and invites in Staff`.

## Phase 3 — Availability

### Task 6: Availability calendar, series and day edits (shared by coach and admin)

**Files:**
- Create: `app/src/features/coaches/AvailabilityCalendar.tsx`, `app/src/features/coaches/SeriesSheet.tsx`, `app/src/features/coaches/DaySheet.tsx`, `app/src/data/coachAvail.ts`, `app/src/data/coachAvail.test.ts`
- Modify: `app/src/features/coaches/CoachesPage.tsx` (becomes a shell with segmented control Availability · Requests (n) · Payouts; current content moves to `PayoutsView.tsx` unchanged except Task 10), create `app/src/features/coaches/PayoutsView.tsx`, `app/src/features/coaches/AvailabilityGrid.tsx`

**Interfaces:**
- Produces (`app/src/data/coachAvail.ts`):
  - `useCoachSeries(coachId: string | null): { rows: AvailSeries[]; loading: boolean }` (null = all coaches, crew only)
  - `saveSeries(s: Omit<AvailSeries, "id"> & { id?: string }): Promise<void>`
  - `editDay(s: AvailSeries, date: string, e: AvailException | null): Promise<void>` (null clears)
  - `dayOffAll(coachId: string, series: AvailSeries[], date: string): Promise<void>` — `{off:true}` on every series covering the date
  - `splitFrom(s: AvailSeries, date: string, patch: Parameters<typeof splitSeries>[2]): Promise<void>`
  - `deleteSeries(s: AvailSeries): Promise<void>` (confirmation in UI: "Delete Weekday mornings? Booked sessions stay.")
  - Every write also calls `syncCoachPublic` for that coach in the same batch, and writes an audit line.
  - `bookedConflicts(series: AvailSeries[], sessions: { date: string; hour: number; hours: number }[]): { date: string; hour: number }[]` — booked hours now outside availability (spec edge case)
- Consumes: Task 1 engine, Task 5 `syncCoachPublic`.
- UI: mockup screens C, D, F. Calendar month view with per-range bars (solid = auto, outlined = needs confirmation, amber = edited day, strikethrough = off). Day tap → `DaySheet` with four options per mockup. `SeriesSheet` fields per mockup incl. "Confirm bookings automatically" (default off), summary from `seriesSummary`, warning when ranges fall outside `useBK.schedule.open/close`: "Hours outside {open}–{close} won't show to customers." Admin `AvailabilityGrid`: week grid per mockup F; "Set hours for {name}" opens `SeriesSheet` for that coach; cells with `bookedConflicts` show a warning icon with tooltip "Booked, but {name} is off". Dashboard "Needs your attention" (`app/src/features/today` or wherever the attention list is built — search `Needs your attention`) adds one amber row per coach with conflicts in the next 14 days: "{name} is off but has {n} session(s)", opening Coaches › Availability.
- [ ] **Step 1: Write failing tests** `coachAvail.test.ts`: `bookedConflicts([A with {"2026-12-25":{off:true}}], [{date:"2026-12-25",hour:6,hours:1}])` → `[{date:"2026-12-25",hour:6}]`; a session inside hours → `[]`.
- [ ] **Step 2: Run** `npm test -w app -- coachAvail` → FAIL.
- [ ] **Step 3: Implement** (load `frontend-design`).
- [ ] **Step 4: Run** `npm test -w app && npm run typecheck -w app` → PASS. Manual: create the mockup's two series, edit Dec 16 "this day only", split from Dec 16, mark Dec 25 off; check `coachPublic/{id}.series` reflects each change.
- [ ] **Step 5: Commit** `feat: coach availability calendar and admin grid`.

## Phase 4 — Coach view and requests

### Task 7: Coach login and phone shell

**Files:**
- Create: `app/src/features/coach/CoachLogin.tsx`, `app/src/features/coach/CoachApp.tsx`, `app/src/app/coachGuard.ts`, `app/src/app/coachGuard.test.ts`
- Modify: `app/src/app/router.tsx`, `app/src/app/AppShell.tsx` (menu item "Coach view" when the signed-in uid has a linked coach profile), `app/src/stores/session.ts` (`coachId: string | null` from `staff/{uid}.coachId`)

**Interfaces:**
- Produces:
  - `coachGuard(s: { loading: boolean; user: {uid:string}|null; claims: Claims|null; coachId: string | null }, routeTenant: string): "loading" | "signed-out" | "wrong-venue" | "not-coach" | "ready"`
  - Routes: `/:tenant/coach` → `CoachApp` (signed in) or `CoachLogin`; **not** under `RequireStaff`/`DeviceGate`. `RequireStaff` sends role `coach` to `/${claims.t}/coach`.
  - `CoachApp` tabs: Schedule, Requests (badge), Availability, Earnings — bottom tab bar per mockup.
- `CoachLogin`: email + password (`signInWithEmailAndPassword` with the real email), Continue with Google (`signInGoogle`), "Forgot password?" → `sendPasswordResetEmail`. Copy: title "Sign in as a coach", wrong-venue message "This login belongs to another venue." 
- [ ] **Step 1: Write failing tests** `coachGuard.test.ts`: role `coach` with `claims.t == "pkl"` on `/pkl/coach` → `ready`; on `/abc/coach` → `wrong-venue`; role `owner` with `coachId: "m"` → `ready`; role `cashier` with `coachId: null` → `not-coach`.
- [ ] **Step 2: Run** `npm test -w app -- coachGuard` → FAIL.
- [ ] **Step 3: Implement** (load `frontend-design`; phone-first, max width 480 px).
- [ ] **Step 4: Run** `npm test -w app && npm run typecheck -w app` → PASS. Manual: invited coach signs in on a phone-sized window, lands on `/pkl/coach`, opening `/pos/pos` redirects back; owner sees "Coach view" in the menu.
- [ ] **Step 5: Commit** `feat: coach login and phone view shell`.

### Task 8: Coach-safe booking copies, requests, accept/decline

**Files:**
- Create: `app/src/data/coachBookings.ts`, `app/src/data/coachBookings.test.ts`, `app/src/features/coach/CoachSchedule.tsx`, `app/src/features/coach/CoachRequests.tsx`, `app/src/features/coaches/RequestsView.tsx`
- Modify: `app/src/data/bookings.ts` (`bkPut`, `bkDel`, `bookingWrites`, `approve`, `move`, `drop` keep `coachBookings` in step), `app/src/app/AppShell.tsx` (Coaches badge = pending coaching requests)

**Interfaces:**
- Produces:
  - `coachCopy(slots: Slot[]): CoachBookingDoc | null` — one doc per booking group; fields exactly the rules' key list (Task 4); `payRate` from the line/profile; `null` when no `coachId`
  - `answerAsCoach(group: string, accept: boolean, reason: string | null): Promise<"ok" | "already">` — transaction: reads `coachBookings/{group}`; if not pending returns `"already"`; accept → `coachStatus: accepted`, court slots `status: reserved` (online pending only); decline → deletes court slots, court `busy` and coach `busy` docs, sets `declined`, writes `bookingLost` kind `declined`
  - `answerForCoach(group: string, accept: boolean, reason: string | null): Promise<"ok" | "already">` — staff version, `answeredBy: "staff"`, audit line "Approved for coach {name}"
  - `moveResetsCoach(prev: {date:string;hour:number;coachId:string}, next: {date:string;hour:number;coachId:string}, series: AvailSeries[], managerApproved: boolean): CoachStatus` — `accepted` if unchanged, or new hours auto-accept, or `managerApproved`; else `pending`
- UI: mockup A (timeline from `coachBookings` + `hoursOn`), B (Accept / Decline with optional reason sheet; "Already answered by {name}" toast on `"already"`), admin Requests view ("Waiting for coach", oldest first, waited time, Approve for coach / Decline; declined online requests with GCash show "Declined by coach. Refund the payment or move it to another coach.").
- [ ] **Step 1: Write failing tests** `coachBookings.test.ts`: `coachCopy` has no `price`, `phone`, `email`, `payRef`, `status` keys; `moveResetsCoach` cases: same time → `accepted`; new time inside non-auto hours → `pending`; new time inside auto hours → `accepted`; manager approved → `accepted`.
- [ ] **Step 2: Run** `npm test -w app -- coachBookings` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test -w app && npm run typecheck -w app && npm run test:rules` → PASS. Manual: two tabs (staff + coach) — staff approves for coach, then coach taps Accept → "Already answered by staff (…)" (Review Focus 4).
- [ ] **Step 5: Commit** `feat: coach requests, accept and decline`.

## Phase 5 — Booking with a coach

### Task 9: Coach picker in POS and "Needs a coach" packages

**Files:**
- Create: `app/src/features/bookings/CoachPicker.tsx`, `app/src/features/bookings/coachChoices.ts`, `app/src/features/bookings/coachChoices.test.ts`
- Modify: `app/src/features/pos/OptionsSheet.tsx` (remove `isCoachMod`; when `product.needsCoach`, show `CoachPicker` after date/time; set `line.coach`, `booking.coachId`, `booking.coachStatus: "accepted"`), `app/src/features/admin/MenuPage.tsx` (package toggle "Needs a coach"), `app/src/data/bookings.ts` (`bookingWrites` writes `coachId`, `coachName`, `coachStatus`, `coachAnsweredBy: "staff"`), `app/src/features/pos/CartPanel.tsx` (line price = `coachLinePrice`)

**Interfaces:**
- Produces:
  - `coachChoices(i: { coaches: CoachProfile[]; series: AvailSeries[]; takenCoach: Set<string>; date: string; hour: number; hours: number; manager: boolean }): { coach: CoachProfile; state: "free" | "busy" | "off"; next: { date: string; hour: number } | null }[]` — only `active && bookable`; sorted free first then name; `busy` = a `busy` coach-hour exists (never selectable); `off` = outside availability (selectable only when `manager`, after confirm "Coach {name} isn't available at this time. Book anyway?")
- Consumes: Task 1 (`isCoachOpen`, `nextOpen`), Task 2 (`LineCoach`, `coachLinePrice`).
- [ ] **Step 1: Write failing tests** `coachChoices.test.ts`: inactive or `bookable:false` coach omitted; booked coach-hour → `busy`; outside hours → `off` with `next`; ordering free first.
- [ ] **Step 2: Run** `npm test -w app -- coachChoices` → FAIL.
- [ ] **Step 3: Implement** (load `frontend-design`; picker rows per mockup H).
- [ ] **Step 4: Run** `npm test -w app && npm run typecheck -w app` → PASS. Manual: sell a 1-hr coaching package with Coach Migs at a free hour; check `courtBookings` slot `coachStatus: accepted`, `busy/..._km` exists, `coachBookings/{group}` exists, line price = court + ₱1,000.
- [ ] **Step 5: Commit** `feat(pos): coach picker for coaching packages`.

### Task 10: Coaching on the public booking page

**Files:**
- Create: `app/src/features/public/BookCoaching.tsx`, `packages/shared/src/onlineCoaching.ts`, `packages/shared/src/onlineCoaching.test.ts`
- Modify: `app/src/features/public/BookPage.tsx` (first step "Court rental · Coaching" when the venue has active `needsCoach` packages and at least one bookable coach; reads `coachPublic`)

**Interfaces:**
- Produces:
  - `onlineCoachingDocs(r: { date: string; hour: number; hours: number; court: number; coachId: string; coachName: string; product: string; productId: string; price: number; contact: OnlineContact; gcashRef: string | null; auto: boolean }): { group: string; slots: { id: string; busy: Record<string, unknown>; booking: Record<string, unknown> }[]; coachBusy: { id: string; data: Record<string, unknown> }[]; coachCopy: Record<string, unknown> }`
    - court slots: `kind: "coaching"`, `status: "pending"`, `source: "online"`, `coachStatus: auto ? "accepted" : "pending"`, `coachAnsweredBy: auto ? "auto" : null`
    - `coachCopy.payRate` is `0` from the public page (public never sees pay); staff tools fill it from the profile on approve/payout.
- Flow (mockup H): package → date → time (hours where at least one coach is free **and** a court is free) → Pick a coach (`coachChoices` with `manager: false`) → contact → pay (existing GCash/venue step) → done text: auto → "You're booked with {coach}."; else "Request sent. {coach} will confirm."
- [ ] **Step 1: Write failing tests** `onlineCoaching.test.ts`: `auto: true` → slots `coachStatus: "accepted"`; `auto: false` → `"pending"`; ids follow `slotIds`; coach busy ids follow `coachKey`; `coachCopy` keys exactly the Task 4 list.
- [ ] **Step 2: Run** `npm test -w @pm/shared -- onlineCoaching` → FAIL.
- [ ] **Step 3: Implement.** Write all docs in one batch like `onlineBookingDocs`; on refusal show the existing "someone else took that time" message.
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run test:rules` → PASS. Manual: book online in auto hours (appears on the coach's Schedule as confirmed) and in needs-confirmation hours (appears in Requests).
- [ ] **Step 5: Commit** `feat(book): coaching on the public booking page`.

### Task 11: Earnings for coaches, payouts on the new fee

**Files:**
- Create: `app/src/features/coach/CoachEarnings.tsx`, `app/src/data/coachEarnings.ts`, `app/src/data/coachEarnings.test.ts`
- Modify: `app/src/features/coaches/PayoutsView.tsx` (use `coachSessions(orders)` without groups; coach list from `useLive.coaches`; remove the "add an option group named Coach" banner → "No coaches yet. Add one in Settings › Staff."), payout save/finalize/void/payment write `coachEarnings/{payoutId}` in the same batch; `app/src/features/expenses/*` payment writes also refresh `coachEarnings` paid amount (search `source: "coach_payout"`)

**Interfaces:**
- Produces: `earningsCopy(p: Payout, paid: number): { coachId: string; weekStart: string; weekEnd: string; status: "draft" | "final" | "void"; total: number; paid: number; sessions: { date: string; hour: number | null; hours: number; client: string; product: string; fee: number }[]; adjustments: { label: string; amount: number }[] }` — no `clientUnpaid`, no `flag`.
- Coach Earnings screen (mockup E): week picker; Sessions, You earned (from `coachBookings` accepted in the week × payRate), Paid to you, Still to receive; sessions marked Paid / Not yet by whether they appear in a final `coachEarnings`.
- [ ] **Step 1: Write failing test** `coachEarnings.test.ts`: `earningsCopy` output has no `clientUnpaid` or `flag` in any session; `paid` carried through.
- [ ] **Step 2: Run** `npm test -w app -- coachEarnings` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run typecheck` → PASS. Manual: finalize and pay a payout; the coach's Earnings shows it as paid.
- [ ] **Step 5: Commit** `feat: coach earnings and payouts on coach pay rate`.

### Task 12: Docs and end-to-end check

**Files:**
- Modify: `claude/POS_COACHES_EXPENSES.md`, `claude/POS_COURT_BOOKINGS.md`, `claude/POS_ROLES_PERMISSIONS.md` (Project docs: coach profiles, availability, request flow, coach role, new collections)
- [ ] **Step 1:** Update the three Project docs to describe what shipped (no plans, no TBDs).
- [ ] **Step 2: Run** `npm test && npm run typecheck && npm run test:rules && npm run build` → all PASS.
- [ ] **Step 3:** Walk the mockup's eight screens against the running app at 375 px and 1280 px (`vectorlab-ux-skills:ux-audit`); fix any gaps in the owning task's files.
- [ ] **Step 4: Commit** `docs: coaches availability and requests`.
