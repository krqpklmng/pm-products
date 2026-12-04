# Queue Last Game and Auto-replace Implementation Plan

**Goal:** Staff can mark a player's last game (they become Left after it), and the queue replaces Left, Resting or On hold players in lined-up or called matches with the best fit.

**Spec:** `docs/superpowers/specs/2026-12-04-queue-last-game-design.md` · **Mockup:** `docs/superpowers/specs/2026-12-04-queue-last-game-mockup.html`

## Review Focus
- A playing match never changes. (engine test)
- Stopped matchmaking: no auto-replace. (engine test)
- Two players out of one match get two different replacements. (engine test)
- A called match that gets a new player gets a new `calledAt`, so the TV announces it again.
- `end()` turns `lastGame` players Left and clears the flag; Undo of an ended game restores them.

### Task 1: Engine (`packages/shared/src/queue/engine.ts`)
- [x] `QPlayer.lastGame`, `QueueDoc.lastGame`, `roster()` copies it.
- [x] `planTick` returns `replace[]`; unfillable lined-up or called matches go to `cancel`.
- [x] Tests in `replace.test.ts`; update the old "cancels invalid ready matches" test in `engine.test.ts`.

### Task 2: Writes (`app/src/data/queueWrites.ts`)
- [x] Tick: apply `replace` (teams, tier, `calledAt: now` when called) and log "Auto-replaced A with B …".
- [x] `end()`: `lastGame` players → Left with a "left" event, `lastGame` cleared. Undo restores both.
- [x] `setStatus`: `last` / `notlast`; Rest, Hold, Left and Back clear `lastGame`.

### Task 3: UI
- [x] `QueueSheets.tsx`: "Mark as last game" / "Cancel last game" for Waiting and playing players; status line adds "last game".
- [x] `QueuePage.tsx`: "Last game" chip next to the name.

### Task 4: Finish
- [x] Demo: one waiting player on their last game.
- [x] Check in demo; `npm test && npm run typecheck && npm run build`; `docs/CMS.md` feature line + build history.
