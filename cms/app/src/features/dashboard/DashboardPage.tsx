import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { getDocs, query, where } from "firebase/firestore";
import { blockAt, expBalance, hourLabel, hoursOf, isoPlus, memStatus, peso, productBlock, stockStatus, todayISO } from "@pm/shared";
import { Icon } from "@pm/ui";
import { col, useLive } from "@/data/live";
import { nCourts, startBookings, useBK } from "@/data/bookings";
import { useShiftSummary } from "@/features/shift/ShiftSheets";
import { useLiveQuery } from "@/data/useQuery";
import { useMembershipOn } from "@/lib/modules";
import { bookedConflicts, useCoachSeries } from "@/data/coachAvail";
import { useOpenMoves } from "@/data/consignData";
import { useTabLevel } from "@/lib/useTab";

interface O { total?: number; status: string; dateKey: string; createdAt?: { toMillis(): number } | null }
const dk = (d: string) => d.replaceAll("-", "");
const ok = (o: O) => o.status !== "void";

/** Owner's dashboard: income today and this month, what's happening, and what needs attention (V1 Dashboard). */
export default function DashboardPage() {
  const nav = useNavigate();
  const { tenant, products, customers, shift, settings } = useLive();
  const sched = useBK((s) => s.schedule), pending = useBK((s) => s.pending);
  const sum = useShiftSummary(), memOn = useMembershipOn();
  const [d, setD] = useState<{ os14: O[]; mo: O[]; lmo: O[]; bk: { status: string; hour: number; court: number; customerName?: string }[]; op: { checkedIn?: boolean; checkedOut?: boolean; payMethod?: string; settled?: boolean }[] } | null>(null);
  const [err, setErr] = useState("");
  const T = todayISO();
  useEffect(() => { if (tenant) startBookings(tenant); }, [tenant]);
  useEffect(() => {
    if (!tenant) return;
    const t = new Date(), m1 = `${T.slice(0, 8)}01`, lm = new Date(t.getFullYear(), t.getMonth() - 1, 1), lmEnd = new Date(t.getFullYear(), t.getMonth(), 0);
    const lm1 = lm.toLocaleDateString("en-CA"), lmT = new Date(t.getFullYear(), t.getMonth() - 1, Math.min(t.getDate(), lmEnd.getDate())).toLocaleDateString("en-CA");
    const ord = (a: string, b: string) => getDocs(query(col(tenant, "orders"), where("dateKey", ">=", dk(a)), where("dateKey", "<=", dk(b)))).then((s) => s.docs.map((x) => x.data() as O));
    Promise.all([ord(isoPlus(T, -13), T), ord(m1, T), ord(lm1, lmT), getDocs(query(col(tenant, "courtBookings"), where("date", "==", T))).then((s) => s.docs.map((x) => x.data() as never)).catch(() => []),
      getDocs(query(col(tenant, "openPlayPaid"), where("dateKey", "==", dk(T)))).then((s) => s.docs.map((x) => x.data() as never)).catch(() => [])])
      .then(([os14, mo, lmo, bk, op]) => setD({ os14, mo, lmo, bk, op })).catch((e: Error) => setErr(e.message));
  }, [tenant, T]);
  const unpaidRs = useLiveQuery<{ total: number; status: string }>(tenant ? query(col(tenant, "restocks"), where("payment.status", "==", "unpaid")) : null, [tenant]);
  const openExp = useLiveQuery<{ amount: number; paid: number; dueDate: string; payee?: string | null; category: string; status: string; source?: string }>(tenant ? query(col(tenant, "expenses"), where("status", "in", ["unpaid", "partial"])) : null, [tenant]);
  const coachBk = useLiveQuery<{ coachId: string; date: string; hour: number; hours: number; coachStatus: string }>(tenant ? query(col(tenant, "coachBookings"), where("date", ">=", T), where("date", "<=", isoPlus(T, 14))) : null, [tenant, T]);
  const coachSeries = useCoachSeries(null), coaches = useLive((s) => s.coaches);
  const coachOff = coaches.map((c) => ({ c, n: bookedConflicts(coachSeries.rows.filter((x) => x.coachId === c.id), coachBk.rows.filter((b) => b.coachId === c.id && b.coachStatus !== "declined")).length })).filter((x) => x.n && !coachSeries.loading);
  const noFee = products.filter((p) => productBlock(p) === "coachFee");
  const coachWait = coachBk.rows.filter((b) => b.coachStatus === "pending").length;
  const drafts = useLiveQuery<{ status: string }>(tenant ? query(col(tenant, "coachPayouts"), where("status", "==", "draft")) : null, [tenant]);

  // owed = open lines (no payout yet); for payment = unpaid consignment payout bills from the open-expenses listener (no payout reads)
  const consOn = useTabLevel("a_cons") !== "hide", consMoves = useOpenMoves(consOn);
  const consExp = consOn ? openExp.rows.filter((e) => e.source === "consign_payout" && e.status !== "void") : [];
  const consFor = consExp.reduce((s, e) => s + expBalance(e), 0), consDue = consMoves.reduce((s, m) => s + m.amount, 0) + consFor;
  const consN = new Set([...consMoves.map((m) => m.consignorName), ...consExp.map((e) => e.payee ?? "")]).size;

  const by = useMemo(() => { const m: Record<string, number> = {}; d?.os14.filter(ok).forEach((o) => { m[o.dateKey] = (m[o.dateKey] ?? 0) + (o.total ?? 0); }); return m; }, [d]);
  const tot = (L: O[]) => L.filter(ok).reduce((s, o) => s + (o.total ?? 0), 0);
  const cut = Date.now() - 864e5, today = by[dk(T)] ?? 0;
  const yest = (d?.os14 ?? []).filter((o) => ok(o) && o.dateKey === dk(isoPlus(T, -1)) && (o.createdAt?.toMillis() ?? 0) <= cut).reduce((s, o) => s + (o.total ?? 0), 0);
  const cmp = (a: number, b: number, what: string) => (b > 0 ? <><span className={a >= b ? "text-accent" : "text-danger"}>{a >= b ? "▲" : "▼"} {Math.abs(Math.round(((a - b) / b) * 100))}%</span> vs {what} ({peso(b)})</> : <>Nothing yet {what}</>);
  let cap = 0; hoursOf(sched).forEach((h) => { for (let c = 1; c <= nCourts(); c++) if (!blockAt(sched, T, h, c)) cap++; });
  const BK = (d?.bk ?? []).filter((x) => ["paid", "charged", "reserved"].includes(x.status)), hr = new Date().getHours(), nx = BK.filter((x) => x.hour >= hr).sort((a, b) => a.hour - b.hour || a.court - b.court)[0];
  const OP = d?.op ?? [], inN = OP.filter((x) => x.checkedIn && !x.checkedOut).length, opUn = OP.filter((x) => x.payMethod === "charge" && !x.settled).length;
  const tr = products.filter((p) => p.trackStock && p.type !== "package"), outs = tr.filter((p) => ["out", "neg"].includes(stockStatus(p))), lows = tr.filter((p) => stockStatus(p) === "low");
  const owe = customers.filter((c) => (c.balance ?? 0) > 0), rs = unpaidRs.rows.filter((r) => r.status !== "void");
  const ex = openExp.rows.filter((e) => e.status !== "void"), lead = Math.max(1, Number(settings.expDueDays) || 5), od = ex.filter((e) => e.dueDate < T), sn = ex.filter((e) => e.dueDate >= T && e.dueDate <= isoPlus(T, lead));
  const memSoon = memOn ? customers.filter((c) => memStatus(c, settings, T) === "soon") : [];
  const A: [boolean, string, string, string, string][] = [
    ...(!shift ? [[true, "point_of_sale", "No shift open", "Payments can't be taken until a shift is opened.", "/pos"] as [boolean, string, string, string, string]] : []),
    ...(pending.length ? [[false, "event_upcoming", `${pending.length} online court booking${pending.length > 1 ? "s" : ""} waiting`, "Verify GCash payments and approve requests in Court Bookings.", "/pos/bk"] as [boolean, string, string, string, string]] : []),
    ...(opUn ? [[true, "payments", `${opUn} Open Play player${opUn > 1 ? "s" : ""} not paid yet`, "Settle-later slots from today's session.", "/pos/op"] as [boolean, string, string, string, string]] : []),
    ...(outs.length + lows.length ? [[!!outs.length, "inventory_2", `${outs.length + lows.length} item${outs.length + lows.length > 1 ? "s" : ""} low or out of stock`, [...outs, ...lows].slice(0, 3).map((p) => p.name).join(", "), "/admin/a_inv"] as [boolean, string, string, string, string]] : []),
    ...(rs.length ? [[false, "local_shipping", `${peso(rs.reduce((s, r) => s + r.total, 0))} owed to suppliers`, `${rs.length} unpaid restock${rs.length > 1 ? "s" : ""}`, "/admin/a_inv"] as [boolean, string, string, string, string]] : []),
    ...(consDue ? [[false, "storefront", `${peso(consDue)} owed to consignors`, `${consN} consignor${consN > 1 ? "s" : ""}${consFor ? ` · ${peso(consFor)} for payment` : ""}`, "/admin/a_cons"] as [boolean, string, string, string, string]] : []),
    ...(od.length ? [[true, "event_busy", `${peso(od.reduce((s, e) => s + expBalance(e), 0))} in overdue bills`, od.slice(0, 3).map((e) => e.payee ?? e.category).join(", "), "/admin/a_exp"] as [boolean, string, string, string, string]] : []),
    ...(sn.length ? [[false, "event_upcoming", `${sn.length} bill${sn.length > 1 ? "s" : ""} due in ${lead} days, ${peso(sn.reduce((s, e) => s + expBalance(e), 0))}`, sn.slice(0, 3).map((e) => e.payee ?? e.category).join(", "), "/admin/a_exp"] as [boolean, string, string, string, string]] : []),
    ...coachOff.map(({ c, n }) => [false, "event_busy", `${c.name} is off but has ${n} session${n > 1 ? "s" : ""}`, "Move the sessions or ask the coach to open those hours.", "/admin/a_coach"] as [boolean, string, string, string, string]),
    ...(noFee.length ? [[false, "sports", `${noFee.length} coaching package${noFee.length > 1 ? "s need a" : " needs a"} coach fee`, "They can't be booked until the fee is set in Settings › Menu.", "/admin/a_menu"] as [boolean, string, string, string, string]] : []),
    ...(coachWait ? [[false, "sports", `${coachWait} coaching request${coachWait > 1 ? "s" : ""} waiting for a coach`, "Coaches accept their own requests. You can approve for them in Coaches › Requests.", "/admin/a_coach"] as [boolean, string, string, string, string]] : []),
    ...(drafts.rows.length ? [[false, "sports", `${drafts.rows.length} coach payout draft${drafts.rows.length > 1 ? "s" : ""} to finalize`, "Finalize them in Coaches so they count as expenses.", "/admin/a_coach"] as [boolean, string, string, string, string]] : []),
    ...(memSoon.length ? [[false, "card_membership", `${memSoon.length} membership${memSoon.length > 1 ? "s" : ""} expiring soon`, memSoon.slice(0, 3).map((c) => c.name).join(", "), "/pos/acct"] as [boolean, string, string, string, string]] : []),
    ...(owe.length ? [[false, "account_balance_wallet", `${peso(owe.reduce((s, c) => s + (c.balance ?? 0), 0))} owed by customers`, `${owe.length} account${owe.length > 1 ? "s" : ""} with a balance`, "/pos/acct"] as [boolean, string, string, string, string]] : []),
  ];
  const days = Array.from({ length: 14 }, (_, i) => isoPlus(T, i - 13)), vals = days.map((x) => by[dk(x)] ?? 0), max = Math.max(1, ...vals);
  const tile = (to: string, ic: string, l: string, v: React.ReactNode, s: string) => (
    <button onClick={() => nav(to)} className="flex flex-col rounded-[var(--radius-card)] border border-border p-4 text-left hover:shadow-[var(--shadow-lift)]">
      <span className="flex items-center gap-1.5 text-[13px] text-muted"><Icon name={ic} size={18} />{l}</span><b className="num mt-1 text-[24px] font-semibold">{v}</b><span className="mt-auto truncate pt-1 text-[13px] text-muted">{s}</span>
    </button>);

  if (err) return <p className="p-8 text-center text-danger">Couldn't load the dashboard: {err}</p>;
  return (
    <div className="mx-auto max-w-6xl px-5 py-5">
      <div className="grid gap-3 sm:grid-cols-2">
        {[["Income today", today, cmp(today, yest, "yesterday at this time")], ["Income this month", d ? tot(d.mo) : 0, d ? cmp(tot(d.mo), tot(d.lmo), "the same days last month") : null]].map(([k, v, s]) => (
          <div key={k as string} className="rounded-[var(--radius-card)] bg-accent-soft/60 p-5">
            <div className="text-[15px] text-muted">{k as string}</div><div className="num mt-1 text-[34px] font-bold leading-none">{d ? peso(v as number) : "…"}</div><div className="mt-2 text-[14px] text-muted">{d ? s : "Loading…"}</div>
          </div>))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tile("/pos/bk", "sports_tennis", "Courts today", <>{BK.length} <small className="text-[15px] font-normal text-muted">of {cap} hrs</small></>, nx ? `Next: Court ${nx.court} at ${hourLabel(nx.hour)}${nx.customerName ? `, ${nx.customerName}` : ""}` : BK.length ? "No more bookings today" : "No bookings today")}
        {tile("/pos/op", "groups", "Open Play today", <>{OP.length} <small className="text-[15px] font-normal text-muted">players</small></>, OP.length ? `${inN} on site now` : "No payments recorded yet")}
        {tile("/pos", "point_of_sale", "Cash in drawer", shift && sum ? peso(sum.expected) : "—", shift ? "Expected in the open shift" : "No shift open")}
        {tile("/pos/acct", "account_balance_wallet", "Owed by customers", peso(owe.reduce((s, c) => s + (c.balance ?? 0), 0)), `${owe.length} account${owe.length === 1 ? "" : "s"}`)}
      </div>
      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_1.1fr]">
        <section className="rounded-[var(--radius-card)] border border-border p-4">
          <h2 className="mb-2 text-[16px] font-semibold">Needs your attention</h2>
          {A.length ? A.map(([bad, ic, h, s, to]) => (
            <button key={h} onClick={() => nav(to)} className="flex min-h-14 w-full items-center gap-3 rounded-[var(--radius-field)] px-2 py-2 text-left hover:bg-bg">
              <span className={`grid size-9 shrink-0 place-items-center rounded-full ${bad ? "bg-[color-mix(in_srgb,var(--color-danger)_12%,white)] text-danger" : "bg-[color-mix(in_srgb,var(--color-warn)_14%,white)] text-warn"}`}><Icon name={ic} size={20} /></span>
              <span className="min-w-0 flex-1"><b className="block font-medium">{h}</b><span className="block truncate text-[13px] text-muted">{s}</span></span><Icon name="chevron_right" className="text-muted" />
            </button>)) : <p className="flex items-center gap-2 py-2 text-muted"><Icon name="check_circle" className="text-accent" />All clear. Nothing needs your attention right now.</p>}
        </section>
        <section className="rounded-[var(--radius-card)] border border-border p-4">
          <h2 className="mb-3 text-[16px] font-semibold">Income, last 14 days</h2>
          <div role="img" aria-label={`Income for the last 14 days, highest ${peso(max)}`} className="flex h-44 items-end gap-1.5">
            {days.map((x, i) => (
              <div key={x} className="group relative flex h-full flex-1 flex-col justify-end">
                <div title={`${x}: ${peso(vals[i]!)}`} className={`rounded-t-[5px] ${x === T ? "bg-accent" : "bg-accent/45"}`} style={{ height: `${Math.max(vals[i]! ? 3 : 0, (vals[i]! / max) * 100)}%` }} />
                <span className="pt-1 text-center text-[11px] text-muted">{new Date(`${x}T00:00`).getDate()}</span>
              </div>))}
          </div>
        </section>
      </div>
    </div>
  );
}
