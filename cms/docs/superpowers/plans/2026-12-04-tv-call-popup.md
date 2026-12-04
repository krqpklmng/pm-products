# TV Call Pop-up Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The TV display shows a 6-second "Now calling" pop-up when a match is called to a court, and staff can call again from the Queue page.

**Architecture:** The TV compares each `public/display` snapshot with the last one. A court in status `called` with a new `calledAt` goes into a pop-up queue. "Call again" just stamps a new `calledAt` on the match, so the TV needs no extra data. An optional `callPopup` flag in `public/tv` turns it off.

**Tech Stack:** React + Firestore app, `@pm/shared` (vitest).

**Spec:** `docs/superpowers/specs/2026-12-04-tv-call-popup-design.md` · **Mockup:** `docs/superpowers/specs/2026-12-04-tv-call-popup-mockup.html`

## Global Constraints
- No new reads. No rules change. No Worker deploy.
- `public/tv.callPopup` is optional. Missing = on.
- 6 s per pop-up. Green court block (`--ok`). Names render as text.
- First snapshot after load shows nothing.
- Call again: same guard as Call, button disabled 5 s after a tap.

## Review Focus
- TV reload or reconnect with courts already called → no pop-up. (Task 1 test)
- Undo / cancel call while its pop-up shows → closes early. (Task 2 check)
- Two courts called in one snapshot → shown one after another, in court order. (Task 1 test + Task 2 check)
- Call again on the court on screen → restarts; on a court already queued → not added twice. (Task 2 check)
- A queue device still on the old version (no `v: 2`) → TV shows "needs a reload" as today; no pop-up code runs.

---

### Task 1: `newCalls` in shared

**Files:**
- Modify: `packages/shared/src/queue/display.ts` — add `newCalls`; add `callPopup?: boolean` to `TvSettings`, `callPopup: true` in `DEFAULT_TV`.
- Test: `packages/shared/src/queue/display.test.ts` (create if missing)

**Interfaces:**
- Produces: `newCalls(prev: DisplayCourt[] | null, next: DisplayCourt[]): DisplayCourt[]`

- [ ] Step 1: Failing tests: `prev` null → `[]`; court free → called → returned; same `calledAt` → not returned; new `calledAt` on an already called court (call again) → returned; called → playing → not returned; two new calls → sorted by `n`.
- [ ] Step 2: Implement: `prev ? next.filter((c) => c.status === "called" && c.calledAt != null && prev.find((p) => p.n === c.n)?.calledAt !== c.calledAt).sort((a, b) => a.n - b.n) : []`.
- [ ] Step 3: `npm test -w packages/shared` passes.

### Task 2: `CallPopup` on the TV

**Files:**
- Create: `app/src/features/display/CallPopup.tsx`
- Modify: `app/src/features/display/display.css` — pop-up styles from the mockup (`.tv-cp…`), `--on-call` token, reduced motion.
- Modify: `app/src/features/display/DisplayPage.tsx` — render `<CallPopup courts={view.courts} />` inside `.tv` when `look.callPopup !== false`.

**Interfaces:**
- Consumes: `newCalls`, `DisplayCourt`, `Player` row (reuse `Player` and `Teams` look; export `Player` from `DisplayPage` or move it to its own file if both need it).

- [ ] Step 1: Keep `prev` in a ref. On each `courts` change: push `newCalls(prev, courts)` into the queue (skip a court already queued; if it's the court on screen, restart its timer), then `prev = courts`.
- [ ] Step 2: Show the queue head for 6 s, then the next. Close early when the court on screen is no longer `called` with the same `calledAt`.
- [ ] Step 3: Markup as the mockup: court block (`Court` + number), "Now calling" with Material icon `campaign`, teams with avatar, name, level chip, `vs` unless `noTeams`, footer "Please go to Court N" + "N more call(s)", draining bar. `role="alert"`.
- [ ] Step 4: Demo: in `DisplayPage`'s demo branch, re-read `currentDisplay()` every 2 s. In `app/src/demoOpenPlay.ts`, add a demo-only timer that re-stamps `calledAt` on one called match every 20 s (if none is called, skip).
- [ ] Step 5: Check in demo (`app-demo`, port 5199, `/pkl/display`): pop-up appears after ≤20 s, light and dark, 1280×720 and 1920×1080, long names truncate.

### Task 3: TV setting toggle

**Files:**
- Modify: `app/src/data/tv.ts` — `saveTvSettings` writes `callPopup`.
- Modify: `app/src/features/queue/TvSettingsSheet.tsx` — toggle "Show a pop-up when players are called", same control as Show next / Show wait.

- [ ] Step 1: Add field and toggle. Old docs load with `DEFAULT_TV` merge → on.
- [ ] Step 2: Check in demo: turning it off stops pop-ups on the TV.

### Task 4: Call again on the Queue page

**Files:**
- Modify: `app/src/data/queueWrites.ts` — `export function callAgain(m: QMatch)`: `guard()`, batch update `{ calledAt: Date.now() }`, `qLog(b, \`Called again to court ${m.court}: ${names(m)}\`)`, `send(b, "Call again")`, `toast(\`Called again to court ${m.court}\`, "ok")`.
- Modify: `app/src/features/queue/QueuePage.tsx` (court card, line ~339) — `Button variant="plain"` "Call again" between Start game and Cancel call; local state disables it for 5 s after a tap.

- [ ] Step 1: Add `callAgain` and the button.
- [ ] Step 2: Check in demo: button shows only on called courts, disables for 5 s, TV pop-up shows again. Fits at 375 px (buttons wrap).

### Task 5: Finish

- [ ] `npm test && npm run typecheck && npm run build` from `cms/`.
- [ ] `docs/CMS.md`: add the pop-up and Call again to "Open Play, Queuing, TV display", and a build history line.
- [ ] Tell the owner: app deploy only (push to `staging`), no Worker or rules deploy.
