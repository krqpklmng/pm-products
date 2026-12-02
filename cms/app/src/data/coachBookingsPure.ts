import { autoAcceptAt, type AvailSeries, type CoachStatus } from "@pm/shared";

/** Keys of coachBookings/{group}: must match coachCopyKeys() in firestore.rules. */
export const COACH_COPY_KEYS = ["coachId", "date", "hour", "hours", "court", "slots", "product", "clientName", "note", "coachStatus", "answeredBy", "answeredByName", "answeredAt", "declineReason", "fee", "createdAt"] as const;

export interface CoachCopy { coachId: string; date: string; hour: number; hours: number; court: number; slots: string[]; product: string; clientName: string; note: string | null; coachStatus: CoachStatus; answeredBy: string | null; answeredByName: string | null; answeredAt: unknown; declineReason: string | null; /** the coach fee for this booking; copies made before packages had a fee have payRate (per hour) instead */ fee?: number; payRate?: number }
type SlotLike = { id: string; date: string; hour: number; court: number; coachId?: string | null; product?: string; customerName?: string | null; note?: string | null; coachStatus?: CoachStatus; coachAnsweredBy?: string | null; coachAnsweredByName?: string | null; coachFee?: number | null };

/** What the coach may see of one booking (all its court-hours): no price, phone, email or payment. null when no coach. fallbackFee: for bookings saved before they carried coachFee. */
export function coachCopy(slots: SlotLike[], fallbackFee: number): CoachCopy | null {
  const L = [...slots].sort((a, b) => a.hour - b.hour), x = L[0];
  if (!x?.coachId) return null;
  return { coachId: x.coachId, date: x.date, hour: x.hour, hours: L.length, court: x.court, slots: L.map((s) => s.id), product: x.product ?? "Coaching", clientName: x.customerName ?? "Walk-in", note: x.note ?? null,
    coachStatus: x.coachStatus ?? "pending", answeredBy: x.coachAnsweredBy ?? null, answeredByName: x.coachAnsweredByName ?? null, answeredAt: null, declineReason: null, fee: x.coachFee ?? fallbackFee };
}

/** Coach status after a move: unchanged time and coach stays accepted; else accepted only in auto-accept hours or when a manager approves for the coach. */
export function moveResetsCoach(prev: { date: string; hour: number; coachId: string }, next: { date: string; hour: number; coachId: string }, hours: number, series: AvailSeries[], managerApproved: boolean): CoachStatus {
  if (prev.date === next.date && prev.hour === next.hour && prev.coachId === next.coachId) return "accepted";
  if (managerApproved) return "accepted";
  return autoAcceptAt(series.filter((s) => s.coachId === next.coachId), next.date, next.hour, hours) ? "accepted" : "pending";
}

/**
 * Field changes for an answer. Accept never touches the booking's own status (payment checks and staff approval stay as they are).
 * Decline only marks it: the booking, its held hours and the customer's contact stay until staff decline or move it in Court Bookings.
 */
export function answerPatches(accept: boolean, by: { uid: string; name: string | null; staff: boolean }, reason: string | null) {
  const coachStatus: CoachStatus = accept ? "accepted" : "declined", who = by.staff ? "staff" : by.uid;
  return {
    slot: { coachStatus, coachAnsweredBy: who, coachAnsweredByName: by.name },
    copy: { coachStatus, answeredBy: who, answeredByName: by.name, declineReason: accept ? null : reason },
  };
}

/**
 * What to charge and pay for a coaching booking rung up at the POS. Always the menu's package price and coach fee:
 * price and coachFee on a court booking can come from the public page and aren't trusted. A package without a fee
 * (sold before coach fees) keeps the coach's old hourly rates.
 */
export function coachingCharge(_slot: { price?: number | null; coachFee?: number | null }, p: { price: number; coachFee?: number | null }, coach: { clientRate?: number; payRate?: number } | undefined, hours: number) {
  if (p.coachFee != null) return { unitPrice: p.price, fee: p.coachFee };
  return { unitPrice: p.price + (coach?.clientRate ?? 0) * hours, fee: (coach?.payRate ?? 0) * hours };
}
