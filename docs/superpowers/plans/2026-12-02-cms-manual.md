# CMS User Manual Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish a plain-language CMS manual (one page per module) as a web manual at `picklemanage.app/cms/manual`, with a "?" on each app tab that opens its page.

**Architecture:** Pages are Markdown with front-matter in `cms/docs/manual/`. A small Node script renders them to static HTML into `site/dist/cms/manual` as part of the existing `site/build.mjs`. A generated `helpMap` links each tab key to its page slug; the staff app header shows a "?" link built from it. A checker script enforces the page template so pages can't drift.

**Tech Stack:** Node 22 ESM scripts, `marked` (Markdown), vitest (existing, `cms/`), Playwright (pre-installed) for screenshots, React 19 + Tailwind in `cms/app`.

**Spec:** `docs/superpowers/specs/2026-12-02-cms-manual-design.md`

## Global Constraints

- English, plain wording: say "venue" and "login", never "tenant", "claims", "mirror" or collection names.
- Every page has exactly these sections, in this order: `## What it does`, `## What you can do`, `## Settings`, `## Shows up in`. "Shows up in" is one or two lines, no formulas.
- Front-matter keys: `title`, `module` (code from `POS_MODULES`, or `public`/`console`/`coach-app`), `tabs` (tab keys from `POS_TABS`/`ADMIN_TABS`, may be empty), `roles` (subset of cashier, stacker, coach, admin, owner, superadmin).
- Module codes and tab keys never change; they are the anchors.
- Facts come from `cms/docs/CMS.md` and the code, not memory. Money is pesos, dates Asia/Manila.
- Screenshots: demo-mode data only, `cms/docs/manual/img/<slug>-<n>.png`, `deviceScaleFactor` 1 at 1280×800.
- "?" button: Material Symbols Rounded icon `help`, 44px target, opens in a new tab, 375px–1280px layouts keep working.
- `cd cms && npm test && npm run typecheck` pass before the app task is done; `node site/test-build.mjs` passes before the site task is done.

## Review Focus

- A tab with no page (new tab added later): `helpUrl` must return `null` and the "?" must not render, not link to a 404.
- Page whose `tabs` names a tab key that doesn't exist: checker fails with the page name.
- Page missing a section or with sections out of order: checker fails naming the section.
- Two pages claiming the same tab key: checker fails (the help link would be ambiguous).
- Markdown with raw HTML or a `<script>` tag: rendered output escapes it.
- Missing screenshot file referenced by a page: checker lists it as a warning (not a failure) until the screenshot task runs.

---

## File Structure

- `cms/docs/manual/*.md` — the pages (one per module/area), `index.md`, `getting-started.md`.
- `cms/docs/manual/img/` — screenshots.
- `cms/scripts/manual/check.mjs` — validates pages (exports `checkPages(dir, knownTabs, knownModules)`).
- `cms/scripts/manual/check.test.ts` — vitest for the checker.
- `cms/scripts/manual/helpMap.mjs` — builds `{ [tabKey]: slug }` from front-matter (exports `buildHelpMap(dir)`).
- `site/manual-build.mjs` — renders pages to HTML (exports `buildManual(srcDir, outDir)`).
- `cms/app/src/lib/helpMap.generated.ts` — generated map (committed).
- `cms/app/src/lib/help.ts` — `helpUrl(tab: TabKey): string | null`.
- `cms/app/src/app/AppShell.tsx` — add "?" in header (line ~107–110).

---

### Task 1: Page checker

**Files:**
- Create: `cms/scripts/manual/check.mjs`, `cms/scripts/manual/check.test.ts`
- Create: `cms/docs/manual/_template.md`

**Interfaces:**
- Produces: `checkPages(dir: string, tabs: string[], modules: string[]): { errors: string[]; warnings: string[] }`. Skips files starting with `_`. Also exports `parseFrontMatter(text: string): { data: Record<string, string | string[]>; body: string }` used by Task 5.

- [ ] **Step 1: Write failing tests** in `check.test.ts`, using temp dirs, one test each: `passes a valid page`; `fails when a section is missing` (error names the section); `fails when sections are out of order`; `fails on unknown tab key` (error names file and key); `fails when two pages share a tab`; `fails on unknown module`; `warns on missing screenshot` (page references `img/x.png` that doesn't exist → in `warnings`, `errors` empty).
- [ ] **Step 2: Run** `cd cms && npx vitest run scripts/manual` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `check.mjs` per the interface; parse front-matter with a minimal `key: value` / `key: [a, b]` reader (no new dependency).
- [ ] **Step 4: Write `_template.md`** with the four sections and front-matter placeholders.
- [ ] **Step 5: Run** the same command — Expected: PASS.
- [ ] **Step 6: Commit** `git add cms/scripts/manual cms/docs/manual/_template.md && git commit -m "docs: manual page checker and template"`

### Task 2: Pages — sales and daily work

**Files:** Create in `cms/docs/manual/`: `sales-record.md` (tab `pos`, module `core`), `orders.md` (`ord`,`a_ord`), `shifts.md` (`a_shift`), `dashboard.md` (`a_dash`), `schedule.md` (`sched`), `getting-started.md`, `index.md`.

**Interfaces:** Consumes `checkPages` (Task 1).

- [ ] **Step 1:** For each page, read the matching `cms/app/src/features/<area>/` files and the `CMS.md` §5 section; list its actions and its settings fields.
- [ ] **Step 2:** Write the page in the four-section template. "What you can do" is numbered steps a cashier could follow; "Settings" is a table `Setting | What it does | Who can change it` using the role defaults in `permissions.ts`.
- [ ] **Step 3: Verify** `node -e "import('./cms/scripts/manual/check.mjs')..."` via the CLI added in Task 5, or for now `npx vitest run scripts/manual` plus manual check; expected: no errors for these pages.
- [ ] **Step 4: Commit** `docs: manual pages for sales and daily work`

### Task 3: Pages — customers and play

**Files:** `accounts.md` (`acct`,`a_acct`), `membership.md` (`a_mem`), `loyalty.md` (`a_loy`), `vouchers.md` (`vc`), `open-play.md` (`op`,`a_op`), `queuing.md` (`qu`), `tv-display.md` (module `display`, tabs empty), `signup-page.md` (module `public`).

- [ ] **Step 1–3:** Same procedure as Task 2. Pull settings from `OpenPlaySettingsPage.tsx`, `MembershipPage.tsx`, `LoyaltyPage.tsx`, `JoinPageSettings.tsx` (loyalty: stamps per card default 10, voucher validity days; sign-up page: phone vs tablet mode, privacy notice, marketing opt-in never pre-ticked).
- [ ] **Step 4: Commit** `docs: manual pages for customers and play`

### Task 4: Pages — bookings, coaches, back office, settings

**Files:** `court-bookings.md` (`bk`), `online-booking.md` (module `publicBooking`), `coaches.md` (`a_coach`, plus a short "Coach phone view" section inside "What you can do"), `inventory.md` (`inv`,`a_inv`), `expenses.md` (`a_exp`), `ledger.md` (`a_led`), `investors.md` (`a_invr`), `analytics.md` (`a_an`; short: lists the tabs and what each is for, no formulas), `menu.md` (`a_menu`), `general-settings.md` (`a_set`), `staff.md` (`a_staff`), `permissions.md` (`a_perm`), `audit-log.md` (`a_audit`), `data.md` (`a_data`), `console.md` (module `console`, owner only), `coach-app.md` (module `coach-app`).

- [ ] **Step 1–3:** Same procedure. Bookings page states the limits (4 hours single court, 8 court-hours per request); coaches page states the four split permissions and that coaches never see prices or payment status.
- [ ] **Step 4: Run** `npx vitest run scripts/manual` — still PASS.
- [ ] **Step 5: Commit** `docs: manual pages for bookings, coaches, back office and settings`

### Task 5: Check CLI and help map

**Files:**
- Create: `cms/scripts/manual/run-check.mjs`, `cms/scripts/manual/helpMap.mjs`, `cms/scripts/manual/helpMap.test.ts`
- Modify: `cms/package.json` (add scripts `manual:check`, `manual:helpmap`)
- Generate: `cms/app/src/lib/helpMap.generated.ts`

**Interfaces:**
- Consumes: `checkPages`, `parseFrontMatter`.
- Produces: `buildHelpMap(dir: string): Record<string, string>` (tab key → page slug, slug = filename without `.md`).

- [ ] **Step 1: Write failing tests**: `maps every tab to its page slug`; `ignores underscore files`; `throws when two pages share a tab`.
- [ ] **Step 2:** Run `npx vitest run scripts/manual` — Expected: FAIL.
- [ ] **Step 3:** Implement `buildHelpMap`; `run-check.mjs` imports tab keys from `@pm/shared` (`POS_TABS`, `ADMIN_TABS`, `POS_MODULES`) plus `public`, `console`, `coach-app`, prints errors/warnings, exits 1 on errors.
- [ ] **Step 4:** `manual:helpmap` writes `helpMap.generated.ts` as `export const HELP_MAP: Record<string, string> = {...}`.
- [ ] **Step 5:** Run `cd cms && npm run manual:check && npm run manual:helpmap` — Expected: exit 0; warnings about missing screenshots are allowed.
- [ ] **Step 6: Commit** `docs: manual check CLI and generated help map`

### Task 6: Web manual build

**Files:**
- Create: `site/manual-build.mjs`, `site/manual.css`
- Modify: `site/build.mjs` (call `buildManual(cms/docs/manual, dist/cms/manual)` after the marketing copy), `site/test-build.mjs` (add `cms/manual/index.html`, `cms/manual/sales-record/index.html` to `must`), `site/package.json` or root as needed to add `marked`.

**Interfaces:**
- Consumes: `parseFrontMatter` (Task 1).
- Produces: `buildManual(srcDir: string, outDir: string): string[]` returning written page paths. Output: `/cms/manual/<slug>/` per page, `/cms/manual/` index, images copied to `/cms/manual/img/`, a left sidebar grouped by role, and a client-side search box over titles and headings (inline JSON index, no library).

- [ ] **Step 1: Write failing assertions** in `test-build.mjs`: the two new paths exist; the sales-record HTML contains its `<h1>`; a page body containing `<script>alert(1)</script>` (add as a fixture in a temp dir via `buildManual`) appears escaped as `&lt;script&gt;`.
- [ ] **Step 2:** Run `node site/test-build.mjs` — Expected: FAIL (missing files).
- [ ] **Step 3:** Implement `buildManual` with `marked` using its HTML-escaping for raw HTML tokens; styling follows `.ux-profile.md` rules (white surface, one green accent, Inter, sentence case).
- [ ] **Step 4:** Run `node site/test-build.mjs` — Expected: `site build test: PASS`.
- [ ] **Step 5:** Preview with `npx wrangler dev --config site/wrangler.jsonc`, open `/cms/manual/` at 375px and 1280px; no horizontal scroll.
- [ ] **Step 6: Commit** `feat(site): build CMS manual at /cms/manual`

### Task 7: In-app "?" help

**Files:**
- Create: `cms/app/src/lib/help.ts`, `cms/app/src/lib/help.test.ts`
- Modify: `cms/app/src/app/AppShell.tsx` (header, line ~107–110).

**Interfaces:**
- Consumes: `HELP_MAP` (Task 5).
- Produces: `helpUrl(tab: TabKey | undefined): string | null` → `https://picklemanage.app/cms/manual/<slug>/` or `null`.

- [ ] **Step 1: Write failing tests**: `returns the page url for a known tab` (`pos` → ends with `/cms/manual/sales-record/`); `returns null for a tab with no page`; `returns null for undefined`.
- [ ] **Step 2:** Run `cd cms && npx vitest run app/src/lib/help.test.ts` — Expected: FAIL.
- [ ] **Step 3:** Implement `helpUrl`. In `AppShell.tsx`, render an `<a target="_blank" rel="noopener" aria-label="Help for this page">` with the `help` icon at the end of the header when `helpUrl(current?.key)` is non-null; settings pages use the settings item's key.
- [ ] **Step 4:** Run `cd cms && npm test && npm run typecheck` — Expected: PASS.
- [ ] **Step 5:** Run `npm run dev -w app -- --mode demo`, check the "?" on a POS tab and a settings tab at 375px and 1280px.
- [ ] **Step 6: Commit** `feat(app): help link on each tab`

### Task 8: Screenshots (separate pass)

**Files:** Create `cms/scripts/manual/shots.mjs`; images into `cms/docs/manual/img/`; add `![...](img/<slug>-1.png)` to each page.

- [ ] **Step 1:** First confirm demo mode: start `npm run dev -w app -- --mode demo` and open it in Playwright; if it needs a login, record how (demo code path in `app/src/demo.ts`). If demo mode cannot cover a tab, list it in `cms/docs/manual/_screenshots-todo.md` instead.
- [ ] **Step 2:** `shots.mjs` iterates `HELP_MAP`, visits each tab at 1280×800, saves `img/<slug>-1.png`.
- [ ] **Step 3:** Run it; open three images to check they show demo data only.
- [ ] **Step 4:** Run `npm run manual:check` — screenshot warnings gone except those in the todo file.
- [ ] **Step 5: Commit** `docs: manual screenshots`

### Task 9: Plain-language review

- [ ] **Step 1:** Grep pages for banned words: `tenant|claims|mirror|collection|firestore|worker` in `cms/docs/manual/*.md`; expected: none.
- [ ] **Step 2:** Check sentence length: no sentence over 25 words (script or manual skim); rewrite offenders.
- [ ] **Step 3:** Ask the owner to read three pages as a cashier, a manager and an investor and note anything unclear; fix.
- [ ] **Step 4: Commit** `docs: manual plain-language pass`

---

## Self-review notes
- Spec coverage: pages (Tasks 2–4), template enforced (1, 5), web manual (6), "?" help (7), screenshots (8), plain-language review (9). Tagalog excluded per spec.
- Types: `parseFrontMatter`, `checkPages`, `buildHelpMap`, `buildManual`, `helpUrl` are named identically wherever used.
- Ordering: Task 5 needs pages from Tasks 2–4 to generate a useful map; Task 7 needs Task 5.
