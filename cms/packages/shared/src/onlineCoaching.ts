import { coachKey, slotIds } from "./bookings";
import { cleanRef } from "./bookingPay";
import type { OnlineContact } from "./onlineBooking";

export interface OnlineCoachingRequest { date: string; hour: number; hours: number; court: number; coachId: string; coachName: string; product: string; productId: string; price: number; contact: OnlineContact; gcashRef: string | null; auto: boolean }

const groupId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");

/**
 * Documents of one online coaching request: the court-hours (pending, like court rental), court and coach busy entries, and the coach-safe copy.
 * In the coach's auto-accept hours the coach side is confirmed at once; otherwise the coach accepts. The caller adds createdAt.
 */
export function onlineCoachingDocs(r: OnlineCoachingRequest) {
  const group = groupId(), c = r.contact, ids = slotIds(r.date, r.hour, r.court, r.hours), cs = r.auto ? "accepted" : "pending";
  const slots = ids.map((id, i) => ({
    id,
    busy: { date: r.date, hour: r.hour + i, court: r.court },
    booking: { date: r.date, hour: r.hour + i, start: r.hour, hours: r.hours, court: r.court, group, kind: "coaching", status: "pending", source: "online",
      product: r.product, productId: r.productId, packageId: r.productId, coachId: r.coachId, coachName: r.coachName, coach: r.coachName,
      coachStatus: cs, coachAnsweredBy: r.auto ? "auto" : null, coachAnsweredByName: null,
      price: r.price, customerName: c.name.trim(), phone: c.phone.trim(), email: c.email?.trim() ?? "", note: c.note?.trim() || null,
      payPref: r.gcashRef ? "gcash" : "venue", payRef: r.gcashRef ? cleanRef(r.gcashRef).slice(0, 40) : null, payTotal: r.gcashRef ? r.price : null, orderId: null, orderNo: null },
  }));
  const coachBusy = ids.map((_, i) => ({ id: coachKey(r.date, r.hour + i, r.coachId), data: { date: r.date, hour: r.hour + i, coachId: r.coachId } }));
  // public can't know the coach's pay: 0 here; staff tools and the coach's own profile supply it
  const coachCopy = { coachId: r.coachId, date: r.date, hour: r.hour, hours: r.hours, court: r.court, slots: ids, product: r.product, clientName: c.name.trim(), note: c.note?.trim() || null,
    coachStatus: cs, answeredBy: r.auto ? "auto" : null, answeredByName: null, answeredAt: null, declineReason: null, payRate: 0 };
  return { group, slots, coachBusy, coachCopy };
}
