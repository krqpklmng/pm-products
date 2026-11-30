import { useState } from "react";
import { ACCOUNT_TYPES, KIND_LABEL, peso, todayISO, type AccountType, type LedgerAccount, type LedgerRow } from "@pm/shared";
import { Banner, Button, Field, Icon, Select, Sheet, toast } from "@pm/ui";
import { addEntry, confirmEntry, saveAccount, setUpLedger, voidEntry } from "@/data/ledger";
import { fromCentavos, toCentavos } from "@/lib/money";

type Bal = Record<string, number>;
const Err = ({ children }: { children: string }) => (children ? <p role="alert" className="text-sm text-danger">{children}</p> : null);
export const Preview = ({ rows }: { rows: [string, number][] }) => (
  <dl className="num rounded-[var(--radius-card)] bg-bg px-4 py-2 text-[15px]">{rows.map(([k, v]) => <div key={k} className="flex min-h-9 items-center justify-between gap-3"><dt className="text-muted">{k}</dt><dd className={`font-semibold ${v < 0 ? "text-danger" : ""}`}>{peso(v)}</dd></div>)}</dl>
);
const options = (A: LedgerAccount[], bal?: Bal) => A.filter((a) => a.active !== false).map((a) => <option key={a.id} value={a.id}>{a.name}{bal ? `, ${peso(bal[a.id] ?? 0)}` : ""}</option>);
const amt = (s: string) => { const v = toCentavos(s); return Number.isFinite(v) ? v : 0; };

export function MoveSheet({ accounts, balances, from, onClose }: { accounts: LedgerAccount[]; balances: Bal; from?: string | null; onClose: () => void }) {
  const A = accounts.filter((a) => a.active !== false), f0 = from ?? "drawer";
  const [f, setF] = useState(A.some((a) => a.id === f0) ? f0 : A[0]?.id ?? "");
  const [t, setT] = useState(A.find((a) => a.type === "bank" && a.id !== f)?.id ?? A.find((a) => a.id !== f)?.id ?? "");
  const [a, setA] = useState(""), [fee, setFee] = useState(""), [d, setD] = useState(todayISO()), [rf, setRf] = useState(""), [note, setNote] = useState(""), [wait, setWait] = useState(false), [err, setErr] = useState("");
  const name = (id: string) => A.find((x) => x.id === id)?.name ?? "", have = balances[f] ?? 0;
  function save() {
    if (amt(a) + amt(fee) > have) return setErr(`Only ${peso(have)} is available in ${name(f)}.`);
    try { addEntry({ kind: "transfer", label: f === "drawer" && A.find((x) => x.id === t)?.type === "bank" ? "Deposit" : "Transfer", from: f, to: t, amount: amt(a), fee: amt(fee), ref: rf, note, date: d, transit: wait }); toast(wait ? "Recorded, waiting for confirmation" : "Money moved", "ok"); onClose(); }
    catch (e) { setErr((e as Error).message); }
  }
  return (
    <Sheet open onClose={onClose} title="Move money" footer={<Button className="w-full" onClick={save}>Move {amt(a) ? peso(amt(a)) : "money"}</Button>}>
      <div className="grid gap-3">
        <Field label="Amount (₱)" inputMode="decimal" autoFocus value={a} onChange={(e) => { setA(e.target.value); setErr(""); }} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="From" value={f} onChange={(e) => { setF(e.target.value); setErr(""); }}>{options(A, balances)}</Select>
          <Select label="To" value={t} onChange={(e) => { setT(e.target.value); setErr(""); }}>{options(A, balances)}</Select>
        </div>
        <Field label="Transfer fee (optional)" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} />
        {f !== t ? <Preview rows={[[`${name(f)} after`, have - amt(a) - amt(fee)], [`${name(t)} after`, (balances[t] ?? 0) + (wait ? 0 : amt(a))]]} /> : null}
        <div className="grid grid-cols-2 gap-3"><Field label="Date" type="date" max={todayISO()} value={d} onChange={(e) => setD(e.target.value)} /><Field label="Reference (optional)" value={rf} onChange={(e) => setRf(e.target.value)} /></div>
        <Field label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        <label className="flex min-h-11 items-center gap-2.5 text-[15px]"><input type="checkbox" checked={wait} onChange={(e) => setWait(e.target.checked)} className="size-5 accent-[var(--color-accent)]" />Not there yet. Keep it in transit until confirmed.</label>
        <Err>{err}</Err>
      </div>
    </Sheet>
  );
}

const REASONS = { in: ["Owner added money", "Bank interest", "Refund received", "Other income"], out: ["Owner withdrawal", "Bank fee", "Other"] };
export function InOutSheet({ dir, accounts, balances, account, onClose }: { dir: "in" | "out"; accounts: LedgerAccount[]; balances: Bal; account?: string | null; onClose: () => void }) {
  const A = accounts.filter((a) => a.active !== false);
  const [id, setId] = useState(account ?? A.find((a) => a.type === "bank")?.id ?? A[0]?.id ?? ""), [why, setWhy] = useState(REASONS[dir][0]!), [a, setA] = useState(""), [d, setD] = useState(todayISO()), [rf, setRf] = useState(""), [note, setNote] = useState(""), [err, setErr] = useState("");
  function save() {
    if (dir === "out" && amt(a) > (balances[id] ?? 0)) return setErr(`Only ${peso(balances[id] ?? 0)} is available.`);
    if (why.startsWith("Other") && !note.trim()) return setErr("Say what it's for in the note.");
    try { addEntry({ kind: "other", label: why, from: dir === "out" ? id : null, to: dir === "in" ? id : null, amount: amt(a), ref: rf, note, date: d }); toast("Recorded", "ok"); onClose(); } catch (e) { setErr((e as Error).message); }
  }
  return (
    <Sheet open onClose={onClose} title={dir === "in" ? "Money in" : "Money out"} footer={<Button className="w-full" onClick={save}>Record money {dir}</Button>}>
      <div className="grid gap-3">
        <Field label="Amount (₱)" inputMode="decimal" autoFocus value={a} onChange={(e) => { setA(e.target.value); setErr(""); }} />
        <Select label={dir === "in" ? "Into" : "Out of"} value={id} onChange={(e) => setId(e.target.value)}>{options(A, balances)}</Select>
        <Select label="Reason" value={why} onChange={(e) => setWhy(e.target.value)}>{REASONS[dir].map((x) => <option key={x}>{x}</option>)}</Select>
        <div className="grid grid-cols-2 gap-3"><Field label="Date" type="date" max={todayISO()} value={d} onChange={(e) => setD(e.target.value)} /><Field label="Reference (optional)" value={rf} onChange={(e) => setRf(e.target.value)} /></div>
        <Field label={why.startsWith("Other") ? "Note" : "Note (optional)"} value={note} onChange={(e) => setNote(e.target.value)} />
        {dir === "out" ? <p className="text-[13px] text-muted">For bills and supplies, use Expenses so they also show in your reports.</p> : null}
        <Err>{err}</Err>
      </div>
    </Sheet>
  );
}

export function CountSheet({ account, balance, onClose }: { account: LedgerAccount; balance: number; onClose: () => void }) {
  const [a, setA] = useState(fromCentavos(balance)), [note, setNote] = useState(""), [err, setErr] = useState("");
  const d = toCentavos(a) - balance, ok = Number.isFinite(d);
  function save() {
    if (!ok) return setErr("Enter the real balance.");
    if (!d) { toast("Balance matches", "ok"); return onClose(); }
    if (!note.trim()) return setErr("Enter a reason for the difference.");
    try { addEntry({ kind: "count", label: "Count adjustment", from: d < 0 ? account.id : null, to: d > 0 ? account.id : null, amount: Math.abs(d), note, date: todayISO() }); toast("Adjustment recorded", "ok"); onClose(); } catch (e) { setErr((e as Error).message); }
  }
  return (
    <Sheet open onClose={onClose} title={`Count ${account.name}`} footer={<Button className="w-full" onClick={save}>Save count</Button>}>
      <div className="grid gap-3">
        <Preview rows={[["Ledger balance", balance], ["Difference", ok ? d : 0]]} />
        <Field label="Real balance (₱)" inputMode="decimal" value={a} onChange={(e) => { setA(e.target.value); setErr(""); }} />
        {d ? <Field label="Reason for the difference" value={note} onChange={(e) => setNote(e.target.value)} /> : null}
        <Err>{err}</Err>
      </div>
    </Sheet>
  );
}

export function AccountSheet({ account, balance, count, onClose }: { account: LedgerAccount | null; balance: number; count: number; onClose: () => void }) {
  const [v, setV] = useState({ name: account?.name ?? "", type: (account?.type ?? "bank") as AccountType, details: account?.details ?? "", amount: "0", date: todayISO(), active: account?.active !== false });
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  async function save() {
    const a = toCentavos(v.amount); if (!account && !Number.isFinite(a)) return setErr("Enter the starting balance.");
    setBusy(true);
    try { await saveAccount(account, { ...v, amount: a }, count); toast(account ? "Account saved" : "Account added", "ok"); onClose(); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  return (
    <Sheet open onClose={onClose} title={account ? "Edit account" : "Add account"} footer={<Button className="w-full" busy={busy} onClick={() => void save()}>{account ? "Save account" : "Add account"}</Button>}>
      <div className="grid gap-3">
        <Field label="Account name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        {account ? null : <Select label="Type" value={v.type} onChange={(e) => setV({ ...v, type: e.target.value as AccountType })}>{(Object.keys(ACCOUNT_TYPES) as AccountType[]).filter((t) => t !== "drawer").map((t) => <option key={t} value={t}>{ACCOUNT_TYPES[t][0]}</option>)}</Select>}
        <Field label="Details (optional)" value={v.details} placeholder="Ends 1234" onChange={(e) => setV({ ...v, details: e.target.value })} />
        {account ? (["drawer", "gcash"].includes(account.id) ? <p className="text-[13px] text-muted">Sales go into this account, so it can't be hidden.</p>
          : <label className="flex min-h-11 items-center gap-2.5 text-[15px]"><input type="checkbox" disabled={balance !== 0 && v.active} checked={!v.active} onChange={(e) => setV({ ...v, active: !e.target.checked })} className="size-5 accent-[var(--color-accent)]" />Hide this account{balance !== 0 && v.active ? `. Move its ${peso(balance)} first.` : ""}</label>)
          : <div className="grid grid-cols-2 gap-3"><Field label="Starting balance (₱)" inputMode="decimal" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} /><Field label="As of" type="date" max={todayISO()} value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} /></div>}
        <Err>{err}</Err>
      </div>
    </Sheet>
  );
}

/** First use: accounts and what's in them at the start of a day. */
export function SetupForm() {
  const [start, setStart] = useState(todayISO()), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<{ id: string; name: string; type: AccountType; details: string; a: string }[]>([
    { id: "drawer", name: "Cashier drawer", type: "drawer", details: "", a: "" }, { id: "gcash", name: "GCash", type: "gcash", details: "", a: "" }, { id: "bank", name: "Bank", type: "bank", details: "", a: "" }, { id: "petty", name: "Petty cash", type: "petty", details: "", a: "" },
  ]);
  const put = (i: number, p: Partial<(typeof rows)[number]>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  async function save() {
    if (!start || start > todayISO()) return setErr("Pick today or an earlier start date.");
    const bad = rows.find((r) => !r.name.trim() || !Number.isFinite(toCentavos(r.a || "0")));
    if (bad) return setErr("Enter a name and an amount for each account.");
    setBusy(true);
    try { await setUpLedger(start, rows.map((r) => ({ ...r, amount: toCentavos(r.a || "0") }))); toast("Ledger started", "ok"); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  return (
    <div className="mx-auto max-w-2xl px-5 py-8">
      <h1 className="text-[22px] font-semibold">Start your ledger</h1>
      <p className="mb-5 mt-1 text-muted">Enter how much was in each account at the start of the day you choose. Sales, expenses and restocks from that day on are added for you.</p>
      <Field label="Start date" type="date" max={todayISO()} value={start} onChange={(e) => setStart(e.target.value)} />
      <ul className="mt-4 divide-y divide-line rounded-[var(--radius-card)] border border-border">
        {rows.map((r, i) => (
          <li key={r.id} className="grid gap-3 p-4 sm:grid-cols-[1fr_1fr_140px]">
            <Field label={ACCOUNT_TYPES[r.type][0]} value={r.name} onChange={(e) => put(i, { name: e.target.value })} />
            <Field label="Details (optional)" value={r.details} onChange={(e) => put(i, { details: e.target.value })} />
            <Field label="Balance (₱)" inputMode="decimal" placeholder="0.00" value={r.a} onChange={(e) => put(i, { a: e.target.value })} />
          </li>))}
      </ul>
      <p className="my-3 text-[13px] text-muted">You can add more accounts later.</p>
      <Err>{err}</Err>
      <Button className="mt-2 w-full" busy={busy} onClick={() => void save()}>Start ledger</Button>
    </div>
  );
}

export function RowSheet({ r, accounts, edit, confirm, onClose }: { r: LedgerRow; accounts: LedgerAccount[]; edit: boolean; confirm: boolean; onClose: () => void }) {
  const [voiding, setVoiding] = useState(false), [why, setWhy] = useState("");
  const name = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? "";
  const rows: [string, string][] = [["Date", r.date], ["Type", KIND_LABEL[r.kind][0]], ...(r.from ? [["From", name(r.from)] as [string, string]] : []), ...(r.to ? [["To", name(r.to)] as [string, string]] : []), ...(r.fee ? [["Fee", peso(r.fee)] as [string, string]] : []),
    ...(r.ref ? [["Reference", r.ref] as [string, string]] : []), ...(r.by ? [["Recorded by", r.by] as [string, string]] : []), ...(r.entry?.confirmedByName ? [["Confirmed by", r.entry.confirmedByName] as [string, string]] : []), ...(r.src ? [["Source", r.src] as [string, string]] : []),
    ...(r.note ? [["Note", r.note] as [string, string]] : []), ...(r.status !== "active" ? [["Status", r.status === "void" ? "Voided" : "In transit"] as [string, string]] : []), ...(r.entry?.voidReason ? [["Void reason", r.entry.voidReason] as [string, string]] : [])];
  const act = async (f: () => Promise<void>, done: string) => { try { await f(); toast(done, "ok"); onClose(); } catch (e) { toast((e as Error).message, "error"); } };
  if (voiding && r.entry) return (
    <Sheet open onClose={() => setVoiding(false)} title="Void entry" footer={<Button variant="danger" className="w-full" disabled={!why.trim()} onClick={() => void act(() => voidEntry(r.entry!, why.trim()), "Entry voided")}>Void {peso(r.amount)}</Button>}>
      <Field label="Reason" value={why} onChange={(e) => setWhy(e.target.value)} hint="The entry stays in the ledger, marked as voided." />
    </Sheet>
  );
  return (
    <Sheet open onClose={onClose} title={r.label} footer={r.entry && r.status !== "void" && (edit || confirm) ? <div className="grid w-full gap-2">
      {r.status === "transit" && confirm ? <Button className="w-full" onClick={() => void act(() => confirmEntry(r.entry!), "Deposit confirmed")}>Confirm received</Button> : null}
      {edit ? <Button variant="plain" className="w-full !text-danger" onClick={() => setVoiding(true)}>Void entry</Button> : null}
    </div> : null}>
      <p className="num mb-3 text-[30px] font-semibold">{peso(r.amount)}</p>
      <dl className="divide-y divide-line rounded-[var(--radius-card)] border border-border text-[15px]">{rows.map(([k, v]) => <div key={k} className="flex min-h-11 items-center justify-between gap-4 px-3.5 py-1.5"><dt className="shrink-0 text-muted">{k}</dt><dd className="min-w-0 text-right font-medium [overflow-wrap:anywhere]">{v}</dd></div>)}</dl>
      {r.src && r.kind !== "open" ? <p className="mt-3 text-[14px] text-muted">This comes from {r.src}. To change it, change it there.</p> : null}
    </Sheet>
  );
}

/** Cashier: take cash out of the open shift to bring to the bank. It stays in transit until an admin confirms. */
export function DepositSheet({ accounts, available, onClose }: { accounts: LedgerAccount[]; available: number; onClose: () => void }) {
  const A = accounts.filter((a) => a.active !== false && a.id !== "drawer");
  const [to, setTo] = useState(A.find((a) => a.type === "bank")?.id ?? A[0]?.id ?? ""), [a, setA] = useState(""), [rf, setRf] = useState(""), [note, setNote] = useState(""), [err, setErr] = useState("");
  function save() {
    if (amt(a) > available) return setErr(`Only ${peso(available)} should be in the drawer.`);
    try { addEntry({ kind: "transfer", label: "Deposit", from: "drawer", to, amount: amt(a), ref: rf, note, date: todayISO(), transit: true }); toast("Deposit recorded, waiting for confirmation", "ok"); onClose(); } catch (e) { setErr((e as Error).message); }
  }
  return (
    <Sheet open onClose={onClose} title="Deposit cash" footer={<Button className="w-full" disabled={!to} onClick={save}>Record deposit</Button>}>
      <div className="grid gap-3">
        <Field label="Amount (₱)" inputMode="decimal" autoFocus value={a} onChange={(e) => { setA(e.target.value); setErr(""); }} />
        <Select label="Deposit to" value={to} onChange={(e) => setTo(e.target.value)}>{options(A)}</Select>
        <Preview rows={[["Expected in the drawer after", available - amt(a)]]} />
        <Field label="Reference (optional)" value={rf} onChange={(e) => setRf(e.target.value)} />
        <Field label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        <Banner icon="info">The drawer goes down now. An admin confirms when the money arrives.</Banner>
        <Err>{err}</Err>
      </div>
    </Sheet>
  );
}
export const TypeIcon = ({ type, on }: { type: AccountType; on?: boolean }) => <span className={`grid size-10 shrink-0 place-items-center rounded-[var(--radius-field)] ${on ? "bg-surface text-accent" : "bg-fill text-muted"}`}><Icon name={ACCOUNT_TYPES[type][1]} /></span>;
