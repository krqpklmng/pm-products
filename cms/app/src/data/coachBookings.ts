import { orderBy, query, runTransaction, serverTimestamp, where, writeBatch } from "firebase/firestore";
import { auth, db } from "@/firebase/init";
import { col, ref, useLive } from "./live";
import { useLiveQuery } from "./useQuery";
import { answerPatches, type CoachCopy } from "./coachBookingsPure";
import { audit } from "./writes";
export type { CoachCopy } from "./coachBookingsPure";

const T = () => useLive.getState().tenant!;
export type CoachBooking = CoachCopy & { id: string; createdAt?: { toMillis(): number } | null; answeredAt?: { toMillis(): number } | null };

/** A coach's booking copies from a date on (their schedule, requests and earnings). */
export function useCoachBookings(coachId: string | null, from: string, to?: string) {
  const t = useLive((s) => s.tenant);
  const q = t && coachId ? query(col(t, "coachBookings"), where("coachId", "==", coachId), where("date", ">=", from), ...(to ? [where("date", "<=", to)] : []), orderBy("date")) : null;
  return useLiveQuery<CoachCopy>(q, [t, coachId, from, to]) as { rows: CoachBooking[]; loading: boolean; error: string | null };
}
/** Every coaching request waiting for a coach (staff). */
export function useWaitingForCoach() {
  const t = useLive((s) => s.tenant);
  return useLiveQuery<CoachCopy>(t ? query(col(t, "coachBookings"), where("coachStatus", "==", "pending")) : null, [t]) as { rows: CoachBooking[]; loading: boolean; error: string | null };
}

/**
 * Accept or decline one request. Runs as a transaction on the copy, so a request answered elsewhere (by staff or another phone)
 * returns "already" instead of being answered twice. Accept confirms the court-hours; decline frees them and the coach's hours.
 */
async function answer(group: string, accept: boolean, reason: string | null, by: { uid: string; name: string | null; staff: boolean }): Promise<"ok" | "already"> {
  const t = T(), cr = ref(t, "coachBookings", group), P = answerPatches(accept, by, reason);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(cr);
    const c = snap.data() as CoachCopy | undefined;
    if (!c || c.coachStatus !== "pending") return "already";
    tx.update(cr, { ...P.copy, answeredAt: serverTimestamp() });
    c.slots.forEach((id) => tx.update(ref(t, "courtBookings", id), { ...P.slot, coachAnsweredAt: serverTimestamp() }));
    return "ok";
  });
}
export const answerAsCoach = (group: string, accept: boolean, reason: string | null, coachName: string) =>
  answer(group, accept, reason, { uid: auth.currentUser?.uid ?? "demo", name: coachName, staff: false });
/** Staff answering for a coach; saved in the audit log. */
export async function answerForCoach(group: string, accept: boolean, reason: string | null, coachName: string): Promise<"ok" | "already"> {
  const r = await answer(group, accept, reason, { uid: auth.currentUser?.uid ?? "demo", name: useLive.getState().staffName || "staff", staff: true });
  if (r === "ok") { const b = writeBatch(db); audit(b, `${accept ? "approved" : "declined"} for coach ${coachName}`, reason, "booking", "coachBooking", group); await b.commit(); }
  return r;
}
