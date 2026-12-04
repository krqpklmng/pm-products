import { flagStale } from "./reports";
import { bookingUndo, bookingWrites } from "./bookings";
import { deleteField, doc, getDocs, increment, query, serverTimestamp, where, writeBatch, type WriteBatch } from "firebase/firestore";
import { buildOrder, consignLines, creditSpent, moveAmount, voidLines, type ConsignLine, dateKey, loyaltyMarks, peso, hashPin, membershipPeriods, newPin, orderNumber, stockUnits, todayISO, total, type Account, type CartLine, type CreditOverride, type OrderDiscount, type PayMethod, type ShiftTotals } from "@pm/shared";
import { auth, db } from "@/firebase/init";
import { deviceCode } from "@/lib/device";
import { loyaltyOn } from "@/lib/modules";
import { toast } from "@pm/ui";
import { col, ref, useLive, type MainSettings, type Order, type Shift } from "./live";

const me = () => auth.currentUser?.uid ?? "demo";
const T = () => {
  const t = useLive.getState().tenant;
  if (!t) throw new Error("Not signed in to a venue.");
  return t;
};
/** Batches are committed without awaiting: offline they queue and sync later; failures surface as a toast. */
const send = (b: WriteBatch, what: string) => { b.commit().catch((e: Error) => toast(`${what} didn't save: ${e.message}`, "error")); };

export function audit(b: WriteBatch, summary: string, reason: string | null, type: string, targetType: string, targetId: string) {
  b.set(doc(col(T(), "auditLog")), { type, actorId: me(), actorName: useLive.getState().staffName || null, targetType, targetId, summary, reason, at: serverTimestamp(), deviceCode: deviceCode() });
}

/** Removes an Open Play slot. The update fails the whole batch if another device already removed it, so money never moves twice. */
export function dropSlot(b: WriteBatch, key: string) {
  const r = ref(T(), "openPlayPaid", key);
  b.update(r, { removedBy: me() });
  b.delete(r);
}

function nextNo(tenant: string) {
  const dk = dateKey(), code = deviceCode(), k = `seq:${tenant}:${code}:${dk}`;
  let n = 1;
  try { n = Number(localStorage.getItem(k) ?? 0) + 1; localStorage.setItem(k, String(n)); } catch { n = Date.now() % 10000; }
  return { n, no: orderNumber(dk, code, n), dk, code };
}

export interface Sale { items: CartLine[]; discount: OrderDiscount | null; method: PayMethod; received: number; referenceNo: string | null; customerName: string | null; account?: Account | null; creditOverride?: CreditOverride | null; memberId?: string | null; creditUsed?: number;
  /** Open Play slot this sale pays for (written to openPlayPaid in the same batch, like V1). */
  openPlay?: Record<string, unknown> & { key: string };
  /** Extra writes in the same batch (voucher use, etc.). */
  extra?: (b: WriteBatch, orderId: string, orderNo: string) => void }

/** Records a paid sale like V1: order, device counter, stock movements, override audit. Returns the order for the receipt. */
export function commitSale(sale: Sale): { id: string; n: number; order: ReturnType<typeof buildOrder>; member: { memberId: string; expiresOn: string } | null } {
  const t = T(), { shift, staffName, products, consign } = useLive.getState();
  if (!shift) throw new Error("Open a shift first.");
  const cl = consignLines(stockUnits(sale.items), consign, Object.fromEntries(products.map((p) => [p.id, p.name])));
  // rules read consignItems once per distinct product; a batch gets 20 reads
  if (new Set(cl.map((l) => l.productId)).size > 15) throw new Error("Up to 15 consigned items per sale. Split this sale.");
  const { n, no, dk, code } = nextNo(t);
  const acct = sale.account ?? null;
  if (sale.items.some((l) => l.plan) && !acct) throw new Error("A membership needs the customer's account. Pick the customer first.");
  const have = acct ? useLive.getState().customers.find((c) => c.id === acct.id)?.credit ?? acct.credit ?? 0 : 0;
  if ((sale.creditUsed ?? 0) > have) throw new Error(`${acct?.name ?? "This account"} only has ${peso(have)} credit left.`);
  const oref = doc(col(t, "orders")), b = writeBatch(db);
  // memberships first: a new member gets their Member ID on this order
  let mem: ReturnType<typeof membershipPeriods> | null = null;
  if (acct && sale.items.some((l) => l.plan)) {
    const st = useLive.getState();
    mem = membershipPeriods(acct, sale.items, st.settings, todayISO(), () => Math.max(st.memberLast, ...st.customers.map((c) => c.memberNo ?? 0)) + 1);
    if (mem.newMemberNo != null) { b.set(ref(t, "counters", "members"), { last: mem.newMemberNo }, { merge: true }); useLive.setState({ memberLast: mem.newMemberNo }); }
    mem.periods.forEach((p) => b.set(doc(col(t, "memberships")), { customerId: acct.id, customerName: acct.name, memberId: mem!.customer.memberId, planId: p.planId, planName: p.planName, lengthN: p.lengthN, lengthUnit: p.lengthUnit, price: p.price, start: p.start, end: p.end,
      orderId: oref.id, orderNo: no, method: sale.creditUsed && sale.creditUsed >= total(sale.items, sale.discount) ? "credit" : sale.method, renewal: p.renewal, by: me(), byName: staffName || null, status: "active", dateKey: p.start.replaceAll("-", ""), soldKey: dk, createdAt: serverTimestamp() }));
    b.update(ref(t, "customers", acct.id), { ...mem.customer, updatedAt: serverTimestamp() });
  }
  const order = buildOrder({ ...sale, customerId: acct?.id ?? null, customerName: sale.customerName || acct?.name || null, memberId: sale.memberId ?? mem?.customer.memberId ?? null,
    cashierId: me(), cashierName: staffName || auth.currentUser?.email?.split("@")[0] || null, shiftId: shift.id, orderNo: no, dateKey: dk });
  const stamp = !!sale.openPlay && !!acct && loyaltyOn() && loyaltyMarks(sale.method, order.total);
  b.set(oref, { ...order, ...(sale.openPlay ? { openPlay: sale.openPlay } : {}), ...(stamp ? { loyalty: true } : {}), ...(cl.length ? { consign: cl } : {}), createdAt: serverTimestamp(), paidAt: sale.method === "charge" ? null : serverTimestamp() });
  if (sale.method === "charge") b.update(ref(t, "customers", acct!.id), { balance: increment(order.total), updatedAt: serverTimestamp() });
  const used = creditSpent(order);
  if (used) b.update(ref(t, "customers", acct!.id), { credit: increment(-used), updatedAt: serverTimestamp() });
  if (sale.openPlay) b.set(ref(t, "openPlayPaid", sale.openPlay.key), { ...sale.openPlay, payMethod: order.payment.method, ...(order.payment.creditUsed ? { creditUsed: order.payment.creditUsed } : {}), payRef: order.payment.referenceNo, orderId: oref.id, orderNo: no, dateKey: dk, cashier: me(), createdAt: serverTimestamp() });
  // an offline sale may sync after its month is built and saved: mark the month (online sales skip the extra write)
  if (typeof navigator !== "undefined" && !navigator.onLine) flagStale(b, dk);
  sale.extra?.(b, oref.id, no);
  bookingWrites(b, sale.items, { orderId: oref.id, orderNo: no, charged: sale.method === "charge", customerName: order.customerName ?? null, customerId: acct?.id ?? null });
  if (sale.creditOverride) audit(b, `credit limit override for ${acct!.name}: over by ${peso(sale.creditOverride.overLimitBy)} (daily PIN)`, sale.creditOverride.reason, "money", "order", oref.id);
  b.set(ref(t, "counters", `${dk}-${code}`), { lastOrderSeq: n });
  for (const l of sale.items.filter((x) => x.ov)) audit(b, `price override: ${l.name} ${peso(l.origPrice ?? 0)} → ${peso(l.unitPrice)} (daily PIN)`, l.ov!.reason, "money", "order", oref.id);
  for (const u of stockUnits(sale.items)) {
    const p = products.find((x) => x.id === u.productId);
    b.update(ref(t, "products", u.productId), u.track ? { stockQty: increment(-u.qty), sold: true } : { sold: true });
    if (u.track) b.set(doc(col(t, "stockMovements")), { productId: u.productId, type: "sale", qtyChange: -u.qty, qtyAfter: (p?.stockQty ?? 0) - u.qty, reason: null, orderId: oref.id, staffId: me(), createdAt: serverTimestamp(), dateKey: dk });
  }
  for (const line of cl) b.set(doc(col(t, "consignMoves")), { type: "sale", ...line, amount: moveAmount("sale", line.qty, line.cost), orderId: oref.id, orderNo: no, date: todayISO(), dateKey: dk, reason: null, payoutId: null, staffId: me(), staffName: staffName || null, createdAt: serverTimestamp() });
  send(b, `Order #${String(n).padStart(4, "0")}`);
  return { id: oref.id, n, order, member: mem?.customer ?? null };
}

export function openShift(openingCash: number, openingNote: string | null = null) {
  const t = T(), b = writeBatch(db);
  b.set(doc(col(t, "shifts")), { status: "open", deviceCode: deviceCode(), openedBy: me(), openedByName: useLive.getState().staffName || null, openedAt: serverTimestamp(), openingCash, ...(openingNote ? { openingNote } : {}), closedBy: null, closedAt: null, forceClosed: false, countedCash: null, expectedCash: null, variance: null, varianceNote: null, totals: null, dateKey: dateKey() });
  send(b, "Shift");
}

export function closeShift(s: Shift, counted: number, expected: number, note: string | null, totals: ShiftTotals) {
  const b = writeBatch(db);
  b.update(ref(T(), "shifts", s.id), { status: "closed", closedBy: me(), closedAt: serverTimestamp(), countedCash: counted, expectedCash: expected, variance: counted - expected, varianceNote: note, totals });
  send(b, "Shift close");
}

/** Void (daily PIN): undoes stock, balance, credit, Open Play slot, court-hours and memberships like V1 orderUndo.
 *  `slot`: an unpaid Open Play slot being cancelled (no PIN, own audit text). */
export function voidOrder(o: Order, reason: string, slot?: { key: string; summary: string }) {
  const t = T(), b = writeBatch(db), { products, staffName } = useLive.getState();
  if (slot) dropSlot(b, slot.key);
  b.update(ref(t, "orders", o.id), { status: "void", voidedAt: serverTimestamp(), voidReason: reason });
  flagStale(b, o.dateKey);
  const lines = o.items.flatMap((l) => (l.pkg ? l.pkg.map((c) => ({ productId: c.productId, qty: c.qty * l.qty, track: c.track })) : [{ productId: l.productId, qty: l.qty, track: undefined as boolean | undefined }]));
  for (const l of lines) {
    const p = products.find((x) => x.id === l.productId);
    if (!(l.track ?? p?.trackStock)) continue;
    b.update(ref(t, "products", l.productId), { stockQty: increment(l.qty) });
    b.set(doc(col(t, "stockMovements")), { productId: l.productId, type: "void_return", qtyChange: l.qty, qtyAfter: (p?.stockQty ?? 0) + l.qty, reason, orderId: o.id, staffId: me(), createdAt: serverTimestamp(), dateKey: dateKey() });
  }
  for (const line of voidLines((o as { consign?: ConsignLine[] }).consign)) b.set(doc(col(t, "consignMoves")), { type: "void", ...line, amount: moveAmount("void", line.qty, line.cost), orderId: o.id, orderNo: o.orderNo ?? null, date: todayISO(), dateKey: dateKey(), reason, payoutId: null, staffId: me(), staffName: staffName || null, createdAt: serverTimestamp() });
  if (o.payment?.method === "charge" && o.customerId) b.update(ref(t, "customers", o.customerId), { balance: increment(-o.total), updatedAt: serverTimestamp() });
  if (creditSpent(o) && o.customerId) b.update(ref(t, "customers", o.customerId), { credit: increment(creditSpent(o)), updatedAt: serverTimestamp() });
  const op = (o as { openPlay?: { key?: string } }).openPlay;
  if (op?.key) b.delete(ref(t, "openPlayPaid", op.key));
  bookingUndo(b, o as never);
  audit(b, slot?.summary ?? `void ${peso(o.total)} (daily PIN)`, reason, "money", "order", o.id);
  send(b, "Void");
  if (o.items.some((l) => (l as { plan?: unknown }).plan)) void undoMemberships(t, o.id);
}

/** Admin: makes today's PIN. Plain PIN goes to secrets/ (admins only), the hash to settings/ (all staff verify offline). */
export async function generatePin(): Promise<string> {
  const t = T(), pin = newPin(), salt = crypto.randomUUID(), hash = await hashPin(pin, salt), b = writeBatch(db), dk = dateKey();
  b.set(ref(t, "secrets", "dailyPin"), { dateKey: dk, pin, by: me(), at: serverTimestamp() });
  b.set(ref(t, "settings", "dailyPin"), { dateKey: dk, salt, hash, by: me(), at: serverTimestamp() });
  audit(b, "daily PIN generated", null, "staff", "pin", "dailyPin");
  await b.commit();
  return pin;
}

export async function saveSettings(patch: Partial<MainSettings>, summary: string) {
  const b = writeBatch(db);
  b.set(ref(T(), "settings", "main"), Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === undefined ? deleteField() : v])), { merge: true });
  audit(b, summary, null, "settings", "settings", "main");
  await b.commit();
}

/** After voiding an order with plans: void its periods and put the expiry back to the latest period left (V1 memUndo). */
async function undoMemberships(t: string, orderId: string) {
  try {
    const own = (await getDocs(query(col(t, "memberships"), where("orderId", "==", orderId)))).docs;
    if (!own.length) return;
    const cid = own[0]!.data().customerId as string, b = writeBatch(db);
    own.forEach((d) => b.update(d.ref, { status: "void", voidedAt: serverTimestamp() }));
    const left = (await getDocs(query(col(t, "memberships"), where("customerId", "==", cid)))).docs.map((d) => d.data() as { status: string; orderId: string; end: string; planId: string; planName: string })
      .filter((m) => m.status === "active" && m.orderId !== orderId).sort((a, c) => a.end.localeCompare(c.end));
    const top = left[left.length - 1];
    b.update(ref(t, "customers", cid), top ? { expiresOn: top.end, planId: top.planId, planName: top.planName, updatedAt: serverTimestamp() } : { expiresOn: null, updatedAt: serverTimestamp() });
    await b.commit();
  } catch (e) { toast(`Membership not updated: ${(e as Error).message}`, "error"); }
}
