/** GCash payments sent with online booking requests. The court-hours are held from the start; staff verify the payment. */
type Time = { seconds: number; nanoseconds: number } | null | undefined;
interface PaySlot { id: string; group?: string | null; payRef?: string | null; createdAt?: unknown }

/** Reference as compared and stored: letters and digits only. */
export const cleanRef = (r?: string | null) => (r ?? "").replace(/[^a-z0-9]/gi, "").toUpperCase();

/** null = nothing to verify here (pay at venue, already paid, or approved before verification existed). */
export function payStage(x: { status: string; payRef?: string | null; payVerifiedAt?: unknown }): "toVerify" | "verified" | null {
  if (!x.payRef) return null;
  return x.status === "pending" ? "toVerify" : x.status === "reserved" && x.payVerifiedAt ? "verified" : null;
}
/** One request can hold several bookings; they are written together, so they share the same time and reference. */
export function sameRequest(a: PaySlot, b: PaySlot): boolean {
  if ((a.group ?? a.id) === (b.group ?? b.id)) return true;
  const x = a.createdAt as Time, y = b.createdAt as Time;
  return !!x && !!y && x.seconds === y.seconds && x.nanoseconds === y.nanoseconds && cleanRef(a.payRef) === cleanRef(b.payRef);
}
/** Court-hours of other requests that used the same reference. */
export function reusedBy<T extends PaySlot>(mine: T[], found: T[]): T[] {
  const ref = cleanRef(mine[0]?.payRef);
  return ref ? found.filter((f) => cleanRef(f.payRef) === ref && !mine.some((m) => m.id === f.id || sameRequest(m, f))) : [];
}
/** How long a request has waited. */
export function waitText(at: unknown, now: number): string {
  const t = at as Time;
  if (!t) return "";
  const min = Math.floor((now - t.seconds * 1000) / 60_000), hr = Math.floor(min / 60), day = Math.floor(hr / 24);
  return min < 1 ? "just now" : min < 60 ? `${min} min` : hr < 24 ? `${hr} hr${hr > 1 ? "s" : ""}` : `${day} day${day > 1 ? "s" : ""}`;
}
