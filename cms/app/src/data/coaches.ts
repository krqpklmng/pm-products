import { sendPasswordResetEmail } from "firebase/auth";
import { serverTimestamp, writeBatch, type WriteBatch } from "firebase/firestore";
import type { AvailSeries, CoachProfile } from "@pm/shared";
import { useSession } from "@/stores/session";
import { publicWrite } from "./coachAvailPure";
import { auth, db } from "@/firebase/init";
import { api } from "@/lib/api";
import { ref, useLive } from "./live";
import { audit } from "./writes";

const T = () => useLive.getState().tenant!;

/** Sends Firebase's set-password email; the link brings the coach back to their sign-in page. */
export const sendCoachSetPassword = (email: string) => sendPasswordResetEmail(auth, email, { url: `${location.origin}/${T()}/coach` });

export async function inviteCoach(coachId: string, email: string): Promise<void> {
  await api("/coach/invite", { coachId, email });
  await sendCoachSetPassword(email.trim().toLowerCase());
}

export async function createCoach(i: { name: string; email: string; clientRate: number; payRate: number; intro: string; color: string }): Promise<string> {
  const { coachId } = await api<{ coachId: string }>("/coach/create", { name: i.name, clientRate: i.clientRate, payRate: i.payRate, intro: i.intro, color: i.color });
  if (i.email.trim()) await inviteCoach(coachId, i.email);
  return coachId;
}

export const linkCoachToLogin = (coachId: string, uid: string) => api("/coach/link", { coachId, uid });
/** Turn a coach on or off (Worker: coach limit, login), then update what the booking page shows. */
export async function setCoachActive(p: CoachProfile, active: boolean, series: AvailSeries[]): Promise<void> {
  await api("/coach/update", { coachId: p.id, active });
  const b = writeBatch(db);
  syncCoachPublic(b, { ...p, active, bookable: active ? p.bookable : false }, series);
  await b.commit();
}

const isStaffAdmin = () => ["admin", "owner", "superadmin"].includes(useSession.getState().claims?.r ?? "");
/** Keeps coachPublic/{id} (what the booking page reads) in step. A coach's own edits write only their schedules (rules). */
export function syncCoachPublic(b: WriteBatch, p: CoachProfile, series: AvailSeries[]): void {
  const w = publicWrite(p, series, isStaffAdmin());
  b.set(ref(T(), "coachPublic", p.id), { ...w.data, updatedAt: serverTimestamp() }, { merge: w.merge });
}

export async function saveCoach(p: CoachProfile, patch: Partial<Pick<CoachProfile, "name" | "bookable" | "clientRate" | "payRate" | "intro" | "color">>, series: AvailSeries[]): Promise<void> {
  const b = writeBatch(db), next = { ...p, ...patch };
  b.update(ref(T(), "coaches", p.id), { ...patch, updatedAt: serverTimestamp() });
  syncCoachPublic(b, next, series);
  audit(b, `coach saved: ${next.name}`, null, "coach", "coach", p.id);
  await b.commit();
}
