# Open Play analytics: design

Date: 2026-11-26. Status: waiting for owner approval. Nothing is built yet.

## Why
After a queue session ends, the venue should see what happened and what to change next time. The owner wants to decide on four things: fair play, level match (are the games well matched), courts and hours, and player retention.

## Goals
1. A report for every Open Play session, under Analytics > Open Play.
2. The same report across a date range: regulars, who plays together often, trends.
3. Suggestions backed by numbers from the report.
4. A short summary for staff right after End session.

**Non-goals:** scores or winners (not recorded), a page per player, exports, AI-written text, changes to matchmaking, staff performance.
**Would make it a failure:** rest counted as waiting, late arrivals shown as treated unfairly, guesses shown as fact, or suggestions from too little data.

## Approaches
- **A. Compute when opened. Chosen by the owner.** Works for past sessions, follows corrections, and needs no Firestore rule change. Costs more reads on long ranges.
- **B. Save a report at End session.** Opens faster, but skips past sessions, freezes mistakes, and `/reports` is admin-only while cashiers usually end sessions.

## Decided by the owner
- Auto check-out at End session.
- Short summary plus link after End. The full report stays in Analytics.
- Session report plus trends.

## 1. New records
No new collections, indexes or rules. Old documents stay valid.

| Where | Field | Written when |
|---|---|---|
| `queueMatches` | `lv: { [playerKey]: number }`, `grp`: pairs grouped by staff | Game starts (`start`), so later edits don't rewrite history |
| `queuePlayers` | `ev`: `arrayUnion({ s, at })`, `s` = rest, hold, left, back | `setStatus`, `checkOut` (both ways), hold release in `tick`, auto check-out and its reversal. First check-in needs none: `checkedInAt` covers it |
| `openPlayActive` | `courtLog`: `arrayUnion({ at, open })` | Session activated, court opened, or court closed (including one closing after its game) |
| `openPlayPaid` | `checkedOutAuto`: `left`, `done` or `end` (why that time) | Auto check-out. Cleared by any manual check-out, undo or re-check-in |

Events sit on the player and session documents, not in `queueLogs`, so a report never reads the logs.

### Auto check-out (inside the `endActiveSession` batch)
- Applies to slots of that session with `checkedIn` and not `checkedOut`.
- If the queue status is Left, `checkedOutAt` is the last `left` event. If there is none, use the end of their last game, then the End time.
- Everyone else gets the End time.
- Existing check-outs are never changed.
- Sets `queuePlayers` status to left.

**Ended by mistake:** activating the same session again on the same day reverses its `checkedOutAuto` slots that had not already Left, and puts them back in the queue. The confirmation says so. Runs of one session on one day count as one report.

### One way to end
Open Play's inline End and Queuing's End use the same sheet. It adds the line "N players still checked in will be checked out." There must be no second path that skips it.

### Stop matchmaking (added by the owner)
A **Stop matchmaking** button in Queuing's Next matches card, for the end of a session when there is no time for new games. Queue leader only, with a confirmation that states how many games are left and how many players are done.

- Stored as `openPlayActive.stoppedAt` (ms, null when running), so every device and a leader handover follow it. **Resume matchmaking** clears it.
- While stopped, no new matches are formed. Called, playing and lined-up matches continue, and Auto call still sends lined-up matches to courts.
- **Done is derived, not stored:** stopped, status available, and in no remaining match. So players become done as their last game ends, undoing an End game or resuming brings them back, and nothing else changes status.
- A done player's wait stops. Done time is the later of `stoppedAt`, their last game's end, and the end of the match they were in if it was discarded. Auto check-out at End uses it as the departure time. They are not checked out earlier and can be picked as a replacement.
- The player list gets a **Done** filter, and "waiting" counts (Queuing and TV) exclude done players.
- A lined-up match that loses a player (Left, Rest, Hold, undo check-in) is kept, marked "Needs a player", and is not auto-called, called or started until staff pick a replacement or discard it. The same applies to a called match that can no longer play. Level-only problems don't block a match while stopped.
- Queue setting changes made while stopped do not cancel lined-up matches.
- When stopped and no matches remain: "All games are done" with **End session**. Staff end it; nothing ends by itself.
- TV: "Up next" becomes "Last games"; with none left it says "No more new games. Thank you for playing!" The public state gains optional `stopped`, which an older TV page ignores.
- Report: time after a player is done is not waiting or present time, and court use stops at `stoppedAt` (time spent finishing last games is not idle time). The last stop of the session is the one used.

## 2. Definitions
All times are Asia/Manila. Only `done` matches with a `startedAt` count as games.

| Metric | Rule |
|---|---|
| Report identity | `dateKey` + session code |
| Person | Account `cid`, then Reclub handle, then name. Guests without an account are left out of regulars |
| Arrival | `checkedInAt` |
| Departure | `checkedOutAt`. Auto ones at End are grouped as "stayed to the end (N)". Without one (old sessions): end of last game, tagged estimate |
| First in, last out | Earliest arrival. Last non-auto departure, or the "stayed to the end" group |
| Time at venue | Departure minus arrival |
| Court time | Sum of `endedAt - startedAt`. Games under 2 minutes or over 60 are left out of duration averages and counted as "unusual", since they usually mean a late or mistaken tap |
| Wait | From check-in, previous game's end, or return to the queue, until the next `startedAt`. Rest and Left time is removed. Hold counts. Nobody waits before the session is activated, so an early check-in starts waiting at activation. Time from the last game to departure is the **final wait**, shown separately and left out of every wait figure. A player with no games has one wait, from arrival to departure, included in longest wait only |
| First wait | Arrival (or activation, if later) to first game |
| Play share | Court time / (time at venue - rest) |
| Expected games | Session rate (total player-games / total present minutes) x the player's present minutes, rest removed |
| Fairness score | Share of eligible players within 1 game of expected. Eligible: 30+ present minutes and a level. Hidden below 8 eligible players |
| Court use | Playing minutes / open court minutes (`courtLog`; old sessions use the final court setup, tagged estimate) |
| Turnover | Gap between games on one court while 4+ players wait |

### Level match
Levels run 1 to 5. Spread = highest minus lowest of the four. Team gap = difference of team level sums.

| Grade | Balanced teams | Next 4 (no teams) |
|---|---|---|
| Even | gap <= 1 and spread <= 1 | spread <= 1 |
| Close | gap <= 2 and spread <= 2 | spread 2 |
| Far | anything wider | spread 3+ |

A game missing any level is "unknown" and not graded. Without `lv`, current levels are used and tagged estimate. Grouped players can be far apart by choice, so games with a group are labeled.

The level section shows the grade split, players by level, level mix by hour, each level's average wait, players most often in Far games, and players without a level. It says the grade uses levels, not results.

### Playing together
From `team1` and `team2`, by person: times as partners, as opponents, and together. Next 4 games count as together only. Pairs need 2+ games in a session and 3+ games across 2+ sessions in trends. Staff-made groups are labeled. Also: different people met per player, and repeat rate (share of pairings already seen that session).

### Trends (retention)
- **New:** first session on record. Needs history before the range, so it is limited to what was loaded (below) and worded "new in the last N days".
- **Regular:** 3+ sessions in the last 30 days.
- **Slipping:** 3+ sessions in the first half of the loaded window and none in the last 14 days. Needs a window of 42+ days; otherwise the list says so.
- **Left after a long wait:** departed by manual check-out or Left, 30+ minutes before End, after a final wait at or over the session's `RELAX_1`. Shows whether they came back.
- Wait, games, fairness, Even share, and attendance per session over time.

## 3. Suggestions
Pure functions with fixed rules, worst first, 5 at most. Each shows its numbers and what to do. `target` = session `RELAX_1` (default 15 minutes).

| Rule | Fires when | Advice |
|---|---|---|
| More courts | Median wait over target for 30+ continuous minutes, with court use 80%+ | Open a court, or fewer minutes a game if timed |
| Fewer courts | 45+ minutes with court use under 50% | Close one court in that window |
| Player limit | Players in the venue above the estimate for 30+ minutes | Suggest a limit: `4 x courts x (1 + target / cycle)`, cycle = median game + turnover |
| Missing levels | 1+ checked-in players had none | Add levels at check-in: they can't be matched |
| Level gap in wait | A level with 3+ players waits 1.5x the session average | Pair it with a session for that level, or allow Within 1 level |
| Far games | 20%+ of 10+ graded games | Review levels of the players named, or split the session |
| Same level only | Such a player's average wait is 1.5x the session average | Ask if they accept Within 1 level |
| Uneven games | 2+ eligible players 2+ games below expected | Names and the likely reason |
| Slow turnover | Median turnover over 4 minutes, 8+ gaps | Call the next match sooner, or use Auto call |
| Repeats | Repeat rate 20 points above what random matches would give, 12+ players with games | Regroup or check level spread |
| At risk (trends) | Left after a long wait and no return in 14 days | Message them |

**Floor:** at least 8 players and 8 graded or timed games, otherwise "Not enough games for suggestions yet."
**Likely reason for a long wait**, first that applies: no level, Same level only, in a group, few players of that level, held. Worded as likely.

## 4. Screens
Follow `.ux-profile.md`: current Analytics styling, sentence case English, Material Symbols, AA contrast, 44px targets, usable from 375px, no tooltip-only data. Page pattern: analytics.

```
Analytics    [ Overview ] [ Open Play ]
[ Session v ]  or  [ Last 30 days v ]
Suggestions
Players | Games | Avg games | Median wait | Longest wait | Even games
Fair play       sortable player table: arrived, left, games, expected,
                court min, avg wait, longest wait, play share
Levels          grade bar, by level, far games, no level
Courts & hours  players and open courts per 15 min, court use, turnover
Playing together
Regulars        trends only
```

- Overview is today's Analytics page, unchanged. View, session and range live in the URL (`/admin/a_an?view=openplay&s=...`), so the End summary can link to a report.
- The default is the latest ended session. A live session is listed as "Live, so far". An old session never ended is tagged.
- On phones the player table becomes rows with name, games, average and longest wait; tapping expands the rest.
- Loading uses skeletons. Errors offer Try again. Empty: "No Open Play sessions in these dates."
- Every estimate carries an "est." label with one plain explanation per section.
- The Open Play view needs the `openPlay` and `queuing` modules; otherwise it is hidden. Existing Analytics tab permission applies.

**After End:** a sheet with players, games, average games, median wait and longest wait (with name), from data already in memory. "View full report" only shows to people with Analytics access. The sheet must survive Queuing switching to its "No live session" state.

## 5. Data loading
One-time reads by `dateKey` range from `openPlayActive`, `openPlayPaid`, `queueMatches` and `queuePlayers`. Accounts come from the live store. Session view loads one day. Trends default to 30 days, maximum 90. Ended past days are cached in memory until reload; Refresh clears it. Failed reads show an error and are never treated as zero.

Estimate: a 32-player, 41-game session is about 110 to 130 reads, so 30 such sessions are about 4,000 per uncached opening.

## 6. Code layout
- `packages/shared/src/openplayReport.ts` (pure): `buildReport`, `buildTrends`, `suggest`, with tests beside it.
- `app/src/data/opReport.ts`: loading and cache.
- `app/src/features/analytics/`: Overview / Open Play switch in `AnalyticsPage`, plus `openplay/` for the report. Lazy-load it.
- `app/src/features/queue/EndSessionSheet.tsx`: confirmation and summary shared by Queuing and Open Play.
- Edits: `queueWrites.ts`, `opWrites.ts`, `openplay.ts`, `demo.ts`.

## 7. Build order and proof
1. Records, auto check-out, one End sheet, reversal.
2. Calculations and suggestions, tests first. Cover: rest removed from wait, late arrival fairness, auto vs real departures, undone games, replaced players, next-4 mode, missing levels, old sessions, session ended twice, each suggestion just under and over its threshold.
3. Session report.
4. Trends.
5. End summary, demo data for several sessions, and checks at 375px and 1280px with no console errors. Full test suite and type check pass.

## Known limits
- Old sessions: no rest record, levels or court history, so those figures are estimates or left out.
- Accuracy depends on staff tapping Start, End and Check in on time.
- Replacing a player before a game starts leaves only the final four, which is what the report counts.
- A queue session is tied to one date, so one running past midnight is cut by the existing queue, not by this report.

## My calls (the owner can change these)
Reversing auto check-outs on reactivation; events on player documents instead of logs; levels stamped at game start; every threshold above; 30-day default and 90-day maximum; unusual games at under 2 or over 60 minutes; screen copy in English like the rest of the app.
