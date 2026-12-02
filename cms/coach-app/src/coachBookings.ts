import { useEffect, useState } from "react";
import { collection, doc, onSnapshot, orderBy, query, runTransaction, serverTimestamp, where } from "firebase/firestore";
import type { CoachStatus } from "@pm/shared";
import { auth, db } from "./firebase";

/** What a coach may see of one booking (no price, phone or payment). Keys match firestore.rules coachCopyKeys(). */
export interface CoachBooking {
  id: string; coachId: string; date: string; hour: number; hours: number; court: number; slots: string[]; product: string; clientName: string;
  note: string | null; coachStatus: CoachStatus; answeredBy: string | null; answeredByName: string | null; declineReason: string | null; fee?: number;
  answeredAt?: { toMillis(): number } | null; createdAt?: { toMillis(): number } | null;
}

/** The coach's booking copies from a date on, live. */
export function useCoachBookings(tenant: string, coachId: string, from: string) {
  const [rows, setRows] = useState<CoachBooking[]>([]), [loading, setLoading] = useState(true);
  useEffect(() => onSnapshot(
    query(collection(db, "companies", tenant, "coachBookings"), where("coachId", "==", coachId), where("date", ">=", from), orderBy("date")),
    (s) => { setRows(s.docs.map((d) => ({ ...(d.data() as Omit<CoachBooking, "id">), id: d.id }))); setLoading(false); },
    () => setLoading(false)), [tenant, coachId, from]);
  return { rows, loading };
}

/** Accept or decline. A transaction on the copy, so a request answered elsewhere returns "already". Same writes as the web app's data/coachBookings.ts. */
export async function answerAsCoach(tenant: string, group: string, accept: boolean, reason: string | null, coachName: string): Promise<"ok" | "already"> {
  const coachStatus: CoachStatus = accept ? "accepted" : "declined", uid = auth.currentUser!.uid;
  const cr = doc(db, "companies", tenant, "coachBookings", group);
  return runTransaction(db, async (tx) => {
    const c = (await tx.get(cr)).data() as CoachBooking | undefined;
    if (!c || c.coachStatus !== "pending") return "already";
    tx.update(cr, { coachStatus, answeredBy: uid, answeredByName: coachName, declineReason: accept ? null : reason, answeredAt: serverTimestamp() });
    c.slots.forEach((id) => tx.update(doc(db, "companies", tenant, "courtBookings", id), { coachStatus, coachAnsweredBy: uid, coachAnsweredByName: coachName, coachAnsweredAt: serverTimestamp() }));
    return "ok";
  });
}
