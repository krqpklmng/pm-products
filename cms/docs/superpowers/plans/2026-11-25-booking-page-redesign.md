# Booking Page Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship mockup 2 as the real public booking page, with venue themes and images.

**Architecture:** Pure theme, map-geometry and court-state functions live in `packages/shared` with tests. `BookPage.tsx` keeps its data and sending logic and renders new presentational components. Images live in their own `bookingMedia` documents so staff devices never download them.

**Tech Stack:** React 19, Tailwind 4, Firestore, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-25-booking-page-redesign-design.md`

## Global Constraints

- Follow `.ux-profile.md`; sentence case copy; Material Symbols only; AA contrast; 44px targets in the card.
- Booking writes (`send()` in `BookPage.tsx`) keep the same document fields.
- Limits: headline 48, phone 20, data URL 700,000 characters.
- Git is not on this machine's PATH: if `git` fails, skip commit steps and say so.

## Review Focus

- Venue with 1, 3 or 5 courts: every court is drawn once and none overlap (Task 2).
- Brand color that is white, black or bright yellow: text still reaches 4.5:1 (Task 1).
- Another customer takes the chosen court while this one is choosing: the map turns it to Taken and the summary drops it (Task 2 state test, Task 4 browser check).
- Huge or broken image file: a clear message, nothing saved (Task 3).
- Media document missing or blocked by rules: the page still books, without the image (Task 4).

---

### Task 1: Theme

**Files:** Create `packages/shared/src/bookingTheme.ts`, `packages/shared/src/bookingTheme.test.ts`; modify `packages/shared/src/index.ts`.

**Interfaces:** Produces `BookingPage` (spec's Data shape), `PRESETS: Record<Exclude<BookingPage["theme"],"custom">, Palette>`, `interface Palette { deep; mid; light; free; cta; brand; soft; taken; onCta: string }`, `bookingPalette(p?: Partial<BookingPage>): Palette`, `contrast(a: string, b: string): number`.

- [ ] **Step 1: Failing tests**

```ts
const WHITE = "#ffffff";
it.each([...Object.keys(PRESETS).map((theme) => ({ theme })), ...["#ffffff", "#000000", "#f2e205", "#ff0000", "#7a2ea8"].map((color) => ({ theme: "custom", color }))] as Partial<BookingPage>[])("is readable: %o", (p) => {
  const t = bookingPalette(p);
  for (const bg of [t.deep, t.mid, t.brand, t.taken]) expect(contrast(bg, WHITE)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(t.cta, t.onCta)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(t.free, t.brand)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(t.soft, t.brand)).toBeGreaterThanOrEqual(4.5);
});
it("falls back to ocean", () => { for (const p of [undefined, { theme: "nope" }, { theme: "custom", color: "red" }]) expect(bookingPalette(p as never)).toEqual(bookingPalette({ theme: "ocean" })); });
```

- [ ] **Step 2:** `npm run test -w packages/shared` fails: module missing.
- [ ] **Step 3:** Implement. Port `rgb`, `lum`, `con`, `mix`, `darkTo`, `hue` and `custom` from the mockup script. Darken `brand` until it passes against white and `free`.
- [ ] **Step 4:** Same command passes.
- [ ] **Step 5:** Commit `feat: booking page themes`.

### Task 2: Court map geometry and state

**Files:** Create `packages/shared/src/courtMap.ts`, `packages/shared/src/courtMap.test.ts`; modify `packages/shared/src/index.ts`.

**Interfaces:** Produces `courtMap(n: number): { viewBox: string; courts: { court: number; x: number; y: number }[]; W: number; D: number; X: number; Y: number }`; `type CourtState = "free"|"yours"|"taken"|"event"`; `courtStates(i: { sch: Schedule; taken: Set<string>; date: string; courts: number; hours: number[]; pick: { hour: number; court: number; hours: number } | null; cells?: Set<string> }): { court: number; state: CourtState; label: string }[]`. `cells` present means Multiple mode.

- [ ] **Step 1: Failing tests**

```ts
it.each([1, 2, 3, 4, 5, 8, 12])("draws %i courts without overlap", (n) => {
  const m = courtMap(n);
  expect(m.courts.map((c) => c.court)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
  m.courts.forEach((a, i) => m.courts.slice(i + 1).forEach((b) => expect(Math.abs(a.x - b.x) >= m.W || Math.abs(a.y - b.y) >= m.D).toBe(true)));
});
const base = { sch: SCHEDULE0, taken: new Set<string>(), date: "2026-11-26", courts: 2, hours: [9, 10], pick: { hour: 9, court: 1, hours: 2 } };
const labels = (i: Parameters<typeof courtStates>[0]) => courtStates(i).map((c) => c.label);
it("single", () => expect(labels(base)).toEqual(["Yours", "Free"]));
it("a pick that was just taken is not yours", () => expect(labels({ ...base, taken: new Set([slotId("2026-11-26", 10, 1)]) })).toEqual(["Taken", "Free"]));
it("blocks are events", () => expect(labels({ ...base, pick: { hour: 9, court: 2, hours: 2 }, sch: { ...SCHEDULE0, once: [{ date: "2026-11-26", from: 9, to: 10, courts: [1] }] } })).toEqual(["Event", "Yours"]));
it("no time yet", () => expect(labels({ ...base, pick: null })).toEqual(["2 free", "2 free"]));
it("multiple", () => expect(labels({ ...base, pick: null, cells: new Set(["1:9", "1:10"]) })).toEqual(["2 hrs", "2 free"]));
```

- [ ] **Step 2:** Run shared tests, see them fail.
- [ ] **Step 3:** Implement with the mockup's numbers: W 220, D 100, gap 26, one column below 3 courts, else two. Use `isFree` and `blockedFor`. "No hours free" is `Taken`.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5:** Commit `feat: court map geometry and states`.

### Task 3: Saving page settings and images

**Files:** Create `app/src/lib/shrinkImage.ts`, `app/src/lib/shrinkImage.test.ts`, `app/src/data/bookingPage.ts`; modify `firebase/pos/firestore.rules` (beside `match /busy/{id}`).

**Interfaces:** Produces `type MediaId = "logo"|"hero"|"bg"`; `fitSize(w: number, h: number, max: number): [number, number]`; `checkUrl(url: string): string` (returns it, or throws); `shrinkImage(f: File, id: MediaId): Promise<string>`; `saveBookingPage(p: BookingPage, images: Partial<Record<MediaId, string | null>>): Promise<void>` (string saves, null deletes).

- [ ] **Step 1: Failing tests**

```ts
it("only shrinks", () => { expect(fitSize(4000, 2000, 1600)).toEqual([1600, 800]); expect(fitSize(100, 50, 360)).toEqual([100, 50]); });
it("rejects big images", () => { expect(() => checkUrl("data:" + "x".repeat(700_001))).toThrow("That image is too large. Choose a smaller one."); expect(checkUrl("data:ok")).toBe("data:ok"); });
```

- [ ] **Step 2:** `npm run test -w app` fails.
- [ ] **Step 3:** Implement. Canvas approach as `qrDataUrl` in `GeneralPage.tsx`. Logo PNG; others JPEG at 0.82, then 0.6 if too long. A file that will not decode throws "That file isn't an image we can read." `saveBookingPage` uses one batch: media docs, `settings/public` with `mergeFields: ["bookingPage"]` (so removed keys disappear), and `audit(b, "booking page changed", null, "booking", "settings", "public")`.
- [ ] **Step 4:** Rule: `match /bookingMedia/{id} { allow read: if true; allow delete: if isAdmin(c) && live(c, 'core'); allow create, update: if isAdmin(c) && live(c, 'core') && id in ['logo','hero','bg'] && request.resource.data.url is string && request.resource.data.url.size() <= 700000; }`
- [ ] **Step 5:** App tests and `npm run typecheck` pass. Do not deploy rules; the owner does or approves it.
- [ ] **Step 6:** Commit `feat: save booking page look`.

### Task 4: The page

**Files:** Create `app/src/features/public/CourtMap.tsx`, `app/src/features/public/BookLook.tsx`; modify `app/src/features/public/BookPage.tsx`, `app/package.json` (add `@fontsource-variable/saira`).

**Interfaces:** Consumes Tasks 1 and 2, and `MediaId` from Task 3. Produces `CourtMap({ n, states, onPick }: { n: number; states: ReturnType<typeof courtStates>; onPick?: (court: number) => void })` and `BookLook({ page, venue, media, live, map, children }: { page?: Partial<BookingPage>; venue: string; media: Partial<Record<MediaId, string>>; live: string; map: ReactNode; children: ReactNode })`. `BookLook` sets palette CSS variables on its own root and uses container queries so Task 5 can preview it small.

- [ ] **Step 1:** Build `CourtMap` from the mockup's `art()` and `map()`: buttons only when `onPick` is set and the state is free or yours, Enter and Space work, label "Court 2, Free", 220ms lift, none under reduced motion.
- [ ] **Step 2:** Build `BookLook`: header, headline, live line, map or hero image, card slot; stacked below 860px.
- [ ] **Step 3:** Restyle `BookPage` inside it. Steps become `pick`, `details`, `pay`, `done`; name, phone and email are checked leaving details, the reference leaving pay; `send()` fields unchanged. Copy: "Choose a time", "Enter details, ₱1,000", "Choose payment", "Send booking request", "Booking request sent". Hours in the picked range are all highlighted and read "Yours". Read `bookingMedia/{id}` once per id listed in `bookingPage.media`; a failed read leaves the image out.
- [ ] **Step 4:** Run the demo and check at 375, 768 and 1280px: Single, Multiple, each step, map pick, no sideways page scroll, no console errors. Make a court taken after choosing it and confirm it drops out.
- [ ] **Step 5:** `npm run typecheck`, `npm test` and `npm run build -w app` pass. Commit `feat: new booking page`.

### Task 5: Settings section

**Files:** Create `app/src/features/admin/BookingPageSettings.tsx`; modify `app/src/features/admin/GeneralPage.tsx` (render after Courts).

**Interfaces:** Consumes `bookingPalette`, `PRESETS`, `shrinkImage`, `saveBookingPage`, `BookLook`, `CourtMap`. Produces `BookingPageSettings({ readOnly }: { readOnly: boolean })`.

- [ ] **Step 1:** Build: preset buttons with swatches, "Your brand color", upload and remove for the three images, Headline and Contact number with the limits, a live preview, "Open booking page" link, "Save booking page". Starts from `useBK().pub.bookingPage`; unsaved edits survive a live update. Errors use `toast`.
- [ ] **Step 2:** In the demo, check change, preview, remove image, read-only, and a non-image file.
- [ ] **Step 3:** Typecheck, tests and build pass. Commit `feat: booking page settings`.

## Release

Deploy the Firestore rule before the app, or image saves fail. Booking itself does not depend on it.
