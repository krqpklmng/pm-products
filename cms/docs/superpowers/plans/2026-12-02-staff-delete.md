# Staff Delete Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A superadmin can delete a turned-off staff login, freeing its email/Google identity/username while history keeps the name.

**Architecture:** New Worker route `/staff/delete` deletes the Firebase Auth user and turns the staff doc into a tombstone (`deleted: true`, `active: false`, name/username kept). The app hides tombstones from Admin → Staff and offers a typed-name confirm. License apply skips tombstones.

**Tech Stack:** Cloudflare Worker (TS, vitest), React + Firestore app, Identity Toolkit REST.

**Spec:** `docs/superpowers/specs/2026-12-02-staff-delete-design.md`

## Global Constraints
- Superadmin only; no self-delete; only turned-off logins; never role `coach`.
- Tombstone fields: `active: false, deleted: true, deletedBy, deletedAt` (name, username, role untouched).
- Error codes: `not_allowed` 403, `cannot_delete_self` 400, `not_found` 404, `still_active` 400, `is_coach` 400.
- Confirm copy: "Delete {name}'s login? Their email, Google sign-in and username become free to use again. Past records keep their name. This can't be undone."

## Review Focus
- Auth user already gone (deleted in Firebase console) → route still succeeds and writes tombstone. (Task 1 test)
- License apply over a tenant with a tombstone → no `setClaims` on the deleted uid, apply succeeds. (Task 2 test)
- `/staff/update` on a tombstone (e.g. stale sheet "Turn on login") → 404, never reactivates. (Task 1 test)
- Staff limit count ignores tombstones (already `active: false`). (Task 1 test)
- Owner (not superadmin) never sees the Delete button and the route refuses them. (Task 1 test + Task 3 check)

---

### Task 1: Worker `/staff/delete` + tombstone guard on update

**Files:**
- Modify: `worker/src/google/identity.ts` — add `deleteUser(sa, uid): Promise<void>` → POST `/accounts:delete { localId }`; swallow `USER_NOT_FOUND`.
- Modify: `worker/src/context.ts` — `StaffDoc.deleted?: boolean`; `ProductCtx.deleteUser?(uid: string): Promise<void>`; wire in `makeProductCtx`.
- Modify: `worker/src/routes/staff.ts` — add `handleStaffDelete`; `handleStaffUpdate` returns 404 `not_found` when `cur.deleted`.
- Modify: `worker/src/index.ts` — register `"/staff/delete": handleStaffDelete`.
- Test: `worker/test/staffDelete.test.ts`

**Interfaces:**
- Produces: `handleStaffDelete(ctx: ProductCtx, user: ProductUser, b: { uid?: string }): Promise<Result>`; HTTP `POST /staff/delete { uid }` → `{ ok: true }`.

- [ ] Step 1: Write failing tests: happy path (superadmin, inactive cashier → `deleteUser("u2")` called, `writeStaff("pkl","u2", {active:false, deleted:true, deletedBy:"s1", deletedAt:number})`, 200); owner → 403; self → 400 `cannot_delete_self`; active → 400 `still_active`; coach → 400 `is_coach`; missing / already deleted → 404; `deleteUser` rejects `USER_NOT_FOUND`-swallowed path is in identity so ctx mock resolving is enough; update on tombstone → 404.
- [ ] Step 2: `npm test -w worker` → new tests FAIL.
- [ ] Step 3: Implement. Order in handler: role check, self check, load doc, not_found/deleted, coach, active, `deleteUser`, `writeStaff` tombstone, `setClaims(uid, {})` not needed (user gone).
- [ ] Step 4: `npm test -w worker` + `npm run typecheck -w worker` → PASS.
- [ ] Step 5: Commit `feat(worker): superadmin can delete turned-off staff login`.

### Task 2: License apply skips tombstones

**Files:**
- Modify: `worker/src/routes/license.ts:18` — `for (const s of staff) { if (s.deleted) continue; ... }`
- Test: add case to `worker/test/staffDelete.test.ts` (or existing license test) — staff list with a tombstone → `setClaims` not called for it.

- [ ] Step 1: Failing test. Step 2: run → FAIL. Step 3: implement. Step 4: run → PASS. Step 5: Commit `fix(worker): license apply skips deleted staff`.

### Task 3: App — hide tombstones, Delete button, confirm sheet

**Files:**
- Modify: `app/src/features/admin/StaffPage.tsx`
  - `Staff` gets `deleted?: boolean`; filter `!s.deleted` before sort.
  - `ERR` adds `still_active: "Turn off the login first."`, `cannot_delete_self: "You can't delete your own login."`, `is_coach: "Delete coach logins from Coaches."`
  - `StaffSheet`: when `myRole === "superadmin" && !isMe && !staff.active && staff.role !== "coach" && !ro`, footer shows a danger "Delete login" button that opens `DeleteStaffSheet`.
  - `DeleteStaffSheet({ staff, onDone, onClose })`: shows the spec copy, a Field "Type {name} to confirm"; Delete enabled only when trimmed input === `staff.name || staff.username`; calls `api("/staff/delete", { uid })`, toast "{name}'s login deleted", closes both sheets.
- Other staff pickers (`roster.ts usePeople`, `CoachListView linkable`) already filter `active`, so no change.

- [ ] Step 1: `npm run typecheck -w app` → PASS.
- [ ] Step 2: Manual: superadmin opens a turned-off cashier → Delete visible; owner → hidden; active login → hidden; wrong name → button disabled; delete → row disappears, username can be re-added.
- [ ] Step 3: Commit `feat(app): delete turned-off staff logins (superadmin)`.
