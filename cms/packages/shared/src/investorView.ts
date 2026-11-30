/** Investors tab math: whole-month ranges, profit by month, payback, break-even, cash position, the 3-month outlook and risks. Money in centavos. */
import { isoPlus } from "./dates";
import { ymAdd } from "./expenses";
import type { Asset, Investor } from "./investor";
import { monthsIn, type MonthSummary } from "./month";
import { profitOf, rangeDays, sumRange, type Range, type RangeTotals, type VenueCosts } from "./owner";

export type InvPreset = "3" | "6" | "12" | "open";
const ymOf = (d: string) => d.slice(0, 7);
const lastDay = (ym: string) => { const [y, m] = ym.split("-").map(Number) as [number, number]; return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`; };
const ymDiff = (a: string, b: string) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + +b.slice(5, 7) - +a.slice(5, 7);
const maxD = (a: string, b: string) => (a > b ? a : b), minD = (a: string, b: string) => (a < b ? a : b);

/** Whole months ending this month (to today). "Since opening" starts on the opening day; without one, it is the last 12 months. */
export function invRange(p: InvPreset, today: string, openedOn: string | null): Range {
  if (p === "open" && openedOn && openedOn <= today) return { from: openedOn, to: today };
  const n = p === "open" ? 12 : +p;
  return { from: `${ymAdd(ymOf(today), -(n - 1))}-01`, to: today };
}
/** First day to load: the range, the same months a year before, the last 12 months (return on investment) and the opening day (payback). */
export const invLoadFrom = (r: Range, today: string, openedOn: string | null) =>
  [`${ymAdd(ymOf(r.from), -12)}-01`, `${ymAdd(ymOf(today), -12)}-01`, ...(openedOn && openedOn <= today ? [openedOn] : [])].reduce(minD);

export interface MonthRow {
  ym: string; t: RangeTotals; income: number; opCosts: number; ebitda: number; depreciation: number; interest: number; taxes: number; net: number;
  margin: number | null; use: number | null;
}
/** One row per month in range, each cut to the range's days. */
export function monthRows(months: Record<string, MonthSummary>, r: Range, today: string, c: VenueCosts): MonthRow[] {
  return monthsIn(r.from, minD(r.to, today)).map((ym) => {
    const cut = { from: maxD(r.from, `${ym}-01`), to: minD(r.to, lastDay(ym)) }, t = sumRange(months, cut, today), p = profitOf(t, c, cut);
    return { ym, t, income: t.income, ...p, use: t.openAll ? t.bookedAll / t.openAll : null };
  });
}

/** Earned back = profit after all costs since opening, before payouts. The projection uses the average of the last 6 closed months. */
export function payback(rows: MonthRow[], capital: number, today: string) {
  const cur = ymOf(today), earned = rows.reduce((s, x) => s + x.net, 0);
  const closed = rows.filter((x) => x.ym < cur).slice(-6), avg = closed.length ? closed.reduce((s, x) => s + x.net, 0) / closed.length : null;
  const pct = capital > 0 ? earned / capital : null, open = rows[0]?.ym ?? cur;
  let by: string | null = null, done = false;
  if (capital > 0 && earned >= capital) {
    done = true;
    let run = 0; for (const x of rows) { run += x.net; if (run >= capital) { by = x.ym; break; } }
  } else if (capital > 0 && avg != null && avg > 0) by = ymAdd(cur, Math.ceil((capital - earned) / avg));
  return { earned, pct, by, done, avg6: avg, monthsFromOpening: by ? ymDiff(open, by) : null };
}

/** Court use needed so that court income covers every cost that other income doesn't. */
export function breakEven(t: RangeTotals, p: ReturnType<typeof profitOf>) {
  if (!t.bookedAll || !t.openAll || !t.inc.court) return null;
  const costs = p.opCosts + p.depreciation + p.interest + p.taxes, perHour = t.inc.court / t.bookedAll;
  const need = Math.max(0, (costs - (t.income - t.inc.court)) / (perHour * t.openAll)), now = t.bookedAll / t.openAll;
  return { need, now, cushion: now - need };
}
/** Per open court-hour: what the venue earns, what it costs to run (every cost), and what it keeps. */
export function perCourtHour(t: RangeTotals, p: ReturnType<typeof profitOf>) {
  if (!t.openAll) return null;
  const earns = Math.round(t.income / t.openAll), costs = Math.round((p.opCosts + p.depreciation + p.interest + p.taxes) / t.openAll);
  return { earns, costs, keeps: earns - costs };
}

/** Money in (paid at the till, not charged to accounts) minus money out (expenses, restocks, investor payouts, assets bought after opening). Starts at ₱0. */
export function cashRows(rows: MonthRow[], payoutsByMonth: Record<string, number>, assets: Asset[], openedOn: string | null) {
  let start = 0;
  return rows.map((x) => {
    const c = x.t.collected, inn = c.cash + c.gcash + c.card + c.other, payouts = payoutsByMonth[x.ym.replace("-", "")] ?? 0;
    const bought = assets.filter((a) => ymOf(a.boughtOn) === x.ym && (!openedOn || a.boughtOn > openedOn)).reduce((s, a) => s + a.cost, 0);
    const out = x.t.expTotal + x.t.restock + payouts + bought, row = { ym: x.ym, start, in: inn, out, end: start + inn - out, payouts, bought };
    start = row.end;
    return row;
  });
}

const sd = (L: number[]) => { if (L.length < 2) return 0; const m = L.reduce((s, x) => s + x, 0) / L.length; return Math.sqrt(L.reduce((s, x) => s + (x - m) ** 2, 0) / (L.length - 1)); };
/** Next 3 months: court income is the larger of what's already booked and the recent pace; the rest follows the last 8 weeks. ± the weekly spread. */
export function outlook(months: Record<string, MonthSummary>, today: string, bookedHours: Record<string, number>, rate: number) {
  const weeks = Array.from({ length: 8 }, (_, i) => { const to = isoPlus(today, -1 - 7 * i); return sumRange(months, { from: isoPlus(to, -6), to }, today); });
  const avg = (f: (t: RangeTotals) => number) => weeks.reduce((s, t) => s + f(t), 0) / weeks.length;
  const court = avg((t) => t.inc.court), rest = avg((t) => t.income - t.inc.court), spread = sd(weeks.map((t) => t.income));
  return [1, 2, 3].map((k) => {
    const ym = ymAdd(ymOf(today), k), w = rangeDays({ from: `${ym}-01`, to: lastDay(ym) }) / 7, booked = (bookedHours[ym] ?? 0) * rate;
    const mid = Math.max(booked, court * w) + rest * w, s = spread * Math.sqrt(w);
    return { ym, booked, low: Math.round(Math.max(booked, mid - s)), high: Math.round(mid + s) };
  });
}

const visitsOf = (months: Record<string, MonthSummary>) => {
  const out: Record<string, { d: string; spend: number }[]> = {};
  for (const m of Object.values(months)) for (const [id, c] of Object.entries(m.customers ?? {})) (out[id] ??= []).push(...c.visits);
  for (const v of Object.values(out)) v.sort((a, b) => a.d.localeCompare(b.d));
  return out;
};
/** Steady = membership income plus what regulars spent (3+ visits in the 60 days before that visit). The rest is one-off. */
export function steadyIncome(months: Record<string, MonthSummary>, r: Range, t: RangeTotals) {
  let regular = 0;
  for (const V of Object.values(visitsOf(months))) for (const v of V) {
    if (v.d < r.from || v.d > r.to) continue;
    const lo = isoPlus(v.d, -60), n = new Set(V.filter((x) => x.d >= lo && x.d < v.d).map((x) => x.d)).size;
    if (n >= 3) regular += v.spend;
  }
  const steady = Math.min(t.income, t.inc.mem + regular);
  return { steady, oneOff: t.income - steady, share: t.income ? steady / t.income : null };
}
/** Players with a visit in the last 30 days, members and others, and the same for the 30 days before. */
export function playerBase(months: Record<string, MonthSummary>, customers: { id: string; memberId?: string | null }[], today: string) {
  const mem = new Set(customers.filter((c) => c.memberId).map((c) => c.id)), V = visitsOf(months);
  const count = (from: string, to: string) => { let m = 0, o = 0; for (const [id, L] of Object.entries(V)) if (L.some((v) => v.d >= from && v.d <= to)) { if (mem.has(id)) m++; else o++; } return { members: m, others: o }; };
  return { now: count(isoPlus(today, -29), today), before: count(isoPlus(today, -59), isoPlus(today, -30)) };
}
/** How much rides on a few: top 10 customers' share of income, top coach's share of coaching, the fastest-rising cost (last 3 closed months vs the 3 before). */
export function risks(months: Record<string, MonthSummary>, r: Range, t: RangeTotals, today: string) {
  const spend: Record<string, number> = {};
  for (const [id, V] of Object.entries(visitsOf(months))) for (const v of V) if (v.d >= r.from && v.d <= r.to) spend[id] = (spend[id] ?? 0) + v.spend;
  const top10 = Object.values(spend).sort((a, b) => b - a).slice(0, 10).reduce((s, x) => s + x, 0);
  const coaches = Object.entries(t.coach).sort((a, b) => b[1].income - a[1].income), coachAll = coaches.reduce((s, [, c]) => s + c.income, 0);
  const cur = ymOf(today), a = { from: `${ymAdd(cur, -3)}-01`, to: lastDay(ymAdd(cur, -1)) }, b = { from: `${ymAdd(cur, -6)}-01`, to: lastDay(ymAdd(cur, -4)) };
  let rising: { cat: string; pct: number } | null = null;
  try {
    const A = sumRange(months, a, today).exp, B = sumRange(months, b, today).exp;
    for (const [cat, v] of Object.entries(A)) { const was = B[cat] ?? 0; if (was > 0 && v > was) { const pct = (v - was) / was; if (!rising || pct > rising.pct) rising = { cat, pct }; } }
  } catch { rising = null; }
  return {
    top10: t.income ? top10 / t.income : null,
    topCoach: coachAll && coaches[0] ? { name: coaches[0][0], share: coaches[0][1].income / coachAll } : null,
    rising,
  };
}
/** Who owns what: share, money put in, paid out so far, and paid out as a share of what they put in. */
export function ownershipRows(investors: Investor[], capital: { investorId: string; amount: number; status?: string }[], payouts: { status?: string; lines: { investorId: string; amount: number }[] }[]) {
  return investors.filter((i) => i.active !== false).map((i) => {
    const putIn = capital.filter((c) => c.investorId === i.id && c.status !== "void").reduce((s, c) => s + c.amount, 0);
    const paidOut = payouts.filter((p) => p.status !== "void").reduce((s, p) => s + p.lines.filter((l) => l.investorId === i.id).reduce((a, l) => a + l.amount, 0), 0);
    return { id: i.id, name: i.name, share: i.share, isOwner: !!i.isOwner, putIn, paidOut, back: putIn ? paidOut / putIn : null };
  }).sort((a, b) => b.share - a.share || a.name.localeCompare(b.name));
}
