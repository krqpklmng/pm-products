import { useEffect, useState } from "react";
import { getDocs, query, where } from "firebase/firestore";
import { growthLoadFrom, invLoadFrom, isoPlus, todayISO, ymAdd, type BookingLite, type MonthSummary, type Range } from "@pm/shared";
import { col, useLive } from "./live";
import { loadMonths } from "./reports";

/* eslint-disable @typescript-eslint/no-explicit-any */
type St<T> = { data: T | null; left: number | null; error: string | null };
const ms = (t: any): number | null => (t == null ? null : typeof t === "number" ? t : typeof t.toMillis === "function" ? t.toMillis() : typeof t.seconds === "number" ? t.seconds * 1000 : null);
const lastDay = (ym: string) => { const [y, m] = ym.split("-").map(Number) as [number, number]; return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`; };
/** Court bookings between two dates. A venue without Bookings (or a refusal) gets none: the cards say so instead of failing the tab. */
const bookingsIn = (tenant: string, from: string, to: string) =>
  getDocs(query(col(tenant, "courtBookings"), where("date", ">=", from), where("date", "<=", to)))
    .then((s) => ({ ok: true, rows: s.docs.map((d) => { const x = d.data() as any; return { date: x.date, hour: x.hour, court: x.court, status: x.status, createdAt: ms(x.createdAt) } as BookingLite; }) }))
    .catch(() => ({ ok: false, rows: [] as BookingLite[] }));

/** Loads months and side data once per range; `tick` reloads (Try again, Rebuild). */
function useLoad<T>(key: string, tick: number, run: (tenant: string, onLeft: (n: number) => void) => Promise<T>): St<T> {
  const tenant = useLive((s) => s.tenant), [s, setS] = useState<St<T>>({ data: null, left: null, error: null });
  useEffect(() => {
    if (!tenant) return;
    let live = true;
    setS({ data: null, left: null, error: null });
    run(tenant, (n) => { if (live) setS((x) => ({ ...x, left: n })); })
      .then((data) => { if (live) setS({ data, left: 0, error: null }); })
      .catch((e: Error) => { if (live) setS({ data: null, left: null, error: e.message }); });
    return () => { live = false; };
  }, [tenant, key, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  return s;
}

export interface InvTabData { r: Range; from: string; months: Record<string, MonthSummary>; /** court-hours already booked per future month */ bookedAhead: Record<string, number> | null }
/** The Investors tab: months from the opening day (payback) and a year before the range; bookings already made for the next 3 months. */
export function useInvTabData(r: Range, openedOn: string | null, tick: number) {
  return useLoad<InvTabData>(`${r.from}|${r.to}|${openedOn}`, tick, async (tenant, onLeft) => {
    const today = todayISO(), from = invLoadFrom(r, today, openedOn);
    const [months, ahead] = await Promise.all([loadMonths(tenant, from, today, onLeft), bookingsIn(tenant, isoPlus(today, 1), lastDay(ymAdd(today.slice(0, 7), 3)))]);
    const bookedAhead: Record<string, number> = {};
    for (const b of ahead.rows) if (["paid", "charged", "reserved"].includes(b.status)) bookedAhead[b.date.slice(0, 7)] = (bookedAhead[b.date.slice(0, 7)] ?? 0) + 1;
    return { r, from, months, bookedAhead: ahead.ok ? bookedAhead : null };
  });
}

export interface GrowthTabData { r: Range; from: string; months: Record<string, MonthSummary>; prices: { productId: string; name: string; from: number; to: number; date: string }[]; bookings: BookingLite[] | null }
/** The Growth tab: months a year before the range, the price history, and court bookings for the last 4 weeks and next 7 days. */
export function useGrowthData(r: Range, tick: number) {
  return useLoad<GrowthTabData>(`${r.from}|${r.to}`, tick, async (tenant, onLeft) => {
    const today = todayISO(), from = growthLoadFrom(r, today);
    const [months, logs, bk] = await Promise.all([
      loadMonths(tenant, from, today, onLeft),
      getDocs(col(tenant, "priceLog")).then((s) => s.docs.map((d) => d.data() as any)).catch(() => [] as any[]),
      bookingsIn(tenant, isoPlus(today, -28), isoPlus(today, 6)),
    ]);
    const day = (t: any) => { const x = ms(t); return x == null ? null : new Date(x + 8 * 3_600_000).toISOString().slice(0, 10); };
    const prices = logs.map((l) => ({ productId: String(l.productId ?? ""), name: String(l.name ?? ""), from: l.from ?? 0, to: l.to ?? 0, date: day(l.at) ?? "" })).filter((l) => l.productId && l.date);
    return { r, from, months, prices, bookings: bk.ok ? bk.rows : null };
  });
}
