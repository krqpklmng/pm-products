/**
 * Ledger: where the venue's money is and how it moved.
 * Sales, expenses and restocks are read from the records that already exist (shifts, expensePayments, restocks), so nothing is posted twice
 * and V1 activity shows too. Only moves, money in/out and counts are stored as their own entries.
 */
import { todayISO } from "./dates";
import { tendered } from "./pos/credit";
import type { PaySource } from "./inventory";

export type AccountType = "drawer" | "gcash" | "bank" | "petty" | "other";
export const ACCOUNT_TYPES: Record<AccountType, [string, string]> = {
  drawer: ["Cash drawer", "point_of_sale"], gcash: ["GCash / Maya", "smartphone"], bank: ["Bank", "account_balance"], petty: ["Petty cash", "savings"], other: ["Other", "account_balance_wallet"],
};
export interface LedgerAccount { id: string; name: string; type: AccountType; details?: string | null; active?: boolean; sort?: number }
export interface Opening { amount: number; date: string }
/** ledgerOpenings/main. Balances count from `start`. */
export interface LedgerOpenings { start: string; balances: Record<string, Opening> }
export type EntryKind = "transfer" | "other" | "count";
export type RowKind = EntryKind | "open" | "sale" | "expense" | "reimb" | "restock" | "refund";
export const KIND_LABEL: Record<RowKind, [string, string]> = {
  open: ["Starting balance", "flag"], sale: ["Sales", "payments"], transfer: ["Move", "swap_horiz"], expense: ["Expense", "receipt_long"], reimb: ["Reimbursement", "assignment_return"],
  restock: ["Restock", "inventory_2"], refund: ["Refund", "undo"], other: ["Other", "edit_note"], count: ["Count", "calculate"],
};
type Ts = number | { toMillis(): number } | null | undefined;
const ms = (t: Ts) => (typeof t === "number" ? t : t?.toMillis?.() ?? null);

export interface LedgerEntry {
  id: string; kind: EntryKind; label: string; from: string | null; to: string | null; amount: number; fee: number; ref: string | null; note: string | null; date: string; dateKey: string;
  status: "active" | "transit" | "void"; drawer: boolean; shiftId: string | null; by: string; byName: string | null; createdAt?: Ts; voidReason?: string | null; confirmedByName?: string | null;
}
export interface LShift { id: string; openedAt?: Ts; closedAt?: Ts; openingCash: number; countedCash?: number | null; openedByName?: string | null; openingNote?: string | null; varianceNote?: string | null;
  totals?: Partial<Record<"cashSales" | "cashSettlements" | "cashDues" | "cashReversals" | "gcashMayaSales" | "gcashMayaSettlements" | "gcashMayaDues" | "gcashMayaReversals" | "cardSales" | "cardSettlements" | "cardReversals", number>> | null }
export interface LPayment { id: string; amount: number; source: PaySource; accountId?: string | null; refNo?: string | null; date: string; status: string; label?: string | null; reimburseTo?: string | null; paidByName?: string | null; createdAt?: Ts }
export interface LRestock { id: string; supplier?: string | null; status: string; total: number; payment?: { status: string; source?: PaySource | null; accountId?: string | null; amount?: number; refNo?: string | null; paidAt?: unknown; paidByName?: string | null } | null }
export interface LVoid { id: string; orderNo?: string; shiftId?: string; total: number; payment?: { method?: string; creditUsed?: number } | null; voidedAt?: unknown }
export interface LedgerRow {
  id: string; at: number; date: string; kind: RowKind; label: string; from: string | null; to: string | null; amount: number; fee: number; ref: string | null; note: string | null; by: string | null;
  status: "active" | "transit" | "void"; /** Where an automatic row comes from; null for a stored entry. */ src: string | null; entry?: LedgerEntry;
}
export interface LedgerInput {
  openings: LedgerOpenings; accounts: LedgerAccount[]; shifts: LShift[]; openShift?: LShift | null; payments: LPayment[]; restocks: LRestock[]; voids: LVoid[]; entries: LedgerEntry[]; now: number;
  /** Ledger account card payments settle into (Settings › Payments). */
  cardAccount?: string | null;
}

/** Account a payment came out of. Older records only have a source. Owner / outside cash is no account. */
export const accountOf = (p: { source?: PaySource | null; accountId?: string | null }) => p.accountId ?? (p.source && p.source !== "owner" ? p.source : null);
export const cashIn = (t: LShift["totals"]) => (t?.cashSales ?? 0) + (t?.cashSettlements ?? 0) + (t?.cashDues ?? 0) - (t?.cashReversals ?? 0);
export const gcashIn = (t: LShift["totals"]) => (t?.gcashMayaSales ?? 0) + (t?.gcashMayaSettlements ?? 0) + (t?.gcashMayaDues ?? 0) - (t?.gcashMayaReversals ?? 0);
export const cardIn = (t: LShift["totals"]) => (t?.cardSales ?? 0) + (t?.cardSettlements ?? 0) - (t?.cardReversals ?? 0);
/** What a row does to one account. */
export function effect(r: Pick<LedgerRow, "from" | "to" | "amount" | "fee" | "status">, id: string) {
  if (r.status === "void") return 0;
  return (r.from === id ? -(r.amount + r.fee) : 0) + (r.to === id && r.status !== "transit" ? r.amount : 0);
}
const dayStart = (d: string) => Date.parse(`${d}T00:00:00+08:00`);
/** When an entry happened: its saved time, or midday of its date when it was backdated. */
const entryAt = (date: string, created: Ts, now: number) => { const c = ms(created) ?? now; return todayISO(new Date(c)) === date ? c : Date.parse(`${date}T12:00:00+08:00`); };

export function buildLedger(i: LedgerInput): { rows: LedgerRow[]; balances: Record<string, number>; transit: LedgerRow[]; total: number } {
  const t0 = dayStart(i.openings.start), known = new Set(i.accounts.map((a) => a.id));
  // card money settles to a bank or e-wallet; in a cash account it would fake a drawer shortfall every shift
  const cardAcc = i.accounts.find((a) => a.id === i.cardAccount && a.type !== "drawer" && a.type !== "petty")?.id ?? null;
  type Ev = { at: number; seq: number; run: () => LedgerRow[] };
  const evs: Ev[] = [], bal: Record<string, number> = {};
  const row = (x: Partial<LedgerRow> & Pick<LedgerRow, "id" | "at" | "kind" | "label">): LedgerRow => ({ date: todayISO(new Date(x.at)), from: null, to: null, amount: 0, fee: 0, ref: null, note: null, by: null, status: "active", src: null, ...x });
  /** A signed amount into (+) or out of (−) one account. */
  const signed = (acc: string, v: number) => (v >= 0 ? { to: acc, amount: v } : { from: acc, amount: -v });
  const add = (at: number, seq: number, run: () => LedgerRow[]) => { if (at >= t0) evs.push({ at, seq, run }); };

  for (const a of i.accounts) { const o = i.openings.balances[a.id]; if (o && o.amount) add(Math.max(t0, dayStart(o.date)), 0, () => [row({ id: `open_${a.id}`, at: Math.max(t0, dayStart(o.date)), kind: "open", label: "Starting balance", ...signed(a.id, o.amount), src: "Account setup" })]); }

  for (const s of [...i.shifts, ...(i.openShift ? [i.openShift] : [])]) {
    const oa = ms(s.openedAt) ?? i.now, live = s === i.openShift, ca = live ? i.now : ms(s.closedAt), src = `Shift${s.openedByName ? `, ${s.openedByName}` : ""}`;
    if (known.has("drawer")) add(oa, 1, () => { const d = s.openingCash - (bal.drawer ?? 0); return d ? [row({ id: `${s.id}_o`, at: oa, kind: "count", label: "Opening cash difference", ...signed("drawer", d), note: s.openingNote ?? null, src })] : []; });
    if (ca == null) continue;
    add(ca, 3, () => {
      const out: LedgerRow[] = [], c = cashIn(s.totals), g = gcashIn(s.totals), when = live ? "Open shift so far" : "Shift close";
      if (c && known.has("drawer")) out.push(row({ id: `${s.id}_c`, at: ca, kind: "sale", label: `${when}, cash`, ...signed("drawer", c), src }));
      if (g && known.has("gcash")) out.push(row({ id: `${s.id}_g`, at: ca, kind: "sale", label: `${when}, GCash / Maya`, ...signed("gcash", g), src }));
      const k = cardIn(s.totals), ka = cardAcc;
      if (k && ka && known.has(ka)) out.push(row({ id: `${s.id}_k`, at: ca, kind: "sale", label: `${when}, card`, ...signed(ka, k), src }));
      // the count is the truth: whatever the ledger can't explain at close is short or over
      if (!live && s.countedCash != null && known.has("drawer")) { const d = s.countedCash - ((bal.drawer ?? 0) + c); if (d) out.push(row({ id: `${s.id}_v`, at: ca, kind: "count", label: d < 0 ? "Cash short at shift close" : "Cash over at shift close", ...signed("drawer", d), note: s.varianceNote ?? null, src })); }
      return out;
    });
  }
  for (const p of i.payments) {
    const acc = accountOf(p), at = entryAt(p.date, p.createdAt, i.now);
    if (acc && known.has(acc)) add(at, 2, () => [row({ id: `pay_${p.id}`, at, kind: p.reimburseTo ? "reimb" : "expense", label: p.label || "Expense payment", from: acc, amount: p.amount, ref: p.refNo ?? null, by: p.paidByName ?? null, status: p.status === "active" ? "active" : "void", src: p.reimburseTo ? "Reimbursements" : "Expenses" })]);
  }
  for (const r of i.restocks) {
    const pay = r.payment; if (!pay || pay.status !== "paid") continue;
    const acc = accountOf(pay), at = ms(pay.paidAt as Ts) ?? i.now;
    if (acc && known.has(acc)) add(at, 2, () => [row({ id: `rs_${r.id}`, at, kind: "restock", label: `Restock${r.supplier ? `, ${r.supplier}` : ""}`, from: acc, amount: pay.amount ?? r.total, ref: pay.refNo ?? null, by: pay.paidByName ?? null, status: r.status === "void" ? "void" : "active", src: "Inventory" })]);
  }
  // a sale voided after its shift closed is already in that shift's total, so the refund is its own row
  const closed = Object.fromEntries(i.shifts.map((s) => [s.id, ms(s.closedAt)]));
  for (const o of i.voids) {
    const at = ms(o.voidedAt as Ts), ca = o.shiftId ? closed[o.shiftId] : null, acc = o.payment?.method === "cash" ? "drawer" : o.payment?.method === "gcash_maya" ? "gcash" : o.payment?.method === "card" ? cardAcc : null;
    if (at != null && ca != null && ca >= t0 && at > ca && acc && known.has(acc)) add(at, 2, () => [row({ id: `void_${o.id}`, at, kind: "refund", label: `Order ${o.orderNo?.split("-").pop() ?? ""} voided after its shift`, from: acc, amount: tendered(o), src: "Orders" })]);
  }
  for (const e of i.entries) {
    const at = entryAt(e.date, e.createdAt, i.now);
    add(at, 2, () => [row({ id: e.id, at, date: e.date, kind: e.kind, label: e.label, from: e.from, to: e.to, amount: e.amount, fee: e.fee ?? 0, ref: e.ref, note: e.note, by: e.byName, status: e.status, entry: e })]);
  }

  const rows: LedgerRow[] = [];
  evs.sort((a, b) => a.at - b.at || a.seq - b.seq).forEach((e) => e.run().forEach((r) => {
    rows.push(r);
    for (const id of new Set([r.from, r.to])) if (id) bal[id] = (bal[id] ?? 0) + effect(r, id);
  }));
  const transit = rows.filter((r) => r.status === "transit");
  const total = i.accounts.reduce((s, a) => s + (bal[a.id] ?? 0), 0) + transit.reduce((s, r) => s + r.amount, 0);
  return { rows, balances: bal, transit, total };
}

/** Money in and out of the venue (or one account) in some rows. Moves between accounts only count for a single account. */
export function ledgerSums(rows: LedgerRow[], account: string | null) {
  let inn = 0, out = 0;
  for (const r of rows) {
    if (r.status === "void" || r.kind === "open") continue;
    if (account) { const x = effect(r, account); if (x > 0) inn += x; else out -= x; }
    else if (r.from && r.to) out += r.fee;
    else if (r.to) inn += r.amount;
    else out += r.amount + r.fee;
  }
  return { inn, out };
}
