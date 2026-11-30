import { doc, serverTimestamp, writeBatch } from "firebase/firestore";
import { peso } from "@pm/shared";
import { toast } from "@pm/ui";
import { auth, db } from "@/firebase/init";
import { col, useLive } from "./live";
import { audit } from "./writes";

/** Keeps a price history (priceLog) for Analytics. Written after the item saves; a failure only shows a message. */
export function logPrice(x: { productId: string; name: string; categoryId: string | null; from: number; to: number }) {
  const t = useLive.getState().tenant!, b = writeBatch(db), r = doc(col(t, "priceLog"));
  b.set(r, { ...x, at: serverTimestamp(), by: auth.currentUser?.uid ?? "demo", byName: useLive.getState().staffName || null });
  audit(b, `price changed: ${x.name} ${peso(x.from)} → ${peso(x.to)}`, null, "menu", "priceLog", r.id);
  b.commit().catch((e: Error) => toast(`Price history didn't save: ${e.message}`, "error"));
}
