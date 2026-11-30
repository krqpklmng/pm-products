import { doc, getDocsFromServer, increment, query, runTransaction, serverTimestamp, where } from "firebase/firestore";
import { loyaltyEvery, loyaltyStamps, makeVoucherCodes, newLoyaltyVoucher, todayISO, type Account, type LoyaltySettings } from "@pm/shared";
import { auth, db } from "@/firebase/init";
import { deviceCode } from "@/lib/device";
import { loyaltyOn } from "@/lib/modules";
import { col, ref, useLive, type Order } from "./live";

/**
 * Turns a full card into one free Open Play voucher. Needs the internet: stamps are counted from the server and spent
 * in a transaction, so two devices can't issue the same card twice. Returns the code.
 */
export async function generateLoyaltyVoucher(c: Account): Promise<string> {
  if (!loyaltyOn()) throw new Error("Loyalty Points is off.");
  const code = makeVoucherCodes("LP", 1, new Set())[0]!;
  if (import.meta.env.MODE === "demo") {
    useLive.setState((s) => ({ customers: s.customers.map((x) => (x.id === c.id ? { ...x, loyaltyUsed: (x.loyaltyUsed ?? 0) + loyaltyEvery(s.settings) } : x)) }));
    return code;
  }
  const t = useLive.getState().tenant, me = auth.currentUser?.uid ?? null, by = useLive.getState().staffName || null;
  if (!t) throw new Error("Not signed in to a venue.");
  if (!navigator.onLine) throw new Error("Connect to the internet to generate a voucher.");
  const orders = (await getDocsFromServer(query(col(t, "orders"), where("customerId", "==", c.id), where("loyalty", "==", true)))).docs.map((d) => d.data() as Order);
  await runTransaction(db, async (tx) => {
    const cr = ref(t, "customers", c.id), vr = ref(t, "vouchers", code);
    const [cust, main, taken] = [await tx.get(cr), await tx.get(ref(t, "settings", "main")), await tx.get(vr)];
    if (!cust.exists()) throw new Error("This account was removed.");
    if (taken.exists()) throw new Error("That code is taken. Try again.");
    const s = (main.data() ?? {}) as LoyaltySettings, every = loyaltyEvery(s), n = loyaltyStamps(orders, cust.data().loyaltyUsed as number | undefined);
    if (!s.loyaltyEnabled) throw new Error("Loyalty Points is off.");
    if (n < every) throw new Error(`This card has ${n} of ${every} stamps now.`);
    tx.update(cr, { loyaltyUsed: increment(every), updatedAt: serverTimestamp() });
    tx.set(vr, { ...newLoyaltyVoucher(code, { id: c.id, name: (cust.data().name as string) ?? c.name }, s, todayISO()), createdBy: me, createdByName: by, createdAt: serverTimestamp() });
    tx.set(doc(col(t, "auditLog")), { type: "voucher", actorId: me ?? "", actorName: by, targetType: "voucher", targetId: code, summary: `loyalty voucher generated: ${code}, ${c.name} (${every} stamps)`, reason: null, at: serverTimestamp(), deviceCode: deviceCode() });
  });
  return code;
}
