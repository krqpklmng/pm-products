# Sign-up page (first visit) — design

Approved Dec 1, 2026. Mockup: claude.ai artifact "Join page (first-visit sign-up)".

## Why
Capture a new player's details on their first visit (what New Account holds), in words a player understands, with a Data Privacy Act (RA 10173) notice and an opt-in for marketing emails.

## What was decided
- **Page:** public `/{tenant}/join`, no sign-in. Off until a manager turns it on in Settings > General > Sign-up page.
- **Two ways to use it:** QR to the player's own phone (`/join`), or a venue tablet (`/join?tablet`) that clears itself 8 s after saving and after 2 min of a half-filled form.
- **Fields:** name (required), nickname, mobile, email (at least one of mobile or email), Reclub username, DUPR ID, level (5 levels with name, color chip and a plain-words line, or "Not sure yet"), plays with (3 plain-words options, default "a little above or below me"), how they heard about us.
- **Privacy:** short notice on the form + full notice screen covering RA 10173 §16(b): who we are and DPO contact, what we collect, why, basis, safety (cloud servers possibly outside PH), sharing, retention **12 months after the last visit**, rights, NPC complaint. Venue address and DPO name/email/mobile come from settings; saving requires an email or mobile.
- **Marketing:** separate checkbox, never pre-ticked. `marketingOptIn` + `marketingAt` (server time). Staff can untick it on Edit account (stamps a new time). Merge keeps the most recent choice.
- **Account created:** walk-in (`light: true`, credit limit 0, balance 0) with `signup: true`. Firestore rule allows create-only with exactly these fields when `settings/public.join.on`; the public can't read accounts.
- **Same person:** when a sign-up matches another account by mobile, email, Reclub ID or exact name, a hint shows in POS checkout, Open Play payment and the account sheet. Cashier: "Same person" (sets `sameAs`, can use the older account right away) or "Not the same" (`notSameAs`). Managers also get "Merge" (prefilled Merge accounts). Accounts has a "To merge (n)" filter for pairs cashiers marked.

## Approaches considered
- Public page writes the account directly (chosen): instant at the counter, rule-limited shape, no Worker cost.
- Requests queue that staff approve: slower at the counter, extra screen. Rejected.
- Auto-merge with Reclub accounts from the public page: impossible without letting the public read accounts. Rejected.

## Left to the builder
Copy wording, styling within POS_DESIGN_GUIDE.md.
