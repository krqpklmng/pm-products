/** Coach sessions from orders and the fee owed per session: the package coach fee × qty (old lines: pay per hour × hours × qty). */
import { peso } from "./money";
import type { LineCoach } from "./pos/cart";

interface Line { lineId?: string; name?: string; qty?: number; unitPrice?: number; origPrice?: number; lineTotal?: number; ov?: unknown; coach?: LineCoach; booking?: { id?: string; date: string; hour: number; hours?: number } }
interface Ord { id: string; orderNo?: string; dateKey: string; status: string; customerName?: string | null; subtotal?: number; total?: number; discount?: { reason?: string } | null; items: Line[] }
export interface CoachSession { key: string; orderId: string; orderNo: string; coachId: string; coachName: string; date: string; hour: number | null; hours: number; qty: number; client: string; product: string; fee: number; clientUnpaid: boolean; flag: string; group: string | null }

export const mondayOf = (iso: string) => { const d = new Date(`${iso}T00:00`); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toLocaleDateString("en-CA"); };

const lineAmt = (o: Ord, l: Line) => { const lt = l.lineTotal ?? (l.unitPrice ?? 0) * (l.qty ?? 1); return (o.subtotal ?? 0) > 0 ? (lt * (o.total ?? 0)) / o.subtotal! : o.subtotal == null ? lt : 0; };

/** What the coach earns for one unit of a coaching line. */
export const lineCoachFee = (c: LineCoach) => c.fee ?? (c.payRate ?? 0) * c.hours;

export function coachSessions(orders: Ord[]): CoachSession[] {
  const S: CoachSession[] = [];
  orders.filter((o) => o.status !== "void").forEach((o) => o.items.forEach((l, i) => {
    const c = l.coach; if (!c) return;
    const w = l.booking ? { date: l.booking.date, hour: l.booking.hour } : { date: `${o.dateKey.slice(0, 4)}-${o.dateKey.slice(4, 6)}-${o.dateKey.slice(6, 8)}`, hour: null };
    const hrs = l.booking?.hours || c.hours || 1, q = l.qty ?? 1;
    const list = l.origPrice ?? l.unitPrice ?? 0, paidFor = Math.round(lineAmt(o, l) / q);
    const flag = l.ov ? `Price overridden: ${peso(l.origPrice ?? 0)} → ${peso(l.unitPrice ?? 0)}` : paidFor !== list ? `Client paid ${peso(paidFor)} instead of ${peso(list)}${o.discount?.reason ? ` (${o.discount.reason})` : ""}` : "";
    S.push({ key: `${o.id}:${l.lineId ?? i}`, orderId: o.id, orderNo: o.orderNo ?? "", coachId: c.id, coachName: c.name, date: w.date, hour: w.hour, hours: hrs, qty: q, client: o.customerName || "Walk-in", product: l.name ?? "", fee: (c.fee ?? (c.payRate ?? 0) * hrs) * q, clientUnpaid: o.status === "charged", flag, group: l.booking?.id ?? null });
  }));
  return S;
}
