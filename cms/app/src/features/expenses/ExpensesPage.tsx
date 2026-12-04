import { useModuleActive } from "@/lib/modules";
import { flagStale } from "@/data/reports";
import { useEffect, useMemo, useState } from "react";
import { query, where } from "firebase/firestore";
import { useSearchParams } from "react-router";
import { EXP_CATS, expBalance, isoPlus, peso, todayISO } from "@pm/shared";
import { Banner, Button, Field, Icon, Segmented, Select, Sheet, toast } from "@pm/ui";
import { col, ref, useLive } from "@/data/live";
import { useLiveQuery } from "@/data/useQuery";
import { useTabLevel } from "@/lib/useTab";
import { fromCentavos, toCentavos } from "@/lib/money";
import { SourcePicker } from "@/features/inventory/RestockSheet";
import { addRecBill, deleteRecurring, monthLabel, payExpense, recNext, reversePay, runRecurring, saveExpense, saveRecurring, type ExpPay, type Expense, type Recurring } from "./data";
import { serverTimestamp, writeBatch } from "firebase/firestore";
import { db } from "@/firebase/init";
import { needsRef, paidFromName, type PayFrom } from "@/data/ledger";
import { audit } from "@/data/writes";

type Row = Expense & { kind: "exp" | "rs" };
const dk = (d: string) => d.replaceAll("-", "");
const STC: Record<string, string> = { unpaid: "text-warn", partial: "text-warn", paid: "text-accent", void: "text-muted" };
export const STN: Record<string, string> = { unpaid: "Unpaid", partial: "Part paid", paid: "Paid", void: "Void" };

/** Expenses and bills: what's due, what's paid, recurring bills; restocks show here too (V1 admin Expenses). */
export default function ExpensesPage() {
  const edit = useTabLevel("a_exp") === "edit";
  const tenant = useLive((s) => s.tenant);
  // opens pre-filtered from Analytics: ?from&to&cat=<category>
  const [sp] = useSearchParams(), iso = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const [from, setFrom] = useState(iso(sp.get("from")) ?? `${todayISO().slice(0, 8)}01`), [to, setTo] = useState(iso(sp.get("to")) ?? todayISO());
  const [st, setSt] = useState("all"), [cat, setCat] = useState(sp.get("cat") || "all"), [q, setQ] = useState("");
  const [form, setForm] = useState<Expense | null | false>(false);
  const [view, setView] = useState<Row | null>(null);
  const [recs, setRecs] = useState(false);
  const ex = useLiveQuery<Omit<Expense, "id">>(tenant ? query(col(tenant, "expenses"), where("dateKey", ">=", dk(from)), where("dateKey", "<=", dk(to))) : null, [tenant, from, to]);
  const open = useLiveQuery<Omit<Expense, "id">>(tenant ? query(col(tenant, "expenses"), where("status", "in", ["unpaid", "partial"])) : null, [tenant]);
  const rs = useLiveQuery<{ date: string; supplier?: string | null; items: { qty: number; name: string }[]; total: number; status: string; refNo?: string | null; payment?: { status: string } }>(tenant ? query(col(tenant, "restocks"), where("dateKey", ">=", dk(from)), where("dateKey", "<=", dk(to))) : null, [tenant, from, to]);
  const rec = useLiveQuery<Omit<Recurring, "id">>(tenant ? col(tenant, "recurringExpenses") : null, [tenant]);
  useEffect(() => { if (edit && rec.rows.length) void runRecurring(rec.rows); }, [edit, rec.rows.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows: Row[] = useMemo(() => [
    ...ex.rows.map((e) => ({ ...e, kind: "exp" as const })),
    ...rs.rows.map((r) => ({ id: r.id, kind: "rs" as const, date: r.date, dateKey: dk(r.date), dueDate: r.date, dueKey: dk(r.date), category: "Restocking", payee: r.supplier || "No supplier", description: r.items.map((i) => `${i.qty} ${i.name}`).join(", "), refNo: r.refNo ?? null, note: null, amount: r.total, paid: r.status !== "void" && r.payment?.status === "paid" ? r.total : 0, status: (r.status === "void" ? "void" : r.payment?.status === "paid" ? "paid" : "unpaid") as Expense["status"], source: "restock" })),
  ], [ex.rows, rs.rows]);
  const t = todayISO(), term = q.trim().toLowerCase();
  const list = rows.filter((r) => (st === "all" || (st === "open" ? ["unpaid", "partial"].includes(r.status) : r.status === st)) && (cat === "all" || r.category === cat) && (!term || `${r.payee} ${r.description} ${r.refNo ?? ""}`.toLowerCase().includes(term))).sort((a, b) => b.date.localeCompare(a.date));
  const live = rows.filter((r) => r.status !== "void");
  const due = open.rows.filter((e) => e.status !== "void"), overdue = due.filter((e) => e.dueDate < t), soon = due.filter((e) => e.dueDate >= t && e.dueDate <= isoPlus(t, 7));
  const cats = [...new Set([...rows.map((r) => r.category), ...(cat !== "all" ? [cat] : [])])].sort();

  return (
    <div className="mx-auto max-w-6xl px-5 py-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input type="date" aria-label="From" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none" />
        <span className="text-muted">to</span>
        <input type="date" aria-label="To" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search payee or what for" aria-label="Search expenses" className="min-h-11 min-w-0 flex-1 rounded-[var(--radius-field)] bg-fill px-3.5 outline-none sm:max-w-xs" />
        <select aria-label="Status" value={st} onChange={(e) => setSt(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none">
          {[["all", "All statuses"], ["open", "Unpaid or part paid"], ["paid", "Paid"], ["void", "Void"]].map(([v, n]) => <option key={v} value={v}>{n}</option>)}
        </select>
        <select aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none">
          <option value="all">All categories</option>{cats.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <span className="ml-auto flex gap-2">
          {edit ? <Button variant="plain" onClick={() => setRecs(true)}><Icon name="event_repeat" />Recurring bills</Button> : null}
          {edit ? <Button onClick={() => setForm(null)}><Icon name="add" />Add expense</Button> : null}
        </span>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[["Spent", peso(live.reduce((s, r) => s + r.amount, 0)), `${live.length} items`], ["Paid", peso(live.reduce((s, r) => s + r.paid, 0)), "in these dates"], ["Overdue", peso(overdue.reduce((s, e) => s + expBalance(e), 0)), `${overdue.length} bill${overdue.length === 1 ? "" : "s"}`], ["Due in 7 days", peso(soon.reduce((s, e) => s + expBalance(e), 0)), `${soon.length} bill${soon.length === 1 ? "" : "s"}`]].map(([k, v, s]) => (
          <div key={k} className="rounded-[var(--radius-card)] bg-bg px-3.5 py-3"><div className="text-[13px] text-muted">{k}</div><div className={`num text-[22px] font-semibold ${k === "Overdue" && overdue.length ? "text-danger" : ""}`}>{v}</div><div className="text-[12px] text-muted">{s}</div></div>))}
      </div>
      {overdue.length ? <Banner kind="warn" icon="schedule">{overdue.length} overdue: {overdue.slice(0, 3).map((e) => `${e.payee ?? e.category} ${peso(expBalance(e))}`).join(", ")}{overdue.length > 3 ? "…" : ""}</Banner> : null}
      <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
        {list.map((r) => (
          <li key={`${r.kind}${r.id}`}><button onClick={() => setView(r)} className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left hover:bg-bg">
            <span className="min-w-0 flex-1"><b className={`block truncate font-medium ${r.status === "void" ? "line-through opacity-60" : ""}`}>{r.payee ?? r.category}{r.estimated ? <span className="ml-2 rounded-full bg-fill px-2 py-0.5 text-[12px] font-normal text-muted">Estimate</span> : null}</b>
              <span className="block truncate text-[13px] text-muted">{r.date}, {r.category}, {r.description}</span></span>
            <span className="text-right"><span className="num block font-semibold">{peso(r.amount)}</span><span className={`text-[13px] ${STC[r.status]}`}>{STN[r.status]}{r.status === "partial" ? `, ${peso(expBalance(r))} left` : ""}{["unpaid", "partial"].includes(r.status) && r.dueDate < t ? ", overdue" : ""}</span></span>
          </button></li>))}
        {!list.length ? <li className="p-8 text-center text-muted">{ex.loading ? "Loading…" : "No expenses in these dates."}</li> : null}
      </ul>
      {form !== false ? <ExpenseForm e={form} onClose={() => setForm(false)} /> : null}
      {view ? <ExpenseView r={rows.find((x) => x.id === view.id && x.kind === view.kind) ?? view} edit={edit} onClose={() => setView(null)} onEdit={() => { setForm(view); setView(null); }} /> : null}
      {recs ? <RecurringSheet list={rec.rows} onClose={() => setRecs(false)} /> : null}
    </div>
  );
}

export function ExpenseForm({ e, reimb: rb, people = [], onClose }: { e: Expense | null; reimb?: boolean; people?: string[]; onClose: () => void }) {
  const reimb = rb || !!e?.reimburseTo;
  const [v, setV] = useState({ date: e?.date ?? todayISO(), dueDate: e?.dueDate && e.dueDate !== e.date ? e.dueDate : "", category: e?.category ?? (rb ? "Supplies" : "Utilities"), payee: e?.payee ?? "", description: e?.description ?? "", amount: e ? fromCentavos(e.amount) : "", refNo: e?.refNo ?? "", note: e?.note ?? "" });
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false), [pay, setPay] = useState<Expense | null>(null);
  const put = (k: keyof typeof v) => (x: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: x.target.value });
  if (pay) return <PaySheet e={pay} onClose={onClose} />;
  return (
    <Sheet open onClose={onClose} title={reimb ? (e ? "Edit reimbursement" : "Add reimbursement") : e ? "Edit expense" : "New expense"} footer={<Button className="w-full" busy={busy} onClick={async () => {
      if (!v.description.trim()) return setErr("Say what it's for.");
      setBusy(true);
      try { const r = await saveExpense(e, { ...v, amount: toCentavos(v.amount), reimburse: reimb }); toast(reimb ? (e ? "Reimbursement updated" : "Reimbursement added, unpaid") : e ? "Expense updated" : "Expense added"); if (!e && !reimb && window.confirm("Record a payment for it now?")) setPay(r); else onClose(); }
      catch (x) { setErr((x as Error).message); } setBusy(false);
    }}>{e ? "Save changes" : reimb ? "Add reimbursement" : "Add expense"}</Button>}>
      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-3"><Field label={reimb ? "Date bought" : "Date"} type="date" value={v.date} onChange={put("date")} /><Field label="Due date (optional)" type="date" value={v.dueDate} onChange={put("dueDate")} /></div>
        <Select label="Category" value={v.category} onChange={(x) => setV({ ...v, category: x.target.value })}>{EXP_CATS.filter((c) => c !== "Coach payouts").map((c) => <option key={c} value={c}>{c}</option>)}</Select>
        <NotHere />
        <Field label={reimb ? "Who paid" : "Paid to"} list={reimb ? "rbwho" : undefined} value={v.payee} onChange={put("payee")} placeholder={reimb ? undefined : "Meralco, landlord, staff name"} hint={reimb ? "The person to pay back." : undefined} />
        {reimb ? <datalist id="rbwho">{people.map((p) => <option key={p} value={p} />)}</datalist> : null}
        <Field label="What for" value={v.description} onChange={put("description")} placeholder={reimb ? "Tissue and alcohol" : "Power bill, Nov 1–15 payroll"} />
        <Field label="Amount" inputMode="decimal" value={v.amount} onChange={put("amount")} hint={e?.estimated ? "This is an estimate from a recurring bill. Change it to the real amount." : undefined} />
        <Field label={reimb ? "Receipt no. (optional)" : "Reference no. (optional)"} value={v.refNo} onChange={put("refNo")} />
        <Field label="Note (optional)" value={v.note} onChange={put("note")} />
        {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
      </div>
    </Sheet>
  );
}

function PaySheet({ e, onClose }: { e: Expense; onClose: () => void }) {
  const [amt, setAmt] = useState(fromCentavos(expBalance(e))), [src, setSrc] = useState<PayFrom | "">(""), [rf, setRf] = useState(""), [d, setD] = useState(todayISO()), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  return (
    <Sheet open onClose={onClose} title="Record payment" footer={<Button className="w-full" busy={busy} disabled={!src} onClick={async () => {
      setBusy(true); try { await payExpense(e, toCentavos(amt), src as PayFrom, rf, d); toast("Payment recorded"); onClose(); } catch (x) { setErr((x as Error).message); } setBusy(false);
    }}>Record {peso(toCentavos(amt))}</Button>}>
      <p className="mb-3 text-[15px] text-muted">{e.payee ?? e.category}, {e.description}. Total {peso(e.amount)}{e.paid ? `, paid so far ${peso(e.paid)}` : ""}.</p>
      <div className="grid gap-3">
        <Field label="Amount paid now" inputMode="decimal" value={amt} onChange={(x) => setAmt(x.target.value)} hint="Pay less than the balance to pay in parts." />
        <Field label="Date paid" type="date" value={d} onChange={(x) => setD(x.target.value)} />
        <SourcePicker v={src} set={setSrc} />
        {needsRef(src) ? <Field label="Reference no. (optional)" value={rf} onChange={(x) => setRf(x.target.value)} /> : null}
        {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
      </div>
    </Sheet>
  );
}

export function ExpenseView({ r, edit, onClose, onEdit }: { r: Row; edit: boolean; onClose: () => void; onEdit?: () => void }) {
  const tenant = useLive((s) => s.tenant);
  const pays = useLiveQuery<Omit<ExpPay, "id">>(tenant && r.kind === "exp" ? query(col(tenant, "expensePayments"), where("expenseId", "==", r.id)) : null, [tenant, r.id]);
  const [paying, setPaying] = useState(false), [rev, setRev] = useState<ExpPay | null>(null), [why, setWhy] = useState(""), [voiding, setVoiding] = useState(false);
  if (paying) return <PaySheet e={r} onClose={onClose} />;
  if (rev || voiding) return (
    <Sheet open onClose={() => { setRev(null); setVoiding(false); }} title={rev ? `Reverse ${peso(rev.amount)} payment` : "Void expense"} footer={<Button variant="danger" className="w-full" disabled={!why.trim()} onClick={async () => {
      try {
        if (rev) { await reversePay(r, rev, why.trim()); toast("Payment reversed"); }
        else { const b = writeBatch(db); b.update(ref(tenant!, "expenses", r.id), { status: "void", voidReason: why.trim(), voidedAt: serverTimestamp(), updatedAt: serverTimestamp() }); flagStale(b, r.dateKey); if (r.payoutId && r.source === "coach_payout") b.update(ref(tenant!, "coachPayouts", r.payoutId), { status: "void", voidReason: why.trim(), updatedAt: serverTimestamp() }); audit(b, `expense voided: ${r.payee ?? r.category} ${peso(r.amount)}`, why.trim(), "money", "expense", r.id); await b.commit(); toast("Expense voided"); }
        onClose();
      } catch (x) { toast((x as Error).message, "error"); }
    }}>{rev ? "Reverse payment" : "Void expense"}</Button>}>
      <Field label="Reason" value={why} onChange={(x) => setWhy(x.target.value)} />
    </Sheet>
  );
  const activePays = pays.rows.filter((p) => p.status === "active");
  return (
    <Sheet open onClose={onClose} title={r.payee ?? r.category} footer={edit && r.kind === "exp" && r.status !== "void" ? <div className="grid gap-2">
      {r.status !== "paid" ? <Button className="w-full" onClick={() => setPaying(true)}>Record payment</Button> : null}
      <div className="grid grid-cols-2 gap-2">{r.source !== "coach_payout" && r.source !== "payroll" && r.source !== "consign_payout" && onEdit ? <Button variant="tinted" onClick={onEdit}>Edit</Button> : <span />}{r.source === "payroll" || r.source === "consign_payout" ? <span className="self-center text-[13px] text-muted">Void it from {r.source === "payroll" ? "Payroll" : "Consignment"}.</span> : !activePays.length ? <Button variant="plain" className="!text-danger" onClick={() => setVoiding(true)}>Void</Button> : <span />}</div>
    </div> : null}>
      <p className="text-[15px] text-muted">{r.category}, {r.description}</p>
      <div className="my-4 flex items-baseline justify-between rounded-[var(--radius-card)] bg-bg px-4 py-3"><span className="text-muted">{r.status === "paid" ? "Paid" : "Balance"}</span><b className="num text-[24px]">{peso(r.status === "paid" ? r.amount : expBalance(r))}</b></div>
      <dl className="divide-y divide-line rounded-[var(--radius-card)] border border-border text-[15px]">
        {[...(r.reimburseTo ? [["Reimburse", r.reimburseTo]] : []), ["Total", peso(r.amount)], ["Date", r.date], ["Due", r.dueDate], ["Status", STN[r.status]], ...(r.refNo ? [["Reference", r.refNo]] : []), ...(r.note ? [["Note", r.note]] : [])].map(([k, v]) => <div key={k} className="flex min-h-11 items-center justify-between px-3.5"><dt className="text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>)}
      </dl>
      {r.kind === "rs" ? <p className="mt-3 text-[14px] text-muted">This is a restock. Pay, edit or void it in Inventory.</p> : null}
      {pays.rows.length ? <>
        <h3 className="mb-2 mt-5 text-[15px] font-semibold">Payments</h3>
        <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-border text-[15px]">
          {pays.rows.map((p) => <li key={p.id} className="flex items-center gap-3 px-3.5 py-2.5">
            <span className="min-w-0 flex-1"><span className={p.status === "reversed" ? "line-through opacity-60" : ""}>{peso(p.amount)} from {paidFromName(p)}</span><span className="block text-[13px] text-muted">{p.date}{p.paidByName ? `, ${p.paidByName}` : ""}{p.status === "reversed" ? `, reversed: ${p.reverseReason ?? ""}` : ""}</span></span>
            {edit && p.status === "active" ? <Button variant="plain" onClick={() => setRev(p)}>Reverse</Button> : null}
          </li>)}
        </ul></> : null}
    </Sheet>
  );
}

/** Bill amount and payment in one step, for a bill already added or the next month paid early. */
function RecPaySheet({ r, bill, month, onClose }: { r: Recurring; bill: Expense | null; month: string; onClose: () => void }) {
  const [e, setE] = useState(bill);
  const [total, setTotal] = useState(fromCentavos(bill?.amount ?? r.amount)), [part, setPart] = useState<string | null>(null), [src, setSrc] = useState<PayFrom | "">(""), [rf, setRf] = useState(""), [d, setD] = useState(todayISO()), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const all = toCentavos(total), paid = e?.paid ?? 0, left = Math.max(0, all - paid), now = part == null ? left : toCentavos(part);
  async function save() {
    if (!(all > 0)) return setErr("Enter the bill amount.");
    if (!(now > 0)) return setErr("Enter the amount paid.");
    if (now > left) return setErr(`That's more than the ${peso(left)} left on this bill.`);
    setBusy(true); setErr("");
    try {
      let x = e ?? (await addRecBill(r, month, all));
      if (x.amount !== all || x.estimated) x = { ...x, ...(await saveExpense(x, { date: x.date, dueDate: x.dueDate, category: x.category, payee: x.payee ?? "", description: x.description, amount: all, refNo: x.refNo ?? "", note: x.note ?? "" })), source: x.source };
      setE(x); // kept, so a failed payment can be tried again without adding the bill twice
      await payExpense(x, now, src as PayFrom, rf, d);
      toast(now < left ? `Paid ${peso(now)}, ${peso(left - now)} left` : `${r.payee} paid for ${monthLabel(month)}`, "ok"); onClose();
    } catch (z) { setErr((z as Error).message); }
    setBusy(false);
  }
  return (
    <Sheet open onClose={onClose} title={`Pay ${r.payee}`} footer={<Button className="w-full" busy={busy} disabled={!src} onClick={() => void save()}>Record {peso(now > 0 ? now : 0)}</Button>}>
      <p className="mb-3 text-[15px] text-muted">{monthLabel(month)}{paid ? `, paid so far ${peso(paid)}` : ""}</p>
      <div className="grid gap-3">
        <Field label="Bill amount" inputMode="decimal" value={total} onChange={(x) => { setTotal(x.target.value); setErr(""); }} hint={!e || e.estimated ? "Usual amount. Change it to what the bill says." : undefined} />
        <Field label="Amount paid now" inputMode="decimal" value={part ?? fromCentavos(left)} onChange={(x) => { setPart(x.target.value); setErr(""); }} hint="Pay less to pay in parts." />
        <Field label="Date paid" type="date" max={todayISO()} value={d} onChange={(x) => setD(x.target.value)} />
        <div><div className="mb-2 text-[13px] font-semibold text-muted">Paid from</div><SourcePicker v={src} set={setSrc} /></div>
        {needsRef(src) ? <Field label="Reference no. (optional)" value={rf} onChange={(x) => setRf(x.target.value)} /> : null}
        {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
      </div>
    </Sheet>
  );
}

function RecurringSheet({ list, onClose }: { list: Recurring[]; onClose: () => void }) {
  const tenant = useLive((s) => s.tenant);
  const bills = useLiveQuery<Omit<Expense, "id">>(tenant ? query(col(tenant, "expenses"), where("source", "==", "recurring")) : null, [tenant]);
  const [view, setView] = useState<string | null>(null), [pay, setPay] = useState<{ bill: Expense | null; month: string } | null>(null), [open, setOpen] = useState<Expense | null>(null);
  const of = (id: string) => bills.rows.filter((b) => b.recurringId === id).sort((a, b) => b.dueDate.localeCompare(a.dueDate)), unpaid = (id: string) => of(id).filter((b) => b.status === "unpaid" || b.status === "partial");
  const month = (b: Expense) => b.month ?? b.dueDate.slice(0, 7);
  const [ed, setEd] = useState<Recurring | null | false>(false);
  const [v, setV] = useState({ payee: "", category: "Utilities", description: "", amount: "", dueDay: "", active: true });
  const [err, setErr] = useState("");
  const startEdit = (r: Recurring | null) => { setEd(r); setErr(""); setV(r ? { payee: r.payee, category: r.category, description: r.description ?? "", amount: fromCentavos(r.amount), dueDay: String(r.dueDay), active: r.active !== false } : { payee: "", category: "Utilities", description: "", amount: "", dueDay: "", active: true }); };
  if (ed !== false) return (
    <Sheet open onClose={() => setEd(false)} title={ed ? "Edit recurring bill" : "New recurring bill"} footer={<div className="grid gap-2">
      <Button className="w-full" onClick={async () => { if (!v.payee.trim()) return setErr("Enter who it's paid to."); try { await saveRecurring(ed, { ...v, amount: toCentavos(v.amount), dueDay: parseInt(v.dueDay, 10) }); toast("Recurring bill saved"); setEd(false); } catch (x) { setErr((x as Error).message); } }}>{ed ? "Save changes" : "Add recurring bill"}</Button>
      {ed ? <Button variant="plain" className="w-full !text-danger" onClick={async () => { if (window.confirm(`Delete ${ed.payee}? Bills already added stay.`)) { await deleteRecurring(ed); setEd(false); } }}>Delete</Button> : null}
    </div>}>
      <div className="grid gap-3">
        <Field label="Paid to" value={v.payee} onChange={(x) => setV({ ...v, payee: x.target.value })} placeholder="Meralco, landlord, PLDT" />
        <Select label="Category" value={v.category} onChange={(x) => setV({ ...v, category: x.target.value })}>{EXP_CATS.filter((c) => c !== "Coach payouts").map((c) => <option key={c} value={c}>{c}</option>)}</Select>
        <NotHere />
        <Field label="What for (optional)" value={v.description} onChange={(x) => setV({ ...v, description: x.target.value })} />
        <Field label="Usual amount" inputMode="decimal" value={v.amount} onChange={(x) => setV({ ...v, amount: x.target.value })} />
        <Field label="Due every month on day" inputMode="numeric" value={v.dueDay} onChange={(x) => setV({ ...v, dueDay: x.target.value })} hint="Each month's bill is added as unpaid a few days before it's due, using this amount as an estimate. Use 31 for the last day." />
        <Segmented label="Status" value={v.active ? "on" : "off"} onChange={(x) => setV({ ...v, active: x === "on" })} options={[["on", "Active"], ["off", "Paused"]]} />
        {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
      </div>
    </Sheet>
  );
  const cur = list.find((r) => r.id === view);
  if (cur && pay) return <RecPaySheet r={cur} bill={pay.bill} month={pay.month} onClose={() => setPay(null)} />;
  if (cur && open) return <ExpenseView r={{ ...(bills.rows.find((b) => b.id === open.id) ?? open), kind: "exp" }} edit onClose={() => setOpen(null)} />;
  if (cur) { const due = unpaid(cur.id).reverse(), done = of(cur.id).filter((b) => !due.includes(b)), next = recNext(cur); return (
    <Sheet open onClose={() => setView(null)} title={cur.payee} footer={<Button variant="plain" className="w-full" onClick={() => { setView(null); startEdit(cur); }}>Edit recurring bill</Button>}>
      <p className="text-[15px] text-muted">{cur.category}, usually {peso(cur.amount)}, day {cur.dueDay} every month{cur.active === false ? ", paused" : ""}</p>
      {bills.error ? <Banner kind="warn" icon="cloud_off">Bills can't be read: {bills.error}</Banner> : null}
      <h3 className="mb-2 mt-5 text-[15px] font-semibold">To pay</h3>
      <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-border">
        {due.map((b) => <li key={b.id} className="flex min-h-16 items-center gap-3 px-3.5 py-2"><button onClick={() => setOpen(b)} className="min-h-11 min-w-0 flex-1 text-left"><b className="block font-medium">{monthLabel(month(b))}</b><span className={`text-[13px] ${b.dueDate < todayISO() ? "text-danger" : "text-muted"}`}>{peso(expBalance(b))}{b.status === "partial" ? " left" : b.estimated ? " estimate" : ""}, due {b.dueDate}{b.dueDate < todayISO() ? ", overdue" : ""}</span></button><Button className="shrink-0 !px-4" onClick={() => setPay({ bill: b, month: month(b) })}>Record payment</Button></li>)}
        {cur.active !== false && !bills.loading && !bills.error ? <li className="flex min-h-16 items-center gap-3 px-3.5 py-2"><span className="min-w-0 flex-1"><b className="block font-medium">{monthLabel(next)}</b><span className="text-[13px] text-muted">Not added yet, usually {peso(cur.amount)}</span></span><Button variant="tinted" className="shrink-0 !px-4" onClick={() => setPay({ bill: null, month: next })}>Pay early</Button></li> : null}
        {!due.length && cur.active === false ? <li className="p-5 text-center text-muted">Nothing to pay.</li> : null}
      </ul>
      {done.length ? <><h3 className="mb-2 mt-5 text-[15px] font-semibold">Past bills</h3>
        <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-border">{done.map((b) => <li key={b.id}><button onClick={() => setOpen(b)} className="flex min-h-12 w-full items-center gap-3 px-3.5 text-left hover:bg-bg"><span className="flex-1">{monthLabel(month(b))}</span><span className={`text-[13px] ${STC[b.status]}`}>{STN[b.status]}</span><span className="num font-medium">{peso(b.amount)}</span></button></li>)}</ul></> : null}
    </Sheet>
  ); }
  return (
    <Sheet open onClose={onClose} title="Recurring bills" footer={<Button className="w-full" onClick={() => startEdit(null)}><Icon name="add" />Add recurring bill</Button>}>
      <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-border">
        {list.map((r) => <li key={r.id}><button onClick={() => setView(r.id)} className="flex min-h-14 w-full items-center gap-3 px-3.5 text-left hover:bg-bg">
          <span className="min-w-0 flex-1"><b className="block truncate font-medium">{r.payee}</b><span className="text-[13px] text-muted">{r.category}, day {r.dueDay} every month{r.active === false ? ", paused" : ""}</span></span><span className="text-right"><span className="num block font-medium">{peso(r.amount)}</span>{unpaid(r.id).length ? <span className={`text-[13px] ${unpaid(r.id).some((b) => b.dueDate < todayISO()) ? "text-danger" : "text-warn"}`}>{peso(unpaid(r.id).reduce((s, b) => s + expBalance(b), 0))} to pay</span> : of(r.id).some((b) => b.status === "paid") ? <span className="text-[13px] text-accent">Paid to {monthLabel(month(of(r.id).find((b) => b.status === "paid")!))}</span> : null}</span></button></li>)}
        {!list.length ? <li className="p-6 text-center text-muted">No recurring bills. Add rent, power or internet so they show up each month.</li> : null}
      </ul>
    </Sheet>
  );
}

/** Loan payments, taxes and investor payouts belong in the Investors tab, so profit is not counted twice. */
function NotHere() {
  return useModuleActive("investor") ? <p className="-mt-1 text-[13px] text-muted">Record loan payments, taxes and investor payouts in Investors, not here, so profit isn't counted twice.</p> : null;
}
