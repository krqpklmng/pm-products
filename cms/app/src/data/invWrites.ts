import { flagStale } from "./reports";
import { doc, getDocs, increment, query, serverTimestamp, where, writeBatch, type WriteBatch } from "firebase/firestore";
import { dateKey, latestCost, peso, PAY_SOURCES, restockDelta, restockTotals, type PaySource } from "@pm/shared";
import { toast } from "@pm/ui";
import { auth, db } from "@/firebase/init";
import { col, ref, useLive } from "./live";
import { resolveFrom, type PayFrom } from "./ledger";
import { audit } from "./writes";

export interface RestockItem { productId: string; name: string; qty: number; unitCost: number; subtotal?: number }
export interface Payment { status: "paid" | "unpaid"; source: PaySource | null; accountId?: string | null; accountName?: string | null; refNo: string | null; amount: number; paidAt?: unknown; paidBy?: string | null; paidByName?: string | null; shiftId: string | null }
export interface Restock {
  id: string; date: string; dateKey: string; supplier: string | null; refType: string | null; refNo: string | null; items: RestockItem[]; productIds: string[];
  charges: { label: string; amount: number }[]; itemsTotal: number; chargesTotal: number; total: number; payment: Payment; note: string | null; status: "active" | "void";
  createdAt?: { toMillis(): number } | null; createdByName?: string | null; voidReason?: string | null;
}
const me = () => auth.currentUser?.uid ?? "demo";
const meName = () => useLive.getState().staffName || null;
const T = () => useLive.getState().tenant!;

/** Recomputes last cost / supplier of each product from its newest non-void restock (V1 costFix). */
async function costFix(b: WriteBatch, pids: string[], id: string, cur: Omit<Restock, "id"> | null) {
  await Promise.all(pids.map(async (pid) => {
    let L: { id: string; date: string; status?: string; supplier?: string | null; items: RestockItem[]; productIds: string[]; createdAt: number | null }[] = [];
    try { L = (await getDocs(query(col(T(), "restocks"), where("productIds", "array-contains", pid)))).docs.map((d) => { const x = d.data() as Restock; return { ...x, id: d.id, createdAt: (x.createdAt as { toMillis?: () => number } | null)?.toMillis?.() ?? null }; }); } catch { /* offline: keep */ }
    L = L.filter((r) => r.id !== id);
    if (cur && cur.productIds.includes(pid)) L.push({ ...cur, id, createdAt: null } as never);
    b.update(ref(T(), "products", pid), latestCost(L as never, pid));
  }));
}

export function paymentOf(pay: "paid" | "unpaid", from: PayFrom | "", refNo: string, amount: number, prev?: Payment): Payment {
  if (pay === "unpaid") return { status: "unpaid", source: null, accountId: null, accountName: null, refNo: null, amount: 0, paidAt: null, paidBy: null, paidByName: null, shiftId: null };
  const { source: src, accountId, accountName } = resolveFrom(from as PayFrom);
  const same = prev?.status === "paid" && prev.source === src && (prev.accountId ?? null) === accountId, shift = useLive.getState().shift;
  if (src === "drawer" && !shift && !same) throw new Error("No shift open. Open a shift first, or pick another source.");
  return { status: "paid", source: src, accountId, accountName, refNo: src === "gcash" || src === "bank" ? refNo.trim() || null : null, amount, paidAt: same && prev?.paidAt ? prev.paidAt : serverTimestamp(),
    paidBy: same && prev?.paidBy ? prev.paidBy : me(), paidByName: same && prev?.paidByName ? prev.paidByName : meName(), shiftId: src === "drawer" ? (same && prev?.shiftId ? prev.shiftId : shift!.id) : null };
}

export async function saveRestock(ex: Restock | null, f: { date: string; supplier: string; refType: string; refNo: string; items: RestockItem[]; charges: { label: string; amount: number }[]; note: string; payment: Payment }) {
  const items = f.items.map((i) => ({ productId: i.productId, name: i.name, qty: i.qty, unitCost: i.unitCost, subtotal: i.qty * i.unitCost }));
  const charges = f.charges.map((c) => ({ label: c.label.trim() || "Other charge", amount: c.amount }));
  const tt = restockTotals(items, charges), r = ex ? ref(T(), "restocks", ex.id) : doc(col(T(), "restocks")), id = r.id;
  const data = { date: f.date, dateKey: f.date.replaceAll("-", ""), supplier: f.supplier.trim() || null, refType: f.refType === "None" ? null : f.refType, refNo: f.refType === "None" ? null : f.refNo.trim() || null,
    items, productIds: [...new Set(items.map((i) => i.productId))], charges, ...tt, payment: { ...f.payment, amount: f.payment.status === "paid" ? tt.total : 0 }, note: f.note.trim() || null };
  const b = writeBatch(db), { products } = useLive.getState(), d = restockDelta(ex?.items ?? [], items);
  Object.entries(d).forEach(([pid, q]) => {
    const p = products.find((x) => x.id === pid);
    b.update(ref(T(), "products", pid), { stockQty: increment(q) });
    b.set(doc(col(T(), "stockMovements")), { productId: pid, type: ex ? "restock_edit" : "restock", qtyChange: q, qtyAfter: (p?.stockQty ?? 0) + q, reason: ex ? "Restock edited" : null, orderId: null, restockId: id, unitCost: items.find((i) => i.productId === pid)?.unitCost ?? null, staffId: me(), createdAt: serverTimestamp(), dateKey: dateKey() });
  });
  flagStale(b, data.date); if (ex && ex.date !== data.date) flagStale(b, ex.date);
  if (ex) b.update(r, { ...data, updatedAt: serverTimestamp(), editedBy: me(), editedByName: meName(), editedAt: serverTimestamp() });
  else b.set(r, { ...data, status: "active", createdBy: me(), createdByName: meName(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(), voidReason: null });
  await costFix(b, [...new Set([...(ex?.productIds ?? []), ...data.productIds])], id, { ...data, status: "active" } as never);
  const who = data.supplier || "no supplier";
  audit(b, ex ? `restock edited: ${who}, total ${peso(ex.total)} → ${peso(tt.total)}` : `restock: ${who}, ${items.length} item${items.length > 1 ? "s" : ""}, ${peso(tt.total)}, ${data.payment.status === "paid" ? `paid from ${data.payment.accountName ?? PAY_SOURCES[data.payment.source!]}` : "unpaid"}`, null, "stock", "restock", id);
  b.commit().catch((e: Error) => toast(`Restock didn't save: ${e.message}`, "error"));
}
export function payRestock(r: Restock, from: PayFrom, refNo: string) {
  const b = writeBatch(db), src = resolveFrom(from);
  b.update(ref(T(), "restocks", r.id), { payment: paymentOf("paid", from, refNo, r.total), updatedAt: serverTimestamp() });
  audit(b, `restock paid: ${r.supplier || "no supplier"} ${peso(r.total)} from ${src.accountName ?? PAY_SOURCES[src.source]}`, null, "money", "restock", r.id);
  b.commit().catch((e: Error) => toast(e.message, "error"));
}
export async function voidRestock(r: Restock, reason: string) {
  const b = writeBatch(db), { products } = useLive.getState();
  r.items.forEach((i) => { const p = products.find((x) => x.id === i.productId);
    b.update(ref(T(), "products", i.productId), { stockQty: increment(-i.qty) });
    b.set(doc(col(T(), "stockMovements")), { productId: i.productId, type: "restock_void", qtyChange: -i.qty, qtyAfter: (p?.stockQty ?? 0) - i.qty, reason, orderId: null, restockId: r.id, unitCost: i.unitCost, staffId: me(), createdAt: serverTimestamp(), dateKey: dateKey() }); });
  b.update(ref(T(), "restocks", r.id), { status: "void", voidReason: reason, voidedAt: serverTimestamp(), voidedBy: me(), updatedAt: serverTimestamp() });
  flagStale(b, r.date);
  await costFix(b, r.productIds, r.id, null);
  audit(b, `restock voided: ${r.supplier || "no supplier"} ${peso(r.total)}`, reason, "stock", "restock", r.id);
  b.commit().catch((e: Error) => toast(e.message, "error"));
}
export function adjustStock(p: { id: string; name: string; stockQty?: number | null }, type: "spoilage" | "correction", qty: number, reason: string) {
  if (useLive.getState().consign[p.id]?.active) throw new Error("This item is consigned. Use Consignment for pull-outs and damaged or lost items.");
  const cur = p.stockQty ?? 0, delta = type === "spoilage" ? -qty : qty - cur;
  if (!delta) throw new Error("That's the same as the current count.");
  const b = writeBatch(db);
  b.update(ref(T(), "products", p.id), { stockQty: increment(delta) });
  b.set(doc(col(T(), "stockMovements")), { productId: p.id, type, qtyChange: delta, qtyAfter: cur + delta, reason, orderId: null, staffId: me(), createdAt: serverTimestamp(), dateKey: dateKey() });
  audit(b, `${type} ${delta > 0 ? "+" : ""}${delta} (${cur} → ${cur + delta}): ${p.name}`, reason, "stock", "product", p.id);
  b.commit().catch((e: Error) => toast(e.message, "error"));
}
