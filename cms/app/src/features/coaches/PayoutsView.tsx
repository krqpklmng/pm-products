import { useMemo, useState } from "react";
import { doc, query, serverTimestamp, where, writeBatch } from "firebase/firestore";
import { bookedOnly, coachSessions, copyFee, expBalance, hourLabel, isoPlus, mondayOf, peso, todayISO, venueChargeLine, type CoachSession } from "@pm/shared";
import { Banner, Button, Icon, Sheet, toast } from "@pm/ui";
import { db, auth } from "@/firebase/init";
import { col, ref, useLive } from "@/data/live";
import { audit } from "@/data/writes";
import { earningsCopy } from "@/data/coachEarningsPure";
import { useLiveQuery } from "@/data/useQuery";
import { useCoachLevel } from "@/lib/useTab";
import { useVenueCharge } from "@/data/coachSettings";
import type { CoachBookingDoc } from "./AvailabilityGrid";
import { fromCentavos, toSignedCentavos } from "@/lib/money";

interface Payout { id: string; coachId: string; coachName: string; weekStart: string; weekEnd: string; sessions: CoachSession[]; adjustments: Adj[]; venueRate?: number; sessionsTotal: number; total: number; status: "draft" | "final" | "void"; expenseId?: string; finalizedByName?: string | null }
type Adj = { label: string; amount: number; kind?: "venue" };
interface Exp { id: string; amount: number; paid: number; status: string }
const wk = (a: string, b: string) => `${new Date(`${a}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric" })} – ${new Date(`${b}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })}`;
const when = (s: CoachSession) => `${new Date(`${s.date}T00:00`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" })}${s.hour != null ? `, ${hourLabel(s.hour)}${s.hours > 1 ? `–${hourLabel(s.hour + s.hours)}` : ""}` : ""}`;

/** Coaches › Payouts: sessions coached this week, fees earned, payouts. Booked sessions without an order show greyed and can't be paid yet. */
export function PayoutsView() {
  const edit = useCoachLevel("a_coach_pay") === "edit";
  const { tenant, coaches } = useLive();
  const [ws, setWs] = useState(mondayOf(todayISO())), we = isoPlus(ws, 6);
  const [coach, setCoach] = useState("all");
  const [sheet, setSheet] = useState<{ p: Payout | null; cid: string } | null>(null);
  const [view, setView] = useState<Payout | null>(null);
  const orders = useLiveQuery<Parameters<typeof coachSessions>[0][number]>(tenant ? query(col(tenant, "orders"), where("dateKey", ">=", isoPlus(ws, -35).replaceAll("-", "")), where("dateKey", "<=", isoPlus(we, 1).replaceAll("-", ""))) : null, [tenant, ws]);
  const pays = useLiveQuery<Omit<Payout, "id">>(tenant ? col(tenant, "coachPayouts") : null, [tenant]);
  const exps = useLiveQuery<Omit<Exp, "id">>(tenant ? query(col(tenant, "expenses"), where("source", "==", "coach_payout")) : null, [tenant]);
  const all = useMemo(() => coachSessions(orders.rows).filter((s) => s.date >= ws && s.date <= we), [orders.rows, ws, we]);
  const copies = useLiveQuery<CoachBookingDoc>(tenant ? query(col(tenant, "coachBookings"), where("date", ">=", ws), where("date", "<=", we)) : null, [tenant, ws]);
  const payOf = (id: string) => coaches.find((c) => c.id === id)?.payRate ?? 0;
  const booked = useMemo(() => bookedOnly(copies.rows, coachSessions(orders.rows)), [copies.rows, orders.rows]);
  const live = pays.rows.filter((p) => p.status !== "void");
  const inPay = (except?: string) => Object.fromEntries(live.filter((p) => p.id !== except).flatMap((p) => p.sessions.map((s) => [s.key, p])));
  const list = useMemo(() => {
    const M = new Map<string, string>();
    coaches.forEach((c) => M.set(c.id, c.name));
    [...live, ...all].forEach((x) => { if (!M.has(x.coachId)) M.set(x.coachId, x.coachName); });
    return [...M].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [coaches, live, all]);
  const S = all.filter((s) => coach === "all" || s.coachId === coach).sort((a, b) => a.date.localeCompare(b.date) || (a.hour ?? 99) - (b.hour ?? 99));
  const BK = booked.filter((b) => coach === "all" || b.coachId === coach).sort((a, b) => a.date.localeCompare(b.date) || a.hour - b.hour);
  const bkFees = BK.reduce((n, b) => n + copyFee(b, payOf(b.coachId)), 0);
  const ip = inPay(), POw = live.filter((p) => p.weekStart === ws && (coach === "all" || p.coachId === coach));
  const expOf = (p: Payout) => exps.rows.find((e) => e.id === p.expenseId);
  const fin = POw.filter((p) => p.status === "final");
  const paidOut = fin.reduce((s, p) => s + p.total - (expOf(p) ? expBalance(expOf(p)!) : 0), 0);
  const owe = fin.reduce((s, p) => s + (expOf(p) ? expBalance(expOf(p)!) : 0), 0) + POw.filter((p) => p.status === "draft").reduce((s, p) => s + p.total, 0) + S.filter((s) => !ip[s.key]).reduce((a, s) => a + s.fee, 0);
  const ids = [...new Set([...S.map((s) => s.coachId), ...BK.map((b) => b.coachId), ...POw.map((p) => p.coachId)])], nm = (id: string) => list.find((c) => c.id === id)?.name ?? "Coach";
  const thisWk = ws === mondayOf(todayISO());

  const status = (id: string) => {
    const L = POw.filter((p) => p.coachId === id), f = L.find((p) => p.status === "final"), d = L.find((p) => p.status === "draft"), left = S.filter((s) => s.coachId === id && !ip[s.key]).length;
    if (f) { const e = expOf(f), st = e?.status ?? "paid"; return <span className="flex flex-wrap gap-1.5"><Button variant="plain" onClick={() => setView(f)}>{st === "paid" ? "Paid" : st === "partial" ? "Partly paid" : "Finalized, unpaid"}</Button>{left && edit ? <Button variant="tinted" onClick={() => setSheet({ p: null, cid: id })}>+ {left} new</Button> : null}</span>; }
    if (d) return <Button variant="tinted" onClick={() => setSheet({ p: d, cid: id })}>Draft {peso(d.total)}</Button>;
    return edit ? <Button variant="tinted" onClick={() => setSheet({ p: null, cid: id })}>Create payout</Button> : <span className="text-[13px] text-muted">No payout yet</span>;
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-1">
        <button aria-label="Previous week" onClick={() => setWs(isoPlus(ws, -7))} className="grid size-11 place-items-center rounded-full hover:bg-fill"><Icon name="chevron_left" /></button>
        <b className="min-w-[200px] text-center">{wk(ws, we)}</b>
        <button aria-label="Next week" onClick={() => setWs(isoPlus(ws, 7))} className="grid size-11 place-items-center rounded-full hover:bg-fill"><Icon name="chevron_right" /></button>
        {!thisWk ? <Button variant="plain" onClick={() => setWs(mondayOf(todayISO()))}>This week</Button> : null}
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {[{ id: "all", name: "All coaches" }, ...list].map((c) => <button key={c.id} aria-pressed={coach === c.id} onClick={() => setCoach(c.id)} className={`min-h-9 rounded-full px-3.5 text-[14px] font-medium ${coach === c.id ? "bg-ink text-white" : "bg-fill"}`}>{c.name}</button>)}
      </div>
      {!list.length ? <Banner icon="sports">No coaches yet. Add one in the Coaches view.</Banner> : null}
      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[["Sessions", String(S.length + BK.length), BK.length ? `${S.length} with an order` : `${S.reduce((a, s) => a + s.hours * s.qty, 0)} hours`], ["Coach fees earned", peso(S.reduce((a, s) => a + s.fee, 0)), bkFees ? `${peso(bkFees)} more booked` : coach === "all" ? `${new Set(S.map((s) => s.coachId)).size} coaches` : "This week"], ["Paid out", peso(paidOut), `${fin.length} finalized`], ["Still to pay", peso(owe), "fees not paid yet"]].map(([k, v, s]) => (
          <div key={k} className="rounded-[var(--radius-card)] bg-bg px-3.5 py-3"><div className="text-[13px] text-muted">{k}</div><div className={`num text-[22px] font-semibold ${k === "Still to pay" && owe ? "text-warn" : ""}`}>{v}</div><div className="text-[12px] text-muted">{s}</div></div>))}
      </div>
      {coach === "all" && ids.length ? <>
        <h2 className="mb-2 px-1 text-[15px] font-semibold">Coaches this week</h2>
        <ul className="mb-5 divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
          {ids.map((id) => { const L = S.filter((s) => s.coachId === id), K = BK.filter((b) => b.coachId === id); return (
            <li key={id} className="flex min-h-16 flex-wrap items-center gap-3 px-4 py-2"><b className="min-w-0 flex-1 font-medium">{nm(id)}</b><span className="text-[14px] text-muted">{L.length + K.length} sessions, {L.reduce((a, s) => a + s.hours * s.qty, 0) + K.reduce((a, b) => a + b.hours, 0)} hrs{K.length ? `, ${K.length} booked, no order yet` : ""}</span><b className="num w-28 text-right">{peso(L.reduce((a, s) => a + s.fee, 0))}</b>{status(id)}</li>); })}
        </ul></> : coach !== "all" ? <div className="mb-4">{status(coach)}</div> : null}
      <h2 className="mb-2 px-1 text-[15px] font-semibold">Sessions</h2>
      <ul className="mb-5 divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
        {S.map((s) => (
          <li key={s.key} className="flex min-h-16 items-center gap-3 px-4 py-2">
            <span className="min-w-0 flex-1"><b className="block truncate font-medium">{s.client}<span className="font-normal text-muted">, {s.product}{s.qty > 1 ? ` × ${s.qty}` : ""}</span></b>
              <span className="block truncate text-[13px] text-muted">{when(s)}{coach === "all" ? `, ${s.coachName}` : ""}, #{s.orderNo.split("-").pop()}{s.clientUnpaid ? ", client hasn't paid" : ""}</span>
              {s.flag ? <span className="block text-[13px] text-warn">{s.flag}</span> : null}</span>
            <span className="text-right"><b className="num block">{peso(s.fee)}</b><span className="text-[12px] text-muted">{ip[s.key] ? (ip[s.key]!.status === "draft" ? "In a draft" : "In a payout") : "Not yet"}</span></span>
          </li>))}
        {BK.map((b) => (
          <li key={b.id} className="flex min-h-16 items-center gap-3 bg-bg/60 px-4 py-2 text-muted">
            <span className="min-w-0 flex-1"><b className="block truncate font-medium">{b.clientName}<span className="font-normal">, {b.product}</span></b>
              <span className="block truncate text-[13px]">{when({ date: b.date, hour: b.hour, hours: b.hours } as CoachSession)}{coach === "all" ? `, ${nm(b.coachId)}` : ""}</span></span>
            <span className="text-right"><b className="num block">{peso(copyFee(b, payOf(b.coachId)))}</b><span className="text-[12px]">Booked, no order yet</span></span>
          </li>))}
        {!S.length && !BK.length ? <li className="p-8 text-center text-muted">{orders.loading ? "Loading sessions…" : "No coaching sessions this week."}</li> : null}
      </ul>
      <h2 className="mb-2 px-1 text-[15px] font-semibold">Recent payouts</h2>
      <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
        {live.filter((p) => coach === "all" || p.coachId === coach).sort((a, b) => b.weekStart.localeCompare(a.weekStart)).slice(0, 12).map((p) => { const e = expOf(p), bal = p.status === "draft" ? p.total : e ? expBalance(e) : 0; return (
          <li key={p.id}><button onClick={() => (p.status === "draft" ? edit && setSheet({ p, cid: p.coachId }) : setView(p))} className="flex min-h-14 w-full items-center gap-3 px-4 text-left hover:bg-bg">
            <span className="min-w-0 flex-1"><b className="block truncate font-medium">{p.coachName}</b><span className="text-[13px] text-muted">{wk(p.weekStart, p.weekEnd)}, {p.sessions.length} sessions</span></span>
            <span className="text-right"><b className="num block">{peso(p.total)}</b><span className={`text-[13px] ${bal ? "text-warn" : "text-accent"}`}>{p.status === "draft" ? "Draft" : bal ? `${peso(bal)} to pay` : "Paid"}</span></span>
          </button></li>); })}
        {!live.length ? <li className="p-6 text-center text-muted">No payouts yet.</li> : null}
      </ul>
      {sheet ? <PayoutSheet ex={sheet.p} cid={sheet.cid} ws={ws} we={we} pool={all.filter((s) => s.coachId === sheet.cid && !inPay(sheet.p?.id)[s.key])} name={nm(sheet.cid)} onClose={() => setSheet(null)} /> : null}
      {view ? <PayoutView p={view} e={expOf(view)} edit={edit} onClose={() => setView(null)} /> : null}
    </div>
  );
}

function PayoutSheet({ ex, cid, ws, we, pool, name, onClose }: { ex: Payout | null; cid: string; ws: string; we: string; pool: CoachSession[]; name: string; onClose: () => void }) {
  const venue = useVenueCharge(), rate = ex?.venueRate ?? venue.rate;
  // the venue charge line follows the picked sessions; it can be removed for this payout
  const [venueOn, setVenueOn] = useState(() => !ex || ex.adjustments.some((a) => a.kind === "venue"));
  const L = useMemo(() => [...(ex?.sessions ?? []).filter((s) => !pool.some((n) => n.key === s.key)), ...pool].sort((a, b) => a.date.localeCompare(b.date)), [ex, pool]);
  const [pick, setPick] = useState(() => new Set(L.map((s) => s.key)));
  const [adj, setAdj] = useState(() => (ex?.adjustments ?? []).filter((a) => a.kind !== "venue").map((a) => ({ label: a.label, c: fromCentavos(a.amount) })));
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const sel = L.filter((s) => pick.has(s.key)), vLine = venueOn ? venueChargeLine(sel.reduce((n, s) => n + s.hours * s.qty, 0), rate) : null;
  const A: Adj[] = [...(vLine ? [vLine] : []), ...adj.map((a) => ({ label: a.label.trim() || "Adjustment", amount: toSignedCentavos(a.c) || 0 })).filter((a) => a.amount)];
  const st = sel.reduce((a, s) => a + s.fee, 0), total = st + A.reduce((a, x) => a + x.amount, 0);
  async function save(fin: boolean) {
    if (!sel.length && !A.length) return setErr("Pick at least one session.");
    if (fin && total <= 0) return setErr("The payout must be above ₱0.");
    setBusy(true);
    const t = useLive.getState().tenant!, b = writeBatch(db), r = ex ? ref(t, "coachPayouts", ex.id) : doc(col(t, "coachPayouts")), me = auth.currentUser?.uid ?? "demo", meName = useLive.getState().staffName || null;
    const d: Record<string, unknown> = { coachId: cid, coachName: name, weekStart: ws, weekEnd: we, weekKey: ws.replaceAll("-", ""), sessions: sel, adjustments: A, venueRate: rate, sessionsTotal: st, total, status: fin ? "final" : "draft", updatedAt: serverTimestamp() };
    if (fin) {
      const er = doc(col(t, "expenses")), today = todayISO();
      Object.assign(d, { expenseId: er.id, finalizedAt: serverTimestamp(), finalizedBy: me, finalizedByName: meName });
      b.set(er, { date: today, dateKey: today.replaceAll("-", ""), dueDate: today, dueKey: today.replaceAll("-", ""), category: "Coach payouts", payee: name, description: `Coaching ${wk(ws, we)}, ${sel.length} session${sel.length === 1 ? "" : "s"}`, amount: total, paid: 0, status: "unpaid", source: "coach_payout", payoutId: r.id, refNo: null, note: null, createdBy: me, createdByName: meName, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    }
    if (ex) b.update(r, d); else b.set(r, { ...d, createdBy: me, createdByName: meName, createdAt: serverTimestamp() });
    b.set(ref(t, "coachEarnings", r.id), { ...earningsCopy({ coachId: cid, weekStart: ws, weekEnd: we, status: fin ? "final" : "draft", total, sessions: sel, adjustments: A }, 0), updatedAt: serverTimestamp() });
    audit(b, `coach payout ${fin ? "finalized" : "draft saved"}: ${name}, ${wk(ws, we)}, ${sel.length} sessions, ${peso(total)}`, null, "money", "coachPayout", r.id);
    try { await b.commit(); toast(fin ? "Payout finalized. Record the payment in Expenses." : "Draft saved"); onClose(); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  async function del() {
    if (!ex || !window.confirm("Delete this draft? Its sessions go back to Not yet.")) return;
    const b = writeBatch(db); b.update(ref(useLive.getState().tenant!, "coachPayouts", ex.id), { status: "void", voidReason: "draft deleted", updatedAt: serverTimestamp() });
    b.set(ref(useLive.getState().tenant!, "coachEarnings", ex.id), { status: "void", updatedAt: serverTimestamp() }, { merge: true });
    audit(b, `coach payout draft deleted: ${ex.coachName}`, null, "money", "coachPayout", ex.id); await b.commit(); onClose();
  }
  const inp = "min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none ring-accent focus:ring-2";
  return (
    <Sheet open onClose={onClose} title={`${ex ? "Payout draft" : "Create payout"}, ${name}`} footer={<div className="grid gap-2">
      <Button className="w-full" busy={busy} onClick={() => void save(true)}>Finalize {peso(total)} payout</Button>
      <div className="grid grid-cols-2 gap-2"><Button variant="tinted" disabled={busy} onClick={() => void save(false)}>Save draft</Button>{ex ? <Button variant="plain" className="!text-danger" onClick={() => void del()}>Delete draft</Button> : <span />}</div>
    </div>}>
      <p className="mb-3 text-[15px] text-muted">{wk(ws, we)}. Pick the sessions to pay, add any bonus or deduction, then finalize.</p>
      <div className="divide-y divide-line rounded-[var(--radius-card)] border border-border">
        {L.map((s) => <label key={s.key} className="flex min-h-14 cursor-pointer items-center gap-3 px-3.5 py-2">
          <input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={pick.has(s.key)} onChange={(e) => { const n = new Set(pick); e.target.checked ? n.add(s.key) : n.delete(s.key); setPick(n); }} />
          <span className="min-w-0 flex-1"><span className="block truncate font-medium">{s.client}</span><span className="block truncate text-[13px] text-muted">{when(s)}, {s.product}</span>{s.flag ? <span className="block text-[13px] text-warn">{s.flag}</span> : null}</span>
          <b className="num">{peso(s.fee)}</b></label>)}
        {!L.length ? <p className="p-4 text-muted">No unpaid sessions for this coach this week.</p> : null}
      </div>
      {rate ? <div className="mt-4 flex min-h-11 items-center justify-between gap-3 rounded-[var(--radius-field)] bg-bg px-3.5 py-2 text-[15px]">
        {venueOn ? <><span>{vLine?.label ?? "Venue charge, no sessions picked"}</span><span className="flex items-center gap-1"><b className="num">{peso(vLine?.amount ?? 0)}</b><button aria-label="Remove venue charge from this payout" onClick={() => setVenueOn(false)} className="grid size-11 place-items-center rounded-full text-muted hover:bg-fill"><Icon name="close" /></button></span></>
          : <><span className="text-muted">No venue charge on this payout</span><Button variant="plain" onClick={() => setVenueOn(true)}>Add venue charge</Button></>}
      </div> : null}
      <h3 className="mb-2 mt-4 text-[13px] font-semibold text-muted">Bonus or deduction</h3>
      {adj.map((a, k) => <div key={k} className="mb-2 grid grid-cols-[1fr_120px_auto] gap-2">
        <input aria-label="What for" value={a.label} placeholder="Cash advance" onChange={(e) => setAdj(adj.map((x, j) => (j === k ? { ...x, label: e.target.value } : x)))} className={inp} />
        <input aria-label="Amount" inputMode="decimal" value={a.c} placeholder="-500" onChange={(e) => setAdj(adj.map((x, j) => (j === k ? { ...x, c: e.target.value } : x)))} className={`${inp} num`} />
        <button aria-label="Remove line" onClick={() => setAdj(adj.filter((_, j) => j !== k))} className="grid size-11 place-items-center rounded-full text-muted hover:bg-fill"><Icon name="close" /></button></div>)}
      <Button variant="tinted" onClick={() => setAdj([...adj, { label: "", c: "" }])}><Icon name="add" />Add line</Button>
      <p className="mt-1.5 text-[13px] text-muted">Use a minus amount for a deduction.</p>
      <div className="mt-4 flex items-baseline justify-between rounded-[var(--radius-card)] bg-bg px-4 py-3"><span className="text-muted">Payout</span><b className="num text-[22px]">{peso(total)}</b></div>
      {err ? <p role="alert" className="mt-2 text-sm text-danger">{err}</p> : null}
    </Sheet>
  );
}

function PayoutView({ p, e, edit, onClose }: { p: Payout; e?: Exp; edit: boolean; onClose: () => void }) {
  const [why, setWhy] = useState(""), [voiding, setVoiding] = useState(false);
  if (voiding) return (
    <Sheet open onClose={() => setVoiding(false)} title="Void payout" footer={<Button variant="danger" className="w-full" disabled={!why.trim()} onClick={async () => {
      const t = useLive.getState().tenant!, b = writeBatch(db);
      b.update(ref(t, "coachPayouts", p.id), { status: "void", voidReason: why.trim(), updatedAt: serverTimestamp() });
      b.set(ref(t, "coachEarnings", p.id), { status: "void", updatedAt: serverTimestamp() }, { merge: true });
      if (p.expenseId) b.update(ref(t, "expenses", p.expenseId), { status: "void", voidReason: why.trim(), voidedAt: serverTimestamp(), updatedAt: serverTimestamp() });
      audit(b, `coach payout voided: ${p.coachName} ${peso(p.total)}`, why.trim(), "money", "coachPayout", p.id); await b.commit(); toast("Payout voided. Its sessions can be paid again."); onClose();
    }}>Void payout</Button>}>
      <Field2 v={why} set={setWhy} />
    </Sheet>
  );
  return (
    <Sheet open onClose={onClose} title={p.coachName} footer={edit && e && !e.paid ? <Button variant="plain" className="w-full !text-danger" onClick={() => setVoiding(true)}>Void payout</Button> : null}>
      <p className="mb-3 text-[15px] text-muted">Payout for {wk(p.weekStart, p.weekEnd)}{p.finalizedByName ? `, finalized by ${p.finalizedByName}` : ""}</p>
      <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-border text-[15px]">
        {p.sessions.map((s) => <li key={s.key} className="flex justify-between gap-3 px-3.5 py-2.5"><span>{s.client}<span className="block text-[13px] text-muted">{when(s)}, {s.product}</span></span><span className="num">{peso(s.fee)}</span></li>)}
        {p.adjustments.map((a, k) => <li key={k} className="flex justify-between px-3.5 py-2.5"><span>{a.label}</span><span className="num">{peso(a.amount)}</span></li>)}
        <li className="flex justify-between px-3.5 py-2.5 font-semibold"><span>Total</span><span className="num">{peso(p.total)}</span></li>
      </ul>
      <p className="mt-3 text-[15px]">{e ? (e.status === "paid" ? "Fully paid." : `${peso(expBalance(e))} still to pay. Record payments in Expenses.`) : "Paid."}</p>
    </Sheet>
  );
}
function Field2({ v, set }: { v: string; set: (s: string) => void }) {
  return <label className="block"><span className="mb-1.5 block text-[13px] font-semibold text-muted">Reason</span><input value={v} onChange={(e) => set(e.target.value)} className="min-h-12 w-full rounded-[var(--radius-field)] bg-fill px-3.5 outline-none ring-accent focus:ring-2" /></label>;
}
