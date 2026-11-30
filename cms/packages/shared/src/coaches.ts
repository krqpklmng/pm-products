/** Coach sessions from orders and the fee owed per session (V1 sessionsOf / feeOf). */
import { peso } from "./money";
import { isCourtRentalName } from "./bookings";

interface Mod { groupId: string; optionId: string; name: string; priceDelta?: number; forProduct?: string }
interface Line { lineId?: string; name?: string; qty?: number; unitPrice?: number; origPrice?: number; lineTotal?: number; modifiers?: Mod[]; ov?: unknown; note?: string | null;
  pkg?: { productId: string; name: string; price?: number; qty?: number }[]; booking?: { date: string; hour: number; hours?: number } }
interface Ord { id: string; orderNo?: string; dateKey: string; status: string; customerName?: string | null; subtotal?: number; total?: number; discount?: { reason?: string } | null; items: Line[] }
export interface CoachSession { key: string; orderId: string; orderNo: string; coachId: string; coachName: string; date: string; hour: number | null; hours: number; qty: number; client: string; product: string; fee: number; clientUnpaid: boolean; flag: string }

const isCoachMod = (m: Mod, groups: { id: string; name: string }[]) => /coach/i.test(m.name) || /coach/i.test(groups.find((g) => g.id === m.groupId)?.name ?? "");
export const coachOf = (ms: Mod[] | undefined, groups: { id: string; name: string }[]) => (ms ?? []).find((m) => isCoachMod(m, groups)) ?? null;
const sum = <T,>(a: T[], f: (x: T) => number) => a.reduce((s, x) => s + f(x), 0);
export const mondayOf = (iso: string) => { const d = new Date(`${iso}T00:00`); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toLocaleDateString("en-CA"); };

export function coachFee(l: Line, groups: { id: string; name: string }[]) {
  const mp = (ms: Mod[]) => sum(ms, (m) => m.priceDelta ?? 0), q = l.qty ?? 1;
  if (l.pkg?.length) {
    const nonCourt = l.pkg.filter((c) => !isCourtRentalName(c.name)), cf = nonCourt.filter((c) => /coach/i.test(c.name)), use = cf.length ? cf : nonCourt, ids = new Set(use.map((c) => c.productId));
    return (sum(use, (c) => c.price ?? 0) + mp((l.modifiers ?? []).filter((m) => ids.has(m.forProduct ?? "") || (isCoachMod(m, groups) && !m.forProduct)))) * q;
  }
  return ((l.origPrice ?? l.unitPrice ?? 0) + mp(l.modifiers ?? [])) * q;
}
const lineAmt = (o: Ord, l: Line) => { const lt = l.lineTotal ?? (l.unitPrice ?? 0) * (l.qty ?? 1); return (o.subtotal ?? 0) > 0 ? (lt * (o.total ?? 0)) / o.subtotal! : o.subtotal == null ? lt : 0; };
const MON: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
function noteWhen(n?: string | null) {
  const m = /Coach: ([A-Z][a-z]{2}) (\d{1,2}), (\d{4}) · (\d{1,2}) (AM|PM)/.exec(n ?? "");
  if (!m) return null;
  return { date: new Date(+m[3]!, MON[m[1]!]!, +m[2]!).toLocaleDateString("en-CA"), hour: (+m[4]! % 12) + (m[5] === "PM" ? 12 : 0) };
}
export function coachSessions(orders: Ord[], groups: { id: string; name: string }[]): CoachSession[] {
  const S: CoachSession[] = [];
  orders.filter((o) => o.status !== "void").forEach((o) => o.items.forEach((l, i) => {
    const co = coachOf(l.modifiers, groups); if (!co) return;
    const w = l.booking ? { date: l.booking.date, hour: l.booking.hour } : noteWhen(l.note) ?? { date: `${o.dateKey.slice(0, 4)}-${o.dateKey.slice(4, 6)}-${o.dateKey.slice(6, 8)}`, hour: null };
    const hrs = l.booking?.hours || sum((l.pkg ?? []).filter((c) => isCourtRentalName(c.name)), (c) => c.qty || 1) || 1;
    const list = (l.pkg ? sum(l.pkg, (c) => c.price ?? 0) : l.origPrice ?? l.unitPrice ?? 0) + sum(l.modifiers ?? [], (m) => m.priceDelta ?? 0), paidFor = Math.round(lineAmt(o, l) / (l.qty ?? 1));
    const flag = l.ov ? `Price overridden: ${peso(l.origPrice ?? 0)} → ${peso(l.unitPrice ?? 0)}` : paidFor !== list ? `Client paid ${peso(paidFor)} instead of ${peso(list)}${o.discount?.reason ? ` (${o.discount.reason})` : ""}` : "";
    S.push({ key: `${o.id}:${l.lineId ?? i}`, orderId: o.id, orderNo: o.orderNo ?? "", coachId: co.optionId, coachName: co.name, date: w.date, hour: w.hour, hours: hrs, qty: l.qty ?? 1, client: o.customerName || "Walk-in", product: l.name ?? "", fee: coachFee(l, groups), clientUnpaid: o.status === "charged", flag });
  }));
  return S;
}
