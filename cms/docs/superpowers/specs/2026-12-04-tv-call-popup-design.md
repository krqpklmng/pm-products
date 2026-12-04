# TV call pop-up — design

Date: 2026-12-04 · Status: approved by owner 2026-12-04 · Module: none new (part of the Open Play queue and TV display)

## Why

When the queue calls a match to a court, the TV only changes that court's badge to "Called" and colors its border amber. From across the venue, players miss it, and staff end up shouting names. V1 (`pm-ccpc-v2/display.html`) already shows a full-screen "Now calling" pop-up, and it now has a redesigned version (2026-12-04). The CMS TV display (`/{venue}/display`) should announce calls the same way.

## Goals

- When a match is called to a court, the TV shows a full-screen pop-up for a few seconds: the court number, very large, and the players called, with avatars and level chips.
- Works for both auto-calls (the engine fills a free court) and manual calls (staff pick a court).
- If several courts are called at once, show them one after another, not on top of each other.
- Readable from across the venue on any TV, in light and dark themes.
- Staff can **call again** when players don't show up, and the TV announces it again.
- No extra Firestore reads. The only new write is the staff's own "Call again" tap.

## Non-goals

- Sound or a chime. TV browsers often block autoplay audio. Can come later as a setting.
- Pop-ups for game results or the end of a session.
- Changes to `/sdk/v1` or `client-template/`. Their pages already get `calledAt` and can build their own pop-up.
- Changes to the V1 display.

## Anti-goals (a failure even if it works)

- Pop-ups for every called court when the TV first loads or reconnects. Only calls that happen while the TV is watching get one.
- "Call again" taps that pile up writes. The button rests for 5 s after a tap.
- A pop-up for a call that was undone. If staff undo within the pop-up time, it closes.
- Showing anything the public display doesn't already show (no prices, payment status, or account data).
- Covering the board for so long that people can't see the courts. One pop-up stays up 6 seconds at most.

## Approaches

| | How | Trade-off |
|---|---|---|
| **A. Detect on the TV (recommended)** | The TV already gets every court with `status` and `calledAt` from `public/display`. It compares each update with the last one: a court whose `calledAt` is new gets a pop-up. | No new data, no rules change, no extra reads. Works the same in demo mode. "Call again" works by stamping a new `calledAt`, so the TV needs nothing extra for it. |
| B. Call events | The queue device writes a `public/callEvent` doc on each call, like V1's `pkl-queue-events`. | Lets staff re-announce later. But it adds a write per call, a second listener on every TV, and a new public doc to keep in sync with the display. |

## Decisions

### Owner decisions (2026-12-04)
- **Call again: yes**, in this build.
- **6 seconds** per pop-up (owner changed from 5).
- **Green** court block (accent `--ok`), like V1 (owner changed from amber).

### My calls (owner may correct)
- **Approach A.** The data is already on the TV.
- **New call =** a court whose status is `called` and whose `calledAt` differs from the last snapshot. The first snapshot after load only records what it sees and shows nothing.
- **Undo:** if the court showing in the pop-up is no longer `called` with that `calledAt`, the pop-up closes early and the next one (if any) shows.
- **Several calls at once:** queued in court order, 6 s each. A call again for a court already waiting in line doesn't add it twice. A call again for the court on screen restarts its 6 s.
- **A match moves from called to playing:** the pop-up stays until its time runs out (it's still the right court).
- **Look:** the same layout as the approved V1 design, in CMS tokens. Left: a green court block (`--ok`) with "Court" and the number. Right: "Now calling", each team with avatar, name and level chip, "vs" between them, and "Please go to Court N" (plus "1 more call" when others are waiting) with a bar that runs down until it closes. Group colors (`data-group`) show as on the board. `noTeams` matches list the four players with no "vs".
- **Call again (staff):** on the Queue page, a called court shows **Call again** next to Start game and Cancel call. It sets `calledAt` to now on that match and adds a queue log line "Called again to court N: …". No toast undo; it changes nothing but the time. Disabled for 5 s after a tap. Same permission as Call (queue tab level and `guard()`).
- **TV setting:** new optional `callPopup` on `public/tv` (default on), with a toggle "Show a pop-up when players are called" in the TV settings sheet. Old docs without the field behave as on.
- **Motion:** the court block slides in and the teams fade in. Nothing moves under `prefers-reduced-motion`.
- **Text:** player names render as text (React), never as HTML.

## Data

- **Write (Call again):** `queueMatches/{id}.calledAt` (existing field) plus one `queueLogs` doc. Existing rules already allow staff to update `queueMatches`. `calledAt` is only read by the display and the demo simulation, so changing it affects nothing else.
- **Read:** `companies/{t}/public/display` (already watched) and `companies/{t}/public/tv` (already watched). No new reads.
- **New optional field:** `public/tv.callPopup: boolean`. Old docs stay valid. `saveTvSettings` writes it. `public/{id}` rules allow any field for `W(c, 'core')`, so **no rules change and no rules deploy**.
- **Shared logic** (`packages/shared/src/queue/display.ts`, with tests): `newCalls(prev: DisplayCourt[] | null, next: DisplayCourt[]): DisplayCourt[]`. Returns courts whose call is new, in court order. Returns `[]` when `prev` is null (first load).
- **App:** a `CallPopup` component in `features/display/` keeps the queue and the timer. `DisplayPage` passes it the courts. `TvSettingsSheet` gets the toggle. `queueWrites.ts` gets `callAgain(m)`, and `QueuePage` gets the button.
- **Demo:** today the demo TV reads the queue once. In demo mode it re-reads every 2 s, and a demo-only timer re-stamps a called court every 20 s, so the pop-up can be checked without Firebase.
- **Deploy:** app build only. No Worker or rules deploy.

Mockup: `2026-12-04-tv-call-popup-mockup.html`.
