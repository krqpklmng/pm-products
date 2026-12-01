import { doc, getDocs, query, serverTimestamp, where, writeBatch } from "firebase/firestore";
import { splitSeries, type AvailException, type AvailSeries, type CoachProfile } from "@pm/shared";
import { db } from "@/firebase/init";
import { col, ref, useLive } from "./live";
import { useLiveQuery } from "./useQuery";
import { syncCoachPublic } from "./coaches";
import { audit } from "./writes";
export { bookedConflicts } from "./coachAvailPure";

const T = () => useLive.getState().tenant!;

/** Availability schedules of one coach, or of every coach (null; crew only). */
export function useCoachSeries(coachId: string | null): { rows: AvailSeries[]; loading: boolean } {
  const t = useLive((s) => s.tenant);
  const q = useLiveQuery<Omit<AvailSeries, "id">>(t ? (coachId ? query(col(t, "coachAvailability"), where("coachId", "==", coachId)) : col(t, "coachAvailability")) : null, [t, coachId]);
  return { rows: q.rows.map((r) => ({ ...r, exceptions: r.exceptions ?? {} })), loading: q.loading };
}

/** One-time load of a coach's schedules (move checks). */
export async function coachSeriesOf(coachId: string): Promise<AvailSeries[]> {
  const s = await getDocs(query(col(T(), "coachAvailability"), where("coachId", "==", coachId)));
  return s.docs.map((d) => ({ ...(d.data() as Omit<AvailSeries, "id">), id: d.id, exceptions: (d.data().exceptions as AvailSeries["exceptions"]) ?? {} }));
}

/** Every write: the changed schedules, the coach's public copy (booking page) and an audit line, in one batch. */
async function commit(p: CoachProfile, all: AvailSeries[], changed: AvailSeries[], removed: string[], summary: string) {
  const b = writeBatch(db), t = T();
  for (const s of changed) { const { id, ...d } = s; b.set(ref(t, "coachAvailability", id), { ...d, updatedAt: serverTimestamp() }); }
  for (const id of removed) b.delete(ref(t, "coachAvailability", id));
  const next = [...all.filter((s) => !removed.includes(s.id) && !changed.some((c) => c.id === s.id)), ...changed];
  syncCoachPublic(b, p, next);
  audit(b, `${p.name}: ${summary}`, null, "coach", "coach", p.id);
  await b.commit();
}
export const newSeriesId = () => doc(col(T(), "coachAvailability")).id;

export function saveSeries(p: CoachProfile, all: AvailSeries[], s: AvailSeries): Promise<void> {
  return commit(p, all, [s], [], all.some((x) => x.id === s.id) ? `schedule ${s.name ?? ""} changed`.trim() : `schedule ${s.name ?? ""} added`.trim());
}
/** One date of one schedule: new hours, or null to undo the edit. */
export function editDay(p: CoachProfile, all: AvailSeries[], s: AvailSeries, date: string, e: AvailException | null): Promise<void> {
  const ex = { ...s.exceptions }; if (e) ex[date] = e; else delete ex[date];
  return commit(p, all, [{ ...s, exceptions: ex }], [], e ? `hours changed on ${date}` : `edit undone on ${date}`);
}
/** Day off: every schedule that covers the date gets { off: true }. */
export function dayOffAll(p: CoachProfile, all: AvailSeries[], covering: AvailSeries[], date: string): Promise<void> {
  return commit(p, all, covering.map((s) => ({ ...s, exceptions: { ...s.exceptions, [date]: { off: true } } })), [], `day off on ${date}`);
}
export function splitFrom(p: CoachProfile, all: AvailSeries[], s: AvailSeries, date: string, patch: Parameters<typeof splitSeries>[2]): Promise<void> {
  const [old, nu] = splitSeries(s, date, patch, newSeriesId());
  return date <= s.start ? commit(p, all, [{ ...nu, id: s.id }], [], `schedule changed from ${date}`) : commit(p, all, [old, nu], [], `schedule changed from ${date}`);
}
export function deleteSeries(p: CoachProfile, all: AvailSeries[], s: AvailSeries): Promise<void> {
  return commit(p, all, [], [s.id], `schedule ${s.name ?? ""} deleted`.trim());
}
