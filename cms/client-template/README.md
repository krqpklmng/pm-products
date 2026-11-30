# Standalone client pages

Copy this folder for each client and edit `config.js`. Upload it to any HTTPS host. `display.html` is for the TV.

| File | Change per client? |
|---|---|
| `config.js` | Yes: SDK address, tenant, Firebase web config, which pages are custom |
| `booking.html`, `display.html`, `boot.js` | No |
| `custom/*.html` | Only for clients with their own design |

## Custom page for one client

1. Design `custom/booking.html` or `custom/display.html` (both are working examples).
2. In `config.js`, set `pages: { booking: "custom/booking.html", display: "template" }`.

`booking.html` then opens the custom page, so links and TVs keep the same address. To design with sample data, set `sdk` to `.../sdk/demo`.

## What custom pages can use

`pmReady.then((PM) => ...)`

- `PM.booking.watch(date, callback)` → stops when you call the function it returns. Callback gets `status`: `loading`, `not-found`, `error` or `ready`. When ready: `venue, note, date, courts, price, maxHours, gcash, slots[]`. Each slot: `court, hour, state` (`free`, `taken`, `event`, `past`), `reason`. `price` is in centavos.
- `PM.booking.send({ date, slots: [{ court, hour }], contact: { name, phone, email?, note? }, payment: "venue" | "gcash", reference? })` → a promise. On failure, show `error.message`.
- `PM.display.watch(callback)` → `status`: `loading`, `error`, `idle`, `needs-reload` or `live`. When live: `label, courts[], next[], counts, levels, readyCount, tv, updatedAt`.
- `PM.format.peso(centavos)`, `PM.format.hour(9)`, `PM.format.day(new Date())`, `PM.levels`.

Customer, player and venue text is not safe HTML: use `textContent`, not `innerHTML`.

## Before going live

- Deploy the app first (`npm run build -w app` also builds `/sdk/v1` and `/sdk/demo`).
- If the Firebase API key is limited to certain websites, add the client's domain. A page opened as a local file won't pass that limit.
- Changing `tenant` shows another venue's public data, the same as changing the hosted URL.
- Use an up-to-date browser on the TV.
- Never change what `/sdk/v1` already offers in a way that breaks old pages. Make `/sdk/v2` instead.
