# Superadmin: delete staff login — design

Date: 2026-12-02 · Size: small change

## Why
- Old turned-off logins clutter Admin → Staff.
- Staff who move to another venue can't reuse their email / Google account there: Firebase lets one Google identity (or email) belong to one Auth user, and turning a login off keeps that user alive.

## Goals
- A superadmin can delete a turned-off staff login.
- Deleting frees the email, linked Google account and username for reuse.
- Deleted staff disappear from the Staff list and every staff picker.
- History stays readable: old records still show the person's name.

## Non-goals / anti-goals
- No delete for active logins (turn off first). No self-delete.
- No owner/admin delete — superadmin only.
- Coach logins are not touched here (managed under Coaches).
- No rewriting of old records (sales, shifts, roster, audit).
- No undo. A deleted person who returns gets a new login.

## Approaches
- A. Hard delete Auth user + staff doc — rejected: records that store only the uid would show "Unknown staff".
- **B. Delete Auth user, keep a tombstone staff doc — chosen.** Frees email/Google/username; keeps names resolvable.
- C. Hide turned-off logins behind a toggle — rejected: doesn't free the email.

## Design
**Worker** — new route `POST /staff/delete { uid }` (`worker/src/routes/staff.ts`, wired in `index.ts`):
- 403 `not_allowed` unless caller role is `superadmin`.
- 400 `cannot_delete_self` if uid is the caller.
- 404 `not_found` if no staff doc or already deleted.
- 400 `still_active` if the login is active.
- 400 `is_coach` if role is `coach`.
- Deletes the Firebase Auth user (new `deleteUser` in `google/identity.ts` + `ctx.deleteUser`); a "user not found" from Auth is treated as success.
- Rewrites the staff doc to the tombstone: `{ name, username, role, active: false, deleted: true, deletedBy, deletedAt }`.
- `handleStaffUpdate` returns 404 `not_found` for a deleted doc (cannot be turned back on).

**App**
- `StaffPage`: filter out `deleted` rows from the list.
- `StaffSheet`: for a superadmin viewing a turned-off, non-self login, show a danger "Delete login" button. It opens a confirm sheet: "Delete {name}'s login? Their email, Google sign-in and username become free to use again. Past records keep their name. This can't be undone." Delete is enabled only after typing the name (or username if no name).
- Other places that list staff for picking (schedule/roster, etc.) also skip `deleted`. Name lookups keep using the doc, so history still shows the name.
- New error copy: `still_active` "Turn off the login first.", `cannot_delete_self` "You can't delete your own login."

**Rules** — no change needed: staff writes are already superadmin-only; the tombstone is `active: false` so it grants nothing.

**Staff limit** — tombstones are inactive, so they already don't count.

## Left to the builder
- Exact list of staff pickers to filter (search for `col(tenant, "staff")` / staff queries).
- Worker test for each error case and the happy path.
