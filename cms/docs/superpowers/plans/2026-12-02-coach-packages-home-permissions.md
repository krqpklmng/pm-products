# Coaching packages, venue charge, coach Home, split permissions: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Coach fee lives on the coaching package (price = court + coach fee), a fixed venue charge per hour is deducted in payouts, booked sessions without an order show in Payouts, Coaches permissions split into four, and coaches get a Home tab.

**Architecture:** Pure logic in `packages/shared` (pricing, permissions, outlook) with Vitest tests; app screens consume it. Fee is snapshotted on order lines (`line.coach.fee`), court-hour slots (`coachFee`) and coach copies (`fee`); old data falls back to `payRate × hours`. Rules get a `coachEdit(c, key)` helper reading the permission matrix with the same fallback as the app.

**Tech Stack:** TypeScript 5.9, React 19, Vite, Tailwind, Firebase Firestore, Cloudflare Worker, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-coach-packages-home-permissions-design.md`

## Global Constraints

- Money in centavos (integers); display with `peso()`.
- Light theme only; match existing coach view (header, bottom tab bar, `rounded-[var(--radius-card)]`, `bg-bg` tiles, `text-accent`).
- Old data keeps working: `line.coach` without `fee` → `payRate × hours`; copies without `fee` → `(payRate || coach.payRate) × hours`. Coach docs keep `clientRate`/`payRate` (never deleted, just not shown).
- Packages with `needsCoach` and no `coachFee` can't be booked (POS greyed "Set the coach fee in Menu first", hidden on the public page).
- Default permissions: cashier Edit on Availability/Requests, Hidden on Payouts/profiles; admin/owner/superadmin Edit on all four; stacker/coach Hidden. A role with no saved value for a new key gets the higher of its saved `a_coach` and the default.
- Copy rules: sentence case, verb-first buttons, no "please"/"successfully".

## Review Focus

1. A package with `coachFee: 0` is valid and bookable (0 ≠ missing). Test in Task 1 (`productBlock`).
2. A payout where all picked sessions are removed must drop the venue charge line to 0 hours, not leave a stale deduction. Test in Task 3 (`venueChargeLine(0, rate)` → null).
3. A booked session that later gets an order must not be counted twice in Payouts. Test in Task 3 (`bookedOnly`).
4. A cashier whose venue saved `a_coach: "hide"` for cashier still gets the new defaults (Edit avail/req) since max(saved, default). Test in Task 2.
5. Coach Home at a day with no sessions and no availability shows "No sessions today." and no Now card. Test in Task 3 (`dayOutlook`).

---

### Task 1: Shared pricing (package coach fee)

**Files:**
- Modify: `packages/shared/src/pos/cart.ts`, `packages/shared/src/coachProfile.ts`, `packages/shared/src/coaches.ts`
- Test: `packages/shared/src/coaches.test.ts`, `packages/shared/src/coachProfile.test.ts`, `packages/shared/src/pos/cart.test.ts`

**Interfaces (produces):**
- `MenuItem.coachFee?: number | null`
- `LineCoach { id; name; hours; fee?: number; clientRate?: number; payRate?: number }`
- `lineCoachFee(c: LineCoach): number` = `c.fee ?? (c.payRate ?? 0) * c.hours`
- `packagePrice(components: {price:number}[], coachFee: number | null | undefined): number`
- `productBlock(p)` returns `"coachFee"` when `p.needsCoach && p.coachFee == null`
- `CoachProfile.clientRate?/payRate?` optional; `CoachPublic` without `clientRate`; `coachLinePrice` removed.

- [ ] Tests: `lineCoachFee({fee:80000,hours:1})===80000`; legacy `{payRate:35000,hours:2}` → 70000; `coachSessions` fee = fee × qty (new) and payRate × hours × qty (legacy); `packagePrice([{price:50000}],80000)===130000`; `productBlock` needsCoach without fee → `"coachFee"`, with `coachFee:0` → `"booking"`; `toCoachPublic` has no `clientRate`.
- [ ] Run `npx vitest run` in packages/shared → FAIL, implement, → PASS. Typecheck.

### Task 2: Shared permissions split

**Files:** Modify `packages/shared/src/permissions.ts`; Test `packages/shared/src/permissions.test.ts`

**Interfaces (produces):**
- `COACH_KEYS = [["a_coach_avail","Availability"],["a_coach_req","Requests"],["a_coach_pay","Payouts"],["a_coach_prof","Coach profiles"]] as const`; `type CoachKey`
- `COACH_DEFAULTS: Record<Role, Record<CoachKey, Level>>`
- `coachPerm(matrix, role, key): Level` — saved value if present; else max(saved `a_coach`, default); superadmin edit.
- `coachAccess(key, role, matrix, license, now): Level` — capped by `coaches` module like `access`.
- `access("a_coach", …)` = max of the four `coachAccess` levels.

- [ ] Tests: cashier no matrix → avail edit, req edit, pay hide, prof hide; admin no matrix → all edit; admin saved `a_coach:"view"` → pay edit (default wins); cashier saved `a_coach:"hide"` → avail edit; saved explicit `a_coach_pay:"view"` for admin → view; `access("a_coach","cashier",…)` → edit; stacker → hide; module absent → hide.
- [ ] FAIL → implement → PASS.

### Task 3: Shared coach money and outlook

**Files:** Create `packages/shared/src/coachOutlook.ts` (+ export in index); Test `packages/shared/src/coachOutlook.test.ts`

**Interfaces (produces):**
- `copyFee(b: { fee?: number; payRate?: number; hours: number }, legacyPayRate = 0): number`
- `venueChargeLine(hours: number, rate: number): { label: string; amount: number; kind: "venue" } | null` — label `Venue charge, 3 hrs × ₱100.00`; null when hours or rate is 0.
- `bookedOnly<T extends {id:string; coachId:string; date:string; hour:number; coachStatus:string}>(copies: T[], sessions: {group?: string|null; coachId:string; date:string; hour:number|null}[]): T[]` — accepted copies with no session of the same group, or same coach+date+hour.
- `CoachSession.group?: string | null` (from `l.booking.id`).
- `dayOutlook(copies, ranges: {from;to}[], date, nowHour) → { sessions; now: copy|null; next: copy|null; open: {from;to}[] }` (accepted only, open = ranges minus booked hours, only hours ≥ nowHour today).
- `weekOutlook(copies, weekStart, rate, legacyPayRate) → { sessions; hours; fees; charge; net }`.

- [ ] Tests for each (including Review Focus 2, 3, 5).
- [ ] FAIL → implement → PASS.

### Task 4: Menu coach fee and attention items

**Files:** Modify `app/src/features/admin/MenuPage.tsx`, `app/src/features/dashboard/DashboardPage.tsx`, `app/src/demo.ts`

- [ ] Menu editor: "Coach fee (₱)" Field when Needs a coach is on; price = `packagePrice(comps, fee)`, breakdown text "Court Rental ₱500.00 + Coach fee ₱800.00 = ₱1,300.00"; save writes `coachFee` (null when not needsCoach); validation requires a fee when needsCoach. New help text per spec.
- [ ] Menu list banner: "N coaching packages need a coach fee" listing names (needsCoach && coachFee == null).
- [ ] Dashboard: same item under Needs your attention, linking `/admin/a_menu`.
- [ ] Demo data: products with coachFee; coaches without rate display dependence.
- [ ] `npx tsc -p app/tsconfig.json` clean.

### Task 5: Booking flows use the package fee

**Files:** Modify `app/src/features/pos/{cartStore.ts,OptionsSheet.tsx,PosPage.tsx,ProductGrid.tsx}`, `app/src/features/bookings/{BookingSheets.tsx,CoachPicker.tsx,coachChoices.ts}`, `app/src/data/{bookings.ts,coachBookingsPure.ts}`, `app/src/features/public/{BookPage.tsx,BookCoaching.tsx}`, `packages/shared/src/onlineCoaching.ts`
Tests: `app/src/data/coachBookingsPure.test.ts`, `packages/shared/src/onlineCoaching.test.ts`, `app/src/features/bookings/coachChoices.test.ts`

- [ ] `coachCopy(slots, fallbackFee)` returns `fee` = first slot's `coachFee` ?? fallbackFee; key list adds `fee`. Test.
- [ ] `OnlineCoachingRequest.coachFee`; slots carry `coachFee`; copy has `fee`, no `payRate`. Test.
- [ ] POS: `LineCoach` = `{ id, name, hours, fee: product.coachFee }`; line price = package price (no addition); `productBlock` "coachFee" greyed with text "Set the coach fee in Menu first"; `bookingWrites` rows carry `coachFee`, copy fee from line.
- [ ] Court Bookings pay: line coach fee from product; slots without coachFee use legacy.
- [ ] Coach picker / public coach list: no price column. Public packages only with coachFee != null; total = package price.
- [ ] Tests + typecheck green.

### Task 6: Coaches admin (permissions, payouts, profiles, venue charge)

**Files:** Modify `app/src/features/coaches/{CoachesPage.tsx,PayoutsView.tsx,CoachListView.tsx,CoachProfileSheet.tsx,AvailabilityGrid.tsx,RequestsView.tsx}`, `app/src/features/admin/PermissionsPage.tsx`, `app/src/data/{coaches.ts,coachText.ts}`, `app/src/lib/useTab.ts`

- [ ] `useCoachLevel(key)` hook. CoachesPage shows only views not hidden, each with its own edit flag.
- [ ] PermissionsPage: replace the Coaches row with the four COACH_KEYS rows (label "Coaches: Availability" etc.), saved with the matrix.
- [ ] Payouts: booked-only rows (greyed, "Booked, no order yet", not pickable); KPIs per spec; Create payout adds `venueChargeLine` recalculated from picked sessions, removable; stored adjustment `kind:"venue"`.
- [ ] Profile sheet without rates; list shows login/bookable only; `createCoach` without rates; `syncCoachPublic` full write only with profile edit.
- [ ] Coaches view card "Venue charge to coaches, per hour" saved to `settings/coaching.venueCharge` (profile edit).
- [ ] Typecheck + app tests green.

### Task 7: Rules and Worker

**Files:** Modify `firebase/pos/firestore.rules`, `firebase/pos/tests/rules.test.ts`, `worker/src/routes/coaches.ts`, `worker/src/context.ts`, `worker/test/coaches.test.ts`

- [ ] Rules: `coachEdit(c, key)`; availability + coachPublic series writes by `a_coach_avail` editors; coach profile updates and payouts/earnings by `a_coach_prof`/`a_coach_pay`; `settings/coaching` read by any staff incl. coach, write by `a_coach_prof`; coach copy keys add `fee`, public create requires `fee` == product coachFee via the slot's productId and no non-zero payRate.
- [ ] Worker: `/coach/*` allowed when `coachPerm(matrix, role, "a_coach_prof") === "edit"` and role != coach; rates optional on create. Tests: cashier denied by default, cashier allowed when matrix gives edit, create without rates ok.
- [ ] Worker tests green; rules tests written (emulator run noted).

### Task 8: Coach Home tab

**Files:** Create `app/src/features/coach/CoachHome.tsx`; Modify `app/src/features/coach/CoachApp.tsx`, `CoachEarnings.tsx`, `CoachRequests.tsx`

- [ ] Home first tab (icon `home`), header title "Hello, {name}" with date above; uses `dayOutlook`/`weekOutlook`, pending requests with inline Accept/Decline (reuse `answerAsCoach`, decline sheet), venue charge from `settings/coaching`.
- [ ] Earnings/Requests use `copyFee`; Earnings shows venue charge and net.
- [ ] Typecheck + all tests green; build passes.

### Task 9: Docs

- [ ] Update project doc `claude/POS_COACHES.md` with the new model; note rules tests need `npm run test:rules`.
