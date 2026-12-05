/** Import template (download), reading a filled file, and the skipped-rows file. exceljs is loaded only when used. */
import { LEVELS, normHeader, readRows, SHEET_ORDER, SHEETS, type Cell, type ImportCurrent, type ImportPlan, type Row, type SheetName } from "@pm/shared";
import type { Workbook, Worksheet } from "exceljs";
import { useLive } from "@/data/live";

const GREEN = "FF15803D";
const venue = () => ((useLive.getState().settings.venueName as string) || "PickleManage").replace(/[^\w]+/g, "-");
const m = (c?: number | null) => (c == null ? null : c / 100);
const yn = (b: boolean) => (b ? "Yes" : "No");

const EXAMPLE: Record<SheetName, Cell[]> = {
  Items: ["Drinks", "Example: Iced Tea (delete this row)", "", 60, "", "Yes", 24, 5, "Sugar level", "Yes", "Yes"],
  Options: ["Example: Sugar level (delete this row)", "Less sugar", 0, "One", "No"],
  Consignment: ["Example: Dink Apparel (delete this row)", "0917 000 0000", "Pickleball Shirt", "M", 400],
  Coaches: ["Example: Coach Ken (delete this row)", "Beginner clinics and drills", "ken@example.com"],
  Accounts: ["Example: Juan Dela Cruz (delete this row)", "Juan", "0917 000 0000", "juan@example.com", "juandc", "Novice", 0, 0, "", ""],
};
const HELP = [
  "How to fill in this template",
  "",
  "1. Fill in only the sheets you need. Empty sheets are skipped.",
  "2. Columns with * are required. Amounts are in pesos (60 or 1,500.50). Dates look like 2027-01-31.",
  "3. Grey rows are examples and are never imported. You can delete them.",
  "4. Don't rename the sheets or the column headers. Extra columns are ignored.",
  "5. Items with sizes: one row per size. Same Item name, a different Size (XS, S, M, L, XL, 2XL).",
  "6. Options: one row per choice. Rows with the same Option group make one group. Put the group name in an item's Options column.",
  "7. Consignment: the item must be on the Items sheet or already in the menu. Its stock on hand is recorded as opening stock from the consignor.",
  "8. Accounts: Owes and Credit are only used for new accounts. Member plan must match a membership plan item in Menu.",
  "9. Upload the file in Settings › Data › Import. You'll see a preview before anything is saved.",
  "10. Uploading the same file again is safe: matching items, consignors, coaches and accounts are updated, not added twice.",
];

function addSheet(wb: Workbook, name: SheetName, rows: Cell[][], lists: Record<string, string[]>) {
  const cols = SHEETS[name], ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = cols.map((h) => ({ header: h, width: Math.max(14, h.length + 4, ...rows.slice(0, 200).map((r) => String(r[cols.indexOf(h)] ?? "").length + 2)) }));
  const ex = ws.addRow(EXAMPLE[name]);
  ex.eachCell((c) => { c.font = { italic: true, color: { argb: "FF6B7280" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } }; });
  rows.forEach((r) => ws.addRow(r));
  const H = ws.getRow(1); H.height = 26;
  H.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREEN } }; c.alignment = { vertical: "middle" }; });
  for (const [h, opts] of Object.entries(lists)) {
    const i = cols.indexOf(h) + 1;
    if (i < 1 || !opts.length) continue;
    const f = `"${opts.join(",")}"`;
    if (f.length > 250) continue; // Excel's limit for an inline list
    for (let r = 2; r <= Math.max(500, rows.length + 50); r++) ws.getCell(r, i).dataValidation = { type: "list", allowBlank: true, formulae: [f] };
  }
  return ws;
}

async function save(wb: Workbook, file: string) {
  const buf = await wb.xlsx.writeBuffer(), a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = file; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** The template, filled with what the venue already has so it can be fixed and uploaded again. */
export async function downloadTemplate(cur: ImportCurrent) {
  const { Workbook } = await import("exceljs"), wb = new Workbook();
  const help = wb.addWorksheet("How to fill this in", { views: [{ showGridLines: false }] });
  help.getColumn(1).width = 120;
  HELP.forEach((t, i) => { const c = help.getCell(i + 1, 1); c.value = t; if (!i) c.font = { bold: true, size: 14, color: { argb: GREEN } }; });
  const cat = (id: string) => cur.categories.find((c) => c.id === id)?.name ?? "", gn = (id: string) => cur.groups.find((g) => g.id === id)?.name;
  const items = cur.products.filter((p) => p.type !== "package" && !p.membershipPlanId).sort((a, b) => cat(a.categoryId).localeCompare(cat(b.categoryId)) || a.name.localeCompare(b.name));
  const YN = ["Yes", "No"];
  addSheet(wb, "Items", items.map((p) => [cat(p.categoryId), p.variant?.group ?? p.name, p.variant?.label ?? "", m(p.price), m(p.memberPrice), yn(!!p.trackStock), p.trackStock ? p.stockQty ?? 0 : "",
    p.trackStock ? p.lowStockThreshold ?? "" : "", (p.modifierGroupIds ?? []).map(gn).filter(Boolean).join(", "), yn(!!p.favorite), yn(p.available !== false)]), { "Track stock": YN, "Favorite": YN, "Available": YN });
  addSheet(wb, "Options", cur.groups.flatMap((g) => g.options.map((o, i) => [g.name, o.name, m(o.priceDelta), i ? "" : g.selection === "multiple" ? "Many" : "One", i ? "" : yn(!!g.required)])), { "Pick": ["One", "Many"], "Required": YN });
  if (cur.on.consignment) addSheet(wb, "Consignment", Object.entries(cur.consign).filter(([, c]) => c.active).flatMap(([id, c]) => {
    const p = cur.products.find((x) => x.id === id);
    return p ? [[c.consignorName, cur.consignors.find((x) => x.id === c.consignorId)?.contact ?? "", p.variant?.group ?? p.name, p.variant?.label ?? "", m(c.cost)]] : [];
  }), {});
  if (cur.on.coaches) addSheet(wb, "Coaches", cur.coaches.map((c) => [c.name, "", ""]), {});
  const plans = cur.products.filter((p) => p.membershipPlanId).map((p) => p.name);
  addSheet(wb, "Accounts", cur.customers.filter((c) => c.active !== false && !c.light).map((c) => [c.name, c.nickname ?? "", c.phone ?? "", c.email ?? "", c.reclubName ?? "", c.level ?? "", "", "",
    c.memberId && c.planName ? c.planName : "", c.memberId && c.expiresOn ? c.expiresOn : ""]), { "Level": LEVELS.map((x) => x[0]), "Member plan": plans });
  await save(wb, `${venue()}_Import-template.xlsx`);
}

/** Flattens rich text, formulas and links to plain values. */
function flat(v: unknown): Cell {
  if (v == null || typeof v === "string" || typeof v === "number" || typeof v === "boolean" || v instanceof Date) return v as Cell;
  const o = v as { richText?: { text: string }[]; result?: unknown; text?: unknown; error?: unknown };
  if (o.richText) return o.richText.map((x) => x.text).join("");
  if ("result" in o) return flat(o.result);
  if ("text" in o) return flat(o.text);
  return null;
}

/** Reads the sheets the template knows, by sheet name and column header. */
export async function readWorkbook(file: File): Promise<{ rows: Partial<Record<SheetName, Row[]>>; missing: string[] }> {
  const { Workbook } = await import("exceljs"), wb = new Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const rows: Partial<Record<SheetName, Row[]>> = {}, missing: string[] = [];
  for (const name of SHEET_ORDER) {
    const ws: Worksheet | undefined = wb.worksheets.find((w) => w.name.trim().toLowerCase() === name.toLowerCase());
    if (!ws) continue;
    const header = (ws.getRow(1).values as unknown[]).slice(1).map(flat), have = new Set(header.map((h) => normHeader(String(h ?? ""))));
    const need = SHEETS[name].filter((h) => h.includes("*")).filter((h) => !have.has(normHeader(h)));
    const data: { row: number; cells: Cell[] }[] = [];
    ws.eachRow({ includeEmpty: false }, (r, n) => { if (n > 1) data.push({ row: n, cells: (r.values as unknown[]).slice(1).map(flat) }); });
    const read = readRows(header, data);
    if (need.length && read.length) { missing.push(`${name}: missing column ${need.join(", ")}`); continue; }
    if (read.length) rows[name] = read;
  }
  return { rows, missing };
}

/** Rows that weren't imported, with the reason, so they can be fixed and uploaded again. */
export async function downloadSkipped(input: Partial<Record<SheetName, Row[]>>, plan: ImportPlan, extra: Partial<Record<SheetName, { row: number; reason: string }[]>>) {
  const { Workbook } = await import("exceljs"), wb = new Workbook();
  for (const name of SHEET_ORDER) {
    const issues = [...plan[name].errors, ...(extra[name] ?? [])];
    if (!issues.length) continue;
    const cols = SHEETS[name], by = new Map((input[name] ?? []).map((r) => [r.row, r]));
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = [...cols, "Row", "Reason"].map((h) => ({ header: h, width: h === "Reason" ? 60 : Math.max(14, h.length + 4) }));
    issues.sort((a, b) => a.row - b.row).forEach((i) => { const r = by.get(i.row); ws.addRow([...cols.map((h) => r?.v[normHeader(h)] ?? null), i.row, i.reason]); });
    ws.getRow(1).eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREEN } }; });
  }
  await save(wb, `${venue()}_Import-skipped-rows.xlsx`);
}
