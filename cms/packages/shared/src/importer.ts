/** Venue data import: template columns, cell parsing, and the plan (new / update / unchanged / errors) shown before anything is saved. */
import type { MenuItem, ModifierGroup } from "./pos/cart";
import { LEVELS, type Account } from "./pos/accounts";
import type { ConsignItem, Consignor } from "./consignment";
import { peso } from "./money";
import { variantName } from "./variants";

export type SheetName = "Items" | "Options" | "Consignment" | "Coaches" | "Accounts";
/** Import order: options before the items that use them, items before consignment. */
export const RUN_ORDER: SheetName[] = ["Options", "Items", "Consignment", "Coaches", "Accounts"];
export const SHEET_ORDER: SheetName[] = ["Items", "Options", "Consignment", "Coaches", "Accounts"];
export const SHEETS: Record<SheetName, string[]> = {
  Items: ["Category*", "Item name*", "Size", "Price (₱)*", "Member price (₱)", "Track stock", "Stock on hand", "Warn at", "Options", "Favorite", "Available"],
  Options: ["Option group*", "Choice*", "Extra price (₱)", "Pick", "Required"],
  Consignment: ["Consignor*", "Contact", "Item name*", "Size", "Consignor price (₱)*"],
  Coaches: ["Coach name*", "Short intro", "Email"],
  Accounts: ["Name*", "Nickname", "Mobile", "Email", "Reclub name", "Level", "Owes (₱)", "Credit (₱)", "Member plan", "Member until"],
};

export type Cell = string | number | boolean | Date | null | undefined;
export interface Row { row: number; v: Record<string, Cell> }
export const normHeader = (h: string) => h.toLowerCase().replace(/\*|\(₱\)/g, "").replace(/\s+/g, " ").trim();

const isoUTC = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
const txt = (c: Cell) => (c == null ? "" : c instanceof Date ? isoUTC(c) : String(c).trim());

/** Maps cells to their header; drops empty rows and the template's example row. */
export function readRows(header: Cell[], rows: { row: number; cells: Cell[] }[]): Row[] {
  const keys = header.map((h) => normHeader(txt(h)));
  return rows.flatMap(({ row, cells }) => {
    const v: Record<string, Cell> = {};
    keys.forEach((k, i) => { if (k) v[k] = cells[i] ?? null; });
    const vals = Object.values(v).map(txt);
    return vals.every((x) => !x) || vals.some((x) => x.toLowerCase().startsWith("example")) ? [] : [{ row, v }];
  });
}

/** Pesos → centavos. Blank = null; not a number or negative = NaN. */
export function parseMoney(c: Cell): number | null {
  if (typeof c === "number") return c < 0 ? NaN : Math.round(c * 100);
  const s = txt(c).replace(/[₱,\s]/g, "");
  if (!s) return null;
  return /^\d+(\.\d+)?$/.test(s) ? Math.round(parseFloat(s) * 100) : NaN;
}
export function parseYes(c: Cell): boolean | null | "bad" {
  if (typeof c === "boolean") return c;
  const s = txt(c).toLowerCase();
  return !s ? null : ["yes", "y", "true", "1"].includes(s) ? true : ["no", "n", "false", "0"].includes(s) ? false : "bad";
}
function parseWhole(c: Cell): number | null | "bad" {
  const s = txt(c).replace(/,/g, "");
  if (!s) return null;
  return /^\d+$/.test(s) ? Number(s) : "bad";
}
/** YYYY-MM-DD, M/D/YYYY or an Excel date cell. */
export function parseDate(c: Cell): string | null | "bad" {
  if (c instanceof Date) return Number.isNaN(c.getTime()) ? "bad" : isoUTC(c);
  const s = txt(c);
  if (!s) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s), y: number, mo: number, d: number;
  if (m) [y, mo, d] = [+m[1]!, +m[2]!, +m[3]!];
  else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))) [y, mo, d] = [+m[3]!, +m[1]!, +m[2]!];
  else return "bad";
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCMonth() === mo - 1 ? isoUTC(dt) : "bad";
}
/** Last 10 digits, so +63 917… and 0917… match. */
export const phoneKey = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "").slice(-10);
const low = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

export interface ImportCurrent {
  products: (MenuItem & { id: string })[]; categories: { id: string; name: string }[]; groups: ModifierGroup[];
  consign: Record<string, ConsignItem>; consignors: Consignor[]; coaches: { id: string; name: string }[]; customers: Account[];
  on: { consignment: boolean; coaches: boolean; membership: boolean };
}
export interface Issue { row: number; name: string; reason: string }
export interface OptionOp { row: number; id: string | null; name: string; selection: "single" | "multiple"; required: boolean; options: { id: string | null; name: string; priceDelta: number }[]; what: string }
export interface ItemData { name: string; categoryName: string; variant: { group: string; label: string } | null; price: number; memberPrice: number | null; trackStock: boolean; lowStockThreshold: number | null; groupNames: string[]; favorite: boolean; available: boolean }
export interface ItemOp { row: number; id: string | null; key: string; categoryId: string | null; data: ItemData; diff: (keyof ItemData)[]; stock: { from: number; to: number } | null; what: string }
export interface ConsignOp { row: number; mode: "new" | "cost"; productKey: string; productId: string | null; productName: string; consignorName: string; consignorId: string | null; contact: string | null; cost: number; what: string }
export interface CoachOp { row: number; name: string; intro: string; email: string | null; what: string }
export interface AccountData { name: string; nickname: string | null; phone: string | null; email: string | null; reclubName: string | null; level: string | null }
export interface AccountOp { row: number; id: string | null; data: AccountData; diff: (keyof AccountData)[]; owes: number; credit: number; member: { planId: string; planName: string; n: number; u: "months" | "days"; until: string } | null; what: string }
export interface SheetPlan<T> { new: T[]; update: T[]; same: Issue[]; errors: Issue[]; notes: Issue[] }
export interface ImportPlan {
  Options: SheetPlan<OptionOp>; Items: SheetPlan<ItemOp>; Consignment: SheetPlan<ConsignOp>; Coaches: SheetPlan<CoachOp>; Accounts: SheetPlan<AccountOp>;
  newCategories: string[]; skipped: { sheet: SheetName; reason: string }[]; writes: number;
}

const sheet = <T>(): SheetPlan<T> => ({ new: [], update: [], same: [], errors: [], notes: [] });
const MODULE: Partial<Record<SheetName, [keyof ImportCurrent["on"], string]>> = { Consignment: ["consignment", "Consignment"], Coaches: ["coaches", "Coaches"] };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function planImport(input: Partial<Record<SheetName, Row[]>>, cur: ImportCurrent, today: string): ImportPlan {
  const plan: ImportPlan = { Options: sheet(), Items: sheet(), Consignment: sheet(), Coaches: sheet(), Accounts: sheet(), newCategories: [], skipped: [], writes: 0 };
  for (const [s, [k, label]] of Object.entries(MODULE) as [SheetName, [keyof ImportCurrent["on"], string]][]) {
    if (input[s]?.length && !cur.on[k]) { plan.skipped.push({ sheet: s, reason: `${label} isn't in your plan.` }); delete input[s]; }
  }
  const S = (r: Row, k: string) => txt(r.v[k]);

  // ---- Options: rows with the same group name form one group
  const byGroup = new Map<string, Row[]>();
  for (const r of input.Options ?? []) {
    const g = S(r, "option group"), c = S(r, "choice");
    if (!g || !c) { plan.Options.errors.push({ row: r.row, name: g || c, reason: !g ? "Option group is empty." : "Choice is empty." }); continue; }
    byGroup.set(low(g), [...(byGroup.get(low(g)) ?? []), r]);
  }
  const groupNames = new Set(cur.groups.map((g) => low(g.name)));
  const groupLabel = new Map(cur.groups.map((g) => [low(g.name), g.name]));
  for (const rows of byGroup.values()) {
    const first = rows[0]!, name = S(first, "option group"), ex = cur.groups.find((g) => low(g.name) === low(name));
    const pick = low(S(first, "pick")), req = parseYes(first.v["required"]);
    if (pick && !["one", "many", "single", "multiple"].includes(pick)) { plan.Options.errors.push({ row: first.row, name, reason: 'Pick must be "One" or "Many".' }); continue; }
    if (req === "bad") { plan.Options.errors.push({ row: first.row, name, reason: 'Required must be "Yes" or "No".' }); continue; }
    const seen = new Map<string, number>(), options: OptionOp["options"] = [];
    for (const r of rows) {
      const c = S(r, "choice"), price = parseMoney(r.v["extra price"]);
      if (Number.isNaN(price)) { plan.Options.errors.push({ row: r.row, name: `${name}: ${c}`, reason: "Extra price isn't a peso amount." }); continue; }
      if (seen.has(low(c))) { plan.Options.errors.push({ row: r.row, name: `${name}: ${c}`, reason: `Same choice as row ${seen.get(low(c))}. This row is skipped.` }); continue; }
      seen.set(low(c), r.row);
      options.push({ id: ex?.options.find((o) => low(o.name) === low(c))?.id ?? null, name: c, priceDelta: price ?? 0 });
    }
    if (!options.length) continue;
    const selection = pick ? (pick === "many" || pick === "multiple" ? "multiple" : "single") : ex?.selection ?? "single";
    const required = req ?? ex?.required ?? false;
    const op: OptionOp = { row: first.row, id: ex?.id ?? null, name: ex?.name ?? name, selection, required, options, what: `${options.length} choice${options.length > 1 ? "s" : ""}` };
    groupNames.add(low(name)); if (!groupLabel.has(low(name))) groupLabel.set(low(name), name);
    if (!ex) plan.Options.new.push(op);
    else if (ex.selection === selection && !!ex.required === required && ex.options.length === options.length && ex.options.every((o, i) => o.name === options[i]!.name && o.priceDelta === options[i]!.priceDelta)) plan.Options.same.push({ row: first.row, name, reason: "No changes." });
    else plan.Options.update.push({ ...op, what: "Choices updated" });
  }

  // ---- Items
  const productBy = new Map(cur.products.map((p) => [low(p.name), p]));
  const catBy = new Map(cur.categories.map((c) => [low(c.name), c]));
  const gname = (id: string) => cur.groups.find((g) => g.id === id)?.name;
  const itemRows = new Map<string, number>(), fileItems = new Map<string, { name: string; stock: number | null }>();
  const newCats = new Map<string, string>();
  for (const r of input.Items ?? []) {
    const cat = S(r, "category"), nm = S(r, "item name"), size = S(r, "size");
    const err = (reason: string) => plan.Items.errors.push({ row: r.row, name: nm, reason });
    if (!nm) { err("Item name is empty."); continue; }
    if (!cat) { err("Category is empty."); continue; }
    const name = size ? variantName(nm, size) : nm.trim().replace(/\s+/g, " "), key = low(name);
    if (itemRows.has(key)) { err(`Same item as row ${itemRows.get(key)}. This row is skipped.`); continue; }
    const price = parseMoney(r.v["price"]), mem = parseMoney(r.v["member price"]), track = parseYes(r.v["track stock"]), stock = parseWhole(r.v["stock on hand"]), warn = parseWhole(r.v["warn at"]);
    const fav = parseYes(r.v["favorite"]), avail = parseYes(r.v["available"]);
    if (price == null) { err("Price is empty."); continue; }
    if (Number.isNaN(price) || Number.isNaN(mem)) { err(`${Number.isNaN(price) ? "Price" : "Member price"} isn't a peso amount.`); continue; }
    if (stock === "bad" || warn === "bad") { err(`${stock === "bad" ? "Stock on hand" : "Warn at"} must be a whole number.`); continue; }
    const bad = ([["Track stock", track], ["Favorite", fav], ["Available", avail]] as const).find(([, x]) => x === "bad");
    if (bad) { err(`${bad[0]} must be "Yes" or "No".`); continue; }
    if (stock != null && track === false) { err("Stock on hand needs Track stock: Yes."); continue; }
    const opts = S(r, "options").split(",").map((x) => x.trim()).filter(Boolean), unknown = opts.find((o) => !groupNames.has(low(o)));
    if (unknown) { err(`Options "${unknown}" isn't in the Options sheet or the menu.`); continue; }
    itemRows.set(key, r.row);
    const ex = productBy.get(key), exCat = catBy.get(low(cat));
    if (ex?.type === "package") { err("This is a package in the menu. Packages can't be imported."); continue; }
    const trackStock = (track as boolean | null) ?? (ex ? !!ex.trackStock : stock != null);
    const data: ItemData = {
      name, categoryName: exCat?.name ?? cat, variant: size ? { group: nm.trim(), label: size } : null, price,
      memberPrice: cur.on.membership && mem != null ? mem : ex?.memberPrice ?? null, trackStock,
      lowStockThreshold: trackStock ? (warn as number | null) ?? (ex?.trackStock ? ex.lowStockThreshold ?? null : 5) : null,
      groupNames: opts.length ? opts.map((o) => groupLabel.get(low(o))!) : (ex?.modifierGroupIds ?? []).map(gname).filter((x): x is string => !!x),
      favorite: (fav as boolean | null) ?? !!ex?.favorite, available: (avail as boolean | null) ?? ex?.available !== false,
    };
    if (!exCat) newCats.set(low(cat), cat);
    const categoryId = exCat?.id ?? null;
    if (!ex) {
      fileItems.set(key, { name, stock: trackStock ? stock ?? 0 : null });
      plan.Items.new.push({ row: r.row, id: null, key, categoryId, data, diff: [], stock: trackStock && stock ? { from: 0, to: stock } : null, what: `${data.categoryName}, ${peso(price)}${trackStock ? `, ${stock ?? 0} in stock` : ""}` });
      continue;
    }
    const was: ItemData = { name: ex.name, categoryName: cur.categories.find((c) => c.id === ex.categoryId)?.name ?? "", variant: ex.variant ?? null, price: ex.price, memberPrice: ex.memberPrice ?? null, trackStock: !!ex.trackStock,
      lowStockThreshold: ex.trackStock ? ex.lowStockThreshold ?? null : null, groupNames: (ex.modifierGroupIds ?? []).map(gname).filter((x): x is string => !!x), favorite: !!ex.favorite, available: ex.available !== false };
    const diff = (Object.keys(data) as (keyof ItemData)[]).filter((k) => JSON.stringify(data[k]) !== JSON.stringify(was[k]));
    let st: ItemOp["stock"] = null;
    const now = ex.stockQty ?? 0;
    if (stock != null && trackStock && stock !== now) {
      if (cur.consign[ex.id]?.active) plan.Items.notes.push({ row: r.row, name, reason: "Stock not changed: stock of consigned items changes in Consignment." });
      else st = { from: now, to: stock };
    }
    fileItems.set(key, { name, stock: st ? st.to : now });
    const lines = diff.map((k) => (k === "price" ? `Price ${peso(was.price)} → ${peso(price)}` : k === "categoryName" ? `Category → ${data.categoryName}` : k === "groupNames" ? "Options" : k === "memberPrice" ? "Member price" : k === "lowStockThreshold" ? "Warn at" : k === "trackStock" ? `Track stock ${data.trackStock ? "on" : "off"}` : k === "variant" ? "Size" : k === "favorite" ? "Favorite" : k === "available" ? (data.available ? "Available" : "Unavailable") : "Name"));
    if (st) lines.push(`Stock ${st.from} → ${st.to} (counted)`);
    if (!lines.length) plan.Items.same.push({ row: r.row, name, reason: "No changes." });
    else plan.Items.update.push({ row: r.row, id: ex.id, key, categoryId, data, diff, stock: st, what: lines.join(". ") + "." });
  }
  plan.newCategories = [...newCats.values()];

  // ---- Consignment
  const consignorBy = new Map(cur.consignors.map((c) => [low(c.name), c]));
  const cRows = new Map<string, number>();
  for (const r of input.Consignment ?? []) {
    const who = S(r, "consignor"), nm = S(r, "item name"), size = S(r, "size"), cost = parseMoney(r.v["consignor price"]);
    const name = nm ? (size ? variantName(nm, size) : nm.trim().replace(/\s+/g, " ")) : "", key = low(name);
    const err = (reason: string) => plan.Consignment.errors.push({ row: r.row, name: name || who, reason });
    if (!who) { err("Consignor is empty."); continue; }
    if (!nm) { err("Item name is empty."); continue; }
    if (cost == null) { err("Consignor price is empty."); continue; }
    if (Number.isNaN(cost)) { err("Consignor price isn't a peso amount."); continue; }
    if (cRows.has(key)) { err(`Same item as row ${cRows.get(key)}. This row is skipped.`); continue; }
    const ex = productBy.get(key), inFile = fileItems.get(key);
    if (!ex && !inFile) { err(`"${name}" isn't in the Items sheet or the menu.`); continue; }
    if (ex?.type === "package") { err("Packages can't be consigned."); continue; }
    cRows.set(key, r.row);
    const c = consignorBy.get(low(who)), contact = S(r, "contact") || null, ci = ex ? cur.consign[ex.id] : undefined;
    const base = { row: r.row, productKey: key, productId: ex?.id ?? null, productName: ex?.name ?? inFile!.name, consignorName: c?.name ?? who, consignorId: c?.id ?? null, contact, cost };
    if (ci?.active) {
      if (low(ci.consignorName) !== low(who)) { err(`Already consigned by ${ci.consignorName}. Change it in Consignment.`); continue; }
      if (ci.cost === cost) plan.Consignment.same.push({ row: r.row, name, reason: "No changes." });
      else plan.Consignment.update.push({ ...base, mode: "cost", what: `Consignor price ${peso(ci.cost)} → ${peso(cost)}` });
      continue;
    }
    const qty = inFile?.stock ?? ex?.stockQty ?? 0;
    plan.Consignment.new.push({ ...base, mode: "new", what: `From ${base.consignorName} at ${peso(cost)}${qty > 0 ? `, ${qty} as opening stock` : ""}${c ? "" : " (new consignor)"}` });
  }

  // ---- Coaches: new ones only; existing coaches are edited in Coaches
  const coachBy = new Set(cur.coaches.map((c) => low(c.name))), coRows = new Map<string, number>();
  for (const r of input.Coaches ?? []) {
    const name = S(r, "coach name"), intro = S(r, "short intro"), email = S(r, "email").toLowerCase() || null;
    const err = (reason: string) => plan.Coaches.errors.push({ row: r.row, name, reason });
    if (!name) { err("Coach name is empty."); continue; }
    if (coRows.has(low(name))) { err(`Same coach as row ${coRows.get(low(name))}. This row is skipped.`); continue; }
    if (intro.length > 140) { err(`Short intro is ${intro.length} characters; 140 at most.`); continue; }
    if (email && !EMAIL.test(email)) { err("Email doesn't look right."); continue; }
    coRows.set(low(name), r.row);
    if (coachBy.has(low(name))) { plan.Coaches.same.push({ row: r.row, name, reason: "Already added. Edit it in Coaches." }); continue; }
    plan.Coaches.new.push({ row: r.row, name, intro, email, what: email ? `Login email: ${email}` : "No login yet" });
  }

  // ---- Accounts: match by mobile when filled, otherwise by name
  const plans = cur.products.filter((p) => p.membershipPlanId);
  const aRows = new Map<string, number>();
  for (const r of input.Accounts ?? []) {
    const name = S(r, "name"), phone = S(r, "mobile") || null, pk = phoneKey(phone);
    const err = (reason: string) => plan.Accounts.errors.push({ row: r.row, name, reason });
    if (!name) { err("Name is empty."); continue; }
    const key = pk.length >= 7 ? `p:${pk}` : `n:${low(name)}`;
    if (aRows.has(key)) { err(`Same account as row ${aRows.get(key)}. This row is skipped.`); continue; }
    const owes = parseMoney(r.v["owes"]), credit = parseMoney(r.v["credit"]), lv = S(r, "level"), planName = S(r, "member plan"), until = parseDate(r.v["member until"]);
    if (Number.isNaN(owes) || Number.isNaN(credit)) { err(`${Number.isNaN(owes) ? "Owes" : "Credit"} isn't a peso amount.`); continue; }
    const level = lv ? LEVELS.find(([n, code]) => low(n) === low(lv) || low(code) === low(lv))?.[0] : null;
    if (lv && !level) { err(`Level must be one of: ${LEVELS.map((x) => x[0]).join(", ")}.`); continue; }
    if (!!planName !== (until != null)) { err("Fill in both Member plan and Member until, or neither."); continue; }
    if (until === "bad") { err("Member until must be a date like 2027-01-31."); continue; }
    let ex: Account | undefined;
    if (pk.length >= 7) ex = cur.customers.find((c) => c.active !== false && phoneKey(c.phone) === pk);
    else {
      const same = cur.customers.filter((c) => c.active !== false && low(c.name) === low(name));
      if (same.length > 1) { err(`${same.length} accounts are named ${name}. Add their mobile number to match the right one.`); continue; }
      ex = same[0];
    }
    let member: AccountOp["member"] = null;
    // already a member until that date or later: nothing to change, even if the plan was renamed since
    if (planName && !(ex?.expiresOn && ex.expiresOn >= until!)) {
      if (!cur.on.membership) { err("Membership is off. Turn it on in Settings first."); continue; }
      const p = plans.find((x) => low(x.name) === low(planName));
      if (!p) { err(`"${planName}" isn't a membership plan in Menu.`); continue; }
      member = { planId: p.membershipPlanId!, planName: p.name, n: p.memLenN ?? 1, u: p.memLenU ?? "months", until: until! };
    }
    aRows.set(key, r.row);
    const data: AccountData = { name, nickname: S(r, "nickname") || ex?.nickname || null, phone: ex?.phone && phoneKey(ex.phone) === pk ? ex.phone : phone ?? ex?.phone ?? null, email: S(r, "email") || ex?.email || null, reclubName: S(r, "reclub name") || ex?.reclubName || null, level: level ?? ex?.level ?? null };
    if (!ex) {
      plan.Accounts.new.push({ row: r.row, id: null, data, diff: [], owes: owes ?? 0, credit: credit ?? 0, member,
        what: [owes ? `Owes ${peso(owes)}` : null, credit ? `Credit ${peso(credit)}` : null, member ? `Member until ${member.until}` : null].filter(Boolean).join(", ") || "New account" });
      continue;
    }
    if (owes || credit) plan.Accounts.notes.push({ row: r.row, name, reason: "Owes and credit are only set on new accounts. This account keeps its balance." });
    const was: AccountData = { name: ex.name, nickname: ex.nickname ?? null, phone: ex.phone ?? null, email: ex.email ?? null, reclubName: ex.reclubName ?? null, level: ex.level ?? null };
    const diff = (Object.keys(data) as (keyof AccountData)[]).filter((k) => data[k] !== was[k]);
    const lines = [...diff.map((k) => (k === "reclubName" ? "Reclub name" : k[0]!.toUpperCase() + k.slice(1))), ...(member ? [`Member until ${member.until}`] : [])];
    if (!lines.length) plan.Accounts.same.push({ row: r.row, name, reason: "No changes." });
    else plan.Accounts.update.push({ row: r.row, id: ex.id, data, diff, owes: 0, credit: 0, member, what: lines.join(", ") });
  }
  void today;

  // ---- writes: rough count for the free-plan budget
  const newConsignors = new Set(plan.Consignment.new.concat(plan.Consignment.update).filter((o) => !o.consignorId).map((o) => low(o.consignorName)));
  const parts = [
    plan.Options.new.length + plan.Options.update.length, plan.newCategories.length,
    [...plan.Items.new, ...plan.Items.update].reduce((t, o) => t + 1 + (o.stock ? 1 : 0), 0),
    newConsignors.size + plan.Consignment.update.length + plan.Consignment.new.length * 3,
    plan.Coaches.new.length * 2,
    [...plan.Accounts.new, ...plan.Accounts.update].reduce((t, o) => t + 1 + (o.member ? 2 : 0), 0),
  ];
  const sheetsWithWrites = parts.filter(Boolean).length;
  plan.writes = parts.reduce((a, b) => a + b, 0) + (sheetsWithWrites ? sheetsWithWrites : 0);
  return plan;
}

export const planCount = (s: SheetPlan<unknown>) => s.new.length + s.update.length;
