import { useEffect, useState } from "react";
import { Link } from "react-router";
import { cashierRows, coachRows, lastSeenOf, moduleState, peso, playersIn, queueStats, todayISO, winBack, type storeRows } from "@pm/shared";
import type { OwnerData } from "@/data/ownerData";
import { loadReports } from "@/data/opReport";
import { useLive } from "@/data/live";
import { useSession } from "@/stores/session";
import { useMembershipOn, useOpReportOn } from "@/lib/modules";
import { Card, Empty, fmtDay, Row } from "../parts";

const AMBER = "text-[#9A3412]";
const usePresent = (m: string) => { const lic = useSession((s) => s.license), now = useSession((s) => s.now); return moduleState(lic, m, now) !== "absent"; };
const daysAgo = (d: string, today: string) => Math.round((Date.parse(`${today}T00:00Z`) - Date.parse(`${d}T00:00Z`)) / 86_400_000);
const shortDay = (d: string) => fmtDay(d).replace(/, \d{4}$/, "");

export function Players({ d }: { d: OwnerData }) {
  const customers = useLive((s) => s.customers), p = playersIn(d.months, d.r, d.span), name = (id: string) => customers.find((c) => c.id === id)?.name ?? "Removed customer";
  return (
    <Card title="Players" sub="With a customer record" how="Counts sales and Open Play slots that have a customer attached. A first-timer had no visit in the 12 months before this range.">
      <div className="flex gap-6"><div><div className="num text-[24px] font-semibold">{p.first}</div><div className="text-[13px] text-muted">first-timers</div></div><div><div className="num text-[24px] font-semibold">{p.back}</div><div className="text-[13px] text-muted">came back</div></div></div>
      {d.t.orders && d.t.visits / d.t.orders < 0.4 ? <p className="mt-2 text-[13px] text-muted">Most sales have no customer attached, so these numbers are partial.</p> : null}
      <h3 className="mt-3 text-[13px] font-semibold text-muted">Top players</h3>
      {p.top.length ? p.top.map((x) => <Row key={x.id} left={name(x.id)} right={<span className="text-muted">{x.visits} {x.visits === 1 ? "visit" : "visits"} · {peso(x.spend)}</span>} />) : <Empty>No sales with a customer in this range.</Empty>}
    </Card>
  );
}

export function OpenPlayQueue({ d }: { d: OwnerData }) {
  const on = useOpReportOn(), tenant = useLive((s) => s.tenant);
  const [s, setS] = useState<{ q: ReturnType<typeof queueStats> | null; err: string | null }>({ q: null, err: null }), [tick, setTick] = useState(0);
  useEffect(() => {
    if (!on || !tenant) return; let live = true; setS({ q: null, err: null });
    loadReports(tenant, d.r.from.replaceAll("-", ""), d.r.to.replaceAll("-", "")).then((R) => { if (live) setS({ q: queueStats(R, d.t.days), err: null }); }).catch((e: Error) => { if (live) setS({ q: null, err: e.message }); });
    return () => { live = false; };
  }, [on, tenant, d.r.from, d.r.to, d.t.days, tick]);
  if (!on) return null;
  const n1 = (x: number | null) => (x == null ? "—" : x.toFixed(1)), min = (x: number | null) => (x == null ? "—" : `${Math.round(x / 60000)} min`);
  return (
    <Card title="Open Play queue" sub="From the queue, across the range">
      {s.err ? <p className="text-[14px] text-danger">Couldn't load the queue: {s.err} <button className="min-h-11 font-semibold text-accent" onClick={() => setTick((x) => x + 1)}>Try again</button></p>
        : !s.q ? <div role="status" aria-label="Loading" className="h-24 animate-pulse rounded-md bg-fill" />
        : s.q.playersPerSession == null ? <Empty>No Open Play sessions in this range.</Empty> : <>
          <Row left={<span className="text-muted">Average wait for a game</span>} right={<b>{min(s.q.avgWaitMs)}</b>} />
          <Row left={<span className="text-muted">Games per player per week</span>} right={<b>{n1(s.q.gamesPerPlayerWeek)}</b>} />
          <Row left={<span className="text-muted">Players per session</span>} right={<b>{Math.round(s.q.playersPerSession)}</b>} />
        </>}
      <Link to="/admin/a_an?view=openplay" className="no-print mt-2 inline-flex min-h-11 items-center text-[13px] font-medium text-accent">Full detail per session is in the Open Play tab.</Link>
    </Card>
  );
}

export function Staff({ d }: { d: OwnerData }) {
  const rows = cashierRows(d.t), q = (name: string, status?: string) => `/admin/a_ord?from=${d.r.from}&to=${d.r.to}&cashier=${encodeURIComponent(name)}${status ? `&status=${status}` : ""}`;
  const cell = (v: string, hi: boolean, to: string, what: string) => (
    <td className="py-1.5 text-right"><Link to={to} aria-label={`${what}: ${v}${hi ? ", over twice the team average" : ""}`} className={`num inline-flex min-h-11 items-center justify-end underline decoration-dotted underline-offset-4 ${hi ? `${AMBER} font-semibold` : ""}`}>{v}</Link></td>
  );
  return (
    <Card title="Staff and shifts" sub="Sales and corrections by cashier" how="Refunds are orders voided after their shift closed. Amber means more than twice the team average.">
      {!rows.length ? <Empty>No sales in this range.</Empty> : <>
        <div className="overflow-x-auto"><table className="w-full text-[14px]">
          <thead><tr className="text-left text-[13px] text-muted"><th className="py-1 font-medium">Cashier</th><th className="py-1 text-right font-medium">Sales</th><th className="py-1 text-right font-medium">Voids</th><th className="py-1 text-right font-medium">Discounts</th><th className="py-1 text-right font-medium">Refunds</th></tr></thead>
          <tbody className="divide-y divide-line">{rows.map((r) => (
            <tr key={r.name}><td className="py-1.5">{r.name}</td><td className="num py-1.5 text-right">{peso(r.sales)}</td>
              {cell(String(r.voids), r.high.voids, q(r.name, "void"), `${r.name} voids`)}{cell(peso(r.discountValue), r.high.discounts, q(r.name, "discount"), `${r.name} discounts`)}
              <td className={`num py-1.5 text-right ${r.high.refunds ? `${AMBER} font-semibold` : ""}`}>{peso(r.refundValue)}</td></tr>))}</tbody>
        </table></div>
        <p className="mt-2 text-[13px] text-muted">Tap a number to see each order and the reason given.</p>
      </>}
    </Card>
  );
}

export function Store({ s }: { s: ReturnType<typeof storeRows> }) {
  const inv = usePresent("inventory");
  return (
    <Card title="Store" sub="Last 30 days" how="Running low: stock left at the last 30 days' pace, 7 days or less. Not moving: nothing sold in 30 days, valued at the last restock cost.">
      <h3 className="text-[13px] font-semibold text-muted">Best sellers</h3>
      {s.best.length ? s.best.map((x) => <Row key={x.productId} left={x.name} right={`${x.qty} sold`} />) : <Empty>No store sales in the last 30 days.</Empty>}
      {inv ? <>
        <h3 className="mt-3 text-[13px] font-semibold text-muted">Running low</h3>
        {s.low.length ? s.low.map((x) => <Row key={x.productId} left={x.name} right={<span className={AMBER}>{x.left} left · {x.days ? `~${x.days} ${x.days === 1 ? "day" : "days"}` : "under a day"}</span>} />) : <Empty>Nothing is running low.</Empty>}
        <h3 className="mt-3 text-[13px] font-semibold text-muted">Not moving</h3>
        {s.idle.length ? s.idle.slice(0, 8).map((x) => <Row key={x.productId} left={x.name} right={<span className="text-muted">0 sold in 30 days · {peso(x.stockValue)} in stock</span>} />) : <Empty>Everything in stock sold at least once.</Empty>}
      </> : null}
    </Card>
  );
}

export function WinBack({ d }: { d: OwnerData }) {
  const on = useMembershipOn(), customers = useLive((s) => s.customers), today = todayISO();
  if (!on) return null;
  const L = winBack(customers as never, lastSeenOf(d.months), today).slice(0, 10);
  return (
    <Card title="Members to win back" sub="Expiring in 30 days or not seen in 21">
      {!L.length ? <Empty>No members to follow up right now.</Empty> : L.map((m) => (
        <Row key={m.id} left={<Link to="/admin/a_acct" className="inline-flex min-h-11 items-center">{m.name}{m.plan ? ` · ${m.plan}` : ""}</Link>}
          right={<span className="text-muted">{m.why === "expires" ? `expires ${shortDay(m.date)}` : m.date ? `last visit ${daysAgo(m.date, today)} days ago` : "not seen yet"}</span>} />))}
    </Card>
  );
}

export function Coaches({ d }: { d: OwnerData }) {
  const on = usePresent("coaches");
  if (!on) return null;
  const L = coachRows(d.t);
  return (
    <Card title="Coaches" sub="Sessions and income they brought in" how="Sale lines with a coach picked. Income is what the customer paid for those lines, after discounts.">
      {L.length ? L.map((c) => <Row key={c.name} left={c.name} right={`${c.sessions} ${c.sessions === 1 ? "session" : "sessions"} · ${peso(c.income)}`} />) : <Empty>No coaching sessions in this range.</Empty>}
    </Card>
  );
}
