/** Monthly summaries (reports/m_YYYYMM): one pass over a month's raw data, kept as daily buckets so any range can be cut exactly. */
import { lineShare, storeProfit, streamOf, zeroStreams, type EvCats, type Stream } from "./analytics";
import { closureAt, hoursOf, type BlockReason, type Schedule } from "./bookings";
import { ymAdd } from "./expenses";
import { isLate, type LostKind } from "./lost";
import { coachOf } from "./coaches";
import { salesSplit } from "./pos/salesSplit";

export const MONTH_V = 3;
type Pay = "cash" | "gcash" | "card" | "credit" | "other";
export interface StaffDay { sales: number; orders: number; voids: number; voidValue: number; discounts: number; discountValue: number; refunds: number; refundValue: number }
export interface DayBucket {
  inc: Record<Stream, number>; incHour: number[];
  orders: number; collected: Record<Pay, number>;
  cogs: number; exp: Record<string, number>; restock: number;
  booked: number[]; open: number[];
  lost: Partial<Record<LostKind, { n: number; hours: number; value: number }>>; noShow: number;
  closed: Partial<Record<BlockReason, number>>;
  op: { sessions: number; players: number };
  /** v2: non-void orders with a customer or an Open Play slot. */ visits: number;
  /** v2: court-hours closed for rain or repair, by hour. */ closedHour: number[];
  /** v2: cancelled less than 24 h before. */ late: { n: number; hours: number; value: number };
  /** v2: turned away, or declined because courts were full. */ full: { n: number; value: number };
  noShowValue: number;
  staff: Record<string, StaffDay>;
  coach: Record<string, { sessions: number; income: number }>;
  /** v3: qty and income per product (key: productId, else name). */ items: Record<string, { q: number; s: number }>;
  /** v3: orders with a court line, and those with a store item in the same order or by the same customer that day. */ attach: { court: number; withStore: number };
  /** v3: discounts ("d:" + reason) and vouchers ("v:" + code prefix): uses, value given, hours used. */ promo: Record<string, { uses: number; value: number; hours: number[] }>;
}
/** Optional sources of a month: each is read only when the venue's modules let it (orders always are). */
export type MonthSrc = "restocks" | "expenses" | "bookings" | "lost" | "opPaid" | "voucherUses";
export const ALL_SRC: MonthSrc[] = ["restocks", "expenses", "bookings", "lost", "opPaid", "voucherUses"];
type ModState = "active" | "readonly" | "absent";
/** Mirrors the read rules: court bookings need Bookings unexpired; the rest only need the module present. */
export function monthSources(state: (mod: string) => ModState): MonthSrc[] {
  const has = (m: string) => state(m) !== "absent";
  const on: Record<MonthSrc, boolean> = { restocks: has("inventory"), expenses: has("expenses"), bookings: state("bookings") === "active", lost: has("bookings"), opPaid: has("openPlay"), voucherUses: has("vouchers") || has("openPlay") };
  return ALL_SRC.filter((k) => on[k]);
}
export interface MonthSummary {
  /** flagAt: the month's flag (reportFlags) as read before building; src: the sources it was built from. */
  v: number; builtAt: number; month: string; flagAt?: number; src?: MonthSrc[];
  days: Record<string, DayBucket>;
  customers: Record<string, { visits: { d: string; spend: number }[]; firstSeen: string; streams: Stream[] }>;
  items: { productId: string; name: string; qty: number; sales: number }[];
  pairs: { a: string; b: string; n: number }[];
  promos: { name: string; kind: "voucher" | "discount"; uses: number; value: number }[];
  byCashier: Record<string, { voids: number; voidValue: number; discounts: number; discountValue: number }>;
  /** v3: product names for `days[].items` keys. */ names: Record<string, string>;
  /** v3: court item × store item bought with it (same order, or same customer that day), top 20. */ extras: { a: string; b: string; n: number }[];
}
/* eslint-disable @typescript-eslint/no-explicit-any */
export interface MonthRaw { month: string; orders: any[]; restocks: any[]; restocksAll: any[]; expenses: any[]; bookings: any[]; lost: any[]; opPaid: any[]; voucherUses: any[]; schedule: Schedule; courts: number; evCats?: EvCats; flagAt?: number; src?: MonthSrc[];
  /** v2: the month's shifts (closedAt in ms) for refunds; modifier groups for coaches; court rate for no-show value. */
  shifts: { id: string; closedAt?: unknown }[]; groups: { id: string; name: string }[]; rate: number }

const BOOKED = ["paid", "charged", "reserved"];
const CLOSED: BlockReason[] = ["rain", "repair"];
const z24 = () => Array<number>(24).fill(0);
/** An empty day (also used to build summaries in tests). */
export const emptyDay = (): DayBucket => ({ inc: zeroStreams(), incHour: z24(), orders: 0, collected: { cash: 0, gcash: 0, card: 0, credit: 0, other: 0 }, cogs: 0, exp: {}, restock: 0, booked: z24(), open: z24(), lost: {}, noShow: 0, closed: {}, op: { sessions: 0, players: 0 },
  visits: 0, closedHour: z24(), late: { n: 0, hours: 0, value: 0 }, full: { n: 0, value: 0 }, noShowValue: 0, staff: {}, coach: {}, items: {}, attach: { court: 0, withStore: 0 }, promo: {} });
const staffDay = (): StaffDay => ({ sales: 0, orders: 0, voids: 0, voidValue: 0, discounts: 0, discountValue: 0, refunds: 0, refundValue: 0 });
const manila = (ms: number) => new Date(ms + 8 * 3_600_000);
const ms = (t: any): number | null => (t == null ? null : typeof t === "number" ? t : typeof t.toMillis === "function" ? t.toMillis() : null);
const dayOfKey = (k: string | undefined) => (k ?? "").slice(6, 8);
const dayOfDate = (d: string | undefined) => (d ?? "").slice(8, 10);

export function buildMonth(raw: MonthRaw, now: number): MonthSummary {
  const [y, m] = raw.month.split("-").map(Number) as [number, number], key = raw.month.replace("-", ""), today = manila(now).toISOString().slice(0, 10);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate(), days: Record<string, DayBucket> = {};
  for (let i = 1; i <= last; i++) { const dd = String(i).padStart(2, "0"); if (`${raw.month}-${dd}` <= today) days[dd] = emptyDay(); }
  const B = (dd: string) => days[dd];
  const inMonth = (k?: string) => !!k && k.startsWith(key);

  // sales
  const incF: Record<string, Record<string, number>> = {}, hourF: Record<string, number[]> = {}, dayOrders: Record<string, any[]> = {};
  const items: Record<string, { productId: string; name: string; qty: number; sales: number }> = {}, pairs: Record<string, number> = {};
  const promos: Record<string, { name: string; kind: "voucher" | "discount"; uses: number; value: number }> = {};
  const byCashier: MonthSummary["byCashier"] = {}, cust: Record<string, { visits: Record<string, number>; streams: Set<Stream> }> = {};
  const nameOf = (o: any): string => o.cashierName || o.cashierId || "Unknown";
  const who = (o: any) => (byCashier[nameOf(o)] ??= { voids: 0, voidValue: 0, discounts: 0, discountValue: 0 });
  const closedAt = Object.fromEntries((raw.shifts ?? []).map((s) => [s.id, ms(s.closedAt)]));
  const coachF: Record<string, Record<string, { sessions: number; income: number }>> = {};
  const itemF: Record<string, Record<string, { q: number; s: number }>> = {}, names: Record<string, string> = {};
  const attF: Record<string, { cid: string | null; court: string[]; store: string[] }[]> = {};
  const promoF: Record<string, Record<string, { uses: number; value: number; hours: Set<number> }>> = {};
  const usePromo = (dd: string, k: string, value: number, h: number | null) => { const p = ((promoF[dd] ??= {})[k] ??= { uses: 0, value: 0, hours: new Set() }); p.uses++; p.value += value; if (h != null) p.hours.add(h); };
  for (const o of raw.orders) {
    if (!inMonth(o.dateKey)) continue;
    const dd = dayOfKey(o.dateKey), b = B(dd), st = b ? (b.staff[nameOf(o)] ??= staffDay()) : null;
    if (o.status === "void") {
      const w = who(o); w.voids++; w.voidValue += o.total ?? 0;
      if (st) {
        st.voids++; st.voidValue += o.total ?? 0;
        const va = ms(o.voidedAt), ca = o.shiftId ? closedAt[o.shiftId] : null;
        if (va != null && ca != null && va > ca) { st.refunds++; st.refundValue += o.total ?? 0; }
      }
      continue;
    }
    if (!b || !st) continue;
    b.orders++; st.orders++; st.sales += o.total ?? 0;
    if (o.customerId || o.openPlay) b.visits++;
    const sp = salesSplit([o]);
    b.collected.cash += sp.cash; b.collected.gcash += sp.gcash; b.collected.card += sp.card; b.collected.credit += sp.credit; b.collected.other += sp.other;
    (dayOrders[dd] ??= []).push(o);
    const t = ms(o.createdAt), h = t == null ? null : manila(t).getUTCHours(), inc = (incF[dd] ??= {}), hr = (hourF[dd] ??= z24());
    const keys = new Set<string>(), streams = new Set<Stream>(), courtN: string[] = [], storeN: string[] = [];
    for (const l of o.items ?? []) {
      const s = streamOf(o, l, raw.evCats), a = lineShare(o, l);
      inc[s] = (inc[s] ?? 0) + a; if (h != null) hr[h]! += a; streams.add(s);
      const k = l.productId ?? l.name ?? "?", it = (items[k] ??= { productId: k, name: l.name ?? k, qty: 0, sales: 0 });
      it.qty += l.qty ?? 1; it.sales += a; keys.add(k);
      const di = ((itemF[dd] ??= {})[k] ??= { q: 0, s: 0 }); di.q += l.qty ?? 1; di.s += a; names[k] ??= l.name ?? k;
      if (s === "court") courtN.push(l.name ?? k); else if (s === "store") storeN.push(l.name ?? k);
      const co = coachOf(l.modifiers, raw.groups ?? []);
      if (co) { const c = ((coachF[dd] ??= {})[co.name] ??= { sessions: 0, income: 0 }); c.sessions += l.qty ?? 1; c.income += a; }
    }
    (attF[dd] ??= []).push({ cid: o.customerId ?? null, court: courtN, store: storeN });
    const K = [...keys].sort();
    for (let i = 0; i < K.length; i++) for (let j = i + 1; j < K.length; j++) { const p = `${K[i]}\u0000${K[j]}`; pairs[p] = (pairs[p] ?? 0) + 1; }
    if ((o.discountAmount ?? 0) > 0) {
      const w = who(o); w.discounts++; w.discountValue += o.discountAmount; st.discounts++; st.discountValue += o.discountAmount;
      const n = o.discount?.reason || "Discount", p = (promos[`d:${n}`] ??= { name: n, kind: "discount", uses: 0, value: 0 }); p.uses++; p.value += o.discountAmount;
      usePromo(dd, `d:${n}`, o.discountAmount, h);
    }
    if (o.customerId) { const c = (cust[o.customerId] ??= { visits: {}, streams: new Set() }), d = `${raw.month}-${dd}`; c.visits[d] = (c.visits[d] ?? 0) + (o.total ?? 0); streams.forEach((s) => c.streams.add(s)); }
  }
  for (const [dd, f] of Object.entries(incF)) for (const [s, v] of Object.entries(f)) days[dd]!.inc[s as Stream] = Math.round(v);
  for (const [dd, f] of Object.entries(hourF)) days[dd]!.incHour = f.map(Math.round);
  for (const [dd, L] of Object.entries(dayOrders)) days[dd]!.cogs = storeProfit(L, raw.restocksAll, raw.evCats).cogs;
  for (const [dd, f] of Object.entries(coachF)) for (const [k, c] of Object.entries(f)) days[dd]!.coach[k] = { sessions: c.sessions, income: Math.round(c.income) };
  for (const [dd, f] of Object.entries(itemF)) for (const [k, x] of Object.entries(f)) days[dd]!.items[k] = { q: x.q, s: Math.round(x.s) };
  const extras: Record<string, number> = {};
  for (const [dd, L] of Object.entries(attF)) {
    const byC: Record<string, string[]> = {}, at = days[dd]!.attach;
    for (const x of L) if (x.cid && x.store.length) (byC[x.cid] ??= []).push(...x.store);
    for (const x of L) {
      if (!x.court.length) continue;
      at.court++;
      const st = new Set([...x.store, ...(x.cid ? byC[x.cid] ?? [] : [])]);
      if (!st.size) continue;
      at.withStore++;
      for (const a of new Set(x.court)) for (const b of st) { const p = `${a}\u0000${b}`; extras[p] = (extras[p] ?? 0) + 1; }
    }
  }

  for (const v of raw.voucherUses) {
    if (!inMonth(v.dateKey)) continue;
    const n = String(v.code ?? "").split("-")[0] || "Voucher", p = (promos[`v:${n}`] ??= { name: n, kind: "voucher", uses: 0, value: 0 }); p.uses++; p.value += v.value ?? 0;
    const t = ms(v.createdAt), dd = dayOfKey(v.dateKey);
    if (B(dd)) usePromo(dd, `v:${n}`, v.value ?? 0, t == null ? null : manila(t).getUTCHours());
  }
  for (const [dd, f] of Object.entries(promoF)) for (const [k, p] of Object.entries(f)) days[dd]!.promo[k] = { uses: p.uses, value: p.value, hours: [...p.hours].sort((a, b) => a - b) };

  // costs
  for (const x of raw.expenses) { const b = inMonth(x.dateKey) && x.status !== "void" ? B(dayOfKey(x.dateKey)) : undefined; if (b) b.exp[x.category ?? "Other"] = (b.exp[x.category ?? "Other"] ?? 0) + (x.amount ?? 0); }
  for (const r of raw.restocks) { const k = r.dateKey ?? String(r.date ?? "").replaceAll("-", ""), b = inMonth(k) && r.status !== "void" ? B(dayOfKey(k)) : undefined; if (b) b.restock += r.total ?? 0; }

  // courts
  const H = hoursOf(raw.schedule);
  for (const [dd, b] of Object.entries(days)) {
    const d = `${raw.month}-${dd}`;
    for (const h of H) for (let c = 1; c <= raw.courts; c++) {
      const r = closureAt(raw.schedule, d, h, c);
      if (!r) b.open[h]!++; else if (CLOSED.includes(r)) { b.closed[r] = (b.closed[r] ?? 0) + 1; b.closedHour[h]!++; }
    }
  }
  for (const x of raw.bookings) {
    const b = String(x.date ?? "").startsWith(raw.month) ? B(dayOfDate(x.date)) : undefined;
    if (!b || !BOOKED.includes(x.status)) continue;
    if (x.hour >= 0 && x.hour < 24) b.booked[x.hour]!++;
    if (x.noShow) { b.noShow++; b.noShowValue += raw.rate ?? 0; }
  }
  for (const x of raw.lost) {
    const b = String(x.date ?? "").startsWith(raw.month) ? B(dayOfDate(x.date)) : undefined;
    if (!b) continue;
    const hrs = (x.hours ?? 1) * (x.courts ?? 1), v = x.value ?? 0;
    const L = (b.lost[x.kind as LostKind] ??= { n: 0, hours: 0, value: 0 }); L.n++; L.hours += hrs; L.value += v;
    if (isLate({ kind: x.kind, leadHours: x.leadHours ?? Infinity })) { b.late.n++; b.late.hours += hrs; b.late.value += v; }
    if (x.kind === "turned_away" || (x.kind === "declined" && /full/i.test(String(x.reason ?? "")))) { b.full.n++; b.full.value += v; }
  }

  // Open Play
  const ses: Record<string, Set<string>> = {};
  for (const x of raw.opPaid) {
    if (!inMonth(x.dateKey)) continue;
    const dd = dayOfKey(x.dateKey), b = B(dd);
    if (!b) continue;
    b.op.players++; (ses[dd] ??= new Set()).add(String(x.session ?? ""));
    if (x.cid) { const c = (cust[x.cid] ??= { visits: {}, streams: new Set() }), d = `${raw.month}-${dd}`; c.visits[d] = c.visits[d] ?? 0; c.streams.add("op"); }
  }
  for (const [dd, s] of Object.entries(ses)) days[dd]!.op.sessions = s.size;

  const customers: MonthSummary["customers"] = {};
  for (const [id, c] of Object.entries(cust)) {
    const visits = Object.entries(c.visits).sort(([a], [b]) => a.localeCompare(b)).map(([d, spend]) => ({ d, spend }));
    customers[id] = { visits, firstSeen: visits[0]!.d, streams: [...c.streams].sort() };
  }
  return {
    v: MONTH_V, builtAt: now, month: raw.month, flagAt: raw.flagAt ?? 0, src: raw.src ?? ALL_SRC, days, customers,
    items: Object.values(items).map((i) => ({ ...i, sales: Math.round(i.sales) })).sort((a, b) => b.sales - a.sales || a.productId.localeCompare(b.productId)).slice(0, 50),
    pairs: Object.entries(pairs).map(([k, n]) => { const [a, b] = k.split("\u0000") as [string, string]; return { a, b, n }; }).sort((x, y) => y.n - x.n || x.a.localeCompare(y.a) || x.b.localeCompare(y.b)).slice(0, 50),
    promos: Object.values(promos).sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name)),
    byCashier, names,
    extras: Object.entries(extras).map(([k, n]) => { const [a, b] = k.split("\u0000") as [string, string]; return { a, b, n }; }).sort((x, y) => y.n - x.n || x.a.localeCompare(y.a) || x.b.localeCompare(y.b)).slice(0, 20),
  };
}

/** "YYYY-MM" list from one date (or month) to another, inclusive. */
export function monthsIn(from: string, to: string): string[] {
  const out: string[] = [], end = to.slice(0, 7);
  for (let ym = from.slice(0, 7); ym <= end; ym = ymAdd(ym, 1)) out.push(ym);
  return out;
}
export const monthId = (ym: string) => `m_${ym.replace("-", "")}`;
/** Saved with this schema version, built from every source the venue now has, and not flagged after the flag it read.
 *  Both flag times are server times, so a device clock or a write landing mid-build can't hide a change. */
export function isCurrent(s: { v?: number; builtAt?: number; flagAt?: number; src?: MonthSrc[] } | null, flag: { staleAt?: number } | null, src: MonthSrc[] = ALL_SRC): boolean {
  if (!s || s.v !== MONTH_V) return false;
  const had = s.src ?? ALL_SRC;
  if (src.some((k) => !had.includes(k))) return false;
  return !(flag?.staleAt != null && flag.staleAt > (s.flagAt ?? -1));
}
/** The month a write dated `dateKey` changes. This month too: a device that syncs after the month closes still marks it. */
export function staleMonth(dateKey: string): string | null {
  return /^\d{8}$/.test(dateKey) ? `${dateKey.slice(0, 4)}-${dateKey.slice(4, 6)}` : null;
}
/** Which months to use as saved, which to rebuild, and the one built live (the current month, never saved). */
export function pickMonths(ids: string[], docs: Record<string, MonthSummary | null | undefined>, flags: Record<string, { staleAt?: number } | null | undefined>, current: string, src: MonthSrc[] = ALL_SRC) {
  const use: string[] = [], rebuild: string[] = [];
  let live: string | null = null;
  for (const ym of ids) {
    if (ym > current) continue;
    if (ym === current) live = ym;
    else if (isCurrent(docs[ym] ?? null, flags[ym] ?? null, src)) use.push(ym);
    else rebuild.push(ym);
  }
  return { use, rebuild, live };
}
/** Builds every month; one failure fails the whole load, so a month is never shown as zero. */
export async function collectMonths(ids: string[], build: (ym: string) => Promise<MonthSummary>): Promise<Record<string, MonthSummary>> {
  const got = await Promise.all(ids.map(build));
  return Object.fromEntries(ids.map((ym, i) => [ym, got[i]!]));
}
