import { doc, getDoc, increment, serverTimestamp, writeBatch, type WriteBatch } from "firebase/firestore";
import { dateKey, moveAmount, PAYOUT_MAX_LINES, peso, todayISO, unmarkBlock, type ConsignMove, type ConsignPayout, type Consignor, type MenuItem } from "@pm/shared";
import { toast } from "@pm/ui";
import { auth, db } from "@/firebase/init";
import { col, ref, useLive } from "./live";
import { audit } from "./writes";

const me = () => auth.currentUser?.uid ?? "demo";
const meName = () => useLive.getState().staffName || null;
const T = () => useLive.getState().tenant!;
/** Offline-friendly: queued writes commit when back online; errors surface as a toast. */
const send = (b: WriteBatch, what: string) => { b.commit().catch((e: Error) => toast(`${what} didn't save: ${e.message}`, "error")); };
const okCost = (cost: number) => { if (!Number.isInteger(cost) || cost < 0) throw new Error("Enter a valid consignor price."); };
const stockOf = (p: MenuItem) => useLive.getState().products.find((x) => x.id === p.id)?.stockQty ?? p.stockQty ?? 0;

function addMove(b: WriteBatch, m: Omit<ConsignMove, "id" | "amount" | "payoutId" | "staffId" | "staffName" | "orderId" | "orderNo">) {
  b.set(doc(col(T(), "consignMoves")), { ...m, amount: moveAmount(m.type, m.qty, m.cost), orderId: null, orderNo: null, payoutId: null, staffId: me(), staffName: meName(), createdAt: serverTimestamp() });
}

export async function saveConsignor(ex: Consignor | null, f: { name: string; contact: string; note: string; active: boolean }) {
  const name = f.name.trim();
  if (!name) throw new Error("Enter a name.");
  const b = writeBatch(db), r = ex ? ref(T(), "consignors", ex.id) : doc(col(T(), "consignors"));
  const data = { name, contact: f.contact.trim() || null, note: f.note.trim() || null, active: f.active, updatedAt: serverTimestamp() };
  if (ex) b.update(r, data); else b.set(r, { ...data, createdBy: me(), createdAt: serverTimestamp() });
  audit(b, `consignor ${ex ? "edited" : "added"}: ${name}${ex && ex.active !== f.active ? (f.active ? ", active" : ", inactive") : ""}`, null, "stock", "consignor", r.id);
  send(b, "Consignor");
}

/** Marks one or more products (e.g. every size of a shirt) consigned in one batch. */
export async function markConsigned(ps: MenuItem[], consignor: Consignor, cost: number) {
  okCost(cost);
  if (ps.some((p) => useLive.getState().consign[p.id]?.active)) throw new Error("Already consigned.");
  const b = writeBatch(db);
  for (const p of ps) { consignOps(b, p, consignor, cost, stockOf(p)); audit(b, `consigned: ${p.name} from ${consignor.name}, consignor price ${peso(cost)}${stockOf(p) > 0 ? `, ${stockOf(p)} in stock` : ""}`, null, "stock", "product", p.id); }
  send(b, "Consignment");
}

/** The writes that make a product consigned (up to 3); `qty` on hand is recorded as opening stock. Keep them in one batch. */
export function consignOps(b: WriteBatch, p: Pick<MenuItem, "name" | "trackStock"> & { id: string }, consignor: Pick<Consignor, "id" | "name">, cost: number, qty: number) {
  const today = todayISO();
  b.set(ref(T(), "consignItems", p.id), { consignorId: consignor.id, consignorName: consignor.name, cost, active: true, updatedAt: serverTimestamp() });
  if (!p.trackStock) b.update(ref(T(), "products", p.id), { trackStock: true });
  if (qty > 0) addMove(b, { type: "delivery", consignorId: consignor.id, consignorName: consignor.name, productId: p.id, productName: p.name, qty, cost, date: today, dateKey: today.replaceAll("-", ""), reason: "Opening stock" });
}

export async function setConsignCost(productId: string, productName: string, cost: number) {
  okCost(cost);
  const was = useLive.getState().consign[productId]?.cost ?? 0;
  if (was === cost) return;
  const b = writeBatch(db);
  b.update(ref(T(), "consignItems", productId), { cost, updatedAt: serverTimestamp() });
  audit(b, `consignor price ${peso(was)} → ${peso(cost)}: ${productName}`, null, "stock", "product", productId);
  send(b, "Consignor price");
}

export async function unmarkConsigned(p: MenuItem, unpaidCount: number) {
  const block = unmarkBlock(stockOf(p), unpaidCount);
  if (block) throw new Error(block);
  const b = writeBatch(db);
  // never deleted: late offline sales still check the item's consignorId
  b.update(ref(T(), "consignItems", p.id), { active: false, updatedAt: serverTimestamp() });
  audit(b, `no longer consigned: ${p.name}`, null, "stock", "product", p.id);
  send(b, "Consignment");
}

const STOCK_TYPE = { delivery: "consign_in", pullout: "consign_out", damage: "consign_damage" } as const;
const STOCK_WORD = { delivery: "delivery", pullout: "pull-out", damage: "damaged" } as const;

export async function recordStock(type: "delivery" | "pullout" | "damage", consignor: Consignor, lines: { product: MenuItem; qty: number }[], reason: string | null, date: string) {
  const { consign } = useLive.getState(), dk = date.replaceAll("-", "");
  const L = lines.filter((l) => l.qty > 0);
  if (!L.length) throw new Error("Enter a quantity.");
  if (new Set(L.map((l) => l.product.id)).size < L.length) throw new Error("Each item once, please.");
  for (const { product: p, qty } of L) {
    const it = consign[p.id];
    if (!it?.active || it.consignorId !== consignor.id) throw new Error(`${p.name} isn't consigned by ${consignor.name}.`);
    if (!Number.isInteger(qty)) throw new Error("Quantities must be whole numbers.");
    if (type !== "delivery" && qty > stockOf(p)) throw new Error(`Only ${stockOf(p)} in stock.`);
  }
  const b = writeBatch(db);
  for (const { product: p, qty } of L) {
    const cost = consign[p.id]!.cost, delta = type === "delivery" ? qty : -qty;
    addMove(b, { type, consignorId: consignor.id, consignorName: consignor.name, productId: p.id, productName: p.name, qty, cost, date, dateKey: dk, reason });
    b.update(ref(T(), "products", p.id), { stockQty: increment(delta) });
    b.set(doc(col(T(), "stockMovements")), { productId: p.id, type: STOCK_TYPE[type], qtyChange: delta, qtyAfter: stockOf(p) + delta, reason, orderId: null, staffId: me(), createdAt: serverTimestamp(), dateKey: dateKey() });
  }
  if (type !== "delivery") {
    const n = L.reduce((s, l) => s + l.qty, 0);
    audit(b, `consignment ${STOCK_WORD[type]}: ${consignor.name}, ${n} unit${n === 1 ? "" : "s"} (${L.map((l) => `${l.qty} ${l.product.name}`).join(", ")})`, reason, "stock", "consignor", consignor.id);
  }
  send(b, type === "delivery" ? "Delivery" : type === "pullout" ? "Pull-out" : "Damage");
}

export async function savePayout(ex: ConsignPayout | null, consignor: Consignor, upTo: string, moves: ConsignMove[], adjustments: { label: string; amount: number }[], final: boolean, expensesOn: boolean) {
  if (ex && ex.status !== "draft") throw new Error("Only a draft payout can be changed.");
  if (moves.length > PAYOUT_MAX_LINES) throw new Error("Too many lines for one payout. Pick an earlier Up to date.");
  const t = T(), b = writeBatch(db), r = ex ? ref(t, "consignPayouts", ex.id) : doc(col(t, "consignPayouts"));
  const adj = adjustments.map((a) => ({ label: a.label.trim() || "Adjustment", amount: a.amount })).filter((a) => a.amount);
  const linesTotal = moves.reduce((s, m) => s + moveAmount(m.type, m.qty, m.cost), 0), total = linesTotal + adj.reduce((s, a) => s + a.amount, 0);
  const d: Record<string, unknown> = { consignorId: consignor.id, consignorName: consignor.name, upTo, upToKey: upTo.replaceAll("-", ""), moveIds: moves.map((m) => m.id),
    adjustments: adj, linesTotal, total, status: final ? "final" : "draft", expenseId: null, updatedAt: serverTimestamp() };
  if (final) {
    Object.assign(d, { finalizedAt: serverTimestamp(), finalizedBy: me(), finalizedByName: meName() });
    moves.forEach((m) => b.update(ref(t, "consignMoves", m.id), { payoutId: r.id }));
    if (expensesOn) {
      const er = doc(col(t, "expenses")), today = todayISO();
      d.expenseId = er.id;
      b.set(er, { date: today, dateKey: today.replaceAll("-", ""), dueDate: today, dueKey: today.replaceAll("-", ""), category: "Consignment payouts", payee: consignor.name,
        description: `Consignment up to ${upTo}, ${moves.length} line${moves.length === 1 ? "" : "s"}`, amount: total, paid: 0, status: "unpaid", source: "consign_payout", payoutId: r.id,
        refNo: null, note: null, createdBy: me(), createdByName: meName(), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    }
  }
  if (ex) b.update(r, d); else b.set(r, { ...d, createdBy: me(), createdByName: meName(), createdAt: serverTimestamp() });
  audit(b, `consignment payout ${final ? "finalized" : "draft saved"}: ${consignor.name}, up to ${upTo}, ${moves.length} lines, ${peso(total)}`, null, "money", "consignPayout", r.id);
  send(b, "Payout");
}

export async function voidPayout(p: ConsignPayout, reason: string) {
  const t = T(), b = writeBatch(db);
  if (p.expenseId) {
    // read fresh: a partly paid expense would otherwise be voided and the lines paid twice
    const e = (await getDoc(ref(t, "expenses", p.expenseId))).data();
    if ((e?.paid ?? 0) > 0 || e?.status === "paid" || e?.status === "partial") throw new Error("Already paid in Expenses. Reverse the payment there first.");
  }
  // only a final payout stamped its moves; a draft's moveIds may since belong to another payout
  if (p.status === "final") p.moveIds.forEach((id) => b.update(ref(t, "consignMoves", id), { payoutId: null }));
  if (p.expenseId) b.update(ref(t, "expenses", p.expenseId), { status: "void", voidReason: reason, voidedAt: serverTimestamp(), updatedAt: serverTimestamp() });
  b.update(ref(t, "consignPayouts", p.id), { status: "void", voidReason: reason, voidedAt: serverTimestamp(), voidedBy: me(), updatedAt: serverTimestamp() });
  audit(b, `consignment payout voided: ${p.consignorName}, up to ${p.upTo}, ${peso(p.total)}`, reason, "money", "consignPayout", p.id);
  send(b, "Void");
}
