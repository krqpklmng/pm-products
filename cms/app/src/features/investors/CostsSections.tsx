import { useState } from "react";
import { amortize, ASSET_CATS, bookValue, depreciationFor, loanMonth, peso, startupCost, TAX_KINDS, todayISO, ymOf, type Asset, type Loan } from "@pm/shared";
import { Banner, Button, Card, Field, Select, Sheet, toast } from "@pm/ui";
import { useLedgerAccounts } from "@/data/ledger";
import { useLive } from "@/data/live";
import { addPrepay, deleteAsset, deleteLoan, deleteTax, saveAsset, saveGoals, saveLoan, saveTax, saveVenueFacts, type Tax } from "@/data/investorWrites";
import type { useInvestorData } from "@/data/investorData";
import { useModuleActive } from "@/lib/modules";
import { fromCentavos, toCentavos } from "@/lib/money";

type Data = ReturnType<typeof useInvestorData>;
const run = (f: () => void, done: () => void) => { try { f(); done(); } catch (e) { toast((e as Error).message, "error"); } };
const dateLabel = (d: string) => new Date(`${d}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
const monthLabel = (ym: string) => new Date(`${ym}-01T00:00`).toLocaleDateString("en-PH", { month: "long", year: "numeric" });
const Est = () => <>{" "}<span className="text-[12px] text-muted">est.</span></>;
const NotExpenses = () => <Banner icon="lightbulb">Record loan payments, taxes and investor payouts here, not in Expenses, so profit isn't counted twice.</Banner>;
const Chips = ({ label, value, options, onChange }: { label: string; value: string; options: readonly string[]; onChange: (v: string) => void }) => (
  <div role="radiogroup" aria-label={label}>
    <p className="mb-1.5 text-sm font-medium text-muted">{label}</p>
    <div className="flex flex-wrap gap-1.5">{options.map((o) => <button key={o} role="radio" aria-checked={value === o} onClick={() => onChange(o)} className={`min-h-10 rounded-full px-3 text-[14px] ${value === o ? "bg-ink text-white" : "bg-fill"}`}>{o}</button>)}</div>
  </div>
);
const now = () => ymOf(todayISO());

// ---------------- Assets ----------------
export function AssetsSection({ data, edit }: { data: Data; edit: boolean }) {
  const [open, setOpen] = useState<Asset | "new" | null>(null), ym = now();
  return (
    <div className="grid gap-4">
      <NotExpenses />
      {edit ? <div><Button onClick={() => setOpen("new")}>Add asset</Button></div> : null}
      {data.assets.length ? <Card className="divide-y divide-line">
        {data.assets.map((a) => (
          <div key={a.id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 ${a.disposedOn ? "opacity-60" : ""}`}>
            <div className="min-w-0 flex-[1_1_200px]">
              <p className="font-medium">{a.name} <span className="num font-normal text-muted">{peso(a.cost)}</span></p>
              <p className="text-[14px] text-muted">{a.category} · bought {dateLabel(a.boughtOn)} · {a.lifeMonths} months{a.disposedOn ? ` · disposed ${dateLabel(a.disposedOn)}` : ""}</p>
            </div>
            <dl className="num grid grid-cols-[8.5rem_8.5rem] gap-x-3 text-[14px]">
              <dt className="text-muted">Wear this month</dt><dt className="text-muted">Value left</dt>
              <dd className="font-medium">{peso(depreciationFor(a, ym))}<Est /></dd><dd className="font-medium">{peso(bookValue(a, ym))}<Est /></dd>
            </dl>
            {edit ? <Button variant="plain" onClick={() => setOpen(a)}>Edit</Button> : null}
          </div>
        ))}
      </Card> : <p className="text-muted">No assets yet. Add courts, lights, equipment and anything else that lasts more than a year.</p>}
      <details className="text-[14px] text-muted"><summary className="min-h-11 cursor-pointer content-center font-medium text-ink">How it's counted</summary>
        <p>Wear on courts and equipment (depreciation): the cost is spread evenly over its life, starting the month after you bought it. No resale value. Once disposed, it stops.</p></details>
      {open ? <AssetSheet x={open === "new" ? null : open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

function AssetSheet({ x, onClose }: { x: Asset | null; onClose: () => void }) {
  const accounts = useLedgerAccounts().filter((a) => a.active !== false), ledgerOn = useModuleActive("ledger") && accounts.length > 0;
  const [v, setV] = useState({ name: x?.name ?? "", category: x?.category ?? "Courts", cost: x ? fromCentavos(x.cost) : "", boughtOn: x?.boughtOn ?? todayISO(), life: String(x?.lifeMonths ?? 60), disposedOn: x?.disposedOn ?? "", acct: "" });
  const put = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });
  const cost = toCentavos(v.cost), life = Number(v.life);
  const save = () => run(() => saveAsset(x, { name: v.name, category: v.category, cost, boughtOn: v.boughtOn, lifeMonths: life, disposedOn: v.disposedOn || null, accountId: v.acct || null }), onClose);
  return (
    <Sheet open onClose={onClose} title={x ? `Edit ${x.name}` : "Add asset"} footer={<>
      {x ? <Button variant="plain" className="mr-auto !text-danger" onClick={() => { if (window.confirm(`Remove ${x.name}? Its wear leaves every report.`)) run(() => deleteAsset(x), onClose); }}>Remove</Button> : null}
      <Button variant="plain" onClick={onClose}>Cancel</Button>
      <Button disabled={!v.name.trim() || !(cost > 0) || !(life >= 1)} onClick={save}>{x ? "Save asset" : "Add asset"}</Button>
    </>}>
      <div className="grid gap-4">
        <Field label="Name" value={v.name} onChange={put("name")} placeholder="Court 1 surface, LED lights" />
        <Chips label="Category" value={v.category} options={ASSET_CATS} onChange={(c) => setV({ ...v, category: c })} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Cost (₱)" inputMode="decimal" value={v.cost} onChange={put("cost")} />
          <Field label="Bought on" type="date" max={todayISO()} value={v.boughtOn} onChange={put("boughtOn")} />
        </div>
        <Field label="Life (months)" inputMode="numeric" value={v.life} onChange={put("life")} hint="How long it lasts before it needs replacing. 60 months is 5 years." />
        {x ? <Field label="Disposed on (optional)" type="date" min={v.boughtOn} value={v.disposedOn} onChange={put("disposedOn")} hint="Sold, scrapped or replaced. Wear stops after this month." /> : null}
        {!x && ledgerOn ? <Select label="Paid from account (optional)" value={v.acct} onChange={put("acct")} >
          <option value="">Not from a Ledger account</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </Select> : null}
        {!x && ledgerOn ? <p className="-mt-2 text-[13px] text-muted">Leave blank for things bought before you opened.</p> : null}
      </div>
    </Sheet>
  );
}

// ---------------- Loans ----------------
export function LoansSection({ data, edit }: { data: Data; edit: boolean }) {
  const [open, setOpen] = useState<Loan | "new" | null>(null), [early, setEarly] = useState<Loan | null>(null), ym = now();
  const left = (l: Loan) => { const s = amortize(l), past = s.filter((m) => m.ym <= ym); return past.length ? past.at(-1)!.balance : l.principal; };
  return (
    <div className="grid gap-4">
      <NotExpenses />
      {edit ? <div><Button onClick={() => setOpen("new")}>Add loan</Button></div> : null}
      {data.loans.length ? data.loans.map((l) => {
        const m = loanMonth(l, ym), s = amortize(l);
        return (
          <Card key={l.id} className="px-4 py-3">
            <div className="flex flex-wrap items-start gap-x-4 gap-y-1">
              <div className="min-w-0 flex-[1_1_220px]">
                <p className="font-medium">{l.lender} <span className="num font-normal text-muted">{peso(l.principal)}</span></p>
                <p className="text-[14px] text-muted">{l.ratePct}% a year · {l.termMonths} months from {dateLabel(l.startOn)}</p>
                <p className="num mt-1 text-[14px]">{m ? <>This month: payment {peso(m.payment)}, interest {peso(m.interest)}<Est /></> : "No payment due this month."} · Left to pay {peso(left(l))}<Est /></p>
              </div>
              {edit ? <div className="flex gap-1"><Button variant="plain" onClick={() => setEarly(l)}>Paid early</Button><Button variant="plain" onClick={() => setOpen(l)}>Edit</Button></div> : null}
            </div>
            <details className="mt-1 text-[14px]"><summary className="min-h-11 cursor-pointer content-center font-medium">Schedule ({s.length} months)</summary>
              <div className="max-h-72 overflow-auto"><table className="num w-full text-right text-[13px]">
                <thead className="sticky top-0 bg-surface text-muted"><tr><th className="py-1 text-left font-medium">Month</th><th className="font-medium">Payment</th><th className="font-medium">Interest</th><th className="font-medium">Balance</th></tr></thead>
                <tbody>{s.map((r) => <tr key={r.ym} className={r.ym === ym ? "font-semibold" : ""}><td className="py-1 text-left">{r.ym}</td><td>{peso(r.payment)}</td><td>{peso(r.interest)}</td><td>{peso(r.balance)}</td></tr>)}</tbody>
              </table></div>
            </details>
          </Card>
        );
      }) : <p className="text-muted">No loans yet.</p>}
      {open ? <LoanSheet x={open === "new" ? null : open} onClose={() => setOpen(null)} /> : null}
      {early ? <EarlySheet l={early} onClose={() => setEarly(null)} /> : null}
    </div>
  );
}

function LoanSheet({ x, onClose }: { x: Loan | null; onClose: () => void }) {
  const [v, setV] = useState({ lender: x?.lender ?? "", principal: x ? fromCentavos(x.principal) : "", rate: x ? String(x.ratePct) : "", startOn: x?.startOn ?? todayISO(), term: x ? String(x.termMonths) : "", note: x?.note ?? "" });
  const put = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  const p = toCentavos(v.principal), r = Number(v.rate), n = Number(v.term);
  return (
    <Sheet open onClose={onClose} title={x ? `Edit ${x.lender} loan` : "Add loan"} footer={<>
      {x ? <Button variant="plain" className="mr-auto !text-danger" onClick={() => { if (window.confirm(`Remove the ${x.lender} loan? Its interest leaves every report.`)) run(() => deleteLoan(x), onClose); }}>Remove</Button> : null}
      <Button variant="plain" onClick={onClose}>Cancel</Button>
      <Button disabled={!v.lender.trim() || !(p > 0) || v.rate.trim() === "" || !(n >= 1)} onClick={() => run(() => saveLoan(x, { lender: v.lender, principal: p, ratePct: r, startOn: v.startOn, termMonths: n, note: v.note }), onClose)}>{x ? "Save loan" : "Add loan"}</Button>
    </>}>
      <div className="grid gap-4">
        <Field label="Lender" value={v.lender} onChange={put("lender")} placeholder="BDO, a family member" />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount borrowed (₱)" inputMode="decimal" value={v.principal} onChange={put("principal")} />
          <Field label="Yearly rate (%)" inputMode="decimal" value={v.rate} onChange={put("rate")} hint="0 if interest-free." />
          <Field label="Start date" type="date" value={v.startOn} onChange={put("startOn")} />
          <Field label="Term (months)" inputMode="numeric" value={v.term} onChange={put("term")} />
        </div>
        <Field label="Note (optional)" value={v.note} onChange={put("note")} />
        <p className="text-[13px] text-muted">Payments are the same every month, starting the month after the start date. Interest is worked out on what is still owed.</p>
      </div>
    </Sheet>
  );
}

function EarlySheet({ l, onClose }: { l: Loan; onClose: () => void }) {
  const [amt, setAmt] = useState(""), [date, setDate] = useState(todayISO()), c = toCentavos(amt);
  return (
    <Sheet open onClose={onClose} title={`Paid early on ${l.lender}`} footer={<>
      <Button variant="plain" onClick={onClose}>Cancel</Button>
      <Button disabled={!(c > 0)} onClick={() => run(() => addPrepay(l, { date, amount: c }), onClose)}>Save early payment</Button>
    </>}>
      <div className="grid gap-4">
        <p className="text-[14px] text-muted">Money paid on top of the usual payment. The monthly payment stays the same, so the loan ends sooner.</p>
        <Field label="Amount (₱)" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} />
        <Field label="Date" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
    </Sheet>
  );
}

// ---------------- Taxes ----------------
export function TaxesSection({ data, edit }: { data: Data; edit: boolean }) {
  const [open, setOpen] = useState<Tax | "new" | null>(null);
  const months = [...new Set(data.taxes.map((t) => t.month))].sort().reverse();
  return (
    <div className="grid gap-4">
      <NotExpenses />
      {edit ? <div><Button onClick={() => setOpen("new")}>Add tax</Button></div> : null}
      {months.length ? months.map((m) => {
        const L = data.taxes.filter((t) => t.month === m);
        return (
          <section key={m} aria-label={monthLabel(m)}>
            <h2 className="mb-1.5 flex justify-between text-[15px] font-semibold"><span>{monthLabel(m)}</span><span className="num">{peso(L.reduce((s, t) => s + t.amount, 0))}</span></h2>
            <Card className="divide-y divide-line">{L.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center gap-x-4 px-4 py-2.5">
                <p className="min-w-0 flex-1">{t.kind}{t.note ? <span className="text-muted"> · {t.note}</span> : null}</p>
                <p className="num font-medium">{peso(t.amount)}</p>
                {edit ? <Button variant="plain" onClick={() => setOpen(t)}>Edit</Button> : null}
              </div>
            ))}</Card>
          </section>
        );
      }) : <p className="text-muted">No taxes yet.</p>}
      {open ? <TaxSheet x={open === "new" ? null : open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

function TaxSheet({ x, onClose }: { x: Tax | null; onClose: () => void }) {
  const [v, setV] = useState({ month: x?.month ?? now(), amount: x ? fromCentavos(x.amount) : "", kind: x?.kind ?? TAX_KINDS[0], note: x?.note ?? "" }), c = toCentavos(v.amount);
  return (
    <Sheet open onClose={onClose} title={x ? "Edit tax" : "Add tax"} footer={<>
      {x ? <Button variant="plain" className="mr-auto !text-danger" onClick={() => { if (window.confirm(`Remove ${x.kind} ${peso(x.amount)} for ${monthLabel(x.month)}?`)) run(() => deleteTax(x), onClose); }}>Remove</Button> : null}
      <Button variant="plain" onClick={onClose}>Cancel</Button>
      <Button disabled={!(c > 0) || !v.month} onClick={() => run(() => saveTax(x, { month: v.month, amount: c, kind: v.kind, note: v.note }), onClose)}>{x ? "Save tax" : "Add tax"}</Button>
    </>}>
      <div className="grid gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="For the month" type="month" value={v.month} onChange={(e) => setV({ ...v, month: e.target.value })} />
          <Field label="Amount (₱)" inputMode="decimal" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} />
        </div>
        <Chips label="Kind" value={v.kind} options={TAX_KINDS} onChange={(k) => setV({ ...v, kind: k })} />
        <Field label="Note (optional)" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} placeholder="BIR 2551Q, business permit" />
      </div>
    </Sheet>
  );
}

// ---------------- Goals ----------------
export function GoalsSection({ data, edit }: { data: Data; edit: boolean }) {
  const g = data.goals, pct = (n?: number | null) => (n == null ? "" : String(n));
  const [v, setV] = useState({ income: g.monthlyIncome != null ? fromCentavos(g.monthlyIncome) : "", use: pct(g.utilizationPct), margin: pct(g.marginPct) });
  const num = (s: string) => (s.trim() === "" ? null : Number(s));
  const bad = [v.use, v.margin].some((s) => s.trim() !== "" && !(Number(s) >= 0 && Number(s) <= 100));
  return (
    <div className="grid max-w-xl gap-4">
      <p className="text-muted">Targets that Analytics draws as a line, so you can see at a glance whether a month hit them.</p>
      <Field label="Monthly income goal (₱)" inputMode="decimal" value={v.income} disabled={!edit} onChange={(e) => setV({ ...v, income: e.target.value })} />
      <Field label="Court use goal (%)" inputMode="decimal" value={v.use} disabled={!edit} onChange={(e) => setV({ ...v, use: e.target.value })} hint="Share of open court hours that are booked or played." />
      <Field label="Profit margin goal (%)" inputMode="decimal" value={v.margin} disabled={!edit} onChange={(e) => setV({ ...v, margin: e.target.value })} hint="Profit as a share of income." error={bad ? "Enter a percent from 0 to 100." : undefined} />
      {edit ? <div><Button disabled={bad} onClick={() => run(() => saveGoals({ monthlyIncome: v.income.trim() ? toCentavos(v.income) : null, utilizationPct: num(v.use), marginPct: num(v.margin) }), () => toast("Goals saved"))}>Save goals</Button></div> : null}
    </div>
  );
}

// ---------------- Venue facts ----------------
export function VenueSection({ data, edit }: { data: Data; edit: boolean }) {
  const s = useLive((x) => x.settings);
  const [opened, setOpened] = useState(s.openedOn ?? ""), [admins, setAdmins] = useState(s.investorAdmins === true);
  return (
    <div className="grid max-w-xl gap-4">
      <div>
        <Field label="Opened on" type="date" max={todayISO()} value={opened} disabled={!edit} onChange={(e) => setOpened(e.target.value)} />
        <p className="mt-1.5 text-[14px]">Start-up cost: <span className="num font-semibold">{peso(startupCost(data.assets, opened || null))}</span> <span className="text-muted">(assets bought on or before this day)</span></p>
      </div>
      <label className="flex min-h-11 items-start gap-3">
        <input type="checkbox" role="switch" className="mt-0.5 size-5 accent-[var(--color-accent)]" checked={admins} disabled={!edit} onChange={(e) => setAdmins(e.target.checked)} />
        <span><span className="font-medium">Let admins see who owns what</span><span className="block text-[14px] text-muted">Admins can always see costs. This also shows them investors, capital and payouts.</span></span>
      </label>
      {edit ? <div><Button onClick={() => run(() => saveVenueFacts({ openedOn: opened || null, investorAdmins: admins }), () => toast("Venue facts saved"))}>Save venue facts</Button></div> : null}
    </div>
  );
}
