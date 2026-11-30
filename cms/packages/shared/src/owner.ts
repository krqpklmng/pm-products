/** Business Owner tab math: ranges, cutting monthly summaries to exact days, profit after all costs, and each card's rows. */
import { streamOf, zeroStreams, type Stream } from "./analytics";
import { mondayOf } from "./coaches";
import { isoPlus } from "./dates";
import { depreciationIn, loanMonth, type Asset, type Loan } from "./investor";
import { emptyDay, type DayBucket, type MonthSummary } from "./month";
import type { OpReport } from "./openplayReport";

export type OwnerPreset = "today" | "week" | "month" | "last" | "90" | "custom";
export interface Range { from: string; to: string }
export const MAX_CUSTOM_DAYS = 366;
/** Lost-booking and no-show tracking started with phase 1. */
export const TRACKING_FROM = "2026-11-26";

const DAY = 86_400_000;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const rangeDays = (r: Range) => Math.round((ms(r.to) - ms(r.from)) / DAY) + 1;
const daysInMonth = (ym: string) => { const [y, m] = ym.split("-").map(Number) as [number, number]; return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const minD = (a: string, b: string) => (a < b ? a : b), maxD = (a: string, b: string) => (a > b ? a : b);

export function ownerRange(p: OwnerPreset, today: string, custom?: Range): Range {
  if (p === "today") return { from: today, to: today };
  if (p === "week") return { from: mondayOf(today), to: today };
  if (p === "month") return { from: `${today.slice(0, 8)}01`, to: today };
  if (p === "last") { const first = `${today.slice(0, 8)}01`, end = isoPlus(first, -1); return { from: `${end.slice(0, 8)}01`, to: end }; }
  if (p === "90") return { from: isoPlus(today, -89), to: today };
  const from = minD(custom?.from ?? today, today), to = minD(maxD(custom?.to ?? today, from), today);
  return rangeDays({ from, to }) > MAX_CUSTOM_DAYS ? { from: isoPlus(to, -(MAX_CUSTOM_DAYS - 1)), to } : { from, to };
}
/** Same dates a year earlier; Feb 29 becomes Feb 28. */
const yearBack = (d: string) => { const y = `${+d.slice(0, 4) - 1}${d.slice(4)}`; return y.endsWith("-02-29") ? y.replace("-02-29", "-02-28") : y; };
export function compareRanges(r: Range): { before: Range; lastYear: Range } {
  const n = rangeDays(r);
  return { before: { from: isoPlus(r.from, -n), to: isoPlus(r.from, -1) }, lastYear: { from: yearBack(r.from), to: yearBack(r.to) } };
}
/** Months to load: the range, its comparisons, and 12 months before it (first-timers). */
export const loadSpan = (r: Range): Range => { const c = compareRanges(r); return { from: [isoPlus(r.from, -365), c.before.from, c.lastYear.from].reduce(minD), to: r.to }; };

type Pay = "cash" | "gcash" | "card" | "credit" | "other";
export interface RangeTotals {
  days: number; inc: Record<Stream, number>; income: number; orders: number; visits: number;
  collected: Record<Pay, number>;
  cogs: number; exp: Record<string, number>; expTotal: number; /** restock spend */ restock: number;
  /** [weekday 0 = Sunday][hour] */ booked: number[][]; open: number[][]; closed: number[][];
  bookedAll: number; openAll: number;
  lost: { noShow: { n: number; value: number }; late: { n: number; hours: number; value: number }; rain: number; repair: number; full: { n: number; value: number } };
  op: { sessions: number; players: number };
  staff: DayBucket["staff"]; coach: DayBucket["coach"];
}
const grid = () => Array.from({ length: 7 }, () => Array<number>(24).fill(0));

/** Adds up the days from..min(to, today). A month in range that wasn't loaded throws: it is never counted as zero. */
export function sumRange(months: Record<string, MonthSummary>, r: Range, today: string): RangeTotals {
  const t: RangeTotals = {
    days: 0, inc: zeroStreams(), income: 0, orders: 0, visits: 0, collected: { cash: 0, gcash: 0, card: 0, credit: 0, other: 0 },
    cogs: 0, exp: {}, expTotal: 0, restock: 0, booked: grid(), open: grid(), closed: grid(), bookedAll: 0, openAll: 0,
    lost: { noShow: { n: 0, value: 0 }, late: { n: 0, hours: 0, value: 0 }, rain: 0, repair: 0, full: { n: 0, value: 0 } }, op: { sessions: 0, players: 0 }, staff: {}, coach: {},
  };
  const end = minD(r.to, today);
  for (let d = r.from; d <= end; d = isoPlus(d, 1)) {
    const m = months[d.slice(0, 7)];
    if (!m) throw new Error(`Missing month ${d.slice(0, 7)}`);
    t.days++;
    const b: DayBucket = { ...emptyDay(), ...(m.days[d.slice(8, 10)] ?? {}) }, w = new Date(`${d}T00:00:00Z`).getUTCDay();
    for (const [k, v] of Object.entries(b.inc)) { t.inc[k as Stream] += v; t.income += v; }
    t.orders += b.orders; t.visits += b.visits ?? 0;
    for (const [k, v] of Object.entries(b.collected)) t.collected[k as Pay] += v;
    t.cogs += b.cogs; t.restock += b.restock ?? 0; t.expTotal += Object.values(b.exp).reduce((s, x) => s + x, 0);
    for (const [k, v] of Object.entries(b.exp)) t.exp[k] = (t.exp[k] ?? 0) + v;
    for (let h = 0; h < 24; h++) {
      t.booked[w]![h]! += b.booked[h] ?? 0; t.open[w]![h]! += b.open[h] ?? 0; t.closed[w]![h]! += b.closedHour?.[h] ?? 0;
      t.bookedAll += b.booked[h] ?? 0; t.openAll += b.open[h] ?? 0;
    }
    t.lost.noShow.n += b.noShow; t.lost.noShow.value += b.noShowValue ?? 0;
    t.lost.late.n += b.late.n; t.lost.late.hours += b.late.hours; t.lost.late.value += b.late.value;
    t.lost.full.n += b.full.n; t.lost.full.value += b.full.value;
    t.lost.rain += b.closed.rain ?? 0; t.lost.repair += b.closed.repair ?? 0;
    t.op.sessions += b.op.sessions; t.op.players += b.op.players;
    for (const [k, s] of Object.entries(b.staff ?? {})) { const a = (t.staff[k] ??= { sales: 0, orders: 0, voids: 0, voidValue: 0, discounts: 0, discountValue: 0, refunds: 0, refundValue: 0 }); for (const f of Object.keys(a) as (keyof typeof a)[]) a[f] += s[f]; }
    for (const [k, c] of Object.entries(b.coach ?? {})) { const a = (t.coach[k] ??= { sessions: 0, income: 0 }); a.sessions += c.sessions; a.income += c.income; }
  }
  return t;
}

export interface VenueCosts { assets: Asset[]; loans: Loan[]; taxes: { month: string; amount: number }[] }
/** EBITDA and profit after all costs. Monthly costs are split by days in range ÷ days in that month. */
export function profitOf(t: RangeTotals, c: VenueCosts, r: Range) {
  let dep = 0, int = 0, tax = 0;
  for (let ym = r.from.slice(0, 7); ym <= r.to.slice(0, 7); ) {
    const dim = daysInMonth(ym), a = maxD(r.from, `${ym}-01`), b = minD(r.to, `${ym}-${String(dim).padStart(2, "0")}`), f = rangeDays({ from: a, to: b }) / dim;
    dep += depreciationIn(c.assets, ym) * f;
    int += c.loans.reduce((s, l) => s + (loanMonth(l, ym)?.interest ?? 0), 0) * f;
    tax += c.taxes.filter((x) => x.month === ym).reduce((s, x) => s + x.amount, 0) * f;
    const [y, m] = ym.split("-").map(Number) as [number, number]; ym = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  }
  const opCosts = t.cogs + t.expTotal, ebitda = t.income - opCosts, depreciation = Math.round(dep), interest = Math.round(int), taxes = Math.round(tax), net = ebitda - depreciation - interest - taxes;
  return { opCosts, ebitda, depreciation, interest, taxes, net, margin: t.income ? net / t.income : null };
}
export const usePct = (t: RangeTotals) => (t.openAll ? t.bookedAll / t.openAll : null);
export const spendPerVisit = (t: RangeTotals) => (t.visits ? Math.round(t.income / t.visits) : null);
export const pctChange = (a: number, b: number) => (b ? (a - b) / b : null);

const allVisits = (months: Record<string, MonthSummary>) => {
  const out: Record<string, { d: string; spend: number }[]> = {};
  for (const m of Object.values(months)) for (const [id, c] of Object.entries(m.customers ?? {})) (out[id] ??= []).push(...c.visits);
  return out;
};
export function lastSeenOf(months: Record<string, MonthSummary>): Record<string, string> {
  return Object.fromEntries(Object.entries(allVisits(months)).map(([id, v]) => [id, v.reduce((a, x) => maxD(a, x.d), "")]));
}
/** First-timer: earliest visit in `span` is inside the range. Came back: visited before the range too. */
export function playersIn(months: Record<string, MonthSummary>, r: Range, span: Range) {
  let first = 0, back = 0;
  const top: { id: string; visits: number; spend: number }[] = [];
  for (const [id, V] of Object.entries(allVisits(months))) {
    const inR = V.filter((v) => v.d >= r.from && v.d <= r.to);
    if (!inR.length) continue;
    if (V.some((v) => v.d >= span.from && v.d < r.from)) back++; else first++;
    top.push({ id, visits: inR.length, spend: inR.reduce((s, v) => s + v.spend, 0) });
  }
  return { first, back, top: top.sort((a, b) => b.spend - a.spend || b.visits - a.visits).slice(0, 5) };
}
export function cashierRows(t: RangeTotals) {
  const L = Object.entries(t.staff), n = L.length;
  const avg = (f: (s: DayBucket["staff"][string]) => number) => (n ? L.reduce((a, [, s]) => a + f(s), 0) / n : 0);
  const av = avg((s) => s.voids), ad = avg((s) => s.discountValue), ar = avg((s) => s.refundValue), hi = (v: number, a: number) => n > 1 && v > 2 * a;
  return L.map(([name, s]) => ({ name, sales: s.sales, voids: s.voids, discounts: s.discounts, discountValue: s.discountValue, refundValue: s.refundValue,
    high: { voids: hi(s.voids, av), discounts: hi(s.discountValue, ad), refunds: hi(s.refundValue, ar) } })).sort((a, b) => b.sales - a.sales);
}
type P = { id: string; name: string; price: number; stockQty?: number | null; lastCost?: number | null };
type O = { status: string; openPlay?: unknown; items: { productId?: string; name?: string; categoryId?: string; qty?: number; pkg?: { productId: string; name: string; qty?: number }[]; booking?: { kind?: string } }[] };
/** Store card over the last 30 days of orders (store lines only): best sellers, running low (7 days or less at this pace), not moving. */
export function storeRows(products: P[], orders30: O[]) {
  const sold: Record<string, number> = {};
  for (const o of orders30) if (o.status !== "void") for (const l of o.items) {
    if (streamOf(o, l) !== "store") continue;
    const q = l.qty ?? 1;
    if (l.pkg) l.pkg.forEach((c) => { sold[c.productId] = (sold[c.productId] ?? 0) + (c.qty ?? 1) * q; });
    else if (l.productId) sold[l.productId] = (sold[l.productId] ?? 0) + q;
  }
  const tracked = products.filter((p) => typeof p.stockQty === "number");
  const best = products.filter((p) => (sold[p.id] ?? 0) > 0).map((p) => ({ productId: p.id, name: p.name, qty: sold[p.id]! })).sort((a, b) => b.qty - a.qty).slice(0, 5);
  const low = tracked.filter((p) => (sold[p.id] ?? 0) > 0).map((p) => ({ productId: p.id, name: p.name, left: p.stockQty!, days: Math.floor(p.stockQty! / (sold[p.id]! / 30)) })).filter((x) => x.days <= 7).sort((a, b) => a.days - b.days);
  const idle = tracked.filter((p) => !sold[p.id] && p.stockQty! > 0).map((p) => ({ productId: p.id, name: p.name, stockValue: p.stockQty! * (p.lastCost ?? 0) })).sort((a, b) => b.stockValue - a.stockValue);
  return { best, low, idle };
}
type C = { id: string; name: string; memberId?: string | null; expiresOn?: string | null; planName?: string | null };
/** Members expiring within 30 days, or not seen in more than 21. */
export function winBack(customers: C[], lastSeen: Record<string, string>, today: string) {
  const out: { id: string; name: string; plan: string | null; why: "expires" | "away"; date: string }[] = [];
  for (const c of customers) {
    if (!c.memberId) continue;
    const plan = c.planName ?? null;
    if (c.expiresOn && c.expiresOn >= today && c.expiresOn <= isoPlus(today, 30)) out.push({ id: c.id, name: c.name, plan, why: "expires", date: c.expiresOn });
    else { const s = lastSeen[c.id] ?? ""; if (!s || s < isoPlus(today, -21)) out.push({ id: c.id, name: c.name, plan, why: "away", date: s }); }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
export const coachRows = (t: RangeTotals) => Object.entries(t.coach).map(([name, c]) => ({ name, ...c })).sort((a, b) => b.income - a.income);
/** Open Play queue numbers from the Open Play report. */
export function queueStats(reports: OpReport[], days: number) {
  if (!reports.length) return { avgWaitMs: null, gamesPerPlayerWeek: null, playersPerSession: null };
  const w = reports.filter((r) => r.avgWaitMs != null), n = w.reduce((s, r) => s + r.players.length, 0);
  const people = new Set(reports.flatMap((r) => r.players.map((p) => p.person))), games = reports.reduce((s, r) => s + r.players.reduce((a, p) => a + p.games, 0), 0);
  return {
    avgWaitMs: n ? w.reduce((s, r) => s + r.avgWaitMs! * r.players.length, 0) / n : null,
    gamesPerPlayerWeek: people.size && days ? games / people.size / (days / 7) : null,
    playersPerSession: reports.reduce((s, r) => s + r.checkedIn, 0) / reports.length,
  };
}
