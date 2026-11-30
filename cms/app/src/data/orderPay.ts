import { doc, getDocs, increment, query, runTransaction, serverTimestamp, where, writeBatch } from "firebase/firestore";
import { orderDue, peso } from "@pm/shared";
import { auth, db } from "@/firebase/init";
import { col, ref, useLive, type Order } from "./live";

export interface OrderPayment { amount: number; used: number; rest: number; method: "cash" | "gcash_maya" | "card"; referenceNo: string | null }
/**
 * Records a payment on one unpaid order, in the shift that received it: credit first, then cash or GCash.
 * A transaction, so two devices can't take the same payment twice. Returns what is still owed.
 */
export async function payOrder(o: Order, p: OrderPayment): Promise<number> {
  const { shift, tenant } = useLive.getState(), me = auth.currentUser?.uid ?? "demo", by = useLive.getState().staffName || null;
  if (!shift) throw new Error("Open a shift first.");
  const applied = (x: Order): Order => { const left = orderDue(x) - p.amount; return { ...x, amountPaid: (x.amountPaid ?? 0) + p.amount, balanceDue: left, status: left ? "charged" : "paid" }; };
  if (import.meta.env.MODE === "demo") {
    useLive.setState((s) => ({ shiftOrders: s.shiftOrders.map((x) => (x.id === o.id ? applied(x) : x)), customers: s.customers.map((c) => (c.id === o.customerId ? { ...c, balance: (c.balance ?? 0) - p.amount, credit: (c.credit ?? 0) - p.used } : c)),
      shiftSettlements: [...s.shiftSettlements, ...(p.rest ? [{ id: crypto.randomUUID(), customerId: o.customerId ?? "", allocations: [{ orderId: o.id, amount: p.rest }], amount: p.rest, method: p.method, referenceNo: p.referenceNo, receivedBy: me, shiftId: shift.id, status: "active" as const }] : [])] }));
    return orderDue(o) - p.amount;
  }
  const t = tenant!, or = ref(t, "orders", o.id);
  const left = await runTransaction(db, async (tx) => {
    const x = (await tx.get(or)).data() as (Order & { openPlay?: { key?: string } }) | undefined;
    if (!x) throw new Error("This order can't be found.");
    const due = orderDue(x);
    if (!due) throw new Error("This order is already paid.");
    if (p.amount > due) throw new Error(`Only ${peso(due)} is left to pay. Open the order again.`);
    const cr = x.customerId ? ref(t, "customers", x.customerId) : null, c = cr ? await tx.get(cr) : null;
    if (p.used && p.used > ((c?.data()?.credit as number | undefined) ?? 0)) throw new Error("This account no longer has that much credit.");
    const sr = x.openPlay?.key ? ref(t, "openPlayPaid", x.openPlay.key) : null, slot = sr ? await tx.get(sr) : null;
    const rem = due - p.amount, now = serverTimestamp(), m = p.rest ? p.method : "credit";
    tx.update(or, { amountPaid: increment(p.amount), balanceDue: rem, ...(rem ? {} : { status: "paid", paidAt: now }) });
    const add = (method: string, amount: number, referenceNo: string | null) => tx.set(doc(col(t, "settlements")), { customerId: x.customerId ?? null, allocations: [{ orderId: o.id, amount }], amount, method, referenceNo,
      receivedBy: me, shiftId: shift.id, status: "active", reversedAt: null, reversedBy: null, reverseReason: null, reversalShiftId: null, createdAt: now });
    if (p.used) add("credit", p.used, null);
    if (p.rest) add(p.method, p.rest, p.method !== "cash" ? p.referenceNo : null);
    if (cr && c?.exists()) tx.update(cr, { balance: increment(-p.amount), ...(p.used ? { credit: increment(-p.used) } : {}), updatedAt: now });
    if (!rem && sr && slot?.exists()) tx.update(sr, { settled: true, payMethod: m, payRef: p.referenceNo, settledAt: now, settledBy: me });
    return rem;
  });
  // its court-hours show as paid too; the payment stands even if this can't be done
  if (!left && o.items.some((l) => l.booking)) void getDocs(query(col(t, "courtBookings"), where("orderId", "==", o.id))).then((s) => {
    const b = writeBatch(db); s.docs.filter((d) => d.data().status === "charged").forEach((d) => b.update(d.ref, { status: "paid", paidByName: by })); return b.commit();
  }).catch(() => {});
  return left;
}
