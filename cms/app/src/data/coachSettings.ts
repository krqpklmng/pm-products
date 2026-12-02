import { serverTimestamp, writeBatch } from "firebase/firestore";
import { peso } from "@pm/shared";
import { db } from "@/firebase/init";
import { ref, useLive } from "./live";
import { useLiveDoc } from "./useQuery";
import { audit } from "./writes";

/** settings/coaching: what the venue charges a coach per coaching hour (centavos; 0 = nothing). Readable by coaches too. */
export function useVenueCharge(): { rate: number; loading: boolean } {
  const t = useLive((s) => s.tenant);
  const d = useLiveDoc<{ venueCharge?: number }>(t ? ref(t, "settings", "coaching") : null, [t]);
  return { rate: d.data?.venueCharge ?? 0, loading: d.loading };
}

export async function saveVenueCharge(rate: number): Promise<void> {
  const b = writeBatch(db);
  b.set(ref(useLive.getState().tenant!, "settings", "coaching"), { venueCharge: rate, updatedAt: serverTimestamp() }, { merge: true });
  audit(b, `venue charge to coaches set to ${peso(rate)} per hour`, null, "coach", "settings", "coaching");
  await b.commit();
}
