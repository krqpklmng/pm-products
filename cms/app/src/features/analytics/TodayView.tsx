import { useEffect, useMemo, useState } from "react";
import { getDocs, query, where } from "firebase/firestore";
import { blockAt, bookingGroups, hourLabel, hoursOf, incomeBy, INSIGHT_LABEL, isoPlus, manilaHour, orderDue, peso, productsSold, salesPace, salesSplit, STREAMS, tendered, todayInsights, todayISO, todaySessions, type InsightKind, type TodaySession } from "@pm/shared";
import { Banner, Button, Icon } from "@pm/ui";
import { col, useEventCats, useLive, type Order } from "@/data/live";
import { nCourts, startBookings, useBK, watchDay } from "@/data/bookings";
import { loadPlayers, loadSessions, saveLimit, startOpenPlay, useOP, type PaidDoc } from "@/data/openplay";
import { useLiveQuery } from "@/data/useQuery";
import { useModuleActive } from "@/lib/modules";
import { useTabLevel } from "@/lib/useTab";
import { useShiftSummary } from "@/features/shift/ShiftSheets";

type O = Order & { openPlay?: unknown };
type Paid = Pick<PaidDoc, "session" | "name" | "cid" | "payMethod" | "settled" | "label" | "dateKey">;
interface Money { status?: string; amount?: number; total?: number; method?: string }
interface Exp extends Money { category?: string; payee?: string | null; description?: string }
const dk = (d: string) => d.replaceAll("-", "");
const card = "rounded-[var(--radius-card)] border border-border p-4 sm:p-5";
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const TONE: Record<InsightKind, string> = { act: "text-danger", collect: "text-[#92400e]", stock: "text-[#92400e]", check: "text-[#92400e]", good: "text-accent", idea: "text-[#1d4ed8]" };
const [COURT, COACH, OP] = STREAMS.map((s) => s[2]) as [string, string, string];
const ms = (o: { createdAt?: unknown }) => (o.createdAt as { toMillis?: () => number } | null | undefined)?.toMillis?.() ?? null;

/** The current Manila day, live: sales, payments, courts, coaching, Open Play, products, expenses and what stands out. */
export default function TodayView() {
  const { tenant, products, customers, shift } = useLive();
  const ev = useEventCats();
  const sched = useBK((s) => s.schedule), days = useBK((s) => s.days), pending = useBK((s) => s.pending);
  const { sessions, cfg, sessErr, demo } = useOP();
  const opOn = useModuleActive("openPlay"), bkOn = useModuleActive("bookings"), sum = useShiftSummary(), canEdit = useTabLevel("a_an") === "edit";
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const T = todayISO(new Date(now)), K = dk(T), on = !!tenant;

  useEffect(() => { if (tenant && bkOn) { startBookings(tenant); watchDay(T); } }, [tenant, bkOn, T]);
  useEffect(() => {
    if (!tenant || !opOn) return;
    startOpenPlay(tenant);
    const load = () => { if (useOP.getState().cfg.clubUrl) void loadSessions().then(() => useOP.getState().sessions.filter((s) => s.day === K).forEach((s) => void loadPlayers(s.code))); };
    load();
    const t = setInterval(load, 300_000);
    return () => clearInterval(t);
  }, [tenant, opOn, K, cfg.clubUrl]);

  const byDay = <X,>(name: string) => useLiveQuery<X>(on ? query(col(tenant!, name), where("dateKey", "==", K)) : null, [tenant, K]); // eslint-disable-line react-hooks/rules-of-hooks
  const orders = byDay<O>("orders"), exp = byDay<Exp>("expenses"), restocks = byDay<Money>("restocks"), dues = byDay<Money>("duesPayments"), uses = byDay<{ value?: number }>("voucherUses"), paidToday = byDay<Paid>("openPlayPaid");
  const settle = useLiveQuery<Money>(on ? query(col(tenant!, "settlements"), where("createdAt", ">=", new Date(`${T}T00:00:00+08:00`))) : null, [tenant, T]);
  // Players can pay days ahead, so today's sessions are read by session and not only by payment date.
  const codes = useMemo(() => [...new Set([...sessions.filter((s) => s.day === K).map((s) => s.code), ...Object.entries(cfg.limits ?? {}).filter(([, l]) => l.day === K).map(([c]) => c)])].sort().slice(0, 30), [sessions, cfg.limits, K]);
  const early = useLiveQuery<Paid>(on && codes.length ? query(col(tenant!, "openPlayPaid"), where("session", "in", codes)) : null, [tenant, codes.join()]);

  const [past, setPast] = useState<{ hour: number; total: number }[][]>([]);
  useEffect(() => {
    if (!tenant) return;
    let live = true;
    setPast([]);
    Promise.all([7, 14, 21, 28].map((b) => getDocs(query(col(tenant, "orders"), where("dateKey", "==", dk(isoPlus(T, -b)))))
      .then((s) => s.docs.map((x) => x.data() as O).filter((o) => o.status !== "void").map((o) => ({ hour: manilaHour(ms(o) ?? 0), total: o.total ?? 0 }))).catch(() => [])))
      .then((r) => { if (live) setPast(r); });
    return () => { live = false; };
  }, [tenant, T]);

  const h = manilaHour(now), weekday = new Date(`${T}T00:00`).toLocaleDateString("en-PH", { weekday: "long" });
  const C = useMemo(() => {
    const os = orders.rows.filter((o) => o.status !== "void"), voids = orders.rows.filter((o) => o.status === "void"), split = salesSplit(os), sales = split.sales;
    const active = <X extends Money>(L: X[]) => L.filter((x) => !["void", "reversed", "reversedOut"].includes(x.status ?? ""));
    const add = (L: Money[]) => L.reduce((s, x) => s + (x.amount ?? x.total ?? 0), 0), real = (m?: string) => m === "cash" || m === "gcash_maya" || m === "card";
    const received = os.filter((o) => real(o.payment?.method)).reduce((s, o) => s + tendered(o), 0) + add(active(settle.rows).filter((x) => real(x.method))) + add(active(dues.rows));
    const XS = active(exp.rows), RS = active(restocks.rows), expenses = add(XS), restocked = add(RS);
    const slots = [...new Map([...paidToday.rows, ...early.rows].map((x) => [x.id, x])).values()];
    const ses = todaySessions({ dateKey: K, sessions, limits: cfg.limits ?? {}, slots, orders: os });
    const sesCodes = new Set(ses.map((s) => s.code)), players = new Set(slots.filter((x) => sesCodes.has(x.session)).map((x) => x.cid || x.name)).size;
    const sold = productsSold(os), stock = (id: string | null) => { const p = products.find((x) => x.id === id); return p?.trackStock && p.type !== "package" ? p.stockQty ?? 0 : null; };
    const day = Object.values(days[T] ?? {}), BK = day.filter((x) => ["paid", "charged", "reserved"].includes(x.status)), coachSlots = BK.filter((x) => x.kind === "coaching"), rental = BK.filter((x) => x.kind !== "coaching");
    const H = hoursOf(sched), CS = Array.from({ length: nCourts() }, (_, i) => i + 1), at = new Map(day.map((x) => [`${x.court}:${x.hour}`, x]));
    const freeByHour = H.map((hour) => { const open = CS.filter((c) => !blockAt(sched, T, hour, c)); return { hour, cap: open.length, free: open.filter((c) => !at.has(`${c}:${hour}`)).length }; });
    const otherDue = os.filter((o) => o.status === "charged" && !o.openPlay && orderDue(o) > 0);
    return { os, voids, split, sales, inc: incomeBy(os as never, ev), received, XS, expenses, RS, restocked, ses, players, sold: sold.map((p) => ({ ...p, stock: stock(p.productId) })), BK, coaching: bookingGroups(coachSlots), coachHrs: coachSlots.length, rental, rentalN: bookingGroups(rental).length,
      H, CS, at, freeByHour, cap: freeByHour.reduce((s, x) => s + x.cap, 0), free: freeByHour.reduce((s, x) => s + x.free, 0), dueList: os.filter((o) => o.status === "charged" && orderDue(o) > 0).map((o) => ({ id: o.id, name: o.customerName ?? o.orderNo, what: o.openPlay ? "Open Play" : (o.items ?? []).map((l) => l.name).join(", "), due: orderDue(o) })).sort((a, b) => b.due - a.due),
      otherDue: { count: otherDue.length, amount: otherDue.reduce((s, o) => s + orderDue(o), 0) }, voidAmt: voids.reduce((s, o) => s + (o.total ?? 0), 0), disc: os.filter((o) => (o.discountAmount ?? 0) > 0 && o.payment?.method !== "voucher") };
  }, [orders.rows, settle.rows, dues.rows, exp.rows, restocks.rows, paidToday.rows, early.rows, sessions, cfg.limits, products, days, sched, K, T, ev]);

  const pace = useMemo(() => salesPace(C.sales, h, past), [C.sales, h, past]);
  const insights = todayInsights({ now, weekday, open: sched.open, close: sched.close, sales: C.sales, pace, sessions: opOn ? C.ses : [], unpaidOther: C.otherDue, products: C.sold, freeByHour: bkOn ? C.freeByHour : [], pendingOnline: bkOn ? pending.length : 0, voids: { count: C.voids.length, amount: C.voidAmt }, received: C.received, expenses: C.expenses });

  if (orders.error) return <Banner kind="danger" icon="error">Couldn't load today's sales: {orders.error}</Banner>;
  if (!tenant || orders.loading) return <p className="py-10 text-center text-muted">Loading today…</p>;

  const S = C.split, pays = ([["Cash", S.cash, "var(--color-pay-cash)"], ["GCash / Maya", S.gcash, "var(--color-pay-ewallet)"], ["Card", S.card, "var(--color-pay-card)"], ["Account credit", S.credit, "var(--color-pay-credit)"], ["Charged, paid later", S.paidLater, "#6b7280"], ["Other", S.other, "var(--color-pay-voucher)"], ["Not paid yet", S.unpaid + S.settleLater, "#9ca3af"]] as const).filter(([k, v]) => v > 0 || k === "Cash" || k === "GCash / Maya" || k === "Not paid yet");
  const slotsTotal = C.ses.every((x) => x.cap != null) ? C.ses.reduce((s, x) => s + x.cap!, 0) : 0, clients = C.ses.reduce((s, x) => s + x.clients, 0), qty = C.sold.reduce((s, p) => s + p.qty, 0), out = C.expenses + C.restocked;
  const start = Date.parse(`${T}T00:00:00+08:00`), fresh = customers.filter((c) => (ms(c as { createdAt?: unknown }) ?? 0) >= start).length;
  const counts: [string, React.ReactNode, string][] = [
    ...(bkOn ? [["Courts booked", plural(C.rental.length, "hr"), plural(C.rentalN, "booking")], ["Coaching", C.coaching.length, `${plural(C.coaching.length, "session").replace(/^\d+ /, "")}, ${plural(C.coachHrs, "hour")}`]] as [string, React.ReactNode, string][] : []),
    ...(opOn ? [["Open Play", C.ses.length, C.ses.length === 1 ? "session" : "sessions"], ["Open Play clients", clients, slotsTotal ? `for ${slotsTotal} slots` : C.ses.length ? "Some slots not set" : "No sessions"]] as [string, React.ReactNode, string][] : []),
    ["Products sold", qty, peso(C.sold.reduce((s, p) => s + p.sales, 0))],
    ...(exp.error ? [] : [["Expenses", C.XS.length, peso(C.expenses)]] as [string, React.ReactNode, string][]),
  ];
  const H2 = ({ children, sub }: { children: React.ReactNode; sub?: React.ReactNode }) => <><h2 className="text-[16px] font-semibold">{children}</h2>{sub ? <p className="mb-2 mt-0.5 text-[14px] text-muted">{sub}</p> : null}</>;
  const empty = (t: string) => <p className="py-5 text-center text-[14px] text-muted">{t}</p>;

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className={card}>
          <div className="flex items-center justify-between gap-3"><h2 className="text-[16px] font-semibold">Today's sale</h2><span className="flex items-center gap-2 text-[13px] font-medium text-accent"><i className="size-2 rounded-full bg-accent" />Live, {new Date(now).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" })}</span></div>
          <div className="num text-[40px] font-bold leading-tight tracking-[-0.03em] sm:text-[48px]">{peso(C.sales)}</div>
          <p className="text-[14px] text-muted">{pace && pace.usualNow > 0 ? <><b className={`font-semibold ${C.sales >= pace.usualNow ? "text-accent" : "text-danger"}`}>{C.sales >= pace.usualNow ? "▲" : "▼"} {Math.abs(pct(C.sales - pace.usualNow, pace.usualNow))}%</b> vs a usual {weekday} by this time ({peso(pace.usualNow)})</> : `${plural(S.count, "order")} so far`}</p>
          {C.sales > 0 ? <div role="img" aria-label={`Payment breakdown: ${pays.map(([k, v]) => `${k} ${pct(v, C.sales)}%`).join(", ")}`} className="mt-3 flex h-3.5 gap-0.5 overflow-hidden rounded">{pays.filter(([, v]) => v > 0).map(([k, v, c]) => <div key={k} title={`${k}: ${peso(v)}`} style={{ background: c, width: `${(v / C.sales) * 100}%` }} />)}</div> : null}
          <ul className="mt-2 divide-y divide-line">{pays.map(([k, v, c]) => <li key={k} className="flex items-center gap-2.5 py-2"><i className="size-2.5 rounded-[3px]" style={{ background: c }} /><span className="flex-1">{k}</span><span className="num w-12 text-right text-[14px] text-muted">{pct(v, C.sales)}%</span><b className="num w-28 text-right font-semibold">{peso(v)}</b></li>)}</ul>
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-muted">{STREAMS.map(([k, nm]) => <span key={k}>{nm} <b className="num font-semibold text-ink">{peso(C.inc[k])}</b></span>)}</p>
        </section>
        <section className="rounded-[var(--radius-card)] bg-accent-soft p-4 sm:p-5" aria-live="polite">
          <h2 className="mb-2 text-[16px] font-semibold">What I'm seeing right now</h2>
          <ul>{insights.slice(0, 6).map((i) => <li key={i.id} className="flex flex-col gap-x-3 border-t border-accent/15 py-2.5 sm:flex-row"><span className={`w-24 shrink-0 text-[13px] font-semibold sm:pt-0.5 ${TONE[i.kind]}`}>{INSIGHT_LABEL[i.kind]}</span><span className="min-w-0"><b className="block font-semibold">{i.title}</b><span className="block text-[14px] text-ink/75">{i.detail}</span></span></li>)}</ul>
          {!insights.length ? <p className="flex items-center gap-2 py-3"><Icon name="check_circle" className="text-accent" />Nothing unusual right now.</p> : null}
        </section>
      </div>

      <section aria-label="Today in numbers" className={`${card} grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6`}>
        {counts.map(([k, v, s]) => <div key={k}><div className="text-[14px] text-muted">{k}</div><div className="num text-[26px] font-semibold tracking-[-0.02em]">{v}</div><div className="text-[13px] text-muted">{s}</div></div>)}
      </section>

      {opOn ? <section className={card}>
        <H2 sub={C.ses.length ? `${plural(C.ses.length, "session")}, ${slotsTotal ? `${slotsTotal} slots, ` : ""}${plural(clients, "client")}. The dark line marks the slot limit.` : undefined}>Open Play</H2>
        {sessErr && !demo ? <p className="mb-2 text-[13px] text-muted">Reclub: {sessErr}</p> : null}
        {C.ses.map((s) => <SessionRow key={s.code} s={s} canEdit={canEdit} dateKey={K} />)}
        {!C.ses.length ? empty("No Open Play today.") : null}
      </section> : null}

      {bkOn ? <section className={card}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1"><h2 className="mr-auto text-[16px] font-semibold">Courts and coaching</h2>{[["Court rental", COURT], ["Coaching", COACH], ["Open Play", OP], ["Waiting or blocked", "#cbd0d6"], ["Free", "var(--color-fill)"]].map(([t, c]) => <span key={t} className="flex items-center gap-1.5 text-[13px]"><i className="size-2.5 rounded-[3px] ring-1 ring-inset ring-border" style={{ background: c }} />{t}</span>)}</div>
        <p className="mb-3 mt-0.5 text-[14px] text-muted">{C.BK.length} of {C.cap} open court hours booked ({pct(C.BK.length, C.cap)}%): {C.rental.length} rental, {C.coachHrs} coaching. {C.free} free.</p>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Court schedule today"><div className="grid min-w-[760px] gap-[3px]">
          {C.CS.map((c) => <div key={c} className="flex items-center gap-[3px]"><span className="w-16 shrink-0 text-[13px]">Court {c}</span>{C.H.map((hr) => {
            const x = C.at.get(`${c}:${hr}`), bl = x ? null : blockAt(sched, T, hr, c), [label, bg, tx] = x ? (x.status === "pending" ? ["Waiting for approval", "#cbd0d6", "?"] : x.kind === "coaching" ? ["Coaching", COACH, "C"] : ["Court rental", COURT, ""]) : bl ? [bl, /open\s*play/i.test(bl) ? OP : "#cbd0d6", /open\s*play/i.test(bl) ? "OP" : ""] : ["Free", "var(--color-fill)", ""];
            return <span key={hr} title={`Court ${c}, ${hourLabel(hr)}: ${label}${x?.customerName ? `, ${x.customerName}` : ""}`} className="grid h-[30px] min-w-0 flex-1 place-items-center rounded-[5px] text-[12px] font-semibold" style={{ background: bg }}>{tx}</span>; })}</div>)}
          <div className="flex gap-[3px]"><span className="w-16 shrink-0" />{C.H.map((hr) => <span key={hr} className={`min-w-0 flex-1 text-center text-[12px] ${hr === Math.floor(h) ? "font-bold text-accent" : "text-muted"}`}>{hourLabel(hr).replace(" ", "").toLowerCase().slice(0, -1)}</span>)}</div>
        </div></div>
        {C.coaching.length ? <ul className="mt-3 grid gap-x-6 text-[14px] sm:grid-cols-2 lg:grid-cols-3">{C.coaching.map((L) => <li key={L[0]!.id} className="border-t border-line py-2"><b className="font-semibold">{L[0]!.coachName ?? "Coaching"}, {hourLabel(L[0]!.hour)}</b><span className="block text-muted">Court {L[0]!.court}, {plural(L.length, "hour")}{L[0]!.customerName ? `, ${L[0]!.customerName}` : ""}</span></li>)}</ul> : null}
      </section> : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className={card}>
          <H2 sub={plural(qty, "item")}>Products sold</H2>
          <ul className="max-h-96 divide-y divide-line overflow-y-auto">{C.sold.map((p) => <li key={p.productId ?? p.name} className="flex items-center gap-3 py-2"><span className="min-w-0 flex-1">{p.name}{p.stock != null ? <span className={`block text-[13px] ${p.stock <= 0 ? "text-danger" : "text-muted"}`}>{p.stock > 0 ? `${p.stock} left` : "Out of stock"}</span> : null}</span><b className="num font-semibold">{p.qty}</b><span className="num w-24 text-right">{peso(p.sales)}</span></li>)}</ul>
          {!C.sold.length ? empty("No products sold yet.") : null}
        </section>
        <section className={card}>
          <H2 sub={exp.error ? undefined : `${plural(C.XS.length, "expense")}, ${peso(C.expenses)}`}>Expenses</H2>
          <ul className="max-h-72 divide-y divide-line overflow-y-auto">{C.XS.map((x) => <li key={x.id} className="flex gap-3 py-2"><span className="min-w-0 flex-1">{x.description || x.payee || x.category}<span className="block text-[13px] text-muted">{[x.category, x.status === "paid" ? "Paid" : x.status === "partial" ? "Partly paid" : "Not paid yet"].filter(Boolean).join(", ")}</span></span><span className="num">{peso(x.amount ?? 0)}</span></li>)}</ul>
          {!C.XS.length ? empty(exp.error ? "Expenses aren't available for your role or plan." : "No expenses today.") : null}
          <dl className="mt-3 grid gap-1 rounded-[var(--radius-field)] bg-bg p-3.5">
            {([["Cash and GCash received", C.received], ["Expenses", -C.expenses], ...(C.restocked ? [["Restocks", -C.restocked]] : [])] as [string, number][]).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt>{k}</dt><dd className="num">{peso(v)}</dd></div>)}
            <div className="mt-1 flex justify-between gap-3 border-t border-border pt-2 font-semibold"><dt>Left after expenses</dt><dd className={`num ${C.received < out ? "text-danger" : "text-accent"}`}>{peso(C.received - out)}</dd></div>
          </dl>
          <p className="mt-2 text-[13px] text-muted">Expenses and restocks count by their date, paid or not.</p>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className={card}>
          <H2 sub={pace ? `${pace.projected != null && h < sched.close ? `Heading to about ${peso(pace.projected)} by closing. ` : ""}A usual ${weekday} ends at ${peso(pace.usualDay)}.` : `Needs two earlier ${weekday}s with sales to compare.`}>Sales pace</H2>
          <PaceChart open={sched.open} close={sched.close} now={h} today={C.os.map((o) => ({ hour: ms(o) == null ? h : manilaHour(ms(o)!), total: o.total ?? 0 }))} past={past.filter((d) => d.some((x) => x.total > 0))} projected={pace && h < sched.close ? pace.projected : null} />
        </section>
        <section className={card}>
          <H2 sub={`${peso(S.unpaid + S.settleLater)} from today's sales`}>Still to collect</H2>
          <ul className="max-h-64 divide-y divide-line overflow-y-auto">{C.dueList.map((d) => <li key={d.id} className="flex gap-3 py-2"><span className="min-w-0 flex-1">{d.name}<span className="block truncate text-[13px] text-muted">{d.what}</span></span><span className="num">{peso(d.due)}</span></li>)}</ul>
          {!C.dueList.length ? empty("Everything sold today is paid.") : null}
        </section>
      </div>

      <section className={card}>
        <H2>Also worth checking</H2>
        <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {([["Cash in drawer", shift && sum ? peso(sum.expected) : "—", shift ? "Expected in the open shift" : "No shift open"], ["New accounts", fresh, `${plural(C.players, "different Open Play player")}`], ["Free passes used", uses.rows.length, `Worth ${peso(uses.rows.reduce((s, x) => s + (x.value ?? 0), 0))}`],
            ["Voids and discounts", `${C.voids.length} and ${C.disc.length}`, `${peso(C.voidAmt)} and ${peso(C.disc.reduce((s, o) => s + (o.discountAmount ?? 0), 0))}`], ...(bkOn ? [["Online requests", pending.length, "Waiting for approval"]] : [])] as [string, React.ReactNode, string][]).map(([k, v, s]) => <div key={k}><div className="text-[14px] text-muted">{k}</div><div className="num text-[22px] font-semibold">{v}</div><div className="text-[13px] text-muted">{s}</div></div>)}
        </div>
      </section>
    </div>
  );
}

/** One Open Play session: slots, clients (may pass the limit) and payments. */
function SessionRow({ s, canEdit, dateKey }: { s: TodaySession; canEdit: boolean; dateKey: string }) {
  const [edit, setEdit] = useState(false), [v, setV] = useState(""), cap = s.cap, max = Math.max(cap ?? 0, s.clients, 1) * 1.1, n = Number(v), ok = Number.isInteger(n) && n > 0 && n < 1000;
  const save = () => { if (!ok) return; void saveLimit({ code: s.code, day: dateKey, hour: s.hour ?? 0, start: s.start ?? "", title: s.title }, n, true); setEdit(false); };
  return (
    <div className="grid items-center gap-x-5 gap-y-2 border-t border-line py-3.5 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1.6fr_1.2fr]">
      <div><b className="font-semibold">{s.title}</b><span className="block text-[14px] text-muted">{[s.hour != null && s.start ? hourLabel(s.hour) : "", s.confirmed != null ? `Reclub: ${s.confirmed} confirmed${s.waitlisted ? `, ${s.waitlisted} waiting` : ""}` : ""].filter(Boolean).join(", ")}</span></div>
      <div className="flex gap-6"><div><b className="num text-[22px] font-semibold">{cap ?? "—"}</b><span className="block text-[13px] text-muted">slots</span></div><div><b className="num text-[22px] font-semibold">{s.clients}</b><span className="block text-[13px] text-muted">clients</span></div></div>
      {cap != null ? <div>
        <div className="relative h-3.5 rounded bg-fill" role="img" aria-label={`${s.clients} clients for ${cap} slots`}>
          <div className="h-full rounded" style={{ background: OP, width: `${(Math.min(s.clients, cap) / max) * 100}%` }} />
          {s.over ? <div className="absolute top-0 h-full rounded-r bg-[#b45309]" style={{ left: `${(cap / max) * 100}%`, width: `${(s.over / max) * 100}%` }} /> : null}
          <div className="absolute -top-1 h-[22px] w-0.5 bg-ink" style={{ left: `${(cap / max) * 100}%` }} />
        </div>
        <div className={`mt-2 text-[13px] font-semibold ${s.over ? "text-[#92400e]" : "text-muted"}`}>{s.over ? `${s.over} over the limit` : s.clients === cap ? "Full" : `${plural(cap - s.clients, "slot")} left`}</div>
      </div> : <div className="text-[14px] text-muted">{edit ? <span className="flex items-center gap-2"><label className="flex items-center gap-2">Slots<input autoFocus inputMode="numeric" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") setEdit(false); }} className="min-h-11 w-20 rounded-[var(--radius-field)] bg-fill px-3 text-ink outline-none ring-accent focus:ring-2" /></label><Button variant="tinted" disabled={!ok} onClick={save}>Save slots</Button></span>
        : <>No limit set{canEdit ? <button onClick={() => setEdit(true)} className="ml-2 min-h-11 font-semibold text-accent">Set slots</button> : null}</>}</div>}
      <div className="text-[14px]"><b className="num font-semibold">{peso(s.sales)}</b> <span className="text-muted">sold today</span><span className="block text-muted">{[`${s.paid} paid`, s.unpaid ? `${s.unpaid} unpaid` : "", s.free ? plural(s.free, "free pass", "free passes") : ""].filter(Boolean).join(", ")}</span></div>
    </div>
  );
}

interface Pt { hour: number; total: number }
function PaceChart({ open, close, now, today, past, projected }: { open: number; close: number; now: number; today: Pt[]; past: Pt[][]; projected: number | null }) {
  const from = Math.min(open, ...today.map((x) => Math.floor(x.hour))), to = Math.max(close, Math.ceil(now)), end = Math.min(Math.max(now, from), to);
  const upTo = (L: Pt[], x: number) => L.filter((o) => o.hour <= x).reduce((s, o) => s + o.total, 0), usual = (x: number) => (past.length >= 2 ? past.reduce((s, d) => s + upTo(d, x), 0) / past.length : 0);
  const steps = (a: number, b: number) => [...Array.from({ length: Math.max(0, Math.ceil((b - a) * 2)) }, (_, i) => a + i / 2), b];
  const tot = upTo(today, 24), top = Math.max(1, tot, projected ?? 0, usual(24)), X = (x: number) => ((x - from) / Math.max(1, to - from)) * 560, Y = (v: number) => 178 - (v / top) * 160;
  const line = (xs: number[], f: (x: number) => number) => xs.map((x, i) => `${i ? "L" : "M"}${X(x).toFixed(1)} ${Y(f(x)).toFixed(1)}`).join(" ");
  const hours = Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i + 1), flip = X(end) > 280;
  return (
    <>
      <svg viewBox="0 0 560 206" className="mt-2 block w-full" role="img" aria-label={`Running sales today, ${peso(tot)} so far`}>
        <line x1="0" x2="560" y1="178" y2="178" stroke="var(--color-border)" />
        {past.length >= 2 ? <path d={line(steps(from, to), usual)} fill="none" stroke="#8b93a0" strokeWidth="2" /> : null}
        {projected != null ? <path d={`M${X(end)} ${Y(tot)} L${X(to)} ${Y(projected)}`} stroke="var(--color-accent)" strokeWidth="2" strokeDasharray="4 5" /> : null}
        <path d={line(steps(from, end), (x) => (x === end ? tot : upTo(today, x)))} fill="none" stroke="var(--color-accent)" strokeWidth="2.5" />
        <circle cx={X(end)} cy={Y(tot)} r="5" fill="var(--color-accent)" stroke="#fff" strokeWidth="2" />
        {[from, to].map((x, i) => <text key={i} x={X(x)} y="200" textAnchor={i ? "end" : "start"} fontSize="12" fill="var(--color-muted)">{hourLabel(x)}</text>)}
        {X(end) > 70 && X(end) < 490 ? <text x={X(end)} y="200" textAnchor="middle" fontSize="12" fill="var(--color-muted)">Now</text> : null}
        <text x={X(end) + (flip ? -10 : 10)} y={Math.max(12, Y(tot) - 8)} textAnchor={flip ? "end" : "start"} fontSize="13" fontWeight="600" fill="var(--color-ink)">{peso(tot)}</text>
        {hours.map((x) => <rect key={x} x={X(x) - 560 / Math.max(1, to - from)} y="0" width={560 / Math.max(1, to - from)} height="178" fill="transparent"><title>{`By ${hourLabel(x)}: ${x <= Math.ceil(end) ? `today ${peso(upTo(today, x))}` : "today, not yet"}${past.length >= 2 ? `, usual ${peso(Math.round(usual(x)))}` : ""}`}</title></rect>)}
      </svg>
      <p className="flex flex-wrap gap-x-4 text-[13px] text-muted"><span className="flex items-center gap-1.5"><i className="h-0.5 w-4 bg-accent" />Today</span>{past.length >= 2 ? <span className="flex items-center gap-1.5"><i className="h-0.5 w-4 bg-[#8b93a0]" />Usual (last {past.length} same weekdays)</span> : null}</p>
    </>
  );
}
