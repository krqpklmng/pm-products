# Import venue data Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One Excel template (Items, Options, Consignment, Coaches, Accounts) → upload → preview → import, plus "Delete all items".

**Architecture:** Pure planner in `@pm/shared/importer.ts` turns sheet rows + current venue data into a per-sheet plan (new / update / unchanged / errors). The app reads and writes `.xlsx` with `exceljs` (`features/data/importFile.ts`), runs the plan in ordered, batched writes (`features/data/importRun.ts`), and shows it in `ImportSection.tsx` on the Data page.

**Tech Stack:** React, Firestore web SDK, exceljs, vitest.

**Spec:** `docs/superpowers/specs/2026-12-05-data-import-design.md` (mockup alongside).

## Global Constraints

- No new collections, fields or rules. Writes reuse existing shapes (Menu item, `modifierGroups`, `consignItems`/`consignMoves` via the same ops as `markConsigned`, Worker `/coach/create`, `customers`, `memberships`).
- Money: pesos in the file → integer centavos. Dates: `YYYY-MM-DD` (Asia/Manila); Excel date cells read by their UTC date parts.
- Blank optional cell on an existing record = keep the current value.
- Owes/Credit only on new accounts. Consigned items' stock never changes from the Items sheet.
- Batches ≤ 450 writes; flush between sheets; a consign item and its opening move always share a batch.
- Commit only when the owner asks.

## Review Focus

- Re-uploading the downloaded (prefilled) template unchanged → every row "Unchanged", 0 writes. (test, Task 1)
- Item named in the Consignment sheet that is only in the Items sheet of the same file → resolves, no "item not found". (test, Task 1)
- Two accounts with the same name and no mobile in the file → error asking for a mobile, not a random match. (test, Task 1)
- Same item twice in the file → second row is an error "Same as row N". (test, Task 1)
- Coach limit hit mid-import → remaining coaches reported as skipped with the limit reason; other sheets unaffected. (Task 3, manual)

---

### Task 1: Planner (`packages/shared/src/importer.ts` + test)

**Produces:**
- `SHEETS: Record<SheetName, { cols: string[] }>` — template headers (with `*` and `(₱)`), order fixed.
- `normHeader(h: string): string`; `readRows(header: Cell[], rows: Cell[][], first: number): Row[]` with `Row = { row: number; v: Record<string, Cell> }`.
- `parseMoney`, `parseYes`, `parseDate`, `phoneKey`.
- `planImport(input: Partial<Record<SheetName, Row[]>>, cur: ImportCurrent, today: string): ImportPlan` with per-sheet `{ new, update, same, errors }` op lists and `writes`.
- Example rows (first cell starting "Example") and fully empty rows are ignored.

- [ ] Tests for the Review Focus cases plus: money "₱1,500.50" → 150050, blank price error, sizes key, option group grouping, member plan not found, owes ignored on existing account.

### Task 2: File in/out (`app/src/features/data/importFile.ts`)

- [ ] `downloadTemplate(cur)` — workbook with "How to fill this in" + 5 sheets, green frozen header, grey example row, Yes/No and One/Many dropdowns (rows 2–1000), prefilled with current data.
- [ ] `readWorkbook(file: File): Promise<Partial<Record<SheetName, Row[]>>>` — finds sheets and columns by name, flattens rich text / formula / hyperlink cells.
- [ ] `downloadSkipped(input, plan)` — one sheet per source sheet: original columns + Reason.

### Task 3: Runner (`app/src/features/data/importRun.ts`)

- [ ] `runImport(plan, opts: { sendInvites: boolean }, onStep: (s: string) => void): Promise<RunResult>` — Options → categories → Items (+ stock corrections) → Consignment (consignors, `consignOps`) → Coaches (`createCoach`, stops at `coach_limit`) → Accounts (+ members, `counters/members`). One audit line per sheet.
- [ ] Export `consignOps(b, p, consignor, cost, qty)` from `consignWrites.ts`; `markConsigned` uses it.

### Task 4: UI + delete

- [ ] `ImportSection.tsx`: idle (template + upload, drop zone) → preview (tabs / select on phone, counts, issues first, invite checkbox, write estimate, >5,000 warning) → running → done (summary, skipped download).
- [ ] `DataPage.tsx`: render ImportSection when the Data tab is at edit and not `?delete`; add the "Delete all items" wipe.

### Task 5: Demo, docs, verify

- [ ] `docs/CMS.md` build history + Data line + onboarding checklist; `docs/manual/data.md`.
- [ ] `npm test && npm run typecheck && npm run build`; browser check in demo mode: template download, upload a file, preview.
