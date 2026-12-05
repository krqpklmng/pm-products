/** Analytics math (V1 rpCalc): income streams, discount-aware line amounts, store profit at historical cost. */
import { isCourtRentalName } from "./bookings";
import { MEM_CAT } from "./pos/membership";

export const STREAMS = [["court", "Court rental", "#2a78d6"], ["coach", "Coaching", "#eb6834"], ["op", "Open Play", "#1baf7a"], ["store", "Store", "#eda100"],
  ["mem", "Membership", "#8b5cf6"], ["ev", "Events and tournaments", "#db2777"]] as const;
export type Stream = (typeof STREAMS)[number][0];
interface L { name?: string; productId?: string; categoryId?: string; plan?: unknown; qty?: number; lineTotal?: number; unitPrice?: number; pkg?: { name: string }[]; booking?: { kind?: string } }
interface O { status: string; openPlay?: unknown; subtotal?: number; total?: number; dateKey?: string; items: L[]; consign?: { productId: string; qty: number; cost: number }[] }
/** Category ids marked "Count as events income". */
export type EvCats = ReadonlySet<string>;

export const streamOf = (o: { openPlay?: unknown }, l: L, evCats?: EvCats): Stream =>
  o.openPlay || /open\s*play/i.test(l.name ?? "") ? "op"
  : l.plan || l.categoryId === MEM_CAT ? "mem"
  : l.categoryId && evCats?.has(l.categoryId) ? "ev"
  : l.booking?.kind === "coaching" || (l.pkg ?? []).some((c) => isCourtRentalName(c.name)) || /coach/i.test(l.name ?? "") ? "coach"
  : l.booking || isCourtRentalName(l.name) ? "court" : "store";
/** A line's share of what the order actually brought in (after order-level discount). */
export const lineShare = (o: { subtotal?: number; total?: number }, l: L) => { const lt = l.lineTotal ?? (l.unitPrice ?? 0) * (l.qty ?? 1); return (o.subtotal ?? 0) > 0 ? (lt * (o.total ?? 0)) / o.subtotal! : o.subtotal == null ? lt : 0; };
export const zeroStreams = () => Object.fromEntries(STREAMS.map(([k]) => [k, 0])) as Record<Stream, number>;
export function incomeBy(orders: O[], evCats?: EvCats) {
  const s = zeroStreams();
  orders.filter((o) => o.status !== "void").forEach((o) => o.items.forEach((l) => { s[streamOf(o, l, evCats)] += lineShare(o, l); }));
  (Object.keys(s) as Stream[]).forEach((k) => { s[k] = Math.round(s[k]); });
  return s;
}
interface R { status?: string; date: string; createdAt?: number | null; items: { productId: string; unitCost: number }[] }
/** Unit cost of a product on a date: from the latest restock on or before it. */
export function costOn(restocks: R[], pid: string, date: string): number | null {
  let c: number | null = null;
  restocks.filter((r) => r.status !== "void").sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt ?? 9e15) - (b.createdAt ?? 9e15))
    .forEach((r) => { if (r.date <= date) r.items.forEach((i) => { if (i.productId === pid) c = i.unitCost; }); });
  return c;
}
export function storeProfit(orders: O[], restocks: R[], evCats?: EvCats) {
  let withCost = 0, cogs = 0, noCost = 0;
  const items: Record<string, { name: string; qty: number; sales: number }> = {};
  orders.filter((o) => o.status !== "void").forEach((o) => { const costed = new Set<string>(); o.items.forEach((l) => {
    if (streamOf(o, l, evCats) !== "store") return;
    const a = Math.round(lineShare(o, l)), it = (items[l.name ?? "?"] ??= { name: l.name ?? "?", qty: 0, sales: 0 });
    it.qty += l.qty ?? 1; it.sales += a;
    // consigned: the consignor price snapshot is the cost, counted once per product per order
    const cs = l.productId ? o.consign?.find((c) => c.productId === l.productId) : undefined;
    if (cs) { withCost += a; if (!costed.has(cs.productId)) { costed.add(cs.productId); cogs += cs.qty * cs.cost; } return; }
    const d = o.dateKey ? `${o.dateKey.slice(0, 4)}-${o.dateKey.slice(4, 6)}-${o.dateKey.slice(6, 8)}` : "9999-12-31";
    const c = l.pkg || !l.productId ? null : costOn(restocks, l.productId, d);
    if (c == null) noCost += a; else { withCost += a; cogs += c * (l.qty ?? 1); }
  }); });
  return { withCost, cogs, gross: withCost - cogs, noCost, top: Object.values(items).sort((a, b) => b.sales - a.sales).slice(0, 5) };
}
