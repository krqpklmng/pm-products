import { useMemo, useState } from "react";
import { query, where } from "firebase/firestore";
import { effect, expBalance, isManager, KIND_LABEL, ledgerSums, peso, todayISO, type LedgerAccount, type LedgerRow, type RowKind } from "@pm/shared";
import { Banner, Button, Card, Icon, Segmented, toast } from "@pm/ui";
import { confirmEntry, useLedgerData } from "@/data/ledger";
import { col, useLive } from "@/data/live";
import { useLiveQuery } from "@/data/useQuery";
import { useModuleActive } from "@/lib/modules";
import { useTabLevel } from "@/lib/useTab";
import { useSession } from "@/stores/session";
import { ExpenseForm, ExpenseView, STN } from "@/features/expenses/ExpensesPage";
import type { Expense } from "@/features/expenses/data";
import { AccountSheet, CountSheet, InOutSheet, MoveSheet, RowSheet, SetupForm, TypeIcon } from "./LedgerSheets";

const dayName = (d: string) => new Date(`${d}T00:00`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", year: "numeric" });

/** Ledger: accounts, balances and every peso that moves. */
export default function LedgerPage() {
  const edit = useTabLevel("a_led") === "edit", role = useSession((s) => s.claims?.r ?? ""), mgr = isManager(role), owner = ["owner", "superadmin"].includes(role);
  const expOn = useModuleActive("expenses");
  const { accounts, openings, data, loading, error } = useLedgerData();
  const [tab, setTab] = useState<"led" | "rb">("led");
  if (error) return <div className="mx-auto max-w-2xl px-5 py-6"><Banner kind="warn" icon="cloud_off">The ledger can't be read: {error}. If this is new, the Firestore rules may need to be updated.</Banner></div>;
  if (loading) return <p className="p-6 text-muted">Loading the ledger…</p>;
  if (!openings || !data) return owner && edit ? <SetupForm /> : <p className="mx-auto max-w-xl px-5 py-12 text-center text-muted">The ledger isn't set up yet. The owner enters the starting balances first.</p>;
  return (
    <div className="@container mx-auto max-w-6xl px-5 py-5">
      {expOn ? <div className="mb-4"><Segmented label="View" value={tab} onChange={setTab} options={[["led", "Ledger"], ["rb", "Reimbursements"]]} /></div> : null}
      {tab === "rb" && expOn ? <Reimbursements edit={mgr} /> : <Main accounts={accounts} data={data} start={openings.start} edit={edit} owner={owner && edit} mgr={mgr} />}
    </div>
  );
}

type Data = NonNullable<ReturnType<typeof useLedgerData>["data"]>;
function Main({ accounts, data, start, edit, owner, mgr }: { accounts: LedgerAccount[]; data: Data; start: string; edit: boolean; owner: boolean; mgr: boolean }) {
  const [sel, setSel] = useState<string | null>(null), [kind, setKind] = useState<RowKind | "">("");
  const [from, setFrom] = useState(() => { const f = `${todayISO().slice(0, 8)}01`; return f < start ? start : f; }), [to, setTo] = useState(todayISO());
  const [sheet, setSheet] = useState<"move" | "in" | "out" | "count" | "add" | "acct" | null>(null), [open, setOpen] = useState<string | null>(null), [n, setN] = useState(100);
  const { balances, transit, total } = data, acct = accounts.find((a) => a.id === sel) ?? null, name = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? "Removed account";
  const running = useMemo(() => { const m: Record<string, number> = {}; if (sel) { let b = 0; data.rows.forEach((r) => { b += effect(r, sel); m[r.id] = b; }); } return m; }, [data, sel]);
  const inDates = data.rows.filter((r) => r.date >= from && r.date <= to && (!sel || r.from === sel || r.to === sel));
  const list = inDates.filter((r) => !kind || r.kind === kind).reverse(), sums = ledgerSums(inDates, sel);
  const shown = accounts.filter((a) => a.active !== false || balances[a.id]), tsum = transit.reduce((s, r) => s + r.amount, 0);
  const route = (r: LedgerRow) => (r.from && r.to ? `${name(r.from)} → ${name(r.to)}` : r.to ? `Into ${name(r.to)}` : `From ${name(r.from)}`);
  const close = () => setSheet(null);

  async function excel() {
    const { Workbook } = await import("exceljs"), wb = new Workbook(), ws = wb.addWorksheet("Ledger");
    ws.columns = [["Date", 12], ["Type", 16], ["Description", 34], ["From", 20], ["To", 20], ["Amount", 14], ["Fee", 10], ["Reference", 18], ["Status", 12], ["By", 16], ["Note", 30], ...(sel ? [["Balance", 14] as [string, number]] : [])].map(([header, width]) => ({ header: String(header), width: Number(width), style: ["Amount", "Fee", "Balance"].includes(String(header)) ? { numFmt: "#,##0.00" } : {} }));
    [...list].reverse().forEach((r) => ws.addRow([r.date, KIND_LABEL[r.kind][0], r.label, r.from ? name(r.from) : "", r.to ? name(r.to) : "", r.amount / 100, r.fee / 100, r.ref ?? "", r.status === "active" ? "" : r.status === "void" ? "Voided" : "In transit", r.by ?? r.src ?? "", r.note ?? "", ...(sel ? [running[r.id]! / 100] : [])]));
    ws.getRow(1).font = { bold: true };
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    a.download = `Ledger${acct ? `_${acct.name.replace(/[^\w]+/g, "-")}` : ""}_${from}_to_${to}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  let last = "";
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-[1_1_220px]"><p className="text-[15px] font-medium text-muted">Total money</p><p className="num text-[32px] font-bold leading-tight tracking-tight">{peso(total)}</p></div>
        {edit ? <div className="flex flex-wrap gap-2">
          <Button onClick={() => setSheet("move")}><Icon name="swap_horiz" />Move money</Button>
          <Button variant="tinted" className="!px-4" onClick={() => setSheet("in")}><Icon name="add" />Money in</Button>
          <Button variant="tinted" className="!px-4" onClick={() => setSheet("out")}><Icon name="remove" />Money out</Button>
        </div> : null}
      </div>
      {transit.map((r) => (
        <div key={r.id} className="mb-3 flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] bg-[color-mix(in_srgb,var(--color-warn)_12%,white)] px-4 py-2.5 text-[15px] text-[#8a4600]">
          <Icon name="local_shipping" /><span className="min-w-0 flex-[1_1_220px]">{peso(r.amount)} {r.label.toLowerCase()}{r.by ? ` by ${r.by}` : ""} on {dayName(r.date)} is not yet confirmed in {name(r.to)}.</span>
          {mgr && r.entry ? <Button variant="tinted" className="!bg-surface !text-[#8a4600]" onClick={() => void confirmEntry(r.entry!).then(() => toast("Deposit confirmed", "ok"), (e: Error) => toast(e.message, "error"))}>Confirm received</Button> : null}
        </div>))}
      <div className="grid items-start gap-4 @4xl:grid-cols-[320px_minmax(0,1fr)]">
        <Card className="overflow-hidden">
          <div className="flex min-h-14 items-center px-4 font-semibold"><span className="flex-1">Accounts</span>{owner ? <Button variant="plain" className="!px-3" onClick={() => setSheet("add")}><Icon name="add" />Add</Button> : null}</div>
          <AcctRow on={!sel} title="All accounts" amount={total} onClick={() => setSel(null)} icon={<span className={`grid size-10 place-items-center rounded-[var(--radius-field)] ${!sel ? "bg-surface text-accent" : "bg-fill text-muted"}`}><Icon name="list" /></span>} />
          {shown.map((a) => <AcctRow key={a.id} on={sel === a.id} title={a.name} sub={a.details} amount={balances[a.id] ?? 0} onClick={() => setSel(a.id)} icon={<TypeIcon type={a.type} on={sel === a.id} />} />)}
          {tsum ? <div className="flex min-h-16 items-center gap-3 border-t border-line px-4 py-2"><span className="grid size-10 place-items-center rounded-[var(--radius-field)] bg-fill text-muted"><Icon name="local_shipping" /></span><span className="flex-1 font-medium">In transit</span><b className="num font-semibold">{peso(tsum)}</b></div> : null}
        </Card>
        <Card className="min-w-0 overflow-hidden">
          <div className="flex min-h-14 flex-wrap items-center gap-x-1 px-4 font-semibold"><span className="min-w-0 flex-1 truncate">{acct?.name ?? "Activity"}</span>
            {acct && owner ? <Button variant="plain" className="!px-3" onClick={() => setSheet("acct")}>Edit</Button> : null}{acct && edit ? <Button variant="plain" className="!px-3" onClick={() => setSheet("count")}>Count balance</Button> : null}</div>
          <div className="num grid grid-cols-2 gap-2 px-4 pb-3 sm:grid-cols-3">
            {([["Money in", sums.inn], ["Money out", sums.out], [sel ? "Balance now" : "Net", sel ? balances[sel] ?? 0 : sums.inn - sums.out]] as [string, number][]).map(([k, v], i) => <div key={k} className={`rounded-[var(--radius-field)] bg-bg px-3 py-2 ${i === 2 ? "col-span-2 sm:col-span-1" : ""}`}><div className="text-[13px] text-muted">{k}</div><div className={`font-semibold ${i === 0 ? "text-accent" : ""}`}>{peso(v)}</div></div>)}
          </div>
          <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
            <input type="date" aria-label="From" min={start} max={to} value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none" />
            <span className="text-muted">to</span>
            <input type="date" aria-label="To" min={from} value={to} onChange={(e) => e.target.value && setTo(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none" />
            <select aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value as RowKind | "")} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none"><option value="">All types</option>{(Object.keys(KIND_LABEL) as RowKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k][0]}</option>)}</select>
            <Button variant="tinted" className="!px-4" disabled={!list.length} onClick={() => void excel().catch((e: Error) => toast(e.message, "error"))}><Icon name="download" />Excel</Button>
          </div>
          <ul>
            {list.slice(0, n).map((r) => {
              const x = sel ? (r.status === "transit" && r.to === sel ? r.amount : effect(r, sel)) : r.to ? r.amount : -r.amount, mv = !sel && r.from && r.to, head = r.date !== last; last = r.date;
              return (
                <li key={r.id}>
                  {head ? <div className="border-t border-line bg-bg px-4 py-1.5 text-[13px] font-semibold text-muted">{dayName(r.date)}</div> : null}
                  <button onClick={() => setOpen(r.id)} className="flex min-h-16 w-full items-center gap-3 border-t border-line px-4 py-2 text-left hover:bg-bg">
                    <span className="hidden size-10 shrink-0 place-items-center rounded-[var(--radius-field)] bg-fill text-muted sm:grid"><Icon name={KIND_LABEL[r.kind][1]} /></span>
                    <span className="min-w-0 flex-1"><b className={`block font-medium [overflow-wrap:anywhere] ${r.status === "void" ? "text-muted line-through" : ""}`}>{r.label}</b><span className="block text-[13px] text-muted">{route(r)}{r.by ? `, ${r.by}` : r.src ? `, ${r.src}` : ""}</span></span>
                    {r.status !== "active" ? <span className={`shrink-0 rounded-full px-2 py-0.5 text-[12px] font-semibold ${r.status === "transit" ? "bg-[color-mix(in_srgb,var(--color-warn)_12%,white)] text-[#8a4600]" : "bg-fill text-muted"}`}>{r.status === "transit" ? "In transit" : "Voided"}</span> : null}
                    <span className="num shrink-0 text-right"><b className={`block font-semibold ${r.status === "void" ? "text-muted line-through" : x > 0 && !mv ? "text-accent" : ""}`}>{mv || r.status === "void" ? peso(r.amount) : `${x > 0 ? "+" : ""}${peso(x)}`}</b>{sel ? <span className="text-[13px] text-muted">{peso(running[r.id] ?? 0)}</span> : r.fee ? <span className="text-[13px] text-muted">fee {peso(r.fee)}</span> : null}</span>
                  </button>
                </li>);
            })}
            {!list.length ? <li className="border-t border-line p-8 text-center text-muted">No entries in these dates.</li> : null}
          </ul>
          {list.length > n ? <div className="border-t border-line p-3 text-center"><Button variant="plain" onClick={() => setN(n + 100)}>Show more</Button></div> : null}
        </Card>
      </div>
      {sheet === "move" ? <MoveSheet accounts={accounts} balances={balances} from={sel} onClose={close} /> : null}
      {sheet === "in" || sheet === "out" ? <InOutSheet dir={sheet} accounts={accounts} balances={balances} account={sel} onClose={close} /> : null}
      {sheet === "count" && acct ? <CountSheet account={acct} balance={balances[acct.id] ?? 0} onClose={close} /> : null}
      {sheet === "add" || (sheet === "acct" && acct) ? <AccountSheet account={sheet === "add" ? null : acct} balance={acct ? balances[acct.id] ?? 0 : 0} count={accounts.length} onClose={close} /> : null}
      {open ? (() => { const r = data.rows.find((x) => x.id === open); return r ? <RowSheet r={r} accounts={accounts} edit={edit} confirm={mgr} onClose={() => setOpen(null)} /> : null; })() : null}
    </>
  );
}

function AcctRow({ on, title, sub, amount, icon, onClick }: { on: boolean; title: string; sub?: string | null; amount: number; icon: React.ReactNode; onClick: () => void }) {
  return (
    <button aria-pressed={on} onClick={onClick} className={`flex min-h-16 w-full items-center gap-3 border-t border-line px-4 py-2 text-left ${on ? "bg-accent-soft" : "hover:bg-bg"}`}>
      {icon}<span className="min-w-0 flex-1"><b className="block font-medium [overflow-wrap:anywhere]">{title}</b>{sub ? <span className="block truncate text-[13px] text-muted">{sub}</span> : null}</span><b className={`num font-semibold ${amount < 0 ? "text-danger" : ""}`}>{peso(amount)}</b>
    </button>
  );
}

/** Expenses someone paid with their own money, and whether they've been paid back. */
function Reimbursements({ edit }: { edit: boolean }) {
  const tenant = useLive((s) => s.tenant);
  const q = useLiveQuery<Omit<Expense, "id">>(tenant && import.meta.env.MODE !== "demo" ? query(col(tenant, "expenses"), where("source", "==", "reimbursement")) : null, [tenant]);
  const [st, setSt] = useState<"open" | "paid" | "all">("open"), [who, setWho] = useState(""), [form, setForm] = useState<Expense | null | false>(false), [view, setView] = useState<Expense | null>(null);
  const rows = [...q.rows].sort((a, b) => b.date.localeCompare(a.date)), due = (L: Expense[]) => L.filter((e) => e.status !== "void").reduce((s, e) => s + expBalance(e), 0);
  const isOpen = (e: Expense) => e.status === "unpaid" || e.status === "partial", people = [...new Set(rows.filter((e) => e.status !== "void").map((e) => e.reimburseTo ?? e.payee ?? ""))].sort();
  const list = rows.filter((e) => (st === "all" || (st === "open" ? isOpen(e) : e.status === "paid")) && (!who || (e.reimburseTo ?? e.payee) === who));
  if (q.error) return <Banner kind="warn" icon="cloud_off">Reimbursements can't be read: {q.error}</Banner>;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex-[1_1_220px]"><p className="text-[15px] font-medium text-muted">To reimburse</p><p className="num text-[32px] font-bold leading-tight tracking-tight">{peso(due(rows))}</p><p className="text-[14px] text-muted">{rows.filter(isOpen).length} not fully paid</p></div>
        {edit ? <Button onClick={() => setForm(null)}><Icon name="add" />Add reimbursement</Button> : null}
      </div>
      <div className="grid items-start gap-4 @4xl:grid-cols-[320px_minmax(0,1fr)]">
        <Card className="overflow-hidden">
          <div className="flex min-h-14 items-center px-4 font-semibold">Owed to</div>
          {["", ...people].map((p) => <AcctRow key={p} on={who === p} title={p || "Everyone"} amount={due(p ? rows.filter((e) => (e.reimburseTo ?? e.payee) === p) : rows)} onClick={() => setWho(p)} icon={<span className={`grid size-10 place-items-center rounded-[var(--radius-field)] ${who === p ? "bg-surface text-accent" : "bg-fill text-muted"}`}><Icon name={p ? "person" : "groups"} /></span>} />)}
        </Card>
        <Card className="min-w-0 overflow-hidden">
          <div className="p-4"><Segmented label="Status" value={st} onChange={setSt} options={[["open", "Not paid"], ["paid", "Paid"], ["all", "All"]]} /></div>
          <ul>{list.map((e) => (
            <li key={e.id}><button onClick={() => setView(e)} className="flex min-h-16 w-full items-center gap-3 border-t border-line px-4 py-2 text-left hover:bg-bg">
              <span className="min-w-0 flex-1"><b className={`block font-medium [overflow-wrap:anywhere] ${e.status === "void" ? "text-muted line-through" : ""}`}>{e.description}</b><span className="block text-[13px] text-muted">{e.reimburseTo ?? e.payee}, {e.category}, {e.date}</span></span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[12px] font-semibold ${isOpen(e) ? "bg-[color-mix(in_srgb,var(--color-warn)_12%,white)] text-[#8a4600]" : e.status === "paid" ? "bg-accent-soft text-accent" : "bg-fill text-muted"}`}>{STN[e.status]}</span>
              <span className="num shrink-0 text-right"><b className="block font-semibold">{peso(e.amount)}</b>{e.status === "partial" ? <span className="text-[13px] text-muted">{peso(expBalance(e))} left</span> : null}</span>
            </button></li>))}
            {!list.length ? <li className="border-t border-line p-8 text-center text-muted">{q.loading ? "Loading…" : "No reimbursements here."}</li> : null}</ul>
        </Card>
      </div>
      {form !== false ? <ExpenseForm e={form} reimb people={people} onClose={() => setForm(false)} /> : null}
      {view ? <ExpenseView r={{ ...(rows.find((x) => x.id === view.id) ?? view), kind: "exp" }} edit={edit} onClose={() => setView(null)} onEdit={() => { setForm(view); setView(null); }} /> : null}
    </>
  );
}
