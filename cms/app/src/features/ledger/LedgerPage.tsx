import { useEffect, useMemo, useState } from "react";
import { query, where } from "firebase/firestore";
import { ACCOUNT_TYPES, effect, expBalance, isManager, KIND_LABEL, ledgerSums, peso, todayISO, type LedgerAccount, type LedgerRow, type RowKind } from "@pm/shared";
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
  const [tab, setTab] = useState<"led" | "rb">("led"), [pref, setPref] = useState<View>(() => (load<string>("pm.ledger.view", "list") === "table" ? "table" : "list")), wide = useWide();
  if (error) return <div className="mx-auto max-w-2xl px-5 py-6"><Banner kind="warn" icon="cloud_off">The ledger can't be read: {error}. If this is new, the Firestore rules may need to be updated.</Banner></div>;
  if (loading) return <p className="p-6 text-muted">Loading the ledger…</p>;
  if (!openings || !data) return owner && edit ? <SetupForm /> : <p className="mx-auto max-w-xl px-5 py-12 text-center text-muted">The ledger isn't set up yet. The owner enters the starting balances first.</p>;
  return (
    <div className={`@container mx-auto px-5 py-5 ${tab === "led" && wide && pref === "table" ? "max-w-[1440px]" : "max-w-6xl"}`}>
      {expOn ? <div className="mb-4"><Segmented label="View" value={tab} onChange={setTab} options={[["led", "Ledger"], ["rb", "Reimbursements"]]} /></div> : null}
      {tab === "rb" && expOn ? <Reimbursements edit={mgr} /> : <Main accounts={accounts} data={data} start={openings.start} edit={edit} owner={owner && edit} mgr={mgr} wide={wide} pref={pref} setPref={setPref} />}
    </div>
  );
}

type Data = NonNullable<ReturnType<typeof useLedgerData>["data"]>;
type View = "list" | "table";
type ColKey = "ref" | "status" | "by" | "fee" | "note" | "bal";
const COLS: [ColKey, string][] = [["ref", "Reference"], ["status", "Status"], ["by", "By"], ["fee", "Fee"], ["note", "Note"], ["bal", "Balance"]];
const DEF_COLS: Record<ColKey, boolean> = { ref: true, status: true, by: true, fee: true, note: false, bal: true };
/** Per-device view settings. Storage can be missing or full; then the defaults are used. */
function load<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } }
function save(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* not saved on this device */ } }
function useWide(q = "(min-width: 768px)") {
  const [m, setM] = useState(() => typeof matchMedia !== "undefined" && matchMedia(q).matches);
  useEffect(() => { const mq = matchMedia(q), f = () => setM(mq.matches); f(); mq.addEventListener("change", f); return () => mq.removeEventListener("change", f); }, [q]);
  return m;
}
/** What a row does to the venue's total money: moves only cost their fee; a deposit in transit still counts. */
const totalEffect = (r: LedgerRow) => (r.status === "void" ? 0 : r.from && r.to ? -r.fee : r.to ? r.amount : -(r.amount + r.fee));
const shortDay = (d: string) => new Date(`${d}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", ...(d.slice(0, 4) === todayISO().slice(0, 4) ? {} : { year: "numeric" }) });
const PILL = { active: ["Posted", "bg-accent-soft text-accent"], transit: ["In transit", "bg-[color-mix(in_srgb,var(--color-warn)_12%,white)] text-[#8a4600]"], void: ["Voided", "bg-fill text-muted"] } as const;

function Main({ accounts, data, start, edit, owner, mgr, wide, pref, setPref }: { accounts: LedgerAccount[]; data: Data; start: string; edit: boolean; owner: boolean; mgr: boolean; wide: boolean; pref: View; setPref: (v: View) => void }) {
  const [sel, setSel] = useState<string | null>(null), [kind, setKind] = useState<RowKind | "">("");
  const [from, setFrom] = useState(() => { const f = `${todayISO().slice(0, 8)}01`; return f < start ? start : f; }), [to, setTo] = useState(todayISO());
  const [sheet, setSheet] = useState<"move" | "in" | "out" | "count" | "add" | "acct" | null>(null), [open, setOpen] = useState<string | null>(null), [n, setN] = useState(100);
  const view: View = wide ? pref : "list";
  const [q, setQ] = useState(""), [sort, setSort] = useState<{ k: "date" | "amt"; dir: 1 | -1 }>({ k: "date", dir: -1 });
  const [cols, setCols] = useState<Record<ColKey, boolean>>(() => ({ ...DEF_COLS, ...load<Partial<Record<ColKey, boolean>>>("pm.ledger.cols", {}) })), [colsOpen, setColsOpen] = useState(false);
  const { balances, transit, total } = data, acct = accounts.find((a) => a.id === sel) ?? null, name = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? "Removed account";
  const running = useMemo(() => { const m: Record<string, number> = {}; let b = 0; data.rows.forEach((r) => { b += sel ? effect(r, sel) : totalEffect(r); m[r.id] = b; }); return m; }, [data, sel]);
  const inDates = data.rows.filter((r) => r.date >= from && r.date <= to && (!sel || r.from === sel || r.to === sel));
  const ql = q.trim().toLowerCase();
  const hit = (r: LedgerRow) => !ql || [r.label, r.ref, r.note, r.by, r.src, KIND_LABEL[r.kind][0], r.from && name(r.from), r.to && name(r.to), peso(r.amount)].some((x) => !!x && x.toLowerCase().includes(ql));
  const list = inDates.filter((r) => (!kind || r.kind === kind) && hit(r)).reverse(), sums = ledgerSums(inDates, sel);
  const sorted = sort.k === "amt" ? [...list].sort((a, b) => (a.amount - b.amount) * sort.dir || b.at - a.at) : sort.dir === -1 ? list : [...list].reverse();
  const shown = accounts.filter((a) => a.active !== false || balances[a.id]), tsum = transit.reduce((s, r) => s + r.amount, 0);
  const route = (r: LedgerRow) => (r.from && r.to ? `${name(r.from)} → ${name(r.to)}` : r.to ? `Into ${name(r.to)}` : `From ${name(r.from)}`);
  const close = () => setSheet(null);
  const pickView = (v: View) => { setPref(v); save("pm.ledger.view", v); };
  const toggleCol = (k: ColKey) => setCols((c) => { const x = { ...c, [k]: !c[k] }; save("pm.ledger.cols", x); return x; });
  const sortBy = (k: "date" | "amt") => setSort((s) => ({ k, dir: s.k === k ? (-s.dir as 1 | -1) : -1 }));

  async function excel() {
    const { Workbook } = await import("exceljs"), wb = new Workbook(), ws = wb.addWorksheet("Ledger");
    ws.columns = [["Date", 12], ["Type", 16], ["Description", 34], ["From", 20], ["To", 20], ["Amount", 14], ["Fee", 10], ["Reference", 18], ["Status", 12], ["By", 16], ["Note", 30], [sel ? "Balance" : "Total balance", 14]].map(([header, width]) => ({ header: String(header), width: Number(width), style: ["Amount", "Fee", "Balance", "Total balance"].includes(String(header)) ? { numFmt: "#,##0.00" } : {} }));
    [...list].reverse().forEach((r) => ws.addRow([r.date, KIND_LABEL[r.kind][0], r.label, r.from ? name(r.from) : "", r.to ? name(r.to) : "", r.amount / 100, r.fee / 100, r.ref ?? "", r.status === "active" ? "" : r.status === "void" ? "Voided" : "In transit", r.by ?? r.src ?? "", r.note ?? "", running[r.id]! / 100]));
    ws.getRow(1).font = { bold: true };
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    a.download = `Ledger${acct ? `_${acct.name.replace(/[^\w]+/g, "-")}` : ""}_${from}_to_${to}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  const field = "min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none";
  const toolbar = (
    <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
      <label className="flex min-h-11 min-w-0 flex-[1_1_220px] items-center gap-2 rounded-[var(--radius-field)] bg-fill px-3">
        <Icon name="search" className="text-muted" /><span className="sr-only">Search entries</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Description, reference or name" className="min-w-0 flex-1 bg-transparent outline-none" />
      </label>
      <input type="date" aria-label="From" min={start} max={to} value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className={field} />
      <span className="text-muted">to</span>
      <input type="date" aria-label="To" min={from} value={to} onChange={(e) => e.target.value && setTo(e.target.value)} className={field} />
      <select aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value as RowKind | "")} className={field}><option value="">All types</option>{(Object.keys(KIND_LABEL) as RowKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k][0]}</option>)}</select>
      {view === "table" ? <Button variant="plain" className="!bg-fill !px-3 !text-ink" aria-expanded={colsOpen} onClick={() => setColsOpen(!colsOpen)}><Icon name="view_column" />Columns</Button> : null}
      {wide ? <Segmented label="View" value={view} onChange={pickView} options={[["list", "List"], ["table", "Table"]]} /> : null}
      <Button variant="tinted" className="!px-4" disabled={!list.length} onClick={() => void excel().catch((e: Error) => toast(e.message, "error"))}><Icon name="download" />Excel</Button>
    </div>
  );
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
      {view === "table" ? (
        <>
          <div role="group" aria-label="Account" className="mb-4 flex gap-2 overflow-x-auto pb-1">
            <Chip on={!sel} title="All accounts" icon="list" amount={total} onClick={() => setSel(null)} />
            {shown.map((a) => <Chip key={a.id} on={sel === a.id} title={a.name} icon={ACCOUNT_TYPES[a.type][1]} amount={balances[a.id] ?? 0} onClick={() => setSel(a.id)} />)}
            {tsum ? <div className="flex min-h-14 shrink-0 items-center gap-2.5 rounded-[14px] border border-dashed border-line px-3.5 text-muted"><Icon name="local_shipping" /><span className="flex flex-col"><span className="text-[13px] font-medium">In transit</span><b className="num text-[15px] text-ink">{peso(tsum)}</b></span></div> : null}
            {owner ? <Button variant="plain" className="!min-h-14 shrink-0" onClick={() => setSheet("add")}><Icon name="add" />Add account</Button> : null}
          </div>
          <Card className="min-w-0 overflow-hidden">
            <div className="flex min-h-14 flex-wrap items-center gap-x-1 px-4 font-semibold"><span className="min-w-0 flex-1 truncate">{acct?.name ?? "All accounts"}</span>
              {acct && owner ? <Button variant="plain" className="!px-3" onClick={() => setSheet("acct")}>Edit</Button> : null}{acct && edit ? <Button variant="plain" className="!px-3" onClick={() => setSheet("count")}>Count balance</Button> : null}</div>
            {toolbar}
            {colsOpen ? (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-line bg-bg px-4 py-2 text-[15px]">
                <span className="font-semibold text-muted">Show columns</span>
                {COLS.map(([k, l]) => <label key={k} className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={cols[k]} onChange={() => toggleCol(k)} className="size-[18px] accent-[var(--color-accent)]" />{l}</label>)}
                <span className="text-[13px] text-muted">Saved on this device.</span>
              </div>) : null}
            <LedgerTable rows={sorted.slice(0, n)} sel={sel} cols={cols} running={running} name={name} sort={sort} onSort={sortBy} onOpen={setOpen} />
            {!list.length ? <p className="border-t border-line p-8 text-center text-muted">{ql ? "No entries match your search." : "No entries in these dates."}</p> : null}
            {list.length > n ? <div className="border-t border-line p-3 text-center"><Button variant="plain" onClick={() => setN(n + 100)}>Show more</Button></div> : null}
            <Totals rows={list} sel={sel} balance={sel ? balances[sel] ?? 0 : total} />
          </Card>
        </>
      ) : (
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
          {toolbar}
          <ul>
            {list.slice(0, n).map((r) => {
              const x = sel ? (r.status === "transit" && r.to === sel ? r.amount : effect(r, sel)) : r.to ? r.amount : -r.amount, mv = !sel && r.from && r.to, head = r.date !== last; last = r.date;
              return (
                <li key={r.id}>
                  {head ? <div className="border-t border-line bg-bg px-4 py-1.5 text-[13px] font-semibold text-muted">{dayName(r.date)}</div> : null}
                  <button onClick={() => setOpen(r.id)} className="flex min-h-16 w-full items-center gap-3 border-t border-line px-4 py-2 text-left hover:bg-bg">
                    <span className="hidden size-10 shrink-0 place-items-center rounded-[var(--radius-field)] bg-fill text-muted sm:grid"><Icon name={KIND_LABEL[r.kind][1]} /></span>
                    <span className="min-w-0 flex-1"><b className={`block font-medium [overflow-wrap:anywhere] ${r.status === "void" ? "text-muted line-through" : ""}`}>{r.label}</b><span className="block text-[13px] text-muted">{route(r)}{r.by ? `, ${r.by}` : r.src ? `, ${r.src}` : ""}</span></span>
                    {r.status !== "active" ? <span className={`shrink-0 rounded-full px-2 py-0.5 text-[12px] font-semibold ${PILL[r.status][1]}`}>{PILL[r.status][0]}</span> : null}
                    <span className="num shrink-0 text-right"><b className={`block font-semibold ${r.status === "void" ? "text-muted line-through" : x > 0 && !mv ? "text-accent" : ""}`}>{mv || r.status === "void" ? peso(r.amount) : `${x > 0 ? "+" : ""}${peso(x)}`}</b>{sel ? <span className="text-[13px] text-muted">{peso(running[r.id] ?? 0)}</span> : r.fee ? <span className="text-[13px] text-muted">fee {peso(r.fee)}</span> : null}</span>
                  </button>
                </li>);
            })}
            {!list.length ? <li className="border-t border-line p-8 text-center text-muted">{ql ? "No entries match your search." : "No entries in these dates."}</li> : null}
          </ul>
          {list.length > n ? <div className="border-t border-line p-3 text-center"><Button variant="plain" onClick={() => setN(n + 100)}>Show more</Button></div> : null}
        </Card>
      </div>)}
      {sheet === "move" ? <MoveSheet accounts={accounts} balances={balances} from={sel} onClose={close} /> : null}
      {sheet === "in" || sheet === "out" ? <InOutSheet dir={sheet} accounts={accounts} balances={balances} account={sel} onClose={close} /> : null}
      {sheet === "count" && acct ? <CountSheet account={acct} balance={balances[acct.id] ?? 0} onClose={close} /> : null}
      {sheet === "add" || (sheet === "acct" && acct) ? <AccountSheet account={sheet === "add" ? null : acct} balance={acct ? balances[acct.id] ?? 0 : 0} count={accounts.length} onClose={close} /> : null}
      {open ? (() => { const r = data.rows.find((x) => x.id === open); return r ? <RowSheet r={r} accounts={accounts} edit={edit} confirm={mgr} onClose={() => setOpen(null)} /> : null; })() : null}
    </>
  );
}

function Chip({ on, title, icon, amount, onClick }: { on: boolean; title: string; icon: string; amount: number; onClick: () => void }) {
  return (
    <button aria-pressed={on} onClick={onClick} className={`flex min-h-14 shrink-0 items-center gap-2.5 rounded-[14px] border px-3.5 text-left ${on ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface hover:bg-bg"}`}>
      <Icon name={icon} /><span className="flex flex-col"><span className="text-[13px] font-medium">{title}</span><b className={`num text-[15px] ${on ? "" : amount < 0 ? "text-danger" : "text-ink"}`}>{peso(amount)}</b></span>
    </button>
  );
}

/** The ledger as a table. With one account picked, money columns become Money in / Money out and Balance is that account's. */
function LedgerTable({ rows, sel, cols, running, name, sort, onSort, onOpen }: {
  rows: LedgerRow[]; sel: string | null; cols: Record<ColKey, boolean>; running: Record<string, number>; name: (id: string | null) => string;
  sort: { k: "date" | "amt"; dir: 1 | -1 }; onSort: (k: "date" | "amt") => void; onOpen: (id: string) => void;
}) {
  if (!rows.length) return null;
  const th = "whitespace-nowrap px-2.5 py-2.5 text-left text-[13px] font-semibold text-muted", td = "px-2.5 py-2.5 align-middle";
  /** Balance stays in view when the table scrolls sideways. */
  const pin = "sticky right-0 bg-surface shadow-[inset_1px_0_0_var(--color-line)] group-hover:bg-bg";
  const arrow = (k: "date" | "amt") => (sort.k === k ? <Icon name={sort.dir < 0 ? "arrow_downward" : "arrow_upward"} size={16} /> : null);
  const sortTh = (k: "date" | "amt", label: string, right?: boolean) => (
    <th scope="col" className={`${th} ${right ? "text-right" : ""}`} aria-sort={sort.k === k ? (sort.dir < 0 ? "descending" : "ascending") : "none"}>
      <button onClick={() => onSort(k)} className={`inline-flex min-h-8 items-center gap-0.5 font-semibold ${sort.k === k ? "text-ink" : "text-muted"}`}>{label}{arrow(k)}</button>
    </th>
  );
  return (
    <div className="overflow-x-auto border-t border-line">
      <table className="num w-full min-w-[960px] border-collapse text-[14px]">
        <thead className="bg-bg">
          <tr>
            {sortTh("date", "Date")}
            <th scope="col" className={th}>Type</th>
            <th scope="col" className={th}>Description</th>
            {sel ? <th scope="col" className={th}>Other account</th> : <><th scope="col" className={th}>From</th><th scope="col" className={th}>To</th></>}
            {cols.ref ? <th scope="col" className={th}>Reference</th> : null}
            {cols.status ? <th scope="col" className={th}>Status</th> : null}
            {cols.by ? <th scope="col" className={th}>By</th> : null}
            {cols.note ? <th scope="col" className={th}>Note</th> : null}
            {sel ? <>{sortTh("amt", "Money in", true)}<th scope="col" className={`${th} text-right`}>Money out</th></> : <>{sortTh("amt", "Amount", true)}{cols.fee ? <th scope="col" className={`${th} text-right`}>Fee</th> : null}</>}
            {cols.bal ? <th scope="col" className={`${th} ${pin} !bg-bg text-right`}>{sel ? "Balance" : "Total balance"}</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const v = r.status === "void", mv = !!(r.from && r.to), dash = <span className="text-muted">—</span>;
            const x = sel ? (r.status === "transit" && r.to === sel ? r.amount : v ? (r.to === sel ? r.amount : -(r.amount + r.fee)) : effect(r, sel)) : r.to ? r.amount : -r.amount;
            const other = sel ? (r.from === sel ? (r.to ? `To ${name(r.to)}` : r.src ?? "Out") : r.from ? `From ${name(r.from)}` : r.src ?? "In") : "";
            const strike = v ? "text-muted line-through" : "";
            return (
              <tr key={r.id} onClick={() => onOpen(r.id)} className="group cursor-pointer border-t border-line hover:bg-bg">
                <td className={`${td} whitespace-nowrap text-muted`}>{shortDay(r.date)}</td>
                <td className={`${td} whitespace-nowrap`}><span className="inline-flex items-center gap-1.5"><Icon name={KIND_LABEL[r.kind][1]} size={18} className="text-muted" />{KIND_LABEL[r.kind][0]}</span></td>
                <td className={`${td} min-w-[170px]`}><button onClick={(e) => { e.stopPropagation(); onOpen(r.id); }} className={`text-left font-medium [overflow-wrap:anywhere] hover:underline ${strike}`}>{r.label}</button></td>
                {sel ? <td className={`${td} whitespace-nowrap`}>{other}</td> : <><td className={`${td} whitespace-nowrap`}>{r.from ? name(r.from) : dash}</td><td className={`${td} whitespace-nowrap`}>{r.to ? name(r.to) : dash}</td></>}
                {cols.ref ? <td className={`${td} whitespace-nowrap text-muted`}>{r.ref ?? dash}</td> : null}
                {cols.status ? <td className={td}><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-semibold ${PILL[r.status][1]}`}>{PILL[r.status][0]}</span></td> : null}
                {cols.by ? <td className={`${td} whitespace-nowrap text-muted`}>{r.by ?? r.src ?? dash}</td> : null}
                {cols.note ? <td className={`${td} max-w-[240px] text-muted [overflow-wrap:anywhere]`}>{r.note ?? dash}</td> : null}
                {sel ? <>
                  <td className={`${td} whitespace-nowrap text-right font-semibold ${v ? strike : r.status === "transit" ? "text-[#8a4600]" : "text-accent"}`}>{x > 0 ? <>{peso(x)}{r.status === "transit" ? <span className="block text-[12px] font-medium">pending</span> : null}</> : ""}</td>
                  <td className={`${td} whitespace-nowrap text-right font-semibold ${strike}`}>{x < 0 ? peso(-x) : ""}</td>
                </> : <>
                  <td className={`${td} whitespace-nowrap text-right font-semibold ${v ? strike : x > 0 && !mv ? "text-accent" : ""}`}>{mv || v ? peso(r.amount) : `${x > 0 ? "+" : ""}${peso(x)}`}</td>
                  {cols.fee ? <td className={`${td} whitespace-nowrap text-right text-muted`}>{r.fee ? peso(r.fee) : dash}</td> : null}
                </>}
                {cols.bal ? <td className={`${td} ${pin} whitespace-nowrap text-right font-semibold`}>{v ? "" : peso(running[r.id] ?? 0)}</td> : null}
              </tr>);
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Totals of the rows shown (all of them, not only the first page). */
function Totals({ rows, sel, balance }: { rows: LedgerRow[]; sel: string | null; balance: number }) {
  const s = ledgerSums(rows, sel), fees = sel ? 0 : rows.reduce((t, r) => t + (r.status === "void" ? 0 : r.fee), 0);
  const items: [string, number, string][] = [["Money in", s.inn, "text-accent"], ["Money out", s.out, ""], ...(sel ? [] : [["Fees", fees, ""] as [string, number, string]]), [sel ? "Balance now" : "Total money now", balance, ""]];
  return (
    <div className="flex flex-wrap items-center gap-x-7 gap-y-2 border-t border-line bg-bg px-4 py-3">
      <span className="flex-[1_1_200px] text-[14px] text-muted">{rows.length} {rows.length === 1 ? "entry" : "entries"}</span>
      {items.map(([k, v, c]) => <span key={k} className="flex flex-col items-end"><span className="text-[13px] text-muted">{k}</span><b className={`num text-[15px] ${c}`}>{peso(v)}</b></span>)}
    </div>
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
