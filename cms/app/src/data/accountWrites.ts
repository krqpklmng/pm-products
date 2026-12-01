import { arrayUnion, doc, getDocs, getDocsFromCache, increment, query, serverTimestamp, where, writeBatch } from "firebase/firestore";
import { allocateSettlement, peso, type Account, type CustomerSource } from "@pm/shared";
import { auth, db } from "@/firebase/init";
import { toast } from "@pm/ui";
import { col, ref, useLive, type Order, type Settlement } from "./live";
import { audit } from "./writes";

const me = () => auth.currentUser?.uid ?? "demo";
const T = () => useLive.getState().tenant!;
const send = (b: ReturnType<typeof writeBatch>, what: string) => { b.commit().catch((e: Error) => toast(`${what} didn't save: ${e.message}`, "error")); };

export type AccountInput = Pick<Account, "name" | "nickname" | "reclubName" | "reclubHandle" | "phone" | "email" | "duprId" | "level" | "pref" | "source">;

export function reclubTaken(handle: string | null | undefined, exceptId?: string) {
  return !!handle && useLive.getState().customers.some((c) => c.id !== exceptId && c.reclubHandle === handle);
}

/** New account (V1 fields; credit limit from settings, default ₱2,000). Returns the new id. */
export function createAccount(v: AccountInput): string {
  const t = T(), r = doc(col(t, "customers")), b = writeBatch(db), lim = useLive.getState().settings.defaultCreditLimit ?? 200000;
  b.set(r, { ...v, balance: 0, creditLimit: lim, active: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  send(b, "Account");
  useLive.setState((s) => ({ customers: [...s.customers, { ...v, id: r.id, balance: 0, creditLimit: lim, active: true } as Account] }));
  return r.id;
}

/** Customer added at checkout: name, phone and where they heard about us. No credit until it's edited into a full account. Returns the new id. */
export function createLightAccount(v: { name: string; phone: string | null; source: CustomerSource | null }): string {
  const t = T(), r = doc(col(t, "customers")), b = writeBatch(db), x = { name: v.name.trim(), phone: v.phone?.trim() || null, source: v.source, light: true, balance: 0, creditLimit: 0, active: true };
  b.set(r, { ...x, by: me(), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  audit(b, `walk-in customer added at checkout: ${x.name}`, null, "customer", "customer", r.id);
  send(b, "Customer");
  useLive.setState((s) => ({ customers: [...s.customers, { ...x, id: r.id } as Account] }));
  return r.id;
}

export function updateAccount(id: string, v: Partial<Account>, summary?: string) {
  const b = writeBatch(db);
  b.update(ref(T(), "customers", id), { ...v, updatedAt: serverTimestamp() });
  if (summary) audit(b, summary, null, "customer", "customer", id);
  send(b, "Account");
}

/** A cashier says the sign-up `s` is the same person as `keep`; a manager merges them from Accounts. */
export function markSameAs(s: Account, keep: Account) {
  const b = writeBatch(db);
  b.update(ref(T(), "customers", s.id), { sameAs: keep.id, updatedAt: serverTimestamp() });
  audit(b, `marked as the same person: ${s.name} and ${keep.name}`, null, "customer", "customer", s.id);
  send(b, "Account");
  useLive.setState((st) => ({ customers: st.customers.map((c) => (c.id === s.id ? { ...c, sameAs: keep.id } : c)) }));
}

/** Two accounts are different people: the same-person hint stops showing for them. */
export function markNotSame(a: Account, other: Account) {
  const b = writeBatch(db);
  b.update(ref(T(), "customers", a.id), { notSameAs: arrayUnion(other.id), ...(a.sameAs === other.id ? { sameAs: null } : {}), updatedAt: serverTimestamp() });
  send(b, "Account");
  useLive.setState((st) => ({ customers: st.customers.map((c) => (c.id === a.id ? { ...c, notSameAs: [...(c.notSameAs ?? []), other.id], ...(a.sameAs === other.id ? { sameAs: null } : {}) } : c)) }));
}

export function deleteAccount(c: Account) {
  const b = writeBatch(db);
  b.delete(ref(T(), "customers", c.id));
  audit(b, `account deleted: ${c.name}`, null, "customer", "customer", c.id);
  send(b, "Delete");
}

/** Receives a payment on an account; pays charged orders oldest first (V1 settleSheet). */
export async function settleAccount(c: Account, amount: number, method: "cash" | "gcash_maya" | "card", referenceNo: string | null) {
  const t = T(), shift = useLive.getState().shift;
  if (!shift) throw new Error("Open a shift first.");
  const charged = (await getDocs(query(col(t, "orders"), where("customerId", "==", c.id), where("status", "==", "charged")))).docs
    .map((d) => ({ id: d.id, balanceDue: (d.data().balanceDue as number) ?? 0, t: d.data().createdAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER }));
  const alloc = allocateSettlement(charged, amount), b = writeBatch(db);
  for (const a of alloc) {
    b.update(ref(t, "orders", a.orderId), a.full ? { amountPaid: increment(a.amount), balanceDue: 0, status: "paid", paidAt: serverTimestamp() } : { amountPaid: increment(a.amount), balanceDue: a.balanceDue - a.amount });
  }
  b.set(doc(col(t, "settlements")), { customerId: c.id, allocations: alloc.map(({ orderId, amount: x }) => ({ orderId, amount: x })), amount, method, referenceNo: method !== "cash" ? referenceNo : null,
    receivedBy: me(), shiftId: shift.id, status: "active", reversedAt: null, reversedBy: null, reverseReason: null, reversalShiftId: null, createdAt: serverTimestamp() });
  b.update(ref(t, "customers", c.id), { balance: increment(-amount), updatedAt: serverTimestamp() });
  send(b, "Payment");
}

/** Reverses a received payment (daily PIN): orders go back to charged, balance goes back up. */
export function reverseSettlement(s: Settlement, c: Account, reason: string) {
  const t = T(), shift = useLive.getState().shift;
  if (!shift) throw new Error("Open a shift first.");
  const b = writeBatch(db);
  b.update(ref(t, "settlements", s.id), { status: "reversed", reversedAt: serverTimestamp(), reversedBy: me(), reverseReason: reason, reversalShiftId: shift.id });
  s.allocations.forEach((a) => b.update(ref(t, "orders", a.orderId), { amountPaid: increment(-a.amount), balanceDue: increment(a.amount), status: "charged", paidAt: null }));
  b.update(ref(t, "customers", c.id), { balance: increment(s.amount), ...(s.method === "credit" ? { credit: increment(s.amount) } : {}), updatedAt: serverTimestamp() });
  audit(b, `reversed ${peso(s.amount)} for ${c.name} (daily PIN)`, reason, "money", "settlement", s.id);
  send(b, "Reversal");
}

export async function accountActivity(id: string) {
  const t = T();
  const read = import.meta.env.MODE === "demo" ? getDocsFromCache : getDocs; // the demo project has no server
  const g = <X>(n: string) => read(query(col(t, n), where("customerId", "==", id))).then((s) => s.docs.map((d) => ({ ...(d.data() as X), id: d.id })));
  const [orders, settlements] = await Promise.all([g<Order>("orders"), g<Settlement>("settlements")]);
  return { orders, settlements };
}
