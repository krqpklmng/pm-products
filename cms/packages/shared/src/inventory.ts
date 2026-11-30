/** Inventory rules, same as V1 admin (stock status, margins, restock math, last cost). */
export type StockStatus = "ok" | "low" | "out" | "neg";
export function stockStatus(p: { stockQty?: number | null; lowStockThreshold?: number | null }): StockStatus {
  const q = p.stockQty ?? 0;
  return q < 0 ? "neg" : q === 0 ? "out" : p.lowStockThreshold != null && q <= p.lowStockThreshold ? "low" : "ok";
}
export const marginPct = (p: { price: number; lastCost?: number | null }) => (p.lastCost != null && p.price > 0 ? Math.round(((p.price - p.lastCost) / p.price) * 100) : null);

export function restockTotals(items: { qty: number; unitCost: number }[], charges: { amount: number }[]) {
  const itemsTotal = items.reduce((s, i) => s + i.qty * i.unitCost, 0), chargesTotal = charges.reduce((s, c) => s + c.amount, 0);
  return { itemsTotal, chargesTotal, total: itemsTotal + chargesTotal };
}
/** Stock change per product when a restock goes from `old` items to `next` items (new restock: old = []). */
export function restockDelta(old: { productId: string; qty: number }[], next: { productId: string; qty: number }[]) {
  const o: Record<string, number> = {}, n: Record<string, number> = {}, out: Record<string, number> = {};
  old.forEach((i) => { o[i.productId] = (o[i.productId] ?? 0) + i.qty; });
  next.forEach((i) => { n[i.productId] = (n[i.productId] ?? 0) + i.qty; });
  [...new Set([...Object.keys(o), ...Object.keys(n)])].forEach((k) => { const d = (n[k] ?? 0) - (o[k] ?? 0); if (d) out[k] = d; });
  return out;
}
interface RestockLike { id: string; date: string; status?: string; supplier?: string | null; items: { productId: string; unitCost: number }[]; createdAt?: number | null }
/** Product cost fields from its newest non-void restock (V1 costFix). */
export function latestCost(restocks: RestockLike[], pid: string) {
  const L = restocks.filter((r) => r.status !== "void" && r.items.some((i) => i.productId === pid))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt ?? 9e15) - (b.createdAt ?? 9e15));
  const r = L.at(-1), it = r?.items.find((i) => i.productId === pid);
  return it && r ? { lastCost: it.unitCost, lastCostAt: r.date, lastRestockAt: r.date, lastSupplier: r.supplier || null } : { lastCost: null, lastCostAt: null, lastRestockAt: null, lastSupplier: null };
}
/** Units sold per product from orders (void excluded; packages count their parts). */
export function soldBy(orders: { status: string; items: { productId: string; qty: number; pkg?: { productId: string; qty?: number }[] }[] }[]) {
  const m: Record<string, number> = {};
  orders.filter((o) => o.status !== "void").forEach((o) => o.items.forEach((l) => {
    if (l.pkg) l.pkg.forEach((c) => { m[c.productId] = (m[c.productId] ?? 0) + (c.qty ?? 1) * l.qty; });
    else m[l.productId] = (m[l.productId] ?? 0) + l.qty;
  }));
  return m;
}
export const PAY_SOURCES = { drawer: "Cash drawer", owner: "Owner / outside cash", gcash: "GCash", bank: "Bank transfer" } as const;
export type PaySource = keyof typeof PAY_SOURCES;
