# CMS user manual: design

Date: 2026-12-02 · Status: draft for approval

## Intent and why
CMS has a developer reference (`cms/docs/CMS.md`) but nothing a cashier, manager, owner or investor can read. The goal is a plain-language manual covering every CMS module, published as a web manual (B) and reachable from inside the app (C). Readers range from cashiers to owners and investors, so pages must be short and free of jargon.

## Goals
- One page per module (18 licensed modules, plus Settings, Staff and Permissions, and the public pages: booking, sign-up, TV display, coach view).
- Same four-part page everywhere: **What it does · What you can do (short steps) · Settings (small table) · Shows up in (one line naming the report or tab, no formulas).**
- Plain English, short sentences, role badges ("Cashier", "Manager", "Owner") so readers skip what isn't theirs.
- Screenshots on every page, taken from the app's demo mode.
- Web manual at `picklemanage.app/cms/manual`, searchable.
- In-app help: a "?" on each tab opening that tab's page.

## Non-goals
- Developer docs, architecture, data model (stay in `CMS.md`).
- Analytics formulas or deep report explanations.
- Tagalog/Taglish at launch (pages are written so a translated copy can follow).
- Documenting the ATMOS product or the Licensing Console beyond a short owner-only page.

## Anti-goals
- Pages that drift from the app: every page names the tab and module code it documents so changes can be traced.
- A screenshot set that leaks real venue data (demo data only).

## Constraints
- Hosting: existing Cloudflare/`site/` pipeline; marketing is already copied into `site/` on build.
- Staff app must keep working from 375px to 1280px; the "?" button follows the existing UI rules (Material Symbols Rounded, 44px target).
- Module codes and tab keys never change, so they are safe anchors for help links.
- Screenshots need `npm run dev -w app -- --mode demo` (to be verified). Console and the Android coach app can't run in demo mode and get mockups or owner-supplied screenshots.

## Approaches considered
1. **Markdown only in the repo** (cheapest, but not a web manual).
2. **Markdown source, built into a web manual, plus in-app help.** Chosen: pages are written once and reused by both.
3. **Help written inside the app only.** Rejected: no searchable public manual, duplicates text.

Picked by the user: B (web manual) and C (in-app help).

## The plan this design covers
1. **Content:** write the module pages as Markdown in `cms/docs/manual/<module>.md`, with front-matter (module code, tab key, roles). Facts come from `CMS.md` and the code, not memory.
2. **Screenshots:** a Playwright script drives the demo build and saves one image per tab into `cms/docs/manual/img/`. Gaps are listed in a checklist.
3. **Plain-language pass:** every page re-read for reading level (short sentences, no code words like "tenant" or "claims"; use "venue" and "login").
4. **Web manual (B):** a small static-site generator in `site/` builds the pages to `/cms/manual`, with search and a sidebar by role.
5. **In-app help (C):** a "?" in each tab header links to `/cms/manual/<tab>`; opens in a new tab. The link map is generated from the page front-matter.
6. **Review:** run through each role's day-one path with someone who isn't a developer.

## Decided in conversation
- Audience: all roles, cashier to investor.
- Focus: what each module does and its settings; analytics only as a one-line pointer.
- Order: documentation and plan now; web build and in-app help after.

## My calls (change any)
- English first, plain wording.
- Screenshots wait for the later build pass; the module pages are written first with a screenshot placeholder per page.
- Static-site tool is chosen in the implementation plan (leaning VitePress or Astro, whichever fits `site/` best).
- Console and Coach app each get a single page.

## Left to the builder
Choice of site generator, search library, the exact "?" placement per tab, and the screenshot script details.
