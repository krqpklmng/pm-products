import { doc, getDocsFromServer, query, runTransaction, serverTimestamp, where, writeBatch, type QueryDocumentSnapshot, type WriteBatch } from "firebase/firestore";
import { mergeAccounts, peso, type Account } from "@pm/shared";
import { auth, db } from "@/firebase/init";
import { deviceCode } from "@/lib/device";
import { useCart } from "@/features/pos/cartStore";
import { col, ref, useLive } from "./live";

type Docs = QueryDocumentSnapshot[];
/**
 * Moves every record of `gone` to `keep`, then adds up the money and removes `gone` in one transaction.
 * Records move first and are awaited: if anything fails, both accounts are still there and merging again finishes the job.
 */
export async function mergeInto(keep: Account, gone: Account, isOwner: boolean): Promise<number> {
  if (import.meta.env.MODE === "demo") {
    const m = mergeAccounts(keep, gone, isOwner);
    useLive.setState((s) => ({ customers: s.customers.filter((c) => c.id !== gone.id).map((c) => (c.id === keep.id ? ({ ...c, ...m.update } as Account) : c)) }));
    return 0;
  }
  const t = useLive.getState().tenant!;
  // from the server: an offline copy could miss records and leave them on a removed account
  const find = async (n: string, f: string, optional = false): Promise<Docs> => {
    try { return (await getDocsFromServer(query(col(t, n), where(f, "==", gone.id)))).docs; }
    catch (e) { if (optional && (e as { code?: string }).code === "permission-denied") return []; throw e; } // module not in the plan
  };
  const [orders, cancelled, settlements, dues, plans, paid, manual, courts, vouchers] = await Promise.all([
    find("orders", "customerId"), find("orders", "slotCancelled.cid"), find("settlements", "customerId", true), find("duesPayments", "customerId", true),
    find("memberships", "customerId", true), find("openPlayPaid", "cid", true), find("openPlayManual", "accountId", true), find("courtBookings", "customerId", true), find("vouchers", "customerId", true),
  ]);
  const ops = new Map<string, (b: WriteBatch) => void>();
  orders.forEach((d) => ops.set(d.ref.path, (b) => { const o = d.data() as { openPlay?: { cid?: string }; slotCancelled?: { cid?: string } };
    b.update(d.ref, { customerId: keep.id, customerName: keep.name, ...(o.openPlay?.cid === gone.id ? { "openPlay.cid": keep.id } : {}), ...(o.slotCancelled?.cid === gone.id ? { "slotCancelled.cid": keep.id } : {}) }); }));
  cancelled.forEach((d) => { if (!ops.has(d.ref.path)) ops.set(d.ref.path, (b) => b.update(d.ref, { "slotCancelled.cid": keep.id })); });
  [...settlements, ...dues].forEach((d) => ops.set(d.ref.path, (b) => b.update(d.ref, { customerId: keep.id })));
  plans.forEach((d) => ops.set(d.ref.path, (b) => b.update(d.ref, { customerId: keep.id, customerName: keep.name })));
  courts.forEach((d) => ops.set(d.ref.path, (b) => b.update(d.ref, { customerId: keep.id, customerName: keep.name })));
  vouchers.forEach((d) => ops.set(d.ref.path, (b) => b.update(d.ref, { customerId: keep.id })));
  paid.forEach((d) => ops.set(d.ref.path, (b) => b.update(d.ref, { cid: keep.id })));
  manual.forEach((d) => ops.set(d.ref.path, (b) => b.update(d.ref, { accountId: keep.id })));
  const list = [...ops.values()];
  for (let i = 0; i < list.length; i += 400) { const b = writeBatch(db); list.slice(i, i + 400).forEach((f) => f(b)); await b.commit(); }

  await runTransaction(db, async (tx) => {
    const ra = ref(t, "customers", keep.id), rb = ref(t, "customers", gone.id), [a, b] = [await tx.get(ra), await tx.get(rb)];
    if (!a.exists() || !b.exists()) throw new Error("One of these accounts was already removed.");
    const A = { ...(a.data() as Account), id: keep.id }, B = { ...(b.data() as Account), id: gone.id };
    tx.update(ra, { ...mergeAccounts(A, B, isOwner).update, updatedAt: serverTimestamp() });
    tx.delete(rb);
    tx.set(doc(col(t, "auditLog")), { type: "customer", actorId: auth.currentUser?.uid ?? "", actorName: useLive.getState().staffName || null, targetType: "customer", targetId: keep.id, deviceCode: deviceCode(), reason: null, at: serverTimestamp(),
      summary: `merged account ${B.name} into ${A.name} (${list.length} records, balance ${peso(B.balance ?? 0)}, credit ${peso(B.credit ?? 0)})` });
  });
  const cart = useCart.getState();
  if (cart.cid === gone.id) cart.pickAccount(keep.id, keep.name);
  return list.length;
}
