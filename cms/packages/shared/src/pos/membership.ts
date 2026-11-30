/** Membership, ported from V1 js/membership.js. Dates are Manila "YYYY-MM-DD"; a period includes both days. */
import { isoPlus, planEnd } from "../dates";
import type { Account } from "./accounts";
import type { CartLine, MenuItem } from "./cart";

export interface MemberSettings { membershipEnabled?: boolean; memberIdPrefix?: string; memberGraceDays?: number; memberExpiringDays?: number }
export type MemStatus = "none" | "active" | "soon" | "grace" | "expired";
export const MEM_CAT = "membership";

export const graceDays = (s: MemberSettings) => Math.max(0, Math.round(s.memberGraceDays ?? 3));
export const soonDays = (s: MemberSettings) => Math.max(1, Math.round(s.memberExpiringDays ?? 7));
export const memIdOf = (s: MemberSettings, no: number) => (s.memberIdPrefix ?? "PM-") + String(no).padStart(5, "0");

export function memStatus(c: Pick<Account, "memberId" | "expiresOn"> | null | undefined, s: MemberSettings, today: string): MemStatus {
  if (!c?.memberId || !c.expiresOn) return "none";
  if (today <= c.expiresOn) return isoPlus(today, soonDays(s)) >= c.expiresOn ? "soon" : "active";
  return today <= isoPlus(c.expiresOn, graceDays(s)) ? "grace" : "expired";
}
export const MEM_LABEL: Record<MemStatus, string> = { active: "Active", soon: "Expiring soon", grace: "Grace period", expired: "Expired", none: "Not a member" };
export const memberPriced = (c: Pick<Account, "memberId" | "expiresOn"> | null | undefined, s: MemberSettings, today: string) =>
  ["active", "soon", "grace"].includes(memStatus(c, s, today));
export const nextStart = (c: Pick<Account, "expiresOn">, today: string) => (c.expiresOn && c.expiresOn >= today ? isoPlus(c.expiresOn, 1) : today);

/** Applies or removes member prices (blank memberPrice = regular, 0 = free). Override and plan lines are left alone. */
export function priceLines(items: CartLine[], prods: Pick<MenuItem, "id" | "memberPrice">[], c: Pick<Account, "memberId" | "expiresOn"> | null, s: MemberSettings, today: string): CartLine[] {
  const on = !!c && memberPriced(c, s, today);
  return items.map((l) => {
    if (l.ov || l.plan) return l;
    const mp = prods.find((p) => p.id === l.productId)?.memberPrice;
    if (on && mp != null) return { ...l, srp: l.srp ?? l.unitPrice, unitPrice: mp, memberId: c!.memberId };
    if (l.srp != null) { const { srp, memberId: _m, ...rest } = l; return { ...rest, unitPrice: srp }; }
    return l;
  });
}
export const savingsOf = (items: CartLine[]) => items.reduce((s, l) => s + (l.srp != null ? (l.srp - l.unitPrice) * l.qty : 0), 0);

export interface Period { start: string; end: string; planId: string; planName: string; lengthN: number; lengthUnit: "months" | "days"; price: number; renewal: boolean }
/** Pure part of V1 memWrites: the periods an order buys (back to back) and the customer fields to save. */
export function membershipPeriods(c: Pick<Account, "id" | "name" | "memberId" | "memberNo" | "expiresOn" | "memberStart">, items: CartLine[], s: MemberSettings, today: string, nextNo: () => number) {
  const L = items.filter((l) => l.plan);
  let id = c.memberId, no = c.memberNo, exp = c.expiresOn ?? null, first: string | null = null;
  let newMemberNo: number | null = null;
  if (L.length && !id) { no = nextNo(); id = memIdOf(s, no); newMemberNo = no; }
  const periods: Period[] = [];
  L.forEach((l, li) => {
    for (let i = 0; i < l.qty; i++) {
      const start = exp && exp >= today ? isoPlus(exp, 1) : today, end = planEnd(start, l.plan!.n, l.plan!.u);
      periods.push({ start, end, planId: l.plan!.id, planName: l.name, lengthN: l.plan!.n, lengthUnit: l.plan!.u, price: l.unitPrice, renewal: !!c.memberId || i > 0 || li > 0 });
      first ??= start; exp = end;
    }
  });
  const last = L[L.length - 1];
  return {
    periods, newMemberNo,
    customer: L.length ? { isMember: true, memberId: id!, memberNo: no!, planId: last!.plan!.id, planName: last!.name, expiresOn: exp!, memberStart: c.memberStart || first! } : null,
  } as { periods: Period[]; newMemberNo: number | null; customer: { isMember: true; memberId: string; memberNo: number; planId: string; planName: string; expiresOn: string; memberStart: string } };
}
