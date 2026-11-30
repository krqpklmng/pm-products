/** Growth tab math: why income changed, customer groups, cohorts, the player journey, who may stop coming, promos, prices, extras, sources, unusual days and demand. */
import { isoPlus } from "./dates";
import { ymAdd } from "./expenses";
import { emptyDay, type DayBucket, type MonthSummary } from "./month";
import { compareRanges, ownerRange, type Range, type RangeTotals } from "./owner";
import type { BlockReason } from "./bookings";

export type GrowthPreset = "30" | "90" | "365" | "custom";
export type GrowthCmp = "before" | "lastYear";
/** Below this share of sales with a customer, customer cards show "Not enough customer data yet". */
export const MIN_HEALTH = 0.4;
export const HEALTH_GOAL = 0.8;

const DAY = 86_400_000;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
const daysBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY);
const ymOf = (d: string) => d.slice(0, 7);
const minD = (a: string, b: string) => (a < b ? a : b);

export function growthRange(p: GrowthPreset, today: string, custom?: Range): Range {
  if (p === "custom") return ownerRange("custom", today, custom);
  return { from: isoPlus(today, -(+p - 1)), to: today };
}
export const growthCompare = (r: Range, c: GrowthCmp): Range => compareRanges(r)[c];
/** Months to load: both comparisons, a year before the range (first-timers), and 12 months before the oldest cohort. */
export const growthLoadFrom = (r: Range, today: string) => {
  const c = compareRanges(r);
  return [isoPlus(r.from, -365), c.before.from, c.lastYear.from, `${ymAdd(ymOf(today), -17)}-01`].reduce(minD);
};

/** Each day in range (to today) with its bucket. A month that isn't loaded throws: never counted as zero. */
function eachDay(months: Record<string, MonthSummary>, r: Range, today: string, f: (d: string, b: DayBucket) => void) {
  for (let d = r.from, end = minD(r.to, today); d <= end; d = isoPlus(d, 1)) {
    const m = months[ymOf(d)];
    if (!m) throw new Error(`Missing month ${ymOf(d)}`);
    f(d, { ...emptyDay(), ...(m.days[d.slice(8, 10)] ?? {}) });
  }
}
const dayIncome = (b: DayBucket) => Object.values(b.inc).reduce((s, x) => s + x, 0);
type Visits = Record<string, { d: string; spend: number }[]>;
function visitsOf(months: Record<string, MonthSummary>): Visits {
  const out: Visits = {};
  for (const m of Object.values(months)) for (const [id, c] of Object.entries(m.customers ?? {})) (out[id] ??= []).push(...c.visits);
  for (const v of Object.values(out)) v.sort((a, b) => a.d.localeCompare(b.d));
  return out;
}
function streamsOf(months: Record<string, MonthSummary>) {
  const out: Record<string, { ym: string; streams: string[] }[]> = {};
  for (const m of Object.values(months)) for (const [id, c] of Object.entries(m.customers ?? {})) (out[id] ??= []).push({ ym: m.month, streams: c.streams });
  return out;
}
const distinctDays = (L: { d: string }[]) => [...new Set(L.map((v) => v.d))].sort();

/** Share of income (₱) from sales with a customer attached. */
export function dataHealth(months: Record<string, MonthSummary>, r: Range, t: RangeTotals) {
  let withC = 0;
  for (const V of Object.values(visitsOf(months))) for (const v of V) if (v.d >= r.from && v.d <= r.to) withC += v.spend;
  return t.income ? Math.min(1, withC / t.income) : null;
}

/** Qty and income per product over the range. */
export function itemTotals(months: Record<string, MonthSummary>, r: Range, today: string) {
  const out: Record<string, { q: number; s: number }> = {};
  eachDay(months, r, today, (_, b) => { for (const [k, x] of Object.entries(b.items ?? {})) { const a = (out[k] ??= { q: 0, s: 0 }); a.q += x.q; a.s += x.s; } });
  return out;
}
/** Price-volume-mix. Volume = Δ items sold × the old average price; price = Δ each item's price × its new qty; mix = the rest of the change
 *  (a shift toward cheaper or pricier items, and discounts). The three add up to the change. */
export function pvm(before: Record<string, { q: number; s: number }>, after: Record<string, { q: number; s: number }>, incBefore: number, incAfter: number) {
  const tot = (L: Record<string, { q: number; s: number }>) => Object.values(L).reduce((a, x) => ({ q: a.q + x.q, s: a.s + x.s }), { q: 0, s: 0 });
  const TB = tot(before), TA = tot(after), avgB = TB.q ? TB.s / TB.q : TA.q ? TA.s / TA.q : 0;
  let price = 0;
  for (const [k, A] of Object.entries(after)) { const B = before[k]; if (A.q && B?.q) price += (A.s / A.q - B.s / B.q) * A.q; }
  const v = Math.round((TA.q - TB.q) * avgB), p = Math.round(price);
  return { before: incBefore, after: incAfter, volume: v, price: p, mix: incAfter - incBefore - v - p };
}

export type Group = "champions" | "loyal" | "promising" | "slipping" | "gone" | "other";
export const GROUPS: [Group, string, string][] = [["champions", "Champions", "Recent, frequent, big spenders"], ["loyal", "Loyal", "Come often"], ["promising", "Promising", "New, came back"],
  ["slipping", "Slipping", "Used to come often, quiet for 3+ weeks"], ["gone", "Gone", "No visit in 90 days"], ["other", "Everyone else", "Not in a group yet"]];
/** 1–5 by quintile; ties share a score. */
const scorer = (vals: number[]) => { const s = [...vals].sort((a, b) => a - b), n = s.length; return (v: number) => { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (s[m]! < v) lo = m + 1; else hi = m; } return 1 + Math.floor((5 * lo) / n); }; };
/** Recency, frequency and spend over the last 12 months. Gone and Slipping are checked first, so a past regular who stopped coming isn't called Loyal. */
export function rfm(months: Record<string, MonthSummary>, today: string) {
  const from = isoPlus(today, -364), rows: { id: string; days: number; f: number; m: number; first: string }[] = [];
  for (const [id, V] of Object.entries(visitsOf(months))) {
    const inW = V.filter((v) => v.d >= from && v.d <= today);
    if (!inW.length) continue;
    rows.push({ id, days: daysBetween(inW.at(-1)!.d, today), f: distinctDays(inW).length, m: inW.reduce((s, v) => s + v.spend, 0), first: V[0]!.d });
  }
  const R = scorer(rows.map((x) => -x.days)), F = scorer(rows.map((x) => x.f)), M = scorer(rows.map((x) => x.m));
  const out = Object.fromEntries(GROUPS.map(([g]) => [g, { n: 0, spend: 0, ids: [] as string[] }])) as Record<Group, { n: number; spend: number; ids: string[] }>;
  for (const x of rows) {
    const r = R(-x.days), f = F(x.f), m = M(x.m);
    const g: Group = x.days >= 90 ? "gone" : f >= 3 && x.days >= 21 ? "slipping" : r >= 4 && f >= 4 && m >= 4 ? "champions" : f >= 4 ? "loyal" : x.first >= isoPlus(today, -60) && x.f >= 2 ? "promising" : "other";
    out[g].n++; out[g].spend += x.m; out[g].ids.push(x.id);
  }
  return out;
}

/** By month of first visit (the last `n` months): share with any visit in each month after, up to 6. Months still to come are null. */
export function cohorts(months: Record<string, MonthSummary>, today: string, n = 6) {
  const cur = ymOf(today), V = visitsOf(months), first: Record<string, string[]> = {}, seen: Record<string, Set<string>> = {};
  for (const [id, L] of Object.entries(V)) { (first[ymOf(L[0]!.d)] ??= []).push(id); seen[id] = new Set(L.map((v) => ymOf(v.d))); }
  return Array.from({ length: n }, (_, i) => ymAdd(cur, -(n - 1 - i))).map((ym) => {
    const ids = first[ym] ?? [];
    return { ym, size: ids.length, ret: [1, 2, 3, 4, 5, 6].map((k) => { const m = ymAdd(ym, k); return m > cur || !ids.length ? null : ids.filter((id) => seen[id]!.has(m)).length / ids.length; }) };
  });
}

/** First-timers in range: no visit in `span` before the range. */
function firstTimers(V: Visits, r: Range, span: Range) {
  const out: { id: string; first: string }[] = [];
  for (const [id, L] of Object.entries(V)) {
    const inSpan = L.filter((v) => v.d >= span.from && v.d <= r.to);
    if (inSpan.length && inSpan[0]!.d >= r.from) out.push({ id, first: inSpan[0]!.d });
  }
  return out;
}
const JOURNEY_TIP: Record<string, string> = { op: "Invite first-timers to a beginner Open Play.", court: "Offer first-booking credit to Open Play regulars.", mem: "Pitch membership to players who book often." };
/** Of first-timers in range: joined Open Play, booked a court, became a member, any time from their first month. */
export function journey(months: Record<string, MonthSummary>, r: Range, span: Range) {
  const F = firstTimers(visitsOf(months), r, span), S = streamsOf(months);
  const did = (id: string, first: string, s: string) => (S[id] ?? []).some((x) => x.ym >= ymOf(first) && x.streams.includes(s));
  const first = F.length, op = F.filter((x) => did(x.id, x.first, "op")).length, court = F.filter((x) => did(x.id, x.first, "court")).length, mem = F.filter((x) => did(x.id, x.first, "mem")).length;
  const steps: [string, string, number, number][] = [["First visit", "op", first, op], ["Open Play", "court", op, court], ["Booking", "mem", court, mem]];
  const worst = steps.filter(([, , a]) => a > 0).sort((x, y) => x[3] / x[2] - y[3] / y[2])[0];
  const NAMES: Record<string, string> = { op: "Open Play", court: "booking", mem: "membership" };
  return { first, op, court, mem, drop: worst ? { text: `${worst[0]} → ${NAMES[worst[1]]}`, tip: JOURNEY_TIP[worst[1]]! } : null };
}

/** 4+ visits, and the days since the last one are over twice their usual gap (median), but under 90 (those are Gone). */
export function churnRisk(months: Record<string, MonthSummary>, today: string) {
  const out: { id: string; visits: number; usual: number; since: number; last: string }[] = [];
  for (const [id, L] of Object.entries(visitsOf(months))) {
    const D = distinctDays(L.filter((v) => v.d <= today));
    if (D.length < 4) continue;
    const gaps = D.slice(1).map((d, i) => daysBetween(D[i]!, d)).sort((a, b) => a - b), mid = gaps.length >> 1;
    const usual = gaps.length % 2 ? gaps[mid]! : (gaps[mid - 1]! + gaps[mid]!) / 2, since = daysBetween(D.at(-1)!, today);
    if (since > 2 * usual && since < 90) out.push({ id, visits: D.length, usual, since, last: D.at(-1)! });
  }
  return out.sort((a, b) => b.since / b.usual - a.since / a.usual || a.id.localeCompare(b.id));
}
/** "was weekly", "was 3× a week", "was every 10 days" */
export const paceText = (usual: number) => (usual <= 1 ? "was daily" : Math.round(7 / usual) >= 2 ? `was ${Math.round(7 / usual)}× a week` : usual <= 9 ? "was weekly" : `was every ${Math.round(usual)} days`);

/** Per promo used in range: uses, cost, extra income in the hours it was used vs the same weekday and hours over the 4 weeks before, and return = extra ÷ cost. */
export function promoReturns(months: Record<string, MonthSummary>, r: Range, today: string) {
  const P: Record<string, { name: string; kind: "voucher" | "discount"; uses: number; cost: number; extra: number }> = {};
  const day = (d: string): DayBucket | null => { const m = months[ymOf(d)]; return m ? { ...emptyDay(), ...(m.days[d.slice(8, 10)] ?? {}) } : null; };
  eachDay(months, r, today, (d, b) => {
    for (const [k, u] of Object.entries(b.promo ?? {})) {
      const p = (P[k] ??= { name: k.slice(2), kind: k.startsWith("v:") ? "voucher" : "discount", uses: 0, cost: 0, extra: 0 });
      p.uses += u.uses; p.cost += u.value;
      const base = [1, 2, 3, 4].map((j) => day(isoPlus(d, -7 * j))).filter((x): x is DayBucket => !!x);
      if (!base.length) continue;
      const val = (x: DayBucket) => (u.hours.length ? u.hours.reduce((s, h) => s + (x.incHour[h] ?? 0), 0) : dayIncome(x));
      p.extra += val(b) - base.reduce((s, x) => s + val(x), 0) / base.length;
    }
  });
  return Object.values(P).map((p) => ({ ...p, extra: Math.round(p.extra), ret: p.cost ? Math.round(p.extra) / p.cost : null })).sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name));
}

/** Per price change: qty and income per day in the 4 weeks before vs after (after is cut at today). */
export function priceChanges(logs: { productId: string; name: string; from: number; to: number; date: string }[], months: Record<string, MonthSummary>, today: string) {
  const out: { name: string; from: number; to: number; date: string; qtyPct: number | null; incPct: number | null; days: number }[] = [];
  for (const l of [...logs].sort((a, b) => b.date.localeCompare(a.date))) {
    try {
      const B = { from: isoPlus(l.date, -28), to: isoPlus(l.date, -1) }, A = { from: l.date, to: minD(isoPlus(l.date, 27), today) }, dA = daysBetween(A.from, A.to) + 1;
      const b = itemTotals(months, B, today)[l.productId] ?? { q: 0, s: 0 }, a = itemTotals(months, A, today)[l.productId] ?? { q: 0, s: 0 };
      const ch = (x: number, y: number) => (y ? (x / dA - y / 28) / (y / 28) : null);
      out.push({ name: l.name, from: l.from, to: l.to, date: l.date, qtyPct: ch(a.q, b.q), incPct: ch(a.s, b.s), days: dA });
    } catch { /* the month before isn't loaded: too old to show */ }
  }
  return out;
}

/** Share of court bookings with a store item (same order, or same customer that day), and the pairs bought most (whole months overlapping the range). */
export function attach(months: Record<string, MonthSummary>, r: Range, today: string) {
  let court = 0, withStore = 0;
  eachDay(months, r, today, (_, b) => { court += b.attach?.court ?? 0; withStore += b.attach?.withStore ?? 0; });
  const pairs: Record<string, { a: string; b: string; n: number }> = {};
  for (const m of Object.values(months)) if (m.month >= ymOf(r.from) && m.month <= ymOf(r.to)) for (const p of m.extras ?? []) { const x = (pairs[`${p.a}\u0000${p.b}`] ??= { a: p.a, b: p.b, n: 0 }); x.n += p.n; }
  return { court, withStore, rate: court ? withStore / court : null, top: Object.values(pairs).sort((a, b) => b.n - a.n || a.a.localeCompare(b.a)).slice(0, 5) };
}

/** New customers in range by where they heard about us; marketing spend per new customer; first-year spend (est. until a year of history). */
export function sources(months: Record<string, MonthSummary>, r: Range, span: Range, today: string, customers: { id: string; source?: string | null }[], marketing: number, loadFrom: string) {
  const V = visitsOf(months), F = firstTimers(V, r, span), src = Object.fromEntries(customers.map((c) => [c.id, c.source || "Not asked"]));
  const by: Record<string, number> = {};
  for (const x of F) by[src[x.id] ?? "Not asked"] = (by[src[x.id] ?? "Not asked"] ?? 0) + 1;
  // only customers first seen a year after the data starts are surely new
  const sure = isoPlus(loadFrom, 365), worth: number[] = [];
  let short = false;
  for (const L of Object.values(V)) {
    const first = L[0]!.d;
    if (first < sure || daysBetween(first, today) < 30) continue;
    const days = Math.min(365, daysBetween(first, today) + 1), end = isoPlus(first, days - 1);
    if (days < 365) short = true;
    worth.push((L.filter((v) => v.d <= end).reduce((s, v) => s + v.spend, 0) * 365) / days);
  }
  return {
    n: F.length, by: Object.entries(by).map(([source, n]) => ({ source, n })).sort((a, b) => b.n - a.n || a.source.localeCompare(b.source)),
    costToWin: F.length && marketing ? Math.round(marketing / F.length) : null,
    yearValue: worth.length ? Math.round(worth.reduce((s, x) => s + x, 0) / worth.length) : null, est: short || !worth.length,
  };
}

/** Days 40%+ off the average of the same weekday over the 8 weeks before, with a likely cause. */
export function unusualDays(months: Record<string, MonthSummary>, r: Range, today: string) {
  const out: { date: string; income: number; usual: number; dev: number; cause: string | null }[] = [];
  eachDay(months, r, today, (d, b) => {
    if (d >= today) return; // today isn't over
    const base: number[] = [];
    for (let j = 1; j <= 8; j++) { const x = isoPlus(d, -7 * j), m = months[ymOf(x)]; if (m) base.push(dayIncome({ ...emptyDay(), ...(m.days[x.slice(8, 10)] ?? {}) })); }
    const usual = base.length ? base.reduce((s, x) => s + x, 0) / base.length : 0, inc = dayIncome(b);
    if (!usual || Math.abs(inc - usual) / usual < 0.4) return;
    const cl = b.closed as Partial<Record<BlockReason, number>>;
    const cause = cl.rain ? `rain block, ${cl.rain} court-hours` : cl.repair ? `closed for repairs, ${cl.repair} court-hours` : b.inc.ev > inc * 0.2 ? "event" : (b.full?.n ?? 0) >= 3 ? "courts full" : null;
    out.push({ date: d, income: inc, usual: Math.round(usual), dev: (inc - usual) / usual, cause });
  });
  return out.sort((a, b) => Math.abs(b.dev) - Math.abs(a.dev) || a.date.localeCompare(b.date)).slice(0, 8);
}

export interface BookingLite { date: string; hour: number; court: number; status: string; createdAt: number | null }
const BOOKED = ["paid", "charged", "reserved"];
const startMs = (d: string) => Date.parse(`${d}T00:00:00+08:00`);
/** Next 7 days: court-hours booked so far + the average extra booked after the same lead time on the same weekday in the last 4 weeks. Bookings with no time made count as made early. */
export function demand(bookings: BookingLite[], today: string, now: number) {
  const B = bookings.filter((b) => BOOKED.includes(b.status)), on: Record<string, BookingLite[]> = {};
  for (const b of B) (on[b.date] ??= []).push(b);
  return Array.from({ length: 7 }, (_, i) => {
    const d = isoPlus(today, i), lead = startMs(d) - now, booked = (on[d] ?? []).length;
    const extra = [1, 2, 3, 4].map((j) => { const x = isoPlus(d, -7 * j), L = on[x] ?? [], cut = startMs(x) - lead; return L.filter((b) => b.createdAt != null && b.createdAt > cut).length; });
    return { date: d, booked, expected: booked + Math.round(extra.reduce((s, x) => s + x, 0) / extra.length) };
  });
}
/** Single open, unbooked hours with a booking on both sides on the same court, on days before today. */
export function idleGaps(bookings: BookingLite[], hours: number[], courts: number, from: string, today: string, blocked: (d: string, h: number, c: number) => boolean) {
  const taken = new Set(bookings.filter((b) => BOOKED.includes(b.status)).map((b) => `${b.date}|${b.hour}|${b.court}`));
  let n = 0;
  for (let d = from; d < today; d = isoPlus(d, 1)) for (let c = 1; c <= courts; c++) for (const h of hours) {
    if (!hours.includes(h - 1) || !hours.includes(h + 1)) continue;
    const k = (x: number) => `${d}|${x}|${c}`;
    if (!taken.has(k(h)) && !blocked(d, h, c) && taken.has(k(h - 1)) && taken.has(k(h + 1))) n++;
  }
  return n;
}
