# CLAUDE.md — CMS (Court Management System)

Full product reference: `docs/CMS.md`. Read the section you need before changing a feature. Git root is `D:\PM-PRODUCTS` (also holds `site/`, `atmos/`). Leave those alone unless asked.

## Map
- `app/` staff app + public pages (`/:tenant/book|display|join|coach`) + embed SDK (`app/embed/` → `/sdk/v1`). Alias `@/` = `app/src`.
  - `src/features/<area>/` pages and sheets · `src/data/` Firestore reads/writes per area (`*Writes.ts`; pure parts in `*Pure.ts` with tests) · `src/stores/session.ts` auth/claims · `src/app/` router, guards, nav.
- `console/` Licensing Console (pm-licensing project, owner only).
- `worker/` `pm-platform` Cloudflare Worker. Routes in `src/routes/`, wired in `src/index.ts`, Google APIs in `src/google/`.
- `packages/shared/` (`@pm/shared`) pure logic and types: money, dates, licensing, permissions, POS, queue, analytics, coaches, roster. **Put business logic here, with a `*.test.ts` next to it.**
- `packages/ui/` (`@pm/ui`) tokens and components (Button, Card, Field, Sheet, Select, Segmented, Banner, Toast, Icon, FullScreenMessage). Use these; don't add new primitives.
- `firebase/pos/firestore.rules` (+ `tests/rules.test.ts`), `firebase/licensing/`.
- `coach-app/` Expo Android app. Separate `npm install`, not a workspace. Follow `coach-app/AGENTS.md` (check versioned Expo docs, use `npx expo install`).

## Commands (from `cms/`)
```
npm test                 # vitest, all workspaces
npm run typecheck
npm run test:rules       # Firestore emulator, needs Java 21
npm run build            # app (+ embed SDK) and console
npm run dev -w app -- --mode demo    # sample data, no Firebase (preview config: app-demo, port 5199)
```
Before calling work done: `npm test && npm run typecheck`, plus `npm run test:rules` if rules changed and `npm run build` if the app or embed changed. Coach app: `cd coach-app && npm run typecheck && npm test`.

## Invariants (don't break)
- **Tenant isolation:** all venue data is under `companies/{tenant}/...`. A tenant can't read or write another tenant's data. Rules check claims (`t` tenant, `r` role, license).
- **Licensing from claims, not the client.** Module state comes from the license mirror and claims: `active` / `readonly` (expired: view and export, no writes) / `absent` (hidden). Gate UI with `access()` (`packages/shared/src/permissions.ts`) and `useModuleActive`, **and** gate writes in the rules.
- **Module codes and tab keys never change** once shipped (`POS_MODULES`, `POS_TABS`, `ADMIN_TABS`, `TAB_MODULE`). A new tab needs: a tab entry, a `TAB_MODULE` mapping, default levels per role, a rules entry, and, for a new module, a line in the Console catalog (existing clients add it by hand).
- **V1 shares the same Firestore data.** Don't rename or reshape existing fields. Add optional fields; old documents must stay valid.
- **Money is integer centavos** (`toCentavos`, `money.ts`). **Dates are Asia/Manila** `YYYY-MM-DD` (`todayISO`, `dates.ts`). Don't use raw `new Date().toISOString()` for business dates.
- **One document per court-hour / coach-hour** (`courtBookings`, `busy`) is what prevents double booking. Keep writes transactional.
- **Free-plan read budget:** shared ~50k reads / 20k writes a day across all venues. No listeners on big collections; long analytics ranges use `reports/m_YYYYMM` monthly summaries. Staff devices listen to `settings/public`, so keep it small (images go in `bookingMedia`).
- **Public pages** (`book`, `join`, `display`, `/coach/notify`) are trust boundaries: rules allow exact field sets only. Never let the public read accounts.
- **`/sdk/v1` is a public contract** used by client pages (`client-template/`, `tphrc/`). Don't break it; add `/sdk/v2`.
- **Coaches** never see client prices, other coaches, or payment status. Pending coach requests never auto-expire or auto-confirm.
- Worker secrets (`LICENSING_SA`, `POS_SA`, `USAGE_SYNC_KEY`) and `service-account*.json`, `.env*`, `google-services.json` never go in git.

## UI rules
Read `.ux-profile.md` before UI work: white surfaces, one green accent, Inter, borders before shadows, Material Symbols Rounded only, sentence case, short plain copy, WCAG AA, 44px targets, explicit confirm for destructive actions, works from 375px to 1280px. Render user text as text, never `innerHTML`.

## Workflow
- Features start as a spec in `docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md` (Why / Goals / Non-goals / Anti-goals / Approaches / Decisions / Data), then a plan in `docs/superpowers/plans/`. The owner approves designs and mockups before building. After shipping, add a line to the build history and the feature section in `docs/CMS.md`.
- Branches: work on `staging` (deploys to `staging-cms`), merge to `main` for production. Commit only when asked. Message style: `feat: …` / `fix: …`.
- The Worker is deployed by hand (`cd worker && npx wrangler deploy`), as are rules (`firebase deploy` from `firebase/`). Site builds go out through Cloudflare on push. Tell the owner when a change needs a manual Worker or rules deploy.
- Demo data (`app/src/demo.ts`, `demoOpenPlay.ts`) is for visual checks. Extend it when a new screen would otherwise be empty in demo mode.
- Explain manual steps (deploys, Firebase or Cloudflare console) plainly: exactly what to click or run.
