import { flagStale } from "./reports";
import { create } from "zustand";
import { collection, doc, getDocs, onSnapshot, query, serverTimestamp, where, writeBatch, type Unsubscribe, type WriteBatch } from "firebase/firestore";
import { cleanRef, coachKey, courtCount, lineCoachFee, hourLabel, isCourtRentalName, isManager, leadOf, lostDocs, noShowPatch, sameRequest, SCHEDULE0, slotIds, type CartLine, type CoachStatus, type LostDoc, type Schedule } from "@pm/shared";
import { coachCopy, moveResetsCoach } from "./coachBookingsPure";
import type { AvailSeries } from "@pm/shared";
import { toast } from "@pm/ui";
import { auth, db } from "@/firebase/init";
import { useSession } from "@/stores/session";
import { col, ref, useLive } from "./live";
import { audit } from "./writes";
import { onSignedOut } from "@/lib/signOutHooks";

export interface Slot {
  id: string; date: string; hour: number; start?: number; hours?: number; court: number; group?: string; kind?: "rental" | "coaching" | "reserve";
  status: "paid" | "charged" | "reserved" | "pending"; product?: string; productId?: string | null; packageId?: string | null; coach?: string | null; coachId?: string | null; coachName?: string | null;
  note?: string | null; orderId?: string | null; orderNo?: string | null; customerName?: string | null; customerId?: string | null; phone?: string; email?: string; source?: string; payPref?: string | null; payRef?: string | null; payTotal?: number | null; payVerifiedAt?: unknown; payVerifiedByName?: string | null; createdAt?: unknown; byName?: string | null;
  noShow?: { at: unknown; by: string; byName: string | null } | null;
  coachStatus?: CoachStatus; coachAnsweredBy?: string | null; coachAnsweredByName?: string | null;
  /** coaching: the agreed total (online) and the package's coach fee at booking */
  price?: number | null; coachFee?: number | null;
}
interface BK { schedule: Schedule; pub: Record<string, unknown>; days: Record<string, Record<string, Slot>>; pending: Slot[][]; demo?: boolean; /** Demo only: bookingLost docs kept in memory. */ lost?: LostDoc[];
  /** The first settings/public snapshot (or its error) has arrived, so `schedule` is the venue's, not the default. */ pubReady?: boolean }
export const useBK = create<BK>(() => ({ schedule: SCHEDULE0, pub: {}, days: {}, pending: [], pubReady: false }));
/** Resolves once the venue's schedule has loaded; rejects after `ms`. */
export function schedReady(ms = 5000): Promise<void> {
  if (useBK.getState().pubReady) return Promise.resolve();
  return new Promise((ok, no) => {
    const t = setTimeout(() => { un(); no(new Error("Court hours haven't loaded yet. Try again.")); }, ms);
    const un = useBK.subscribe((s) => { if (s.pubReady) { clearTimeout(t); un(); ok(); } });
  });
}

const me = () => auth.currentUser?.uid ?? "demo";
const meName = () => useLive.getState().staffName || null;
const T = () => useLive.getState().tenant!;
const send = (b: WriteBatch, what: string) => b.commit().catch((e: Error) => toast(`${what} didn't save: ${e.message}`, "error"));
export const nCourts = () => courtCount(useLive.getState().settings, useSession.getState().claims?.lim?.courts);
export const isMgr = () => isManager(useSession.getState().claims?.r ?? "");

let base: Unsubscribe[] = [], dayUn: Unsubscribe | null = null, dayKey = "";
/** Schedule (settings/public) + online requests waiting for approval. */
export function startBookings(t: string) {
  if (base.length || useBK.getState().demo) return;
  base.push(
    onSnapshot(ref(t, "settings", "public"), (s) => { const d = s.data() ?? {}; useBK.setState({ pub: d, schedule: { ...SCHEDULE0, ...(d.schedule ?? {}) }, pubReady: true }); }, () => useBK.setState({ pubReady: true })),
    onSnapshot(query(col(t, "courtBookings"), where("status", "==", "pending")), (s) => {
      const G: Record<string, Slot[]> = {};
      s.docs.forEach((d) => { const x = { ...(d.data() as Slot), id: d.id }; (G[x.group ?? x.id] ??= []).push(x); });
      useBK.setState({ pending: Object.values(G).map((L) => L.sort((a, b) => a.hour - b.hour)).sort((a, b) => (a[0]!.date + a[0]!.hour).localeCompare(b[0]!.date + b[0]!.hour)) });
    }, () => {}),
  );
}
onSignedOut(() => {
  base.forEach((u) => u()); base = [];
  dayUn?.(); dayUn = null; dayKey = "";
  useBK.setState(useBK.getInitialState(), true);
});
const put = (date: string, rows: Slot[]) => useBK.setState((s) => ({ days: { ...s.days, [date]: Object.fromEntries(rows.map((r) => [r.id, r])) } }));
/** Live court-hours of one date (the Bookings day view keeps one open). */
export function watchDay(date: string) {
  if (useBK.getState().demo || dayKey === date) return;
  dayUn?.(); dayKey = date;
  dayUn = onSnapshot(query(col(T(), "courtBookings"), where("date", "==", date)), (s) => put(date, s.docs.map((d) => ({ ...(d.data() as Slot), id: d.id }))), (e) => toast(`Court bookings: ${e.message}`, "error"));
}
/** One-time load for the picker (fresh before saving). */
export async function loadDay(date: string) {
  if (useBK.getState().demo) return useBK.getState().days[date] ?? {};
  try { const s = await getDocs(query(col(T(), "courtBookings"), where("date", "==", date))); put(date, s.docs.map((d) => ({ ...(d.data() as Slot), id: d.id }))); } catch (e) { toast(`Court bookings: ${(e as Error).message}`, "error"); }
  return useBK.getState().days[date] ?? {};
}
export function takenSets(date: string, extra: string[] = [], own: string[] = []) {
  const day = useBK.getState().days[date] ?? {}, taken = new Set<string>(), coach = new Set<string>();
  Object.values(day).forEach((x) => { if (!own.includes(x.id)) { taken.add(x.id); if (x.coachId) coach.add(coachKey(x.date, x.hour, x.coachId)); } });
  extra.forEach((id) => taken.add(id));
  return { taken, coach };
}

/** busy/{id}: public, name-free mirror of every booked court-hour and coach-hour (what the booking page reads). */
const busyOf = (id: string, x: Pick<Slot, "date" | "hour" | "court" | "coachId">): [string, Record<string, unknown>][] =>
  [[id, { date: x.date, hour: x.hour, court: x.court }], ...(x.coachId ? [[coachKey(x.date, x.hour, x.coachId), { date: x.date, hour: x.hour, coachId: x.coachId }] as [string, Record<string, unknown>]] : [])];
export function bkPut(b: WriteBatch, id: string, x: Omit<Slot, "id"> & Record<string, unknown>, merge = false) {
  b.set(ref(T(), "courtBookings", id), x, { merge }); busyOf(id, x).forEach(([i, v]) => b.set(ref(T(), "busy", i), v));
}
export function bkDel(b: WriteBatch, id: string, x: Pick<Slot, "date" | "hour" | "court" | "coachId">) {
  b.delete(ref(T(), "courtBookings", id)); busyOf(id, x).forEach(([i]) => b.delete(ref(T(), "busy", i)));
}

/** coachBookings/{group}: the coach-safe copy of one booking. */
const copyRef = (group: string) => ref(T(), "coachBookings", group);
export function putCoachCopy(b: WriteBatch, slots: Parameters<typeof coachCopy>[0], fallbackFee: number, group: string) {
  const c = coachCopy(slots, fallbackFee); if (c) b.set(copyRef(group), { ...c, createdAt: serverTimestamp() });
}
/** Fee for a booking saved before bookings carried coachFee: the coach's old pay per hour × hours. */
const legacyFee = (coachId: string | null | undefined, hours: number) => (useLive.getState().coaches.find((c) => c.id === coachId)?.payRate ?? 0) * hours;

/** Sale: each booked court-hour of the order (V1 commit). */
export function bookingWrites(b: WriteBatch, items: CartLine[], o: { orderId: string; orderNo: string; charged: boolean; customerName: string | null; customerId: string | null }) {
  items.filter((l) => l.booking).forEach((l) => {
    const k = l.booking!, co = l.coach, coachId = co?.id ?? k.coachId ?? null;
    const rows = k.slots.map((id, i) => ({
      id, coachId, coachName: co?.name ?? null, productId: l.productId, packageId: k.kind === "coaching" ? l.productId : null, date: k.date, hour: k.hour + i, start: k.hour, hours: k.hours, court: k.court,
      group: k.id, kind: k.kind, status: (o.charged ? "charged" : "paid") as Slot["status"], product: l.name, coach: co?.name ?? (l.modifiers.map((m) => m.name).join(", ") || null), note: l.note ?? null,
      ...(coachId ? { coachStatus: "accepted" as const, coachAnsweredBy: "staff", coachAnsweredByName: meName() } : {}),
      orderId: o.orderId, orderNo: o.orderNo, customerName: o.customerName, customerId: o.customerId, by: me(), byName: meName(), createdAt: serverTimestamp(),
      ...(co ? { coachFee: lineCoachFee(co) } : {}),
    }));
    rows.forEach(({ id, ...x }) => bkPut(b, id, x, true));
    if (coachId) putCoachCopy(b, rows, co ? lineCoachFee(co) : legacyFee(coachId, k.hours), k.id);
  });
}
/** Void: free the order's court-hours, including any moved since (V1 orderUndo). */
export function bookingUndo(b: WriteBatch, o: { id: string; items: { booking?: { date: string; hour: number; court: number; coachId?: string | null; slots?: string[]; id?: string } }[] }) {
  o.items.forEach((l) => { const k = l.booking; if (!k) return; (k.slots ?? []).forEach((id, i) => bkDel(b, id, { date: k.date, hour: k.hour + i, court: k.court, coachId: k.coachId ?? null })); if (k.coachId && k.id) b.delete(copyRef(k.id)); });
  if (!o.items.some((l) => l.booking)) return;
  getDocs(query(collection(db, "companies", T(), "courtBookings"), where("orderId", "==", o.id))).then((s) => {
    if (s.empty) return; const x = writeBatch(db); s.docs.forEach((d) => bkDel(x, d.id, d.data() as Slot)); x.commit().catch(() => {});
  }).catch(() => {});
}

export function reserve(date: string, runs: { court: number; hour: number; hours: number }[], name: string, note: string, customerId: string | null) {
  const b = writeBatch(db);
  runs.forEach((r) => { const g = crypto.randomUUID().slice(0, 12);
    slotIds(date, r.hour, r.court, r.hours).forEach((id, i) => bkPut(b, id, { date, hour: r.hour + i, start: r.hour, hours: r.hours, court: r.court, group: g, kind: "reserve", status: "reserved", product: "Court reservation", coach: null, note: note.trim() || null, orderId: null, orderNo: null, customerName: name.trim() || null, customerId, by: me(), byName: meName(), createdAt: serverTimestamp() })); });
  audit(b, `court reserved: ${date}, ${runs.map((r) => `Court ${r.court} ${hourLabel(r.hour)}–${hourLabel(r.hour + r.hours)}`).join("; ")}${name.trim() ? ` (${name.trim()})` : ""}`, null, "booking", "booking", date);
  send(b, "Reservation");
}
export function move(L: Slot[], r: { date: string; hour: number; court: number }, coachSeries: AvailSeries[] = []) {
  const b = writeBatch(db), x = L[0]!;
  L.forEach((s) => bkDel(b, s.id, s));
  flagStale(b, x.date);
  // a coaching booking at a new time goes back to the coach unless those hours confirm automatically
  const cs = x.coachId ? (x.coachStatus === "pending" ? "pending" : moveResetsCoach({ date: x.date, hour: x.hour, coachId: x.coachId }, { date: r.date, hour: r.hour, coachId: x.coachId }, L.length, coachSeries, false)) : undefined;
  const moved = slotIds(r.date, r.hour, r.court, L.length).map((id, i) => { const { id: _id, ...rest } = L[i] ?? x; return { ...rest, id, date: r.date, hour: r.hour + i, start: r.hour, court: r.court, ...(cs ? { coachStatus: cs, ...(cs !== x.coachStatus ? { coachAnsweredBy: null, coachAnsweredByName: null } : {}) } : {}) }; });
  moved.forEach(({ id, ...m }) => bkPut(b, id, { ...m, movedAt: serverTimestamp(), movedBy: me() }));
  if (x.coachId) putCoachCopy(b, moved, legacyFee(x.coachId, L.length), x.group ?? x.id);
  audit(b, `booking moved: Court ${x.court} ${x.date} ${hourLabel(x.hour)} → Court ${r.court} ${r.date} ${hourLabel(r.hour)} (${x.customerName ?? "walk-in"})`, null, "booking", "booking", x.group ?? x.id);
  send(b, "Move");
}
export function approve(L: Slot[]) {
  const b = writeBatch(db), x = L[0]!, forCoach = x.coachId && x.coachStatus === "pending";
  L.forEach((s) => b.update(ref(T(), "courtBookings", s.id), { status: "reserved", approvedBy: me(), approvedByName: meName(), approvedAt: serverTimestamp(), ...(forCoach ? { coachStatus: "accepted", coachAnsweredBy: "staff", coachAnsweredByName: meName(), coachAnsweredAt: serverTimestamp() } : {}) }));
  if (forCoach) b.set(copyRef(x.group ?? x.id), { coachStatus: "accepted", answeredBy: "staff", answeredByName: meName(), answeredAt: serverTimestamp() }, { merge: true });
  audit(b, `online booking approved: Court ${x.court} ${x.date} ${hourLabel(x.hour)} (${x.customerName})`, null, "booking", "booking", x.group ?? x.id);
  send(b, "Approve");
}
/** Every waiting booking sent in the same request. */
export function requestOf(L: Slot[]): Slot[][] {
  const x = L[0]!, all = useBK.getState().pending.filter((g) => g[0]!.id === x.id || (!!x.payRef && sameRequest(g[0]!, x)));
  return all.length ? all : [L];
}
/** GCash payment found: confirms every waiting booking of that request. The sale is recorded in the POS right after. Returns the bookings confirmed. */
export function verifyPayment(L: Slot[]): Slot[][] {
  const b = writeBatch(db), x = L[0]!, groups = requestOf(L);
  if (useBK.getState().demo) { demoVerify(groups.flat()); return groups; }
  groups.flat().forEach((s) => b.update(ref(T(), "courtBookings", s.id), { status: "reserved", approvedBy: me(), approvedByName: meName(), approvedAt: serverTimestamp(), payVerifiedBy: me(), payVerifiedByName: meName(), payVerifiedAt: serverTimestamp() }));
  audit(b, `GCash payment verified, ref ${x.payRef}: ${groups.map((g) => `Court ${g[0]!.court} ${g[0]!.date} ${hourLabel(g[0]!.hour)}`).join("; ")} (${x.customerName})`, null, "booking", "booking", x.group ?? x.id);
  send(b, "Verification");
  return groups;
}
function demoVerify(L: Slot[]) {
  const ids = new Set(L.map((s) => s.id)), up = (s: Slot): Slot => (ids.has(s.id) ? { ...s, status: "reserved", payVerifiedAt: { seconds: Date.now() / 1000, nanoseconds: 0 }, payVerifiedByName: meName() } : s);
  useBK.setState((s) => ({ pending: s.pending.filter((g) => !ids.has(g[0]!.id)), days: Object.fromEntries(Object.entries(s.days).map(([d, m]) => [d, Object.fromEntries(Object.entries(m).map(([k, x]) => [k, up(x)]))])) }));
}
/** Every court-hour saved with this reference. References saved before they were cleaned are matched as typed. */
export async function findPayRef(payRef: string): Promise<Slot[]> {
  if (useBK.getState().demo) return Object.values(useBK.getState().days).flatMap((m) => Object.values(m));
  const s = await getDocs(query(col(T(), "courtBookings"), where("payRef", "in", [...new Set([payRef, cleanRef(payRef)])])));
  return s.docs.map((d) => ({ ...(d.data() as Slot), id: d.id }));
}
/** Lowest price of an active court-rental product: what an hour of court time is worth. 0 when there is none. */
export function courtRate(): number {
  const P = useLive.getState().products.filter((p) => isCourtRentalName(p.name) && p.active !== false).map((p) => p.price);
  return P.length ? Math.min(...P) : 0;
}
/** Cancel a reservation or decline an online request: frees the slot and keeps a bookingLost record, in one batch. */
export function drop(L: Slot[], kind: "cancelled" | "declined", reason: string | null) {
  const b = writeBatch(db), x = L[0]!, why = kind === "declined" ? "online booking declined" : "reservation cancelled", docs = lostDocs(L, kind, reason, new Date(), courtRate());
  if (useBK.getState().demo) return demoDrop(L, docs);
  docs.forEach((d) => b.set(doc(col(T(), "bookingLost")), { ...d, at: serverTimestamp(), by: me(), byName: meName() }));
  L.forEach((s) => bkDel(b, s.id, s));
  if (x.coachId) { if (kind === "declined") b.set(copyRef(x.group ?? x.id), { coachStatus: "declined", answeredBy: "staff", answeredByName: meName(), answeredAt: serverTimestamp(), declineReason: reason }, { merge: true }); else b.delete(copyRef(x.group ?? x.id)); }
  flagStale(b, x.date);
  audit(b, `${why}: Court ${x.court} ${x.date} ${hourLabel(x.hour)} (${x.customerName ?? "walk-in"})${reason ? `, reason: ${reason}` : ""}`, null, "booking", "booking", x.group ?? x.id);
  send(b, "Booking");
}
function demoDrop(L: Slot[], docs: LostDoc[]) {
  const ids = new Set(L.map((s) => s.id));
  useBK.setState((s) => ({ lost: [...(s.lost ?? []), ...docs], pending: s.pending.filter((g) => !ids.has(g[0]!.id)),
    days: Object.fromEntries(Object.entries(s.days).map(([d, m]) => [d, Object.fromEntries(Object.entries(m).filter(([k]) => !ids.has(k)))])) }));
}
/** Marks (or clears) every court-hour of a booking as a no-show. The slot stays: it was paid or held, just not played. */
function setNoShow(L: Slot[], on: boolean) {
  const x = L[0]!, P = noShowPatch(L, on, me(), meName(), useBK.getState().demo ? { seconds: Date.now() / 1000, nanoseconds: 0 } : serverTimestamp());
  if (useBK.getState().demo) {
    const m = new Map(P.map((p) => [p.id, p.patch]));
    useBK.setState((s) => ({ days: Object.fromEntries(Object.entries(s.days).map(([d, r]) => [d, Object.fromEntries(Object.entries(r).map(([k, v]) => [k, m.has(k) ? { ...v, ...m.get(k) } : v]))])) }));
    return;
  }
  const b = writeBatch(db);
  P.forEach((p) => b.update(ref(T(), "courtBookings", p.id), p.patch));
  flagStale(b, x.date);
  audit(b, `booking ${on ? "no-show" : "no-show undone"}: Court ${x.court} ${x.date} ${hourLabel(x.hour)} (${x.customerName ?? "walk-in"})`, null, "booking", "booking", x.group ?? x.id);
  send(b, "No-show");
}
export const markNoShow = (L: Slot[]) => setNoShow(L, true);
export const undoNoShow = (L: Slot[]) => setNoShow(L, false);
/** Someone wanted court time that wasn't free. Kept as demand you couldn't serve. */
export function logTurnedAway(r: { date: string; hour: number; courts: number; name: string | null; source: "walk-in" | "phone" }) {
  const d: LostDoc = { kind: "turned_away", date: r.date, dateKey: r.date.replaceAll("-", ""), hour: r.hour, hours: 1, court: null, courts: r.courts, customerId: null, customerName: r.name?.trim() || null,
    source: r.source, reason: null, leadHours: leadOf(r.date, r.hour, new Date()), value: courtRate() * r.courts, orderId: null };
  if (useBK.getState().demo) { useBK.setState((s) => ({ lost: [...(s.lost ?? []), d] })); return; }
  const b = writeBatch(db);
  b.set(doc(col(T(), "bookingLost")), { ...d, at: serverTimestamp(), by: me(), byName: meName() });
  flagStale(b, r.date);
  audit(b, `turned away: ${r.courts} court${r.courts > 1 ? "s" : ""} ${r.date} ${hourLabel(r.hour)} (${d.customerName ?? r.source})`, null, "booking", "bookingLost", r.date);
  send(b, "Turned away");
}
export function saveSchedule(s: Schedule) {
  if (useBK.getState().demo) return void useBK.setState({ schedule: s });
  const b = writeBatch(db);
  b.set(ref(T(), "settings", "public"), { schedule: s }, { merge: true });
  audit(b, "court schedule changed", null, "booking", "settings", "public");
  send(b, "Schedule");
}
/** Keeps settings/public (read by the booking page) in step with the venue settings (V1 pubSync). Managers only. */
export function syncPublic() {
  const st = useLive.getState().settings, p = useBK.getState().pub;
  // both must have loaded, or the defaults (4 courts, no name) would overwrite the real values
  if (!isMgr() || useBK.getState().demo || st === useLive.getInitialState().settings || p === useBK.getInitialState().pub) return;
  const v = { venueName: (st.venueName as string) || useSession.getState().branding?.name || null, gcashQrUrl: (st.gcashQrUrl as string) || null, gcashName: st.gcashName || null, gcashNumber: st.gcashNumber || null, courtCount: nCourts(), bookingNote: (st.bookingNote as string) || null };
  if (Object.entries(v).every(([k, x]) => (p[k] ?? null) === x)) return;
  const b = writeBatch(db); b.set(ref(T(), "settings", "public"), v, { merge: true }); b.commit().catch(() => {});
}
export const docRef = (id: string) => doc(col(T(), "courtBookings"), id);
