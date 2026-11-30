# Cutover checklist (Phase 7)

V1 and V2 read and write the same Firestore data (`companies/{venue}/...`), so cutover is per venue and reversible: staff simply start using the V2 link. Do one venue at a time.

## Before the first venue

1. Deploy the rules and index from `firebase/` (`firebase deploy --only firestore` with `firebase/firebase.json`). Run the rules check in SETUP step 3 first.
2. Deploy the Worker (`worker/`, `wrangler deploy`) and the two sites (`app/`, `console/`).
3. In the Licensing Console, create the client, assign a package, and apply the license. Check the venue's `license/current` mirror exists.
4. Sign in to V2 once as the venue owner. V1 accounts get their claims on first sign-in (`/claims/refresh`).

## Per venue

| Check | How | Done |
|---|---|---|
| Settings › Open Play has the Reclub club link | V1 kept it in `config.js` | ☐ |
| Settings › General: courts count matches the license | Bookings, queue and the public page use the smaller of the two | ☐ |
| A product named "Open Play" with session options ("morning", "evening 1"…) | Same as V1 | ☐ |
| A product with "Court Rental" in its name; coaching packages include it | Same as V1 | ☐ |
| An option group named "Coach" | Coaches page and coach busy times | ☐ |
| Court schedule (Bookings › Schedule) | Stored in `settings/public` like V1 | ☐ |
| Daily PIN generated | Settings › General | ☐ |
| Staff can sign in with the venue code; device limit behaves | Licensing › devices | ☐ |
| TV: open `/{venue}/display` on the TV browser | No sign-in; the queue device publishes it | ☐ |
| Public booking link `/{venue}/book` shared | Needs the Public booking module | ☐ |

## Parity run (one day, side by side)

Sell, void, charge, settle, reverse, renew a membership, record Open Play (cash, GCash, free pass, credit, settle later), check in and out, run the queue for a session, book and pay court time, reserve and move a booking, approve an online booking, restock, adjust stock, add and pay an expense, finalize a coach payout, close the shift. Compare V2's Z-report, Dashboard and Analytics with V1's for the same day.

## Known gaps (V1 still covers them)

- Voiding an Open Play order whose slot was later cancelled and credited.
- Coach-only items (no court time) no longer get a date and hour picker; type it in the note.
- Net worth (owner's assets and liabilities) from V1 Analytics.
- Online coaching requests on the public booking page (court rental only).

## Rollback

Tell staff to use the V1 link again. No data migration is needed in either direction.
