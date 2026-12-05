import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { getDocs, query, where } from "firebase/firestore";
import { anViews, blockAt, consignProfit, hourLabel, hoursOf, incomeBy, isManager, isoPlus, lineShare, moduleState, peso, storeProfit, streamOf, STREAMS, todayISO, type AnView, type ConsignProfitRow, type Stream } from "@pm/shared";
import { useSession } from "@/stores/session";
import { Banner, Icon, Segmented } from "@pm/ui";
import { col, useEventCats, useLive } from "@/data/live";
import { nCourts, startBookings, useBK } from "@/data/bookings";
import { Skeleton } from "./openplay/parts";
import TodayView from "./TodayView";
import { ExportPdf, PrintHeader } from "./ExportPdf";
import "./print.css";

const OpenPlayView = lazy(() => import("./openplay/OpenPlayView"));
const OwnerView = lazy(() => import("./owner/OwnerView"));
const InvestorsView = lazy(() => import("./investors/InvestorsView"));
const GrowthView = lazy(() => import("./growth/GrowthView"));

type Any = { [k: string]: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const dk = (d: string) => d.replaceAll("-", "");
const days = (a: string, b: string) => { const L: string[] = []; for (let d = a; d <= b; d = isoPlus(d, 1)) L.push(d); return L; };
const W = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const PRE = [["today", "Today"], ["month", "This month"], ["last", "Last month"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["custom", "Custom"]] as const;
function range(p: string, f: string, t: string): [string, string] {
  const T = todayISO(), n = new Date();
  if (p === "today") return [T, T];
  if (p === "month") return [`${T.slice(0, 8)}01`, T];
  if (p === "last") return [new Date(n.getFullYear(), n.getMonth() - 1, 1).toLocaleDateString("en-CA"), new Date(n.getFullYear(), n.getMonth(), 0).toLocaleDateString("en-CA")];
  if (p === "7" || p === "30") return [isoPlus(T, -(+p - 1)), T];
  return [f, t < f ? f : t];
}

const VIEW_LABEL: Record<AnView, string> = { overview: "Overview", openplay: "Open Play", owner: "Business Owner", investors: "Investors", growth: "Growth" };
const Lazy = ({ children }: { children: React.ReactNode }) => <Suspense fallback={<div className="mx-auto max-w-6xl px-5 py-5"><Skeleton /></div>}>{children}</Suspense>;

/** Analytics: one page, a view per licensed module (Overview, Open Play report, Business Owner, Investors, Growth). */
export default function AnalyticsPage() {
  const license = useSession((s) => s.license), now = useSession((s) => s.now), [q, setQ] = useSearchParams();
  const views = anViews((m) => moduleState(license, m, now)), want = q.get("view") as AnView | null, view = want && views.includes(want) ? want : views[0] ?? "overview";
  return (
    <>
      {views.length > 1 ? <div className="mx-auto max-w-6xl overflow-x-auto px-5 pt-5 [&_button]:min-h-11 no-print"><Segmented label="Analytics view" value={view} onChange={(v) => setQ(v === views[0] ? {} : { view: v })} options={views.map((v) => [v, VIEW_LABEL[v]] as [AnView, string])} /></div> : null}
      {view === "openplay" ? <div className="mx-auto max-w-6xl px-5 py-5"><Suspense fallback={<Skeleton />}><OpenPlayView /></Suspense></div>
        : view === "owner" ? <Lazy><OwnerView /></Lazy>
        : view === "investors" ? <Lazy><InvestorsView /></Lazy>
        : view === "growth" ? <Lazy><GrowthView /></Lazy>
        : <Overview />}
    </>
  );
}

/** Overview: income by stream, collections, courts used, Open Play, and profit (V1 admin Analytics). */
function Overview() {
  const tenant = useLive((s) => s.tenant);
  const sched = useBK((s) => s.schedule);
  const ev = useEventCats();
  // consignor prices are for managers only, like Admin › Consignment
  const showCons = useSession((s) => isManager(s.claims?.r ?? "") && moduleState(s.license, "consignment", s.now) !== "absent");
  const [p, setP] = useState("today"), [f, setF] = useState(isoPlus(todayISO(), -13)), [t, setT] = useState(todayISO());
  const [from, to] = range(p, f, t), n = days(from, to).length, pf = isoPlus(from, -n), pt = isoPlus(from, -1);
  const [D, setD] = useState<Record<string, Any[]> | null>(null), [err, setErr] = useState("");
  useEffect(() => { if (tenant) startBookings(tenant); }, [tenant]);
  useEffect(() => {
    setD(null); setErr(""); if (!tenant || p === "today") return; let live = true;
    const g = (c: string, field: string, a: string, b: string) => getDocs(query(col(tenant, c), where(field, ">=", a), where(field, "<=", b))).then((s) => s.docs.map((x) => x.data() as Any)).catch(() => [] as Any[]);
    Promise.all([g("orders", "dateKey", dk(from), dk(to)), g("orders", "dateKey", dk(pf), dk(pt)), g("settlements", "createdAt", new Date(`${from}T00:00`) as never, new Date(`${to}T23:59:59`) as never),
      g("duesPayments", "dateKey", dk(from), dk(to)), g("voucherUses", "dateKey", dk(from), dk(to)), g("courtBookings", "date", from, to), g("openPlayPaid", "dateKey", dk(from), dk(to)),
      g("restocks", "dateKey", dk(from), dk(to)), getDocs(col(tenant, "restocks")).then((s) => s.docs.map((x) => { const r = x.data() as Any; return { ...r, createdAt: r.createdAt?.toMillis?.() ?? null }; })).catch(() => []), g("expenses", "dateKey", dk(from), dk(to))])
      .then(([os, po, st, du, vu, bk, opp, rs, allRs, xs]) => { if (live) setD({ os, po, st, du, vu, bk, opp, rs, allRs, xs }); }).catch((e: Error) => { if (live) setErr(e.message); });
    return () => { live = false; };
  }, [tenant, p === "today", from, to]); // eslint-disable-line react-hooks/exhaustive-deps

  const C = useMemo(() => {
    if (!D) return null;
    const os = D.os!.filter((o) => o.status !== "void"), sales = os.reduce((s, o) => s + (o.total ?? 0), 0), prev = D.po!.filter((o) => o.status !== "void").reduce((s, o) => s + (o.total ?? 0), 0);
    const collected = os.filter((o) => ["cash", "gcash_maya", "card", "credit"].includes(o.payment?.method)).reduce((s, o) => s + (o.total ?? 0), 0) + D.st!.filter((x) => x.status !== "reversed" && x.status !== "reversedOut").reduce((s, x) => s + (x.amount ?? 0), 0) + D.du!.filter((x) => x.status !== "void").reduce((s, x) => s + (x.amount ?? 0), 0);
    const monthly = n > 62, key = (d: string) => (monthly ? d.slice(0, 7) : d), B = [...new Set(days(from, to).map(key))], bi = Object.fromEntries(B.map((b, i) => [b, i]));
    const series = Object.fromEntries(STREAMS.map(([k]) => [k, B.map(() => 0)])) as Record<Stream, number[]>;
    os.forEach((o) => { const i = bi[key(`${o.dateKey.slice(0, 4)}-${o.dateKey.slice(4, 6)}-${o.dateKey.slice(6, 8)}`)]; if (i == null) return; (o.items ?? []).forEach((l: Any) => { series[streamOf(o, l, ev)][i]! += lineShare(o, l); }); });
    const CS = Array.from({ length: nCourts() }, (_, i) => i + 1), H = hoursOf(sched), cap = { all: 0, wd: Array(7).fill(0) as number[], h: {} as Record<number, number> }, bkd = { all: 0, wd: Array(7).fill(0) as number[], h: {} as Record<number, number> };
    days(from, to).forEach((d) => { const w = new Date(`${d}T00:00`).getDay(); H.forEach((h) => CS.forEach((c) => { if (blockAt(sched, d, h, c)) return; cap.all++; cap.wd[w]!++; cap.h[h] = (cap.h[h] ?? 0) + 1; })); });
    const BK = D.bk!.filter((x) => ["paid", "charged", "reserved"].includes(x.status));
    BK.forEach((x) => { bkd.all++; bkd.wd[new Date(`${x.date}T00:00`).getDay()]!++; bkd.h[x.hour] = (bkd.h[x.hour] ?? 0) + 1; });
    const ses: Record<string, { dk: string; label: string; n: number; paid: number; free: number; unpaid: number }> = {};
    D.opp!.forEach((x) => { const s = (ses[`${x.dateKey}|${x.session}`] ??= { dk: x.dateKey, label: x.label ?? x.session, n: 0, paid: 0, free: 0, unpaid: 0 }); s.n++; if (x.payMethod === "voucher") s.free++; else if (x.payMethod === "charge" && !x.settled) s.unpaid++; else s.paid++; });
    const pfit = storeProfit(os as never, D.allRs as never, ev), RS = D.rs!.filter((r) => r.status !== "void"), XS = D.xs!.filter((x) => x.status !== "void");
    const spend = RS.reduce((s, r) => s + (r.total ?? 0), 0), exp = XS.reduce((s, x) => s + (x.amount ?? 0), 0), coach = XS.filter((x) => x.category === "Coach payouts").reduce((s, x) => s + (x.amount ?? 0), 0);
    return { sales, prev, collected, unpaid: os.filter((o) => o.status === "charged").reduce((s, o) => s + (o.balanceDue ?? 0), 0), free: D.vu!.reduce((s, x) => s + (x.value ?? 0), 0), inc: incomeBy(os as never, ev),
      B, monthly, series, cap, bkd, H, BK, coaching: BK.filter((x) => x.kind === "coaching").length, pending: D.bk!.filter((x) => x.status === "pending").length,
      SL: Object.values(ses).sort((a, b) => a.dk.localeCompare(b.dk) || a.label.localeCompare(b.label)), players: new Set(D.opp!.map((x) => x.cid || x.name)).size,
      pfit, cons: consignProfit(D.os as never), spend, exp, coach, net: collected - spend - exp };
  }, [D, sched, ev]); // eslint-disable-line react-hooks/exhaustive-deps

  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
  const card = "rounded-[var(--radius-card)] border border-border p-4";
  const short = (d: string, y?: boolean) => new Date(`${d}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", ...(y ? { year: "numeric" } : {}) });
  const rangeText = from === to ? new Date(`${from}T00:00`).toLocaleDateString("en-PH", { weekday: "long", month: "short", day: "numeric", year: "numeric" }) : `${short(from)} – ${short(to, true)}`;
  return (
    <div className="mx-auto max-w-6xl px-5 py-5">
      <PrintHeader tab="Analytics overview" range={rangeText} compared={p === "today" ? null : `sales compared with ${short(pf)} – ${short(pt, true)}`} />
      <div className="no-print mb-4 flex flex-wrap items-center gap-2">
        {PRE.map(([k, l]) => <button key={k} aria-pressed={p === k} onClick={() => setP(k)} className={`min-h-9 rounded-full px-3.5 text-[14px] font-medium ${p === k ? "bg-ink text-white" : "bg-fill"}`}>{l}</button>)}
        {p === "custom" ? <span className="flex items-center gap-2">
          <input type="date" aria-label="From" value={f} onChange={(e) => e.target.value && setF(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none" /><span className="text-muted">to</span>
          <input type="date" aria-label="To" value={t} onChange={(e) => e.target.value && setT(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none" /></span>
          : <span className="text-[14px] text-muted">{p === "today" ? new Date(`${from}T00:00`).toLocaleDateString("en-PH", { weekday: "long", month: "short", day: "numeric" }) : <>{new Date(`${from}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric" })} – {new Date(`${to}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })}</>}</span>}
        <span className="flex-1" />
        <ExportPdf />
      </div>
      {err ? <Banner kind="danger" icon="error">Couldn't load analytics: {err}</Banner> : null}
      {p === "today" ? <TodayView /> : !C ? <p className="py-10 text-center text-muted">Crunching the numbers…</p> : (
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            {[["Sales", peso(C.sales), C.prev ? <span key="d" className={C.sales >= C.prev ? "text-accent" : "text-danger"}>{C.sales >= C.prev ? "▲" : "▼"} {Math.abs(pct(C.sales - C.prev, C.prev))}% vs the {n} days before</span> : "Nothing in the period before"],
              ["Money collected", peso(C.collected), "Paid sales, account payments and dues"], ["Still unpaid", peso(C.unpaid), "Charged to accounts in this period"], ["Free passes", peso(C.free), "Value of vouchers used"]].map(([k, v, s]) => (
              <div key={k as string} className="rounded-[var(--radius-card)] bg-bg px-4 py-3"><div className="text-[13px] text-muted">{k}</div><div className="num text-[24px] font-semibold">{v}</div><div className="text-[12px] text-muted">{s}</div></div>))}
          </div>
          <section className={card}>
            <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1"><h2 className="mr-auto text-[16px] font-semibold">Income {C.monthly ? "by month" : "by day"}</h2>
              {STREAMS.map(([k, nm, c]) => <span key={k} className="flex items-center gap-1.5 text-[13px]"><i className="size-2.5 rounded-sm" style={{ background: c }} />{nm} <b className="num font-medium">{peso(C.inc[k])}</b></span>)}</div>
            {(() => { const tot = C.B.map((_, i) => STREAMS.reduce((s, [k]) => s + C.series[k][i]!, 0)), max = Math.max(1, ...tot); return (
              <div role="img" aria-label={`Income per ${C.monthly ? "month" : "day"}, highest ${peso(max)}`} className="flex h-52 items-end gap-[3px]">
                {C.B.map((b, i) => (
                  <div key={b} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${b}: ${peso(Math.round(tot[i]!))}`}>
                    <div className="flex flex-col-reverse overflow-hidden rounded-t-[4px]" style={{ height: `${(tot[i]! / max) * 100}%` }}>
                      {STREAMS.map(([k, , c]) => <div key={k} style={{ background: c, height: `${tot[i] ? (C.series[k][i]! / tot[i]!) * 100 : 0}%` }} />)}
                    </div>
                    {C.B.length <= 31 ? <span className="pt-1 text-center text-[10px] text-muted">{C.monthly ? new Date(`${b}-01T00:00`).toLocaleDateString("en-PH", { month: "short" }) : new Date(`${b}T00:00`).getDate()}</span> : null}
                  </div>))}
              </div>); })()}
          </section>
          <div className="grid gap-4 lg:grid-cols-2">
            <section className={card}>
              <h2 className="text-[16px] font-semibold">Courts used</h2>
              <p className="mb-3 text-[14px] text-muted"><b className="num text-ink">{pct(C.bkd.all, C.cap.all)}%</b> of open court-hours booked ({C.bkd.all} of {C.cap.all}), {C.coaching} coaching{C.pending ? `, ${C.pending} pending online` : ""}</p>
              <div className="grid grid-cols-7 gap-1.5">{W.map((w, i) => { const v = pct(C.bkd.wd[i]!, C.cap.wd[i]!); return (
                <div key={w} className="text-center"><div className="mx-auto flex h-24 w-full items-end rounded-md bg-fill"><div className="w-full rounded-md bg-accent" style={{ height: `${v}%` }} /></div><div className="mt-1 text-[12px] text-muted">{w}</div><div className="num text-[12px] font-medium">{v}%</div></div>); })}</div>
              <div className="mt-4 flex flex-wrap gap-1">{C.H.map((h) => { const v = pct(C.bkd.h[h] ?? 0, C.cap.h[h] ?? 0); return <span key={h} title={`${hourLabel(h)}: ${v}% booked`} className="grid h-9 min-w-12 flex-1 place-items-center rounded-md text-[11px]" style={{ background: `color-mix(in srgb, var(--color-accent) ${Math.max(6, v)}%, white)`, color: v > 55 ? "#fff" : undefined }}>{hourLabel(h).replace(" ", "")}</span>; })}</div>
            </section>
            <section className={card}>
              <h2 className="text-[16px] font-semibold">Open Play</h2>
              <p className="mb-3 text-[14px] text-muted">{C.SL.length} session{C.SL.length === 1 ? "" : "s"}, {C.SL.reduce((s, x) => s + x.n, 0)} slots, {C.players} different players</p>
              <ul className="max-h-64 divide-y divide-line overflow-y-auto text-[14px]">
                {C.SL.map((s) => <li key={s.dk + s.label} className="flex items-center gap-3 py-2"><span className="flex-1">{`${s.dk.slice(4, 6)}/${s.dk.slice(6, 8)}`} {s.label}</span><span className="num">{s.n} players</span><span className="num w-28 text-right text-muted">{s.free ? `${s.free} free` : ""}{s.unpaid ? `${s.free ? ", " : ""}${s.unpaid} unpaid` : ""}</span></li>)}
                {!C.SL.length ? <li className="py-6 text-center text-muted">No Open Play in these dates.</li> : null}
              </ul>
            </section>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <section className={card}>
              <h2 className="mb-3 text-[16px] font-semibold">Money in and out</h2>
              <dl className="grid gap-1.5 text-[15px]">
                {[["Money collected", C.collected], ["Restocks bought", -C.spend], ["Expenses and bills", -C.exp]].map(([k, v]) => <div key={k as string} className="flex justify-between"><dt className="text-muted">{k}</dt><dd className="num">{peso(v as number)}</dd></div>)}
                <div className="mt-1 flex justify-between border-t border-line pt-2 font-semibold"><dt>Net cash</dt><dd className={`num ${C.net < 0 ? "text-danger" : "text-accent"}`}>{peso(C.net)}</dd></div>
              </dl>
              <p className="mt-2 text-[13px] text-muted">Includes {peso(C.coach)} in coach payouts. Expenses count by their date, paid or not.</p>
            </section>
            <section className={card}>
              <h2 className="mb-3 text-[16px] font-semibold">Store profit</h2>
              <dl className="grid gap-1.5 text-[15px]">
                {[["Store sales with a known cost", C.pfit.withCost], ["Cost of those items", -C.pfit.cogs]].map(([k, v]) => <div key={k as string} className="flex justify-between"><dt className="text-muted">{k}</dt><dd className="num">{peso(v as number)}</dd></div>)}
                <div className="flex justify-between border-t border-line pt-2 font-semibold"><dt>Gross profit</dt><dd className="num">{peso(C.pfit.gross)} <span className="font-normal text-muted">({pct(C.pfit.gross, C.pfit.withCost)}%)</span></dd></div>
              </dl>
              {C.pfit.noCost ? <p className="mt-2 flex items-start gap-1.5 text-[13px] text-muted"><Icon name="info" size={16} />{peso(C.pfit.noCost)} of store sales have no restock cost yet, so they're left out.</p> : null}
              <h3 className="mb-1 mt-4 text-[13px] font-semibold text-muted">Top store items</h3>
              <ol className="text-[14px]">{C.pfit.top.map((x) => <li key={x.name} className="flex justify-between py-1"><span>{x.name} <span className="text-muted">× {x.qty}</span></span><span className="num">{peso(x.sales)}</span></li>)}</ol>
            </section>
          </div>
          {showCons ? <ConsignProfit rows={C.cons} /> : null}
        </div>
      )}
    </div>
  );
}

/** Profit per consignor for the period: sales after discounts minus the consignor price at the time of sale. */
function ConsignProfit({ rows }: { rows: ConsignProfitRow[] }) {
  const t = rows.reduce((a, r) => ({ qty: a.qty + r.qty, sales: a.sales + r.sales, cost: a.cost + r.cost, profit: a.profit + r.profit }), { qty: 0, sales: 0, cost: 0, profit: 0 });
  const m = (p: number, s: number) => `${s ? Math.round((p / s) * 100) : 0}%`, red = (v: number) => (v < 0 ? "text-danger" : "");
  const th = "pb-1.5 pl-3 text-right font-medium", td = "num whitespace-nowrap border-t border-line py-2 pl-3 text-right";
  return (
    <section className="rounded-[var(--radius-card)] border border-border p-4">
      <h2 className="mb-3 text-[16px] font-semibold">Consignment profit</h2>
      {!rows.length ? <p className="py-5 text-center text-muted">No consigned items sold in this period.</p> : <>
        <table className="hidden w-full text-[15px] sm:table">
          <thead><tr className="text-[13px] text-muted"><th className="pb-1.5 text-left font-medium">Consignor</th><th className={th}>Sold</th><th className={th}>Sales</th><th className={th}>Consignor price</th><th className={th}>Profit</th><th className={th}>Margin</th></tr></thead>
          <tbody>
            {rows.map((r) => <tr key={r.consignorId}><td className="border-t border-line py-2">{r.name}</td><td className={td}>{r.qty}</td><td className={td}>{peso(r.sales)}</td><td className={td}>{peso(-r.cost)}</td><td className={`${td} ${red(r.profit)}`}>{peso(r.profit)}</td><td className={`${td} ${red(r.profit)}`}>{m(r.profit, r.sales)}</td></tr>)}
            <tr className="font-semibold [&>td]:border-t-2 [&>td]:border-ink"><td className="py-2">Total</td><td className={td}>{t.qty}</td><td className={td}>{peso(t.sales)}</td><td className={td}>{peso(-t.cost)}</td><td className={`${td} ${red(t.profit)}`}>{peso(t.profit)}</td><td className={`${td} ${red(t.profit)}`}>{m(t.profit, t.sales)}</td></tr>
          </tbody>
        </table>
        <ul className="sm:hidden">
          {rows.map((r) => <li key={r.consignorId} className="border-t border-line py-2.5">
            <div className="flex justify-between gap-2"><span className="min-w-0 truncate font-medium">{r.name}</span><span className={`num ${red(r.profit)}`}>{peso(r.profit)} <span className={r.profit < 0 ? "" : "text-muted"}>{m(r.profit, r.sales)}</span></span></div>
            <div className="mt-0.5 flex justify-between gap-2 text-[13px] text-muted"><span>{r.qty} sold</span><span className="num">{peso(r.sales)} − {peso(r.cost)}</span></div>
          </li>)}
          <li className="border-t-2 border-ink py-2.5">
            <div className="flex justify-between gap-2 font-semibold"><span>Total, {t.qty} sold</span><span className={`num ${red(t.profit)}`}>{peso(t.profit)} <span className="font-normal text-muted">{m(t.profit, t.sales)}</span></span></div>
            <div className="mt-0.5 flex justify-between gap-2 text-[13px] text-muted"><span>Sales − consignor price</span><span className="num">{peso(t.sales)} − {peso(t.cost)}</span></div>
          </li>
        </ul>
        <p className="mt-2 flex items-start gap-1.5 text-[13px] text-muted"><Icon name="info" size={16} />Sales are after discounts. Damaged or lost items aren't included. See each consignor's statement.</p>
      </>}
    </section>
  );
}
