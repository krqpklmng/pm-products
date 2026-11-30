import { useMemo, useState } from "react";
import { peso, sharesTotal, splitByShare, todayISO, type Investor } from "@pm/shared";
import { Banner, Button, Card, Field, Select, Sheet, toast } from "@pm/ui";
import { useLedgerAccounts } from "@/data/ledger";
import { addCapital, recordPayout, saveInvestor, voidCapital, voidPayout, type Capital, type Payout } from "@/data/investorWrites";
import type { useInvestorData } from "@/data/investorData";
import { useModuleActive } from "@/lib/modules";
import { fromCentavos, toCentavos } from "@/lib/money";

type Data = ReturnType<typeof useInvestorData>;
const run = (f: () => void, done: () => void) => { try { f(); done(); } catch (e) { toast((e as Error).message, "error"); } };
const dateLabel = (d: string) => new Date(`${d}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });

/** Investors, the money they put in, and what was paid out to them. */
export function OwnersSection({ data, edit }: { data: Data; edit: boolean }) {
  const { investors, capital, payouts } = data;
  const [sheet, setSheet] = useState<"inv" | "cap" | "pay" | null>(null), [cur, setCur] = useState<Investor | null>(null);
  const [voiding, setVoiding] = useState<{ kind: "cap"; x: Capital } | { kind: "pay"; x: Payout } | null>(null);
  const name = (id: string) => investors.find((i) => i.id === id)?.name ?? "Removed investor";
  const capBy = (id: string) => capital.filter((c) => c.investorId === id && c.status !== "void").reduce((s, c) => s + c.amount, 0);
  const paidBy = (id: string) => payouts.filter((p) => p.status !== "void").reduce((s, p) => s + (p.lines.find((l) => l.investorId === id)?.amount ?? 0), 0);
  const tot = sharesTotal(investors), active = investors.filter((i) => i.active !== false);
  const close = () => { setSheet(null); setCur(null); };

  return (
    <div className="grid gap-6">
      {edit ? <div className="flex flex-wrap gap-2">
        <Button onClick={() => setSheet("pay")} disabled={!active.length}>Record payout</Button>
        <Button variant="tinted" onClick={() => setSheet("cap")} disabled={!active.length}>Add capital</Button>
        <Button variant="plain" onClick={() => { setCur(null); setSheet("inv"); }}>Add investor</Button>
      </div> : null}
      {active.length && tot !== 100 ? <Banner kind="warn" icon="pie_chart">Shares add up to {tot}%. They should add up to 100%.</Banner> : null}

      <section aria-labelledby="inv-h">
        <h2 id="inv-h" className="mb-2 text-[17px] font-semibold">Investors</h2>
        {investors.length ? <Card className="divide-y divide-line">
          {[...investors].sort((a, b) => Number(!!b.isOwner) - Number(!!a.isOwner)).map((i) => (
            <div key={i.id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 ${i.active === false ? "opacity-60" : ""}`}>
              <div className="min-w-0 flex-[1_1_160px]">
                <p className="font-medium">{i.name}{i.isOwner ? <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-[12px] font-semibold text-accent">Owner</span> : null}{i.active === false ? <span className="ml-2 text-[13px] text-muted">Inactive</span> : null}</p>
                <p className="text-[14px] text-muted">{i.share}% share</p>
              </div>
              <dl className="num grid grid-cols-[7.5rem_7.5rem] gap-x-3 text-[14px]">
                <dt className="text-muted">Put in</dt><dt className="text-muted">Paid out</dt>
                <dd className="font-medium">{peso(capBy(i.id))}</dd><dd className="font-medium">{peso(paidBy(i.id))}</dd>
              </dl>
              {edit ? <Button variant="plain" onClick={() => { setCur(i); setSheet("inv"); }}>Edit</Button> : null}
            </div>
          ))}
        </Card> : <p className="text-muted">No investors yet. {edit ? "Add yourself first, then anyone else who put money in." : ""}</p>}
      </section>

      <section aria-labelledby="pay-h">
        <h2 id="pay-h" className="mb-1 text-[17px] font-semibold">Payouts</h2>
        <p className="mb-2 text-[14px] text-muted">You decide the amount. The split follows each investor's share, and you can change it.</p>
        {payouts.length ? <Card className="divide-y divide-line">
          {payouts.map((p) => (
            <div key={p.id} className={`flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-3 ${p.status === "void" ? "opacity-60" : ""}`}>
              <div className="min-w-0 flex-[1_1_200px]">
                <p className="font-medium"><span className="num">{peso(p.total)}</span> <span className="font-normal text-muted">on {dateLabel(p.date)}{p.accountName ? `, from ${p.accountName}` : ""}</span></p>
                <p className="text-[14px] text-muted">{p.lines.map((l) => `${name(l.investorId)} ${peso(l.amount)}`).join(" · ")}</p>
                {p.status === "void" ? <p className="text-[13px] text-danger">Voided: {p.voidReason}</p> : p.note ? <p className="text-[13px] text-muted">{p.note}</p> : null}
              </div>
              {edit && p.status !== "void" ? <Button variant="plain" onClick={() => setVoiding({ kind: "pay", x: p })}>Void</Button> : null}
            </div>
          ))}
        </Card> : <p className="text-muted">No payouts yet.</p>}
      </section>

      <section aria-labelledby="cap-h">
        <h2 id="cap-h" className="mb-2 text-[17px] font-semibold">Capital put in</h2>
        {capital.length ? <Card className="divide-y divide-line">
          {capital.map((c) => (
            <div key={c.id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 ${c.status === "void" ? "opacity-60" : ""}`}>
              <div className="min-w-0 flex-[1_1_200px]">
                <p className="font-medium">{name(c.investorId)} <span className="num">{peso(c.amount)}</span></p>
                <p className="text-[14px] text-muted">{dateLabel(c.date)}{c.status === "void" ? ` · Voided: ${c.voidReason}` : c.note ? ` · ${c.note}` : ""}</p>
              </div>
              {edit && c.status !== "void" ? <Button variant="plain" onClick={() => setVoiding({ kind: "cap", x: c })}>Void</Button> : null}
            </div>
          ))}
        </Card> : <p className="text-muted">No capital recorded yet.</p>}
      </section>

      {sheet === "inv" ? <InvestorSheet x={cur} onClose={close} /> : null}
      {sheet === "cap" ? <CapitalSheet investors={active} onClose={close} /> : null}
      {sheet === "pay" ? <PayoutSheet investors={active} onClose={close} /> : null}
      {voiding ? <VoidSheet title={voiding.kind === "pay" ? `Void ${peso(voiding.x.total)} payout?` : `Void ${peso(voiding.x.amount)} capital?`}
        body={voiding.kind === "pay" ? `The payout from ${dateLabel(voiding.x.date)} stays in the list, marked void.${voiding.x.ledgerEntryId ? " Its Ledger entry is voided too." : ""}` : `The capital from ${dateLabel(voiding.x.date)} stays in the list, marked void.`}
        onVoid={(r) => (voiding.kind === "pay" ? voidPayout(voiding.x, r) : voidCapital(voiding.x, r))} onClose={() => setVoiding(null)} /> : null}
    </div>
  );
}

function InvestorSheet({ x, onClose }: { x: Investor | null; onClose: () => void }) {
  const [name, setName] = useState(x?.name ?? ""), [share, setShare] = useState(x ? String(x.share) : ""), [owner, setOwner] = useState(!!x?.isOwner);
  const [note, setNote] = useState(x?.note ?? ""), [active, setActive] = useState(x?.active !== false);
  const s = Number(share), bad = share.trim() !== "" && !(s >= 0 && s <= 100);
  return (
    <Sheet open onClose={onClose} title={x ? `Edit ${x.name}` : "Add investor"} footer={<>
      <Button variant="plain" onClick={onClose}>Cancel</Button>
      <Button disabled={!name.trim() || !share.trim() || bad} onClick={() => run(() => saveInvestor(x, { name, share: s, isOwner: owner, note, active }), onClose)}>{x ? "Save investor" : "Add investor"}</Button>
    </>}>
      <div className="grid gap-4">
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <Field label="Share (%)" inputMode="decimal" value={share} onChange={(e) => setShare(e.target.value)} error={bad ? "Enter a share from 0 to 100." : undefined} hint="Their part of the business. All shares should add up to 100%." />
        <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={owner} onChange={(e) => setOwner(e.target.checked)} />This is the owner</label>
        <Field label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        {x ? <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={active} onChange={(e) => setActive(e.target.checked)} />Still an investor (off: left out of new payouts)</label> : null}
      </div>
    </Sheet>
  );
}

function CapitalSheet({ investors, onClose }: { investors: Investor[]; onClose: () => void }) {
  const [inv, setInv] = useState(investors[0]?.id ?? ""), [amt, setAmt] = useState(""), [date, setDate] = useState(todayISO()), [note, setNote] = useState("");
  const c = toCentavos(amt);
  return (
    <Sheet open onClose={onClose} title="Add capital" footer={<>
      <Button variant="plain" onClick={onClose}>Cancel</Button>
      <Button disabled={!(c > 0) || !inv} onClick={() => run(() => addCapital({ investorId: inv, amount: c, date, note }), onClose)}>Add capital</Button>
    </>}>
      <div className="grid gap-4">
        <Select label="Investor" value={inv} onChange={(e) => setInv(e.target.value)}>{investors.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</Select>
        <Field label="Amount (₱)" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} autoFocus />
        <Field label="Date" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} />
        <Field label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Sheet>
  );
}

function PayoutSheet({ investors, onClose }: { investors: Investor[]; onClose: () => void }) {
  const accounts = useLedgerAccounts().filter((a) => a.active !== false), ledgerOn = useModuleActive("ledger") && accounts.length > 0;
  const [total, setTotal] = useState(""), [date, setDate] = useState(todayISO()), [acct, setAcct] = useState(""), [note, setNote] = useState("");
  const [hand, setHand] = useState<Record<string, string> | null>(null);
  const t = toCentavos(total);
  const auto = useMemo(() => Object.fromEntries(splitByShare(t > 0 ? t : 0, investors).map((l) => [l.investorId, fromCentavos(l.amount)])), [t, investors]);
  const lines = hand ?? auto, cents = investors.map((i) => ({ investorId: i.id, amount: toCentavos(lines[i.id] ?? "") || 0 }));
  const sum = cents.reduce((s, l) => s + l.amount, 0), off = t > 0 && sum !== t;
  const a = accounts.find((x) => x.id === acct) ?? null;
  return (
    <Sheet open onClose={onClose} title="Record payout" footer={<>
      <Button variant="plain" onClick={onClose}>Cancel</Button>
      <Button disabled={!(t > 0) || off} onClick={() => run(() => recordPayout({ date, total: t, accountId: a?.id ?? null, accountName: a?.name ?? null, lines: cents, note }), onClose)}>Record payout</Button>
    </>}>
      <div className="grid gap-4">
        <p className="text-[14px] text-muted">You decide the amount. The split follows each investor's share, and you can change it.</p>
        <Field label="Total (₱)" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} autoFocus />
        <Field label="Date" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} />
        {ledgerOn ? <Select label="Paid from" value={acct} onChange={(e) => setAcct(e.target.value)}>
          <option value="">Not from a Ledger account</option>
          {accounts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </Select> : null}
        <fieldset className="grid gap-2">
          <legend className="mb-1.5 text-sm font-medium text-muted">Split</legend>
          {[...investors].sort((a, b) => Number(!!b.isOwner) - Number(!!a.isOwner)).map((i) => (
            <div key={i.id} className="grid grid-cols-[minmax(0,1fr)_140px] items-center gap-3">
              <span className="truncate">{i.name} <span className="text-muted">({i.share}%)</span></span>
              <input aria-label={`${i.name} amount`} inputMode="decimal" value={lines[i.id] ?? ""} onChange={(e) => setHand({ ...lines, [i.id]: e.target.value })}
                className="num min-h-11 w-full rounded-[var(--radius-field)] bg-fill px-3.5 text-right outline-none ring-accent focus:ring-2" />
            </div>
          ))}
          {hand ? <button className="min-h-11 justify-self-start font-medium text-accent" onClick={() => setHand(null)}>Split by share again</button> : null}
          {off ? <p role="alert" className="text-[14px] text-danger">Lines add up to {peso(sum)}. The total is {peso(t)}.</p> : null}
        </fieldset>
        <Field label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Sheet>
  );
}

export function VoidSheet({ title, body, onVoid, onClose }: { title: string; body: string; onVoid: (reason: string) => void; onClose: () => void }) {
  const [r, setR] = useState("");
  return (
    <Sheet open onClose={onClose} title={title} footer={<>
      <Button variant="plain" onClick={onClose}>Keep it</Button>
      <Button variant="danger" disabled={!r.trim()} onClick={() => run(() => onVoid(r), onClose)}>Void</Button>
    </>}>
      <div className="grid gap-4"><p>{body}</p><Field label="Reason" value={r} onChange={(e) => setR(e.target.value)} autoFocus /></div>
    </Sheet>
  );
}
