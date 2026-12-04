# Queue: standings — design

Date: 2026-12-05 · Status: approved by owner 2026-12-05 · Module: none new (Queuing, `queuing`)

## Why

With **Record results** on, staff tap who won at every End game. But nobody can see the results until the session ends, when the TV shows the top 10. Players ask "sino nangunguna?" during the night, and staff have no answer on screen.

## Goals

- A **Standings** button on the Queue page, shown when Record results is on.
- It opens a sheet with this session's standings so far: rank, player, wins, losses, games, win rate.
- Same ranking as the end-of-session TV leaderboard, so the two never disagree.
- Works on a phone (375 px) and a tablet.

## Non-goals

- Scores or point difference. End game records only who won.
- Standings across sessions or days (Analytics covers history).
- Changing how results are recorded.

## Anti-goals (a failure even if it works)

- Extra Firestore reads. Today's matches are already loaded on the Queue page.
- A different order from the TV leaderboard at End session.
- Counting a game without a result as a loss.

## Approaches

| | How | Trade-off |
|---|---|---|
| **A. Staff sheet from loaded matches (recommended)** | A shared `standings()` builds rows from the matches already in memory. The TV `leaderboard()` becomes "standings, top 10". | No reads, no writes, one ranking. Staff-only. |
| B. Also a live board on the TV | The queue device adds the standings to `public/display` whenever a game ends. | Players see it on the TV, but every TV gets a bigger document and the layout competes with the courts. See open question 1. |

## Decisions

### My calls (owner may correct)
- **Approach A.**
- **Button:** "Standings" (icon `leaderboard`) in the Queue page toolbar next to TV display and TV settings. Everyone who can see the Queue page can open it. It's read-only. Hidden when Record results is off.
- **Ranking:** most wins, then fewer games, then name. Ties share a rank (1, 2, 2, 4). This is what `leaderboard()` does today.
- **Columns:** rank, avatar and name, level chip, W, L, games, win %. On a phone: rank, name, and "5–2" (W–L), with games and win % under the name.
- **Who's listed:** players with at least one game with a result in this session. Players who left are listed with a "Left" tag. Players still waiting for a recorded game aren't listed.
- **Top 3** get a gold, silver and bronze rank badge, matching the TV podium colors.
- **Footer:** "Based on 18 games with a result. 2 games ended without one." So staff know why someone's count looks short.
- **Empty:** "No results yet. Standings show after the first game ends with a winner."
- **Live:** the sheet updates as games end, because the matches are already listened to.

## Data

- **Reads/writes:** the sheet adds none. Show on TV: one `openPlayActive` update per tap (rules: `W(c, 'openPlay')`, already allowed) and one display publish.
- **Shared** (`packages/shared/src/queue/display.ts`, tests in `display.test.ts`): `standings(matches, players)` returns `{ games, noResult, rows: { key, name, avatar, level, left, w, l, g, pct, r }[] }`. `leaderboard()` keeps its output shape for the TV and uses `standings()` inside, sliced to 10 and with TV names.
- **App:** `StandingsSheet` in `features/queue/`, the toolbar button in `QueuePage.tsx`.
- **Demo:** some demo matches get a `won`, so the sheet isn't empty.
- **Deploy:** app only.

## Owner decisions (2026-12-05)
- **Show on TV: yes**, in this build. Staff tap it in the sheet; `openPlayActive.boardUntil = now + 20 s`. The queue device adds the top 10 (`board`, `boardUntil`) to `public/display`; the TV shows it over the courts until `boardUntil`, then goes back by itself. Call pop-ups still show on top. One write per tap, plus one display publish.
- **One list** for everyone, most wins first.
- Built as one list layout at all widths (W–L on the right, games and win % under the name) instead of a table on tablets.

Mockup: `2026-12-05-queue-standings-mockup.html`.
