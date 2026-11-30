# Umpire phone (umpire.html) — ATMOS redesign

Status: **mockup, waiting for review.** umpire.html has not been changed yet.

Mockup canvas (4 phone screens, 390×844): https://claude.ai/artifact/2uhHKv1UjFq4eoAy27P4Ux
(Artboards: Sign in · Before the game · In play · End match sheet.)

## Goal

Bring the umpire phone in line with login.html, index.html and the public screens:
ATMOS ink + signal green, Space Grotesk numbers and headings, Inter text, orbit mark.
**Restyle only.** Markup IDs, classes that umpire/main.js uses, and all behaviour stay the same.

## Tokens

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0D1411` | page background (ink) |
| `--card` | `#131C17` | timer, team panels, sheets |
| `--card-2` | `#1A2620` | inputs, secondary surfaces, result box |
| `--line` | `rgba(255,255,255,.07)` | card borders, progress track |
| `--name` | `#EEF3EF` | main text |
| `--dim` | `#8C9A91` | labels, secondary text (`#A9B5AD` for body copy on ink) |
| `--accent` | `#6CC144` | Won rally, Start game, progress bar, ready state |
| `--accent-soft` | `#9FD47F` | Ready clock, leading score |
| `--primary` | `#2F6B19` | End match, Sign in, Hold to record (same as login) |
| `--serve` | `#F2C66D` | serving team border + "Serving · N" pill (was `#ffc43d`) |
| unchanged | `--warm #4fb4ff`, `--w2 #ff8a1f`, `--fin #ff4f4f`, timeout `#c792ff`, `--err` | timer and pause states keep their meaning |

Type: Space Grotesk 700 for the court name, clocks, score call, team scores and sheet titles;
Inter for everything else. Archivo is dropped. Small labels: 11px, 600, `letter-spacing:.12–.14em`, uppercase, `--dim`.

Radii: cards 16px, buttons 12–14px, pills 999px. No shadows on cards; 1px borders instead.

## Screens

### Sign in (`#scLogin`)
- ATMOS mark + wordmark top left, faint orbit rings top right.
- Eyebrow "UMPIRE" (`#9FD47F`), H1 "Sign in to your court", one line of help text.
- Username and PIN fields: 52px tall, `--card` fill, `#26322B` border; focus = green border + 4px green ring (same as login.html).
- PIN in Space Grotesk with wide letter-spacing.
- Error as a red-tinted box above the button instead of bare red text.
- Primary button `#2F6B19`, 54px. Footer "A PickleManage product".

### Before the game (`.game.pre`)
- Top bar: mark + "UMPIRE / Court N", mode pill (Side-out / Rally), sign-out icon button (44×44).
- Timer card shows `00:00` in `#9FD47F` with a "● Ready" tag.
- "Who serves first?" card: Space Grotesk heading, outlined **Toss coin** button with an icon (no emoji).
  Choices are two buttons; the picked one gets an amber border, faint amber fill and "Serves first" label, the other reads "Receives".
- Compact team panels (score 44px, greyed), serving team has the amber border + pill.
- **Start game** is the big green (`#6CC144`, ink text) button at the bottom, 60px, with a play icon. (Replaces the pulsing blue button.)

### In play (`#scGame`)
- Category line under the top bar.
- Timer card: "GAME TIME" label, 56px clock, "of 15:00" on the right, 5px progress bar at the bottom. Warning colours unchanged.
- **Score call** on a light card (`#EEF3EF` bg, ink text, 46px) — label left, call right. Easier to read outdoors.
- Team panels: side label, "Serving · 2" amber pill on the serving team, names (16px, 600, ellipsis), score 92px Space Grotesk, **Won rally** 84px green button with ink text.
- Tools row: Undo / Flip / Adjust with stroke icons instead of ↶ ⇄ ✎; outlined `--card` buttons.
- Bottom row: **Pause** (outlined, pause icon) and **End match** (`#2F6B19`), split 1 : 1.4.
- Bell (sound) and sign-out become 44×44 icon buttons with `aria-label`.

### End match sheet (`#endSheet`)
- Screen behind dimmed (`rgba(5,8,6,.62)`).
- Sheet: `--card`, 24px top radius, grab handle, title "End match?", one line "Check the final score before you record it."
- Result box (`--card-2`): names left/right, score centre in Space Grotesk 40px, winner's score in `#9FD47F`.
- "Winner: …" line with a trophy stroke icon (no emoji).
- **Hold to record result**: `#2F6B19` button whose hold-progress fill is `#6CC144` (replaces the dark overlay fill).
- **Keep playing**: outlined secondary button.

Adjust and Pause sheets follow the same sheet style (not drawn in the mockup): `--card-2` steppers and segmented buttons, selected segment = amber border/text, "Reset timer" option stays red.

## Not changing
- Layout rules for short portrait phones and landscape (`@media` blocks) — only sizes/fonts updated to the new faces.
- Cue cards (POINT / SECOND SERVE / SIDEOUT) keep their colours: point = green, second serve = amber, sideout = blue.
- Timeout purple, timer warning colours, coin animation, manifest and PWA meta (theme-color → `#0D1411`).

## Open questions for review
1. Light score-call card — keep, or go dark to match the rest?
2. Start game green vs. the current pulsing blue — is the pulse still wanted?
3. Should the team side labels say Left / Right, or Team 1 / Team 2?
