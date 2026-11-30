# Booking page redesign: design

Status: look approved by the owner on 2026-11-25 (mockup 2). Build approach below is awaiting approval.
Mockup: `2026-11-25-booking-page-redesign-mockup.html` in this folder. Where this text and the mockup disagree on looks, the mockup wins. Its sample data, dark top bar and demo buttons are not part of the product.

## Intent

Give `/:tenant/book` a branded look: one color field, an isometric court map, and a white card with three steps. Each venue can set a color theme and its own images. Inspiration given by the owner: an isometric sign-up page with a blue-to-teal gradient and a white form card.

## Goals

- Steps: Time, Details, Payment, then "Booking request sent".
- The court map shows the venue's real number of courts and is clickable in Single mode once a time is chosen. In Multiple it shows hours per court and is not clickable.
- Court states: Free, Yours, Taken, Event (a schedule block).
- Venue can set: 6 presets or one brand color; logo, hero image, background photo; headline; contact number.
- A hero image replaces the court map. Court buttons in the card always remain.
- Works from 375px to 1280px, AA contrast for every preset and every brand color, 44px targets in the card.

## Non-goals

- No change to booking rules, limits (4 hours single, 8 court-hours per request), payment, or the pending-request documents.
- No online card payment. No new languages. No theme for the POS or admin.

## Anti-goals

- No decoration that does nothing: no people, floating objects, blurred blobs or card shadows.
- Images must not slow the POS: staff devices also listen to `settings/public`.

## Approaches for images

1. Data URLs inside `settings/public`. No rules change, but every staff device downloads the images and the 1 MiB document limit is shared with the schedule and QR.
2. **Chosen (builder's call): one document per image in `bookingMedia/{logo|hero|bg}`,** shrunk in the browser and read only by the booking page. Needs one new Firestore rule. No new product or cost model.
3. Firebase Storage. Best for large photos, but adds a product, rules and billing that V2 does not use today.

## Data

`settings/public.bookingPage` (admins already may write this document, the public may read it):
`{ theme: "ocean"|"court"|"berry"|"brick"|"grape"|"slate"|"custom", color?: "#rrggbb", headline?: string, phone?: string, media?: { logo?: number, hero?: number, bg?: number } }`
Each media number is the time it was saved; a missing key means no image.
`bookingMedia/{id}`: `{ url: "data:image/…", at: number }`.
Missing or invalid values fall back to Ocean, "Pick your court at {venue}", no phone and no images.

Limits: logo 360px PNG, hero 1200px, background 1600px, both JPEG or WebP; data URL at most 700,000 characters. Headline 48 characters, phone 20.

## Settings

A "Booking page" section in General settings with its own Save button, following the `a_set` level. It shows a small live preview and a link to the real page.

## Type and color

Saira for headings (marketing site), Inter for the rest. Presets as `[deep, mid, light, free, button]`:
ocean `#0b2f9b #0d63a8 #1488b0 #d8eef7 #ff8375`; court `#07402f #0f6b45 #1f8a58 #e2f3e4 #ffd24a`; berry `#4a1240 #8a2350 #b03a5e #fbe3ea #ffc75c`; brick `#54201a #8f3526 #b1513a #fae5dd #8fd6c4`; grape `#2f1660 #5d2f92 #7c4bb0 #ece3f7 #ffb54d`; slate `#16263b #2b455f #45677f #e1ebf1 #ff9f7a`.

The owner asked for the gradient, so it stays as one quiet background even though `.ux-profile.md` bans decorative gradients.

## Left to the builder

Component split inside `features/public`, SVG details, exact spacing.
