import { blockedFor, isFree, pad2, slotId, slotIds, hoursOf, type Schedule } from "./bookings";
import { cleanRef } from "./bookingPay";

export interface OnlineContact { name: string; phone: string; email?: string; note?: string }
export interface OnlineRequest { date: string; runs: { court: number; hour: number; hours: number }[]; price: number | null; contact: OnlineContact; gcashRef: string | null }

/** Message for the first contact detail that needs fixing, or "". */
export function contactError(f: OnlineContact): string {
  const name = f.name.trim(), email = f.email?.trim() ?? "";
  if (name.length < 2) return "Enter your name.";
  if (name.length > 99) return "Shorten your name to 99 characters.";
  if (!/^[0-9+\s-]{7,19}$/.test(f.phone.trim())) return "Enter a mobile number we can text.";
  if (email && (email.length > 119 || !/^\S+@\S+\.\S+$/.test(email))) return "Check the email address, or leave it blank.";
  return "";
}
export const gcashRefOk = (ref: string) => cleanRef(ref).length >= 6;

const groupId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");

/** Documents of one online request (V1 book.html contract). Each court run is its own booking, so staff can approve or move it alone. The caller adds createdAt. */
export function onlineBookingDocs(r: OnlineRequest) {
  const total = r.runs.reduce((n, x) => n + x.hours, 0), c = r.contact;
  return r.runs.flatMap((run) => {
    const group = groupId();
    return slotIds(r.date, run.hour, run.court, run.hours).map((id, i) => ({
      id,
      busy: { date: r.date, hour: run.hour + i, court: run.court },
      booking: { date: r.date, hour: run.hour + i, start: run.hour, hours: run.hours, court: run.court, group, kind: "rental", status: "pending", source: "online",
        product: "Court Rental", price: r.price, customerName: c.name.trim(), phone: c.phone.trim(), email: c.email?.trim() ?? "", note: c.note?.trim() || null,
        payPref: r.gcashRef ? "gcash" : "venue", payRef: r.gcashRef ? cleanRef(r.gcashRef).slice(0, 40) : null, payTotal: r.gcashRef && r.price ? r.price * total : null, orderId: null, orderNo: null },
    }));
  });
}

export interface OnlineSlot { court: number; hour: number; state: "free" | "taken" | "event" | "past"; reason: string | null }
/** Every court-hour of a date as a customer sees it. */
export function onlineSlots(i: { sch: Schedule; taken: Set<string>; date: string; courts: number; today: string; hourNow: number }): OnlineSlot[] {
  return hoursOf(i.sch).flatMap((hour) => Array.from({ length: i.courts }, (_, k): OnlineSlot => {
    const court = k + 1, reason = blockedFor(i.sch, i.date, hour, 1, court);
    if (i.date < i.today || (i.date === i.today && hour <= i.hourNow)) return { court, hour, state: "past", reason: null };
    if (i.taken.has(slotId(i.date, hour, court))) return { court, hour, state: "taken", reason: null };
    if (reason) return { court, hour, state: "event", reason };
    return { court, hour, state: isFree({ sch: i.sch, taken: i.taken, override: false, date: i.date, hour, court, hours: 1 }) ? "free" : "taken", reason: null };
  }));
}
export const localDay = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
