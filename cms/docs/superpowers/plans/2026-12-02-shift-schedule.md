# Shift schedule Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native, this session). Steps use checkbox syntax.

**Goal:** Managers assign shifts (with optional custom duty roles) in a week/month calendar; every staff login sees it read-only.

**Architecture:** Pure helpers in `@pm/shared` (tested), two Firestore collections (`dutyRoles`, `roster`) with rules, a thin data file, and one lazy page under the POS tab `sched`.

**Tech Stack:** TypeScript, React, Firestore, vitest, Tailwind (existing `@pm/ui`).

**Spec:** `docs/superpowers/specs/2026-12-02-shift-schedule-design.md`; mockup `2026-12-02-shift-schedule-mockup.html`.

## Global Constraints
- Times are minutes since midnight, multiples of 30, `from < to`, inside venue `schedule.open..close` hours (`useBK` schedule, default `SCHEDULE0` 7–22). No past-midnight.
- Dates are Manila `YYYY-MM-DD` (`todayISO`, `isoPlus` from `@pm/shared`).
- Overlaps warn, never block. Duty role optional. Repeat max 12 weeks.
- Collection is `roster` (not `shifts`, which is the cash drawer). Tab key `sched`, label "Schedule", module `core`.
- Edit = manager roles only (rules: `isAdmin`); everyone else view. Coach role: hidden (existing test: coach sees no tab).
- Staff docs are readable only by admins/self, so every roster doc stores `personName`.

## Review Focus
- Repeat on weekdays that never occur in the window returns `[]` and the save button is disabled.
- Deleting a duty role in use leaves shifts valid (roleId cleared).
- Two shifts same person same day both render; overlap flagged only for the same person.
- End time options never exceed `close`; start options never reach `close`.
- Cashier who somehow has edit level in the matrix still cannot write (rules).

---

### Task 1: Pure roster helpers
**Files:** Create `packages/shared/src/roster.ts`, `packages/shared/src/roster.test.ts`; Modify `packages/shared/src/index.ts` (add `export * from "./roster";`).

**Produces:**
```ts
export interface RosterShift { id: string; personId: string; personName: string; personKind: "staff" | "coach"; date: string; from: number; to: number; roleId: string | null; groupId: string | null; note: string | null }
export interface DutyRole { id: string; name: string; color: string }
export const MAX_REPEAT_WEEKS = 12;
export const ROLE_COLORS: string[]; // 6 hex colours, auto-assigned in order
export const minLabel: (m: number) => string;                       // 390 -> "6:30 AM", 720 -> "12:00 PM", 1320 -> "10:00 PM"
export const timeOptions: (open: number, close: number) => number[]; // open*60 .. close*60 step 30, inclusive
export const timeError: (from: number, to: number, open: number, close: number) => string; // "" when valid
export const repeatDates: (start: string, weekdays: number[], weeks: number) => string[];  // dates in [start, start+weeks*7-1] whose weekday (0=Sun) is chosen; weeks clamped 1..12
export const overlapsOf: (all: RosterShift[], c: { id?: string; personId: string; date: string; from: number; to: number }) => RosterShift[];
export const weekDates: (iso: string) => string[];                  // Monday..Sunday containing iso
export const monthCells: (ym: string) => (string | null)[];         // "2026-12" -> Sunday-first cells, leading nulls
```
- [ ] **Step 1: tests** in `roster.test.ts`: `minLabel(390)==="6:30 AM"`, `minLabel(720)==="12:00 PM"`, `minLabel(0)==="12:00 AM"`; `timeOptions(6,8)` equals `[360,390,420,450,480]`; `timeError(360,360,6,22)` non-empty, `timeError(330,420,6,22)` non-empty (before open), `timeError(1260,1350,6,22)` non-empty (after close), `timeError(360,1320,6,22)===""`; `repeatDates("2026-12-09",[1,2,3,4],4)` has length 15 and first three are `["2026-12-09","2026-12-10","2026-12-14"]` (Dec 9 is Wed, Dec 8 excluded) and last is `"2027-01-04"`... verify: window ends 2027-01-05; weekdays Mon–Thu → last is `"2027-01-05"` is Tue → last `"2027-01-05"`; compute and assert length from the implementation's window rule; `repeatDates("2026-12-09",[],4)` is `[]`; weeks 99 clamps to 12; `overlapsOf` returns same-person overlapping shift only, ignores `c.id` itself, and treats touching ends (`to === from`) as not overlapping; `weekDates("2026-12-09")` is `2026-12-07`..`2026-12-13`; `monthCells("2026-12")` has 2 leading nulls (Dec 1, 2026 is Tuesday → 2 nulls) and 31 dates.
- [ ] **Step 2:** `npx vitest run packages/shared/src/roster.test.ts` (from `D:\PM-PRODUCTS\cms`) fails.
- [ ] **Step 3:** implement with `isoPlus` from `./dates`; weekday via `new Date(iso + "T00:00:00Z").getUTCDay()`.
- [ ] **Step 4:** tests pass. **Step 5:** commit `feat: roster helpers`.

### Task 2: Permission tab `sched`
**Files:** Modify `packages/shared/src/permissions.ts`, `packages/shared/src/permissions.test.ts`.
- [ ] **Step 1: test** (add to permissions.test.ts): `perm(undefined,"cashier","sched")==="view"`, stacker `"view"`, admin/owner/superadmin `"edit"`, coach `"hide"`; `access("sched","cashier",undefined,L,NOW)==="view"` with a `core` license.
- [ ] **Step 2:** run, fails (unknown tab).
- [ ] **Step 3:** append `["sched", "Schedule", "calendar_month"]` to `POS_TABS`; `TAB_MODULE.sched = "core"`; in `DEFAULTS`: cashier `sched: "view"` (after `...all(P,"edit")`), stacker `sched: "view"`; admin/owner/superadmin already `edit` through `all(P,"edit")`.
- [ ] **Step 4:** `npx vitest run packages/shared` passes (includes existing coach-hides-all test). **Step 5:** commit.

### Task 3: Firestore rules
**Files:** Modify `firebase/pos/firestore.rules` (next to `shifts`), `firebase/pos/tests/rules.test.ts`.
- [ ] Rules: `match /dutyRoles/{id}` and `match /roster/{id}`: `allow read: if R(c, 'core'); allow create, update, delete: if isAdmin(c) && live(c, 'core');`.
- [ ] Rules test (follow the file's existing helpers): cashier reads `roster` OK and write denied; admin write OK; coach-role read denied.
- [ ] Run `npm run test:rules` if the emulator is available; otherwise say it was not run.
- [ ] Commit.

### Task 4: Data layer
**Files:** Create `app/src/data/roster.ts`.
**Consumes:** `col`, `ref`, `useLive` (`./live`), `useLiveQuery` (`./useQuery`), `audit` (`./writes`), `db` (`@/firebase/init`), Task 1 types.
**Produces:**
```ts
useRoster(from: string, to: string): { rows: RosterShift[]; loading: boolean; error: string | null }   // where date >= from, date <= to
useDutyRoles(): { rows: DutyRole[]; loading: boolean }                                                  // sorted by name
saveShifts(docs: Omit<RosterShift, "id">[], summary: string): Promise<void>                              // one batch (≤200), audit line
updateShift(id: string, patch: Partial<Omit<RosterShift, "id">>): Promise<void>
deleteShifts(ids: string[], summary: string): Promise<void>
saveRole(r: { id?: string; name: string; color: string }): Promise<void>
deleteRole(id: string, shiftIds: string[]): Promise<void>   // deletes role and sets roleId:null on the given shifts, one batch
useStaffPeople(): { id: string; name: string; kind: "staff" | "coach"; sub: string }[]                   // active non-coach staff (admins can read); coaches optional via col "coaches" if readable
```
- [ ] Implement with `writeBatch`; `serverTimestamp()` for `updatedAt`; `createdBy` = `useSession.getState().user?.uid`. Reject `docs.length > 200` with an Error.
- [ ] `npm run typecheck -w app` passes. Commit.

### Task 5: Schedule page
**Files:** Create `app/src/features/schedule/SchedulePage.tsx` (header, Week/Month toggle, filters, legend), `WeekGrid.tsx`, `MonthGrid.tsx`, `ShiftSheet.tsx`, `RolesSheet.tsx`; Modify `app/src/app/TabPage.tsx` (lazy import, `sched: () => <SchedulePage />`).
**Consumes:** Task 1 helpers, Task 4 data, `useTabLevel("sched")` (edit ⇒ manager UI), `useBK((s) => s.schedule)` for `open/close`, `@pm/ui` `Button, Card, Icon, Sheet, Field, Select, toast`.
- [ ] `SchedulePage` default export; state `view: "week"|"month"`, `anchor: string` (todayISO); loads range via `useRoster`; read-only (no add buttons, shifts not tappable) unless level is `edit`.
- [ ] `WeekGrid`: rows = people who have a shift in the range (everyone with a shift, sorted by name), cols `weekDates(anchor)` Mon–Sun, shift chips coloured by role (grey dashed = no role), amber ring when `overlapsOf` is non-empty; footer "On duty each day: n · …" counts distinct people.
- [ ] `MonthGrid`: `monthCells`, up to 3 name pills per day (+N more); tap a day → week view of that day.
- [ ] `ShiftSheet` (manager): who (staff picker), date, start/end `Select` from `timeOptions(open, close)` (start excludes `close`, end excludes `open`), role chips (No role default), overlap warning text from `overlapsOf` (does not disable save), repeat weekday chips + weeks `Select` 1..12, summary line "Mon, Tue… from X to Y. That is N shifts." (disabled save when `repeatDates` is empty or `timeError` non-empty), Save → `saveShifts`. Edit mode of a shift with `groupId`: scope buttons "this shift only / this and following / whole group" for save and delete.
- [ ] `RolesSheet`: list, add/rename/colour (from `ROLE_COLORS`), delete confirm "N shifts use this; they become No role." → `deleteRole`.
- [ ] Verify in the browser (preview): sign-in via the existing dev flow if possible; check week/month render, add a 4-week repeat, overlap warning, cashier view is read-only. If sign-in is not possible, say what was and was not exercised.
- [ ] `npm run typecheck -w app`, `npm test -w packages/shared`. Commit.

## Self-review
Spec coverage: roles (T1,T4,T5), repeat/groupId (T1,T5), overlaps (T1,T5), everyone views (T2,T3,T5), naming/collection (constraints), half-hour/operating hours (T1,T5). Not covered by design: coaches shown in picker only if readable (`useStaffPeople`), noted as a call.
