import { useEffect, useState } from "react";
import { collection, doc, onSnapshot, query, serverTimestamp, where, writeBatch } from "firebase/firestore";
import { toCoachPublic, type AvailException, type AvailSeries, type CoachProfile } from "@pm/shared";
import { db } from "./firebase";

/** coachEarnings/{payoutId}: a payout as the coach may see it (their pay only). */
export interface Payout { coachId: string; weekStart: string; weekEnd: string; status: "draft" | "final" | "void"; total: number; paid: number; sessions: { date: string; hour: number | null; hours: number; client: string; product: string; fee: number }[]; adjustments: { label: string; amount: number }[] }

export function useCoachEarnings(tenant: string, coachId: string) {
  const [rows, setRows] = useState<Payout[]>([]);
  useEffect(() => onSnapshot(query(collection(db, "companies", tenant, "coachEarnings"), where("coachId", "==", coachId)), (s) => setRows(s.docs.map((d) => d.data() as Payout)), () => {}), [tenant, coachId]);
  return rows;
}

/** settings/coaching: what the venue charges a coach per coaching hour, in centavos. */
export function useVenueCharge(tenant: string): number {
  const [rate, setRate] = useState(0);
  useEffect(() => onSnapshot(doc(db, "companies", tenant, "settings", "coaching"), (d) => setRate((d.data()?.venueCharge as number | undefined) ?? 0), () => {}), [tenant]);
  return rate;
}

export function useCoachSeries(tenant: string, coachId: string) {
  const [rows, setRows] = useState<AvailSeries[]>([]), [loading, setLoading] = useState(true);
  useEffect(() => onSnapshot(query(collection(db, "companies", tenant, "coachAvailability"), where("coachId", "==", coachId)),
    (s) => { setRows(s.docs.map((d) => ({ ...(d.data() as Omit<AvailSeries, "id">), id: d.id, exceptions: (d.data().exceptions as AvailSeries["exceptions"]) ?? {} }))); setLoading(false); },
    () => setLoading(false)), [tenant, coachId]);
  return { rows, loading };
}

/**
 * Set (or with null, undo) one exception on a date for every schedule that covers it, plus the coach's public copy (booking page), in one batch.
 * A coach only writes their own schedules and coachPublic.series (firestore.rules).
 */
export async function setDayException(tenant: string, coach: CoachProfile, all: AvailSeries[], covering: AvailSeries[], date: string, e: AvailException | null): Promise<void> {
  const changed = covering.map((s) => { const ex = { ...s.exceptions }; if (e) ex[date] = e; else delete ex[date]; return { ...s, exceptions: ex }; });
  const next = all.map((s) => changed.find((c) => c.id === s.id) ?? s);
  const b = writeBatch(db);
  for (const { id, ...d } of changed) b.set(doc(db, "companies", tenant, "coachAvailability", id), { ...d, updatedAt: serverTimestamp() });
  b.set(doc(db, "companies", tenant, "coachPublic", coach.id), { series: toCoachPublic(coach, next).series, updatedAt: serverTimestamp() }, { merge: true });
  await b.commit();
}
