# Open Play analytics and Stop matchmaking: build plan

**Goal:** Session and trend reports under Analytics > Open Play, plus Stop matchmaking in Queuing.
**Architecture:** Pure math in `@pm/shared`, computed when opened from existing collections. Small new fields on existing documents. No rules, indexes or new collections.
**Spec:** `docs/superpowers/specs/2026-11-26-open-play-analytics-design.md`. Executed in session by the owner's go-ahead. V2 is not committed to git yet, so no commits here; a source backup is kept instead.

## Global constraints
Sentence case English copy, Material Symbols, AA contrast, 44px targets, 375px to 1280px, estimates labeled, Manila dates, demo mode must work, leader guard on queue writes.

## Review focus (each has a test or a browser check)
1. A player undone or rested between games: rest never counts as waiting.
2. Session ended twice in one day: one report, no double players or games.
3. Old sessions with none of the new fields: report still opens, labeled est.
4. Stopped with a player leaving a lined-up match: match kept, not called.
5. Stopped and the last End game undone: the four are playing again, not done.

## Tasks
### 1. Queue engine and TV state (`packages/shared/src/queue/*`)
- [ ] Tests first: stopped creates and cancels nothing, calls only complete lined-up matches, still releases holds; `matchShort`; `isDone`; `doneAt`; TV `stopped` and waiting count.
- [ ] `planTick({ ..., stopped?: boolean })`; `matchShort(m, players, matches): string[]`; `isDone(p, matches): boolean`; `doneAt(key, stoppedAt, matches, from?): number`; `DisplayState.stopped?: boolean`.
### 2. Records and End (`app/src/data/queueWrites.ts`, `opWrites.ts`, `openplay.ts`)
- [ ] `lv`, `grp` at start; `ev`; `courtLog`; `stoppedAt`; `checkedOutAuto: "left" | "done" | "end"`; pure `autoOut()` in shared with tests; reversal on reactivation; `stopMatchmaking(on)`.
### 3. Report math (`packages/shared/src/openplayReport.ts`, `openplaySuggest.ts`)
- [ ] Tests first, from the spec's list. `buildReport(input): OpReport`, `buildTrends(reports, range): OpTrends`, `suggest(report): Suggestion[]`.
### 4. Queuing screen and End sheet
- [ ] Stop / Resume, Done filter, "Needs a player", "All games are done". `EndSessionSheet` shared with Open Play and mounted in AppShell so the summary survives.
### 5. Analytics screens
- [ ] `data/opReport.ts` loader and cache; `features/analytics/openplay/*`; Overview / Open Play switch in the URL.
### 6. Demo data, full tests, typecheck, build, browser checks at 375 and 1280, UX audit.
