/** Today analytics: the day's numbers and the rules behind its live insights. Pure, so every insight can be tested. */
import { lineShare, streamOf } from "./analytics";
import { hourLabel } from "./bookings";
import { peso } from "./money";
import type { ClubSession } from "./pos/openplay";

interface TLine { name?: string; productId?: string; qty?: number; lineTotal?: number; unitPrice?: number; pkg?: { name: string }[]; booking?: { kind?: string }; plan?: unknown }
interface TOrder { status: string; total?: number; subtotal?: number; openPlay?: unknown; items?: TLine[] }
interface TSlot { session: string; cid?: string | null; name?: string; payMethod?: string; settled?: boolean; label?: string }
interface TLimit { cap: number; day: string; title: string; hour: number; start: string }

export interface TodaySession { code: string; title: string; hour: number | null; start: string | null; cap: number | null; clients: number; paid: number; unpaid: number; free: number; over: number; confirmed: number | null; waitlisted: number; sales: number }

/** Hours since midnight in Manila, for example 17.5 at 5:30 PM. */
export const manilaHour = (ms: number) => (((ms + 8 * 3_600_000) % 86_400_000) / 3_600_000);

/** Session code of an Open Play order: its own field, or the middle of its slot key ({dateKey}_{session}_{player}). */
export const opSessionOf = (op: unknown): string | null => {
  const o = op as { session?: string; key?: string } | null | undefined;
  return o?.session ?? o?.key?.split("_")[1] ?? null;
};
const countOf = (s: string | undefined, what: string) => { const m = s?.match(new RegExp(`(\\d+)\\s+${what}`)); return m ? Number(m[1]) : null; };

/** Today's Open Play sessions. A session is today's when Reclub or its saved limit says so, or when neither knows it and it was paid today.
 *  `slots` may hold players who paid on an earlier day for today's session. */
export function todaySessions(i: { dateKey: string; sessions: ClubSession[]; limits: Record<string, TLimit>; slots: TSlot[]; orders: TOrder[] }): TodaySession[] {
  const day = (c: string) => i.sessions.find((s) => s.code === c)?.day ?? i.limits[c]?.day ?? i.dateKey;
  const codes = new Set([...i.sessions.map((s) => s.code), ...Object.keys(i.limits), ...i.slots.map((s) => s.session)].filter((c) => c && day(c) === i.dateKey));
  return [...codes].map((code): TodaySession => {
    const s = i.sessions.find((x) => x.code === code), l = i.limits[code], L = i.slots.filter((x) => x.session === code);
    const free = L.filter((x) => x.payMethod === "voucher").length, unpaid = L.filter((x) => x.payMethod === "charge" && !x.settled).length, cap = l?.cap ?? null;
    return { code, title: s?.title ?? l?.title ?? L[0]?.label ?? code, hour: s?.hour ?? l?.hour ?? null, start: s?.start ?? l?.start ?? null, cap, clients: L.length, free, unpaid, paid: L.length - free - unpaid,
      over: cap == null ? 0 : Math.max(0, L.length - cap), confirmed: countOf(s?.counts, "Confirmed"), waitlisted: countOf(s?.counts, "Waitlisted") ?? 0,
      sales: i.orders.filter((o) => o.status !== "void" && o.openPlay && opSessionOf(o.openPlay) === code).reduce((a, o) => a + (o.total ?? 0), 0) };
  }).sort((a, b) => (a.start ?? "9").localeCompare(b.start ?? "9") || a.title.localeCompare(b.title));
}

export interface SoldItem { name: string; productId: string | null; qty: number; sales: number }
/** Store items sold. Court time, coaching, Open Play and membership plans are not products. */
export function productsSold(orders: TOrder[]): SoldItem[] {
  const m: Record<string, SoldItem> = {};
  orders.filter((o) => o.status !== "void").forEach((o) => (o.items ?? []).forEach((l) => {
    if (l.plan || streamOf(o, l) !== "store") return;
    const it = (m[l.productId ?? l.name ?? "?"] ??= { name: l.name ?? "?", productId: l.productId ?? null, qty: 0, sales: 0 });
    it.qty += l.qty ?? 1; it.sales += Math.round(lineShare(o, l));
  }));
  return Object.values(m).sort((a, b) => b.qty - a.qty || b.sales - a.sales);
}

export interface Pace { usualNow: number; usualDay: number; projected: number | null; days: number }
/** Today against earlier days of the same weekday. Days without sales (closed) don't count, and it needs two to compare. */
export function salesPace(today: number, nowHour: number, past: { hour: number; total: number }[][]): Pace | null {
  const D = past.filter((d) => d.some((x) => x.total > 0));
  if (D.length < 2) return null;
  const avg = (f: (x: { hour: number; total: number }) => boolean) => Math.round(D.reduce((s, d) => s + d.filter(f).reduce((a, x) => a + x.total, 0), 0) / D.length);
  const usualNow = avg((x) => x.hour <= nowHour), usualDay = avg(() => true);
  // too early in the day, a single sale would swing the estimate
  const ok = usualDay > 0 && usualNow >= usualDay * 0.15;
  return { usualNow, usualDay, days: D.length, projected: ok ? Math.round(today + (usualDay - usualNow) * Math.min(2, Math.max(0.5, today / usualNow))) : null };
}

export type InsightKind = "act" | "collect" | "stock" | "check" | "idea" | "good";
export const INSIGHT_LABEL: Record<InsightKind, string> = { act: "Act now", collect: "Collect", stock: "Stock", check: "Check", idea: "Opportunity", good: "Good news" };
export interface Insight { id: string; kind: InsightKind; title: string; detail: string }
export interface InsightInput {
  now: number; weekday: string; open: number; close: number; sales: number; pace: Pace | null; sessions: TodaySession[]; unpaidOther: { amount: number; count: number };
  products: (SoldItem & { stock: number | null })[]; freeByHour: { hour: number; free: number; cap: number }[]; pendingOnline: number; voids: { count: number; amount: number }; received: number; expenses: number;
}
const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
const ORDER: InsightKind[] = ["act", "collect", "stock", "check", "good", "idea"];
/** An Open Play session is treated as over four hours after it starts. */
const SESSION_HOURS = 4;

/** What an attentive manager would point out right now, most urgent first. */
export function todayInsights(i: InsightInput): Insight[] {
  const out: Insight[] = [], add = (id: string, kind: InsightKind, title: string, detail: string) => out.push({ id, kind, title, detail });
  const h = manilaHour(i.now), closed = h >= i.close;
  for (const s of i.sessions) {
    const start = s.start ? Date.parse(s.start) : NaN, over = start + SESSION_HOURS * 3_600_000 <= i.now, hrsTo = (start - i.now) / 3_600_000;
    if (s.over) add(`over-${s.code}`, over ? "check" : "act", `${s.title} ${over ? "ran" : "is"} ${s.over} over its slots`, `${s.clients} clients for ${s.cap} slots. ${over ? "Plan an extra session or a higher limit next time." : "Expect longer waits, so stop adding players."}`);
    if (s.unpaid) add(`pay-${s.code}`, "collect", `${n(s.unpaid, "player")} not paid in ${s.title}`, over ? "The session is over. Message them before they forget." : "It is easiest to collect while they are at the venue.");
    if (!over && s.cap != null && s.waitlisted > 0) add(`wait-${s.code}`, "idea", `${n(s.waitlisted, "player is", "players are")} waiting for ${s.title}`, `${s.confirmed ?? s.cap} confirmed for ${s.cap} slots. Can you open another court or session?`);
    const booked = Math.max(s.clients, s.confirmed ?? 0);
    if (s.cap != null && !s.waitlisted && hrsTo > 0 && hrsTo <= 6 && booked < s.cap * 0.75) add(`low-${s.code}`, "idea", `${s.title} still has ${n(s.cap - booked, "slot")}`, `${booked} of ${s.cap} taken. Post it now while there is time.`);
  }
  if (i.pendingOnline) add("online", "act", `${n(i.pendingOnline, "online booking")} waiting`, "Approve or decline them in Court Bookings so the courts aren't held.");
  if (i.unpaidOther.amount > 0) add("unpaid", "collect", `${peso(i.unpaidOther.amount)} from today is not paid yet`, `${n(i.unpaidOther.count, "order")} charged to accounts, outside Open Play.`);
  const hrs = Math.max(1, h - i.open), left = Math.max(0, i.close - h);
  i.products.filter((p) => p.stock != null && p.qty > 0).forEach((p) => {
    if (p.stock! <= 0) add(`out-${p.productId}`, "stock", `${p.name} is out of stock`, `${p.qty} sold today. Restock before the next session.`);
    else if (!closed && p.qty >= 3 && p.stock! / (p.qty / hrs) < left) add(`low-${p.productId}`, "stock", `${p.name} may run out today`, `${p.stock} left, selling about ${(p.qty / hrs).toFixed(1)} an hour, ${Math.ceil(left)} hours to closing.`);
  });
  if (i.voids.count >= 3 || (i.voids.amount > 0 && i.voids.amount > i.sales * 0.05)) add("voids", "check", `${n(i.voids.count, "order")} voided today`, `Worth ${peso(i.voids.amount)}. See the reasons in Orders.`);
  if (i.expenses > 0 && i.expenses > i.received * 0.5) add("exp", "check", i.expenses > i.received ? "Expenses are higher than money received" : "Expenses are over half of money received", `${peso(i.expenses)} out, ${peso(i.received)} in.`);
  if (i.pace && i.pace.usualNow > 0 && i.pace.projected != null) {
    const d = Math.round(((i.sales - i.pace.usualNow) / i.pace.usualNow) * 100), end = closed ? `A usual ${i.weekday} ends at ${peso(i.pace.usualDay)}.` : `At this pace today closes near ${peso(i.pace.projected)}.`;
    if (d >= 10) add("ahead", "good", `${d}% ahead of a usual ${i.weekday}`, end);
    else if (d <= -10) add("behind", "check", `${-d}% behind a usual ${i.weekday}`, end);
  }
  if (!closed) {
    const ahead = i.freeByHour.filter((x) => x.hour > h), f = ahead.reduce((s, x) => s + x.free, 0), c = ahead.reduce((s, x) => s + x.cap, 0);
    if (c >= 4 && f / c >= 0.5) add("free", "idea", `${f} of ${c} court hours are still free`, "From the next hour to closing. Post them while players can still come.");
  }
  let best: [number, number] | null = null, from: number | null = null;
  for (const x of [...i.freeByHour.filter((y) => y.hour + 1 <= h), null]) {
    const empty = !!x && x.cap > 0 && x.free === x.cap;
    if (empty && from == null) from = x.hour;
    const to = x ? x.hour : Math.min(i.close, Math.floor(h));
    if (!empty && from != null) { if (!best || to - from > best[1] - best[0]) best = [from, to]; from = null; }
  }
  if (best && best[1] - best[0] >= 2) add("idle", "idea", `No courts booked from ${hourLabel(best[0])} to ${hourLabel(best[1])}`, "Try a lower rate or a short clinic in those hours.");
  const top = i.products[0];
  if (top && top.qty >= 5) add("top", "good", `${top.name} is today's best seller`, `${top.qty} sold, ${peso(top.sales)}.`);
  if (!i.sales && !out.length) add("none", "idea", "No sales yet today", "Insights will show here as sales and bookings come in.");
  return out.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}
