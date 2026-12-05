/** Consignment ledger math. Money is integer centavos; dateKey is Asia/Manila YYYYMMDD. */
import { lineShare } from "./analytics";

export type ConsignMoveType = "sale" | "void" | "delivery" | "pullout" | "damage";
export const OWED_TYPES: ConsignMoveType[] = ["sale", "void", "damage"];
export const PAYOUT_MAX_LINES = 495;

export interface Consignor { id: string; name: string; contact: string | null; note: string | null; active: boolean }
export interface ConsignItem { consignorId: string; consignorName: string; cost: number; active: boolean }
/** Snapshot stored on the order (`order.consign`) and turned into sale/void moves. */
export interface ConsignLine { productId: string; productName: string; consignorId: string; consignorName: string; qty: number; cost: number }
export interface ConsignMove {
  id: string; type: ConsignMoveType; consignorId: string; consignorName: string; productId: string; productName: string;
  qty: number; cost: number; amount: number; orderId: string | null; orderNo: string | null; date: string; dateKey: string; reason: string | null;
  payoutId: string | null; staffId: string; staffName: string | null;
}
export interface ConsignPayout {
  id: string; consignorId: string; consignorName: string; upTo: string; upToKey: string; moveIds: string[];
  adjustments: { label: string; amount: number }[]; linesTotal: number; total: number; status: "draft" | "final" | "void"; expenseId: string | null;
}
export interface Statement {
  sold: ConsignMove[]; damaged: ConsignMove[]; voids: ConsignMove[]; adjustments: { label: string; amount: number; upTo: string }[];
  total: number; paid: number; forPayment: number; balance: number; delivered: number; soldQty: number; pulled: number; damagedQty: number;
}

export function moveAmount(type: ConsignMoveType, qty: number, cost: number): number {
  if (type === "sale" || type === "damage") return qty * cost;
  if (type === "void") return 0 - qty * cost; // not -qty*cost: -0 is a double in Firestore and fails `amount is int`
  return 0;
}

export function consignLines(units: { productId: string; qty: number }[], items: Record<string, ConsignItem>, names: Record<string, string>): ConsignLine[] {
  const out = new Map<string, ConsignLine>();
  for (const u of units) {
    const it = items[u.productId];
    if (!it || !it.active || u.qty <= 0) continue;
    const have = out.get(u.productId);
    if (have) have.qty += u.qty;
    else out.set(u.productId, { productId: u.productId, productName: names[u.productId] ?? u.productId, consignorId: it.consignorId, consignorName: it.consignorName, qty: u.qty, cost: it.cost });
  }
  return [...out.values()];
}

/** Voids use the order's own snapshot so a price change after the sale can't skew the refund. */
export function voidLines(orderConsign: ConsignLine[] | undefined): ConsignLine[] {
  return orderConsign ?? [];
}

export function unpaidMoves(moves: ConsignMove[], upToKey: string): ConsignMove[] {
  return moves
    .filter((m) => OWED_TYPES.includes(m.type) && m.payoutId == null && m.dateKey <= upToKey)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

export function payoutState(p: ConsignPayout, paidExpenseIds: Set<string>): "for_payment" | "paid" | null {
  if (p.status !== "final") return null;
  // No expense means the Expenses module was off: treat as paid.
  return !p.expenseId || paidExpenseIds.has(p.expenseId) ? "paid" : "for_payment";
}

export function consignorTotals(moves: ConsignMove[], payouts: ConsignPayout[], paidExpenseIds: Set<string>): Record<string, { owed: number; forPayment: number; paid: number }> {
  const out: Record<string, { owed: number; forPayment: number; paid: number }> = {};
  const row = (id: string) => (out[id] ??= { owed: 0, forPayment: 0, paid: 0 });
  const byId = new Map(payouts.map((p) => [p.id, p]));
  for (const m of moves) {
    const r = row(m.consignorId);
    if (!OWED_TYPES.includes(m.type)) continue;
    const p = m.payoutId ? byId.get(m.payoutId) : undefined;
    if (!p || p.status !== "final") r.owed += m.amount;
  }
  for (const p of payouts) {
    const r = row(p.consignorId);
    const s = payoutState(p, paidExpenseIds);
    if (s === "paid") r.paid += p.total;
    else if (s === "for_payment") r.forPayment += p.total;
  }
  return out;
}

export function statement(moves: ConsignMove[], payouts: ConsignPayout[], paidExpenseIds: Set<string>, consignorId: string, fromKey: string, toKey: string): Statement {
  const mine = moves.filter((m) => m.consignorId === consignorId && m.dateKey >= fromKey && m.dateKey <= toKey);
  const byId = new Map(payouts.map((p) => [p.id, p]));
  const sum = (type: ConsignMoveType) => mine.filter((m) => m.type === type).reduce((s, m) => s + m.qty, 0);
  let total = 0, paid = 0, forPayment = 0;
  const split = (amount: number, state: "for_payment" | "paid" | null) => {
    total += amount;
    if (state === "paid") paid += amount;
    else if (state === "for_payment") forPayment += amount;
  };
  for (const m of mine) {
    if (!OWED_TYPES.includes(m.type)) continue;
    const p = m.payoutId ? byId.get(m.payoutId) : undefined;
    split(m.amount, p ? payoutState(p, paidExpenseIds) : null);
  }
  const adjustments: Statement["adjustments"] = [];
  for (const p of payouts) {
    if (p.consignorId !== consignorId || p.status !== "final" || p.upToKey < fromKey || p.upToKey > toKey) continue;
    const state = payoutState(p, paidExpenseIds);
    for (const a of p.adjustments) {
      adjustments.push({ label: a.label, amount: a.amount, upTo: p.upTo });
      split(a.amount, state);
    }
  }
  return {
    sold: mine.filter((m) => m.type === "sale"), damaged: mine.filter((m) => m.type === "damage"), voids: mine.filter((m) => m.type === "void"),
    adjustments, total, paid, forPayment, balance: total - paid - forPayment,
    delivered: sum("delivery"), soldQty: sum("sale"), pulled: sum("pullout"), damagedQty: sum("damage"),
  };
}

export function unmarkBlock(stockQty: number, unpaidCount: number): string | null {
  if (stockQty > 0) return "Pull out or sell the remaining stock first.";
  if (unpaidCount > 0) return "Pay this consignor's open lines first.";
  return null;
}

export interface ConsignProfitRow { consignorId: string; name: string; qty: number; sales: number; cost: number; profit: number }
type ProfitOrder = { status: string; dateKey?: string; subtotal?: number; total?: number; items: { productId?: string; lineTotal?: number; unitPrice?: number; qty?: number }[]; consign?: ConsignLine[] };
/** Profit per consignor from orders: selling share after order discount minus the consignor price snapshot. Voids skipped. */
export function consignProfit(orders: ProfitOrder[]): ConsignProfitRow[] {
  const rows = new Map<string, ConsignProfitRow & { dk: string }>();
  for (const o of orders) {
    if (o.status === "void" || !o.consign?.length) continue;
    const dk = o.dateKey ?? "";
    for (const c of o.consign) {
      const r = rows.get(c.consignorId) ?? { consignorId: c.consignorId, name: c.consignorName, qty: 0, sales: 0, cost: 0, profit: 0, dk };
      if (dk >= r.dk) { r.name = c.consignorName; r.dk = dk; }
      r.qty += c.qty; r.cost += c.qty * c.cost;
      const own = o.items.filter((l) => l.productId === c.productId);
      // sold inside a package: the package price isn't split per part, so count it at the consignor price (no profit, no loss)
      r.sales += own.length ? own.reduce((t, l) => t + lineShare(o, l), 0) : c.qty * c.cost;
      rows.set(c.consignorId, r);
    }
  }
  return [...rows.values()].map(({ dk: _, ...r }) => { const sales = Math.round(r.sales); return { ...r, sales, profit: sales - r.cost }; }).sort((a, b) => b.profit - a.profit);
}
