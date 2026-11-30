/** Court time that didn't turn into play: cancelled, declined or turned away (bookingLost docs). */
import { pad2 } from "./bookings";
import { todayISO } from "./dates";

export type LostKind = "cancelled" | "declined" | "turned_away";
export type LostSource = "walk-in" | "online" | "phone";
export interface LostDoc {
  kind: LostKind; date: string; dateKey: string; hour: number; hours: number; court: number | null; courts?: number;
  customerId: string | null; customerName: string | null; source: LostSource; reason: string | null;
  /** Hours from now to the start; negative when it already started. */ leadHours: number;
  /** What the time would have earned, centavos. */ value: number; orderId: string | null;
}
export interface SlotLike { id?: string; date: string; hour: number; court: number; group?: string | null; customerId?: string | null; customerName?: string | null; source?: string | null; orderId?: string | null }

export const CANCEL_REASONS = ["Rain", "Customer cancelled", "Double booking", "Other"] as const;
/** Hours from `now` until `date` at `hour`, Manila time, to 1 decimal. */
export const leadOf = (date: string, hour: number, now: Date) => Math.round((Date.parse(`${date}T${pad2(hour)}:00:00+08:00`) - now.getTime()) / 360_000) / 10;
export const isLate = (d: Pick<LostDoc, "kind" | "leadHours">) => d.kind === "cancelled" && d.leadHours < 24;

/** One doc per run: the same booking, court and date, with consecutive hours. */
export function lostDocs(L: SlotLike[], kind: LostKind, reason: string | null, now: Date, rate: number): LostDoc[] {
  const sorted = [...L].sort((a, b) => (a.group ?? a.id ?? "").localeCompare(b.group ?? b.id ?? "") || a.date.localeCompare(b.date) || a.court - b.court || a.hour - b.hour);
  const runs: SlotLike[][] = [];
  for (const s of sorted) {
    const r = runs[runs.length - 1], p = r?.[r.length - 1];
    if (p && (p.group ?? p.id) === (s.group ?? s.id) && p.date === s.date && p.court === s.court && p.hour + 1 === s.hour) r!.push(s); else runs.push([s]);
  }
  return runs.map((r) => {
    const x = r[0]!;
    return { kind, date: x.date, dateKey: x.date.replaceAll("-", ""), hour: x.hour, hours: r.length, court: x.court, customerId: x.customerId ?? null, customerName: x.customerName ?? null,
      source: x.source === "online" ? "online" : "walk-in", reason: reason || null, leadHours: leadOf(x.date, x.hour, now), value: rate * r.length, orderId: x.orderId ?? null };
  });
}

export interface NoShow { at: unknown; by: string; byName: string | null }
/** One patch per court-hour; `on: false` clears the mark. `at` defaults to now (the app passes serverTimestamp()). */
export const noShowPatch = (L: { id: string }[], on: boolean, by: string, byName: string | null, at: unknown = new Date()) =>
  L.map((x) => ({ id: x.id, patch: { noShow: on ? ({ at, by, byName } as NoShow) : null } }));
/** A booking can be marked a no-show once its start has passed; pending requests can't. */
export const canNoShow = (x: { date: string; hour: number; status?: string | null }, now: Date) => x.status !== "pending" && now.getTime() >= Date.parse(`${x.date}T${pad2(x.hour)}:00:00+08:00`);
/** Undo is allowed the same Manila day the mark was made. */
export const canUndoNoShow = (at: Date, now: Date) => todayISO(at) === todayISO(now);