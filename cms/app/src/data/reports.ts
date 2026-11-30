import { doc, getDoc, getDocFromCache, getDocs, query, serverTimestamp, setDoc, where, type WriteBatch } from "firebase/firestore";
import { buildMonth, collectMonths, moduleState, monthId, monthSources, monthsIn, pickMonths, staleMonth, todayISO, type ModuleId, type MonthRaw, type MonthSrc, type MonthSummary } from "@pm/shared";
import { useSession } from "@/stores/session";
import { db } from "@/firebase/init";
import { courtRate, nCourts, schedReady, startBookings, useBK } from "./bookings";
import { col, ref, useLive } from "./live";

/* eslint-disable @typescript-eslint/no-explicit-any */
const dk = (d: string) => d.replaceAll("-", "");
const DEMO = import.meta.env.MODE === "demo";
/** Offline, a query quietly returns only what this device has cached. A summary built from that would be wrong, so refuse. */
const needServer = (fromCache: boolean) => { if (fromCache && !DEMO) throw new Error("You're offline. Months need the internet to update. Try again when you're back online."); };
/** A saved summary or flag: from the server, else this device's copy, else none. */
const readDoc = (r: ReturnType<typeof ref>) => getDoc(r).catch(() => getDocFromCache(r)).catch(() => null);
const ms = (t: any): number | undefined => (t == null ? undefined : typeof t === "number" ? t : t.toMillis?.());

/** Raw data for one month. Any failed read rejects: a month is never built from missing data. */
async function fetchRaw(tenant: string, ym: string, src: MonthSrc[], restocksAll: Promise<any[]>): Promise<MonthRaw> {
  const a = `${ym}-01`, b = `${ym}-31`;
  // a source the venue's modules don't allow is skipped by design (the rules would refuse it), and the month records what it used
  const g = (k: MonthSrc | null, c: string, field: string, lo: string, hi: string): Promise<any[]> => (k && !src.includes(k) ? Promise.resolve([]) : getDocs(query(col(tenant, c), where(field, ">=", lo), where(field, "<=", hi))).then((s) => { needServer(s.metadata.fromCache); return s.docs.map((x) => ({ ...x.data(), id: x.id })); }));
  const [orders, restocks, expenses, bookings, lost, opPaid, voucherUses, all, shifts] = await Promise.all([
    g(null, "orders", "dateKey", dk(a), dk(b)), g("restocks", "restocks", "dateKey", dk(a), dk(b)), g("expenses", "expenses", "dateKey", dk(a), dk(b)), g("bookings", "courtBookings", "date", a, b),
    g("lost", "bookingLost", "dateKey", dk(a), dk(b)), g("opPaid", "openPlayPaid", "dateKey", dk(a), dk(b)), g("voucherUses", "voucherUses", "dateKey", dk(a), dk(b)), restocksAll,
    g(null, "shifts", "dateKey", dk(a), dk(b)),
  ]);
  const live = useLive.getState(), evCats = new Set(live.categories.filter((c) => c.stream === "events").map((c) => c.id));
  return { month: ym, orders, restocks, restocksAll: all, expenses, bookings, lost, opPaid, voucherUses, schedule: useBK.getState().schedule, courts: nCourts(), evCats, src,
    shifts: shifts.map((s) => ({ id: s.id as string, closedAt: ms(s.closedAt) ?? null })), groups: live.groups.map((x) => ({ id: x.id, name: x.name })), rate: courtRate() };
}

/** `flagAt`: the month's flag as read before any fetch, so a change landing mid-build leaves a newer flag. */
async function build(tenant: string, ym: string, current: string, src: MonthSrc[], flagAt: number, restocksAll: Promise<any[]>): Promise<MonthSummary> {
  const s = buildMonth({ ...(await fetchRaw(tenant, ym, src, restocksAll)), flagAt }, Date.now());
  // a closed month is cached; not awaited, so an offline device still shows it (the write syncs later)
  if (ym !== current) setDoc(ref(tenant, "reports", monthId(ym)), s).catch(() => {});
  return s;
}
const allRestocks = (tenant: string) => getDocs(col(tenant, "restocks")).then((s) => { needServer(s.metadata.fromCache); return s; }).then((s) => s.docs.map((x) => { const r = x.data(); return { ...r, createdAt: ms(r.createdAt) ?? null }; }));

/** Summaries for every month from `from` to `to`. Closed months come from `reports` when current; others are rebuilt. `onProgress` gets how many are left. */
export async function loadMonths(tenant: string, from: string, to: string, onProgress?: (left: number) => void, force = false): Promise<Record<string, MonthSummary>> {
  const ids = monthsIn(from, to), current = todayISO().slice(0, 7), closed = ids.filter((ym) => ym < current), upTo = ids.filter((ym) => ym <= current);
  const { license, now } = useSession.getState();
  const src = monthSources((m) => (license ? moduleState(license, m as ModuleId, now) : "active")); // no license mirror = V1 tenant: the rules let it read all
  const [docs, flags]: [Record<string, MonthSummary | null>, Record<string, { staleAt?: number } | null>] = await Promise.all([
    force ? {} : Promise.all(closed.map((ym) => readDoc(ref(tenant, "reports", monthId(ym))).then((d) => [ym, (d?.data() as MonthSummary | undefined) ?? null] as const))).then(Object.fromEntries),
    Promise.all(upTo.map((ym) => readDoc(ref(tenant, "reportFlags", monthId(ym))).then((d) => [ym, d?.exists() ? { staleAt: ms(d.data({ serverTimestamps: "estimate" })!.staleAt) } : null] as const))).then(Object.fromEntries),
  ]);
  const p = pickMonths(ids, docs, flags, current, src), todo = [...p.rebuild, ...(p.live ? [p.live] : [])];
  let left = todo.length; onProgress?.(left);
  // a month built before the venue's schedule loads would save the default hours for good
  if (todo.length) { startBookings(tenant); await schedReady(); }
  const rs = todo.length && src.includes("restocks") ? allRestocks(tenant) : Promise.resolve([]);
  const built = await collectMonths(todo, (ym) => build(tenant, ym, current, src, flags[ym]?.staleAt ?? 0, rs).then((s) => { onProgress?.(--left); return s; }));
  return { ...Object.fromEntries(p.use.map((ym) => [ym, docs[ym]!])), ...built };
}
/** Rebuild every month in the range, saved or not (the Rebuild menu item). */
export const rebuildMonths = (tenant: string, from: string, to: string, onProgress?: (left: number) => void) => loadMonths(tenant, from, to, onProgress, true);

/** A write marks its month for rebuilding, in the same batch (this month too, for devices that sync late). Any staff may write the flag. */
export function flagStale(b: WriteBatch, dateKey: string | null | undefined) {
  const t = useLive.getState().tenant, ym = dateKey ? staleMonth(dateKey.replaceAll("-", "")) : null;
  if (t && ym) b.set(doc(db, "companies", t, "reportFlags", monthId(ym)), { staleAt: serverTimestamp() });
}
