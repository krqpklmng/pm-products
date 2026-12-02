import { doc, getDocs, query, serverTimestamp, where, writeBatch } from "firebase/firestore";
import type { DutyRole, RosterShift } from "@pm/shared";
import { db } from "@/firebase/init";
import { useSession } from "@/stores/session";
import { col, ref, useLive } from "./live";
import { useLiveQuery } from "./useQuery";
import { audit } from "./writes";

const T = () => useLive.getState().tenant!;
type Draft = Omit<RosterShift, "id">;
export const MAX_SAVE = 200;

/** Shifts with date in [from, to]. */
export function useRoster(from: string, to: string) {
  const t = useLive((s) => s.tenant);
  return useLiveQuery<Draft>(t ? query(col(t, "roster"), where("date", ">=", from), where("date", "<=", to)) : null, [t, from, to]);
}

export function useDutyRoles(): { rows: DutyRole[]; loading: boolean } {
  const t = useLive((s) => s.tenant);
  const q = useLiveQuery<Omit<DutyRole, "id">>(t ? col(t, "dutyRoles") : null, [t]);
  return { rows: [...q.rows].sort((a, b) => a.name.localeCompare(b.name)), loading: q.loading };
}

/** Active staff logins (admins can read them) and coach profiles (when the Coaches module is on); others get an empty list. */
export function usePeople(): { id: string; name: string; kind: "staff" | "coach"; sub: string }[] {
  const t = useLive((s) => s.tenant);
  const staff = useLiveQuery<{ name?: string; username?: string; role: string; active: boolean }>(t ? col(t, "staff") : null, [t]);
  const coaches = useLiveQuery<{ name: string; active: boolean }>(t ? col(t, "coaches") : null, [t]);
  return [
    ...staff.rows.filter((s) => s.active && s.role !== "coach").map((s) => ({ id: s.id, name: s.name ?? s.username ?? "Staff", kind: "staff" as const, sub: s.role })),
    ...coaches.rows.filter((c) => c.active).map((c) => ({ id: c.id, name: c.name, kind: "coach" as const, sub: "coach" })),
  ].sort((a, b) => a.name.localeCompare(b.name));
}

const me = () => useSession.getState().user?.uid ?? null;

export async function saveShifts(docs: Draft[], summary: string): Promise<void> {
  if (docs.length > MAX_SAVE) throw new Error(`Too many shifts (max ${MAX_SAVE}).`);
  const b = writeBatch(db), t = T();
  for (const s of docs) b.set(doc(col(t, "roster")), { ...s, createdBy: me(), updatedAt: serverTimestamp() });
  audit(b, summary, null, "roster", "roster", docs[0]?.groupId ?? "");
  await b.commit();
}

/** Change one or many existing shifts (ids) with the same patch. */
export async function updateShifts(ids: string[], patch: Partial<Draft>, summary: string): Promise<void> {
  const b = writeBatch(db), t = T();
  for (const id of ids) b.update(ref(t, "roster", id), { ...patch, updatedAt: serverTimestamp() });
  audit(b, summary, null, "roster", "roster", ids[0] ?? "");
  await b.commit();
}

export async function deleteShifts(ids: string[], summary: string): Promise<void> {
  const b = writeBatch(db), t = T();
  for (const id of ids) b.delete(ref(t, "roster", id));
  audit(b, summary, null, "roster", "roster", ids[0] ?? "");
  await b.commit();
}

export async function saveRole(r: { id?: string; name: string; color: string }): Promise<void> {
  const b = writeBatch(db), t = T(), id = r.id ?? doc(col(t, "dutyRoles")).id;
  b.set(ref(t, "dutyRoles", id), { name: r.name.trim(), color: r.color }, { merge: true });
  audit(b, `Duty role ${r.name.trim()} ${r.id ? "changed" : "added"}`, null, "roster", "dutyRole", id);
  await b.commit();
}

/** Deletes the role; the shifts that used it become "No role" (same batch, max 400 shifts). */
export async function deleteRole(r: DutyRole, shiftIds: string[]): Promise<void> {
  const b = writeBatch(db), t = T();
  for (const id of shiftIds.slice(0, 400)) b.update(ref(t, "roster", id), { roleId: null, updatedAt: serverTimestamp() });
  b.delete(ref(t, "dutyRoles", r.id));
  audit(b, `Duty role ${r.name} deleted`, null, "roster", "dutyRole", r.id);
  await b.commit();
}

/** Every shift of one repeat group (it can reach past the visible week). */
export async function groupShifts(groupId: string): Promise<RosterShift[]> {
  const s = await getDocs(query(col(T(), "roster"), where("groupId", "==", groupId)));
  return s.docs.map((d) => ({ ...(d.data() as Draft), id: d.id }));
}
