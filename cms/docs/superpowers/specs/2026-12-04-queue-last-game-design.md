# Queue: last game and auto-replace — design

Date: 2026-12-04 · Status: approved by owner 2026-12-04 · Module: none new (Queuing, `queuing`)

## Why

Players often tell staff "one more game and I'm going home." Today staff have to remember who said it and tap Mark as left at the right time. If they forget, the player gets lined up again and leaves a match one short. And when a player in a lined-up match leaves, rests or goes on hold, the queue throws the whole match away and builds a new one. The three other players lose their place. A called match is worse: it sits on its court stuck until staff fix it by hand.

## Goals

- **Mark as last game** in the player sheet. After that player's next game ends (or the game they're playing now), they become Left on their own.
- When a player in a match that hasn't started (lined up or called) becomes Left, Resting or On hold, the queue puts the **best available player** in their place, using the same ranking as the Replace sheet.
- Staff can see who is on their last game, and can cancel it.

## Non-goals

- Showing "last game" on the TV display.
- Asking the player or sending them a message.
- Changing how the Replace sheet ranks players.
- Changes to V1.

## Anti-goals (a failure even if it works)

- A last-game player gets lined up for a second game.
- A match that is **playing** gets a player swapped out. Only matches that haven't started change.
- Auto-replace picks a player who is in another match, in a group, or with no level. (The Replace ranking already skips them.)
- Two devices replace the same player at once. Only the device that runs the queue does it, in its normal tick.

## Approaches

| | How | Trade-off |
|---|---|---|
| **A. In the engine (recommended)** | `planTick` (shared, tested) returns a new `replace` list next to `cancel`: for each lined-up or called match with a player who is Left, Resting or On hold, take the top of `rankReplacements`. No one fits → cancel, as today. The queue device writes it in the same batch as the rest of the tick. | One place, runs on one device, covered by tests. Waits for the next tick (a few seconds). |
| B. In the staff tap | When staff tap Mark as left / Rest / Hold, that device replaces the player right away. | Instant, but misses players who leave on their own (last game, hold timing) and can race with the queue device. |

## Decisions

### Owner decisions (2026-12-04)
- **Mark as last game** works while playing and while waiting. While waiting, their **next** game is the last one, including a match they're already lined up or called in.
- **Auto-replace** covers lined-up **and** called matches. A called match that gets a new player is called again, so the TV pop-up announces the new line-up.
- **No one fits** → cancel the match and let the queue build a new one (as today).
- **Left, Resting and On hold** all trigger auto-replace. So does a player no longer checked in (added while building).

### My calls (owner may correct)
- **Approach A.**
- **Field:** `lastGame: true` on the player's `queuePlayers` doc. When any match they're in ends, `end()` sets them to Left (with the usual "left" event for reports) and clears `lastGame`. Marking Left, Rest or Back by hand also clears it.
- **Sheet buttons:** "Mark as last game" (tinted) above Mark as left, for Waiting and playing players. When set, it becomes "Cancel last game". Not shown for Resting, On hold or Left.
- **Tag:** a small "Last game" chip next to the player's name on the Queue page (court cards, lined-up matches and the players list), and in the sheet's status line ("Waiting, 2 games, last game").
- **Matchmaking stopped:** no auto-replace. Staff fill or discard incomplete matches by hand, as today. (Stopped means no new games, so pulling a waiting player in isn't wanted.)
- **Manual matches** (Make a match): auto-replace too. Replacements must still fit the Replace ranking; if no one fits, the match is cancelled, as today.
- **Grouped players:** if one player of a group leaves, only that player is replaced. (Mark as left already ungroups them.)
- **Log:** "Auto-replaced Ana Cruz with Ben Diaz on court 2" or "…in a lined-up match", so staff can see what happened.

## Data

- **New optional field:** `queuePlayers/{key}.lastGame: boolean`. Old docs stay valid. Rules already allow `W(c, 'queuing')` to write any field: **no rules change**.
- **Shared** (`packages/shared/src/queue/engine.ts`, tests in `replace.test.ts`):
  - `QPlayer.lastGame?: boolean`, `QueueDoc.lastGame?: boolean`, `roster()` copies it.
  - `planTick` returns `replace: { id: string; out: string; in: string; team1: string[]; team2: string[]; called: boolean }[]`. A lined-up or called match whose short players can all be filled from `rankReplacements` goes in `replace`. Otherwise a lined-up match goes in `cancel` (as today), and a called match goes in `cancel` too (its court frees up).
- **App** (`app/src/data/queueWrites.ts`):
  - Tick: for each `replace`, update the match's teams (and `calledAt: now` when called), and log it.
  - `end()`: `lastGame` players become Left.
  - `setStatus`: new actions `last` / `notlast`.
- **UI:** `QueueSheets.tsx` (buttons, status line), `QueuePage.tsx` (chip).
- **Demo:** mark one waiting demo player as last game, so the chip shows.
- **Deploy:** app only. No Worker or rules deploy.

Mockup: `2026-12-04-queue-last-game-mockup.html`.
