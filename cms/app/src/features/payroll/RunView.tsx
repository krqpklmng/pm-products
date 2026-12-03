import { useState } from "react";
import { expStatus, peso, runLine, type Adjustment, type PayRate, type PaySettings, type RunLine, type TimeEntry } from "@pm/shared";
import { Banner, Button, Field, Icon, Segmented, Sheet, toast } from "@pm/ui";
import { finalizeRun, saveDraftAdjustments, useRunExpenses, voidRun, type PayrollRun } from "@/data/payroll";
import { dur, periodLabel } from "./hoursPure";
import { usePrintSlips } from "./Payslip";
import { holidayPay, parsePesos, runTotals } from "./runPure";

const STATUS = { unpaid: "Unpaid", partial: "Partly paid", paid: "Paid" } as const;
const tone = (s: string) => (s === "Paid" ? "bg-accent-soft text-accent" : s === "Finalized" ? "bg-fill text-muted" : "bg-[#FFF7ED] text-[#9A3412]");

export function RunView({ tenant, by, byName, venue, start, end, settings, rates, entries, run, desig, openChecks, loading, error, canEdit, withExpenses, noExp, onBack, onChanged }: {
  tenant: string; by: string; byName: string; venue: string; start: string; end: string; settings: PaySettings; rates: PayRate[]; entries: TimeEntry[]; run: PayrollRun | null;
  desig: (id: string) => string; openChecks: number; loading: boolean; error: boolean; canEdit: boolean; withExpenses: boolean; noExp: string | null; onBack: () => void; onChanged: () => void;
}) {
  const final = run?.status === "final";
  const [adj, setAdj] = useState<Record<string, Adjustment[]>>({}), [synced, setSynced] = useState("");
  const syncKey = loading ? "" : `${start}|${run?.id ?? ""}`;
  // Adopt the loaded run's adjustments once per (period, run); never carry another period's over.
  if (syncKey && synced !== syncKey) { setSynced(syncKey); setAdj(run?.adjustments ?? {}); }
  const ready = !!syncKey && synced === syncKey, edit = canEdit && ready && !error;
  const [adding, setAdding] = useState<RunLine | null>(null), [confirm, setConfirm] = useState<"finalize" | "void" | null>(null);
  const exps = useRunExpenses(run);
  const lines: RunLine[] = !ready ? [] : final ? run.lines : rates.map((r) => runLine(entries.filter((e) => e.personId === r.personId), r, settings, desig(r.personId), adj[r.personId] ?? [])).filter((l) => l.minutes > 0 || l.adjustments.length);
  const tot = runTotals(lines);
  const slipStatus = (l: RunLine) => {
    if (!final) return "Draft";
    const x = l.expenseId ? exps[l.expenseId] : null;
    return x ? STATUS[expStatus(x.amount, x.paid)] : "Finalized";
  };
  const { node, print } = usePrintSlips(venue, start, end, !final, run?.finalizedByName ?? byName);
  const printSlips = (ls: RunLine[]) => print(ls.map((line) => ({ line, status: slipStatus(line) })));

  async function saveAdj(id: string, list: Adjustment[]) {
    const next = { ...adj, [id]: list };
    if (!list.length) delete next[id];
    try { await saveDraftAdjustments(tenant, start, end, next); setAdj(next); onChanged(); }
    catch (e) { toast(`Couldn't save: ${(e as Error).message}`, "error"); throw e; }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-3 px-5 py-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="plain" aria-label="Back to hours" onClick={onBack}><Icon name="arrow_back" /></Button>
        <h1 className="min-w-0 flex-1 truncate text-xl font-semibold">Payroll · {periodLabel(start, end)}</h1>
        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${final ? "bg-accent-soft text-accent" : "bg-fill text-muted"}`}>{final ? "Finalized" : "Draft"}</span>
      </div>
      {error ? <Banner kind="warn" icon="error">Couldn't load this payroll. Check your connection and try again.</Banner> : null}
      {final ? <Banner kind="info" icon="lock">Finalized{run.finalizedByName ? ` by ${run.finalizedByName}` : ""}. These numbers are frozen.{Object.keys(exps).length ? " Pay each person in Expenses." : ""}</Banner>
        : <Banner kind="info" icon="info">Drafts update when hours change. Finalizing locks the hours{withExpenses ? " and adds one Payroll expense per person, which you pay in Expenses" : ""}.{noExp ? ` ${noExp}` : ""}</Banner>}
      {!ready ? <p className="text-muted">Loading…</p> : !lines.length ? <p className="text-muted">No hours or adjustments this period.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-sm tabular-nums">
            <thead><tr className="text-left text-muted"><th className="py-2 font-medium">Person</th><th className="text-right font-medium">Hours pay</th><th className="pl-4 font-medium">Adjustments</th><th className="text-right font-medium">Net pay</th><th /></tr></thead>
            <tbody>
              {lines.map((l) => {
                const s = slipStatus(l), list = l.adjustments;
                return (
                  <tr key={l.personId} className="border-t border-border align-top">
                    <td className="py-2"><b className="block">{l.personName}</b><span className="text-muted">{dur(l.minutes)}{final && l.expenseId ? <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-medium ${tone(s)}`}>{s}</span> : null}</span></td>
                    <td className="py-2 text-right">{peso(l.gross)}</td>
                    <td className="py-1 pl-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {list.map((a, i) => (
                          <span key={i} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${a.amount < 0 ? "bg-[#FEF2F2] text-danger" : "bg-accent-soft text-accent"}`}>
                            {a.label} {a.amount < 0 ? "−" : "+"}{peso(Math.abs(a.amount))}
                            {final || !edit ? null : <button aria-label={`Remove ${a.label}`} className="grid size-6 place-items-center" onClick={() => void saveAdj(l.personId, list.filter((_, j) => j !== i)).catch(() => {})}><Icon name="close" size={14} /></button>}
                          </span>
                        ))}
                        {final || !edit ? (list.length ? null : <span className="text-muted">None</span>) : <Button variant="plain" className="px-2" aria-label={`Add adjustment for ${l.personName}`} onClick={() => setAdding(l)}><Icon name="add" size={18} />Add</Button>}
                      </div>
                    </td>
                    <td className="py-2 text-right font-semibold">{peso(l.net)}</td>
                    <td className="py-1 pl-2"><Button variant="plain" className="px-3" aria-label={`Payslip for ${l.personName}`} onClick={() => printSlips([l])}>Payslip</Button></td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot><tr className="border-t border-border font-semibold"><td className="py-2">Total · {dur(tot.hours)}</td><td className="text-right">{peso(tot.gross)}</td><td className="pl-4">{tot.adj ? `${tot.adj < 0 ? "−" : "+"}${peso(Math.abs(tot.adj))}` : ""}</td><td className="text-right">{peso(tot.net)}</td><td /></tr></tfoot>
          </table>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="plain" disabled={!lines.length} onClick={() => printSlips(lines)}><Icon name="print" />Print all payslips</Button>
        {edit && lines.length ? (final ? <Button variant="plain" className="text-danger" onClick={() => setConfirm("void")}>Void payroll</Button> : <Button onClick={() => setConfirm("finalize")}>Finalize payroll</Button>) : null}
      </div>
      {node}
      {adding ? <AdjustSheet line={adding} onClose={() => setAdding(null)} onSave={(a) => saveAdj(adding.personId, [...(adj[adding.personId] ?? []), a]).then(() => setAdding(null)).catch(() => {})} /> : null}
      {confirm === "finalize" ? <FinalizeSheet people={lines.length} expenses={lines.filter((l) => l.net > 0).length} negative={lines.find((l) => l.net < 0)?.personName ?? null} total={tot.net} label={periodLabel(start, end)} withExpenses={withExpenses} noExp={noExp} openChecks={openChecks} onClose={() => setConfirm(null)}
        onConfirm={async () => { await finalizeRun(tenant, start, end, lines, entries.filter((e) => rates.some((r) => r.personId === e.personId)), withExpenses, by); onChanged(); toast("Payroll finalized"); }} /> : null}
      {confirm === "void" && run ? <VoidSheet label={periodLabel(start, end)} onClose={() => setConfirm(null)} onConfirm={async (why) => { await voidRun(tenant, run, why); onChanged(); toast("Payroll voided"); onBack(); }} /> : null}
    </div>
  );
}

function AdjustSheet({ line, onClose, onSave }: { line: RunLine; onClose: () => void; onSave: (a: Adjustment) => Promise<unknown> }) {
  const [label, setLabel] = useState(""), [amt, setAmt] = useState(""), [sign, setSign] = useState<"+" | "-">("+"), [hours, setHours] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const locked = label === "Cash advance", c = parsePesos(amt), ok = !!label.trim() && c !== null;
  const pick = (l: string, s: "+" | "-", h: string | null) => { setLabel(l); setSign(s); setHours(h); setAmt(h ? String(holidayPay(+h, line.rate) / 100) : ""); };
  const setH = (h: string) => { setHours(h); setAmt(+h > 0 ? String(holidayPay(+h, line.rate) / 100) : ""); };
  return (
    <Sheet open onClose={onClose} title={`Adjustment · ${line.personName}`} footer={<><Button variant="plain" onClick={onClose}>Cancel</Button><Button busy={busy} disabled={!ok} onClick={async () => { setBusy(true); await onSave({ label: label.trim(), amount: sign === "-" || locked ? -c! : c! }); setBusy(false); }}>Add</Button></>}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Button variant="tinted" onClick={() => pick("Holiday pay (not worked)", "+", "8")}>Holiday pay</Button>
          <Button variant="tinted" onClick={() => pick("Cash advance", "-", null)}>Cash advance</Button>
          <Button variant="tinted" onClick={() => pick("Bonus", "+", null)}>Bonus</Button>
        </div>
        {hours !== null ? <Field label="Hours not worked" inputMode="decimal" value={hours} onChange={(e) => setH(e.target.value.replace(/[^\d.]/g, ""))} hint={`At ${peso(line.rate)} an hour.`} /> : null}
        <Field label="Label" value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} />
        {locked ? null : <Segmented label="Effect" value={sign} onChange={setSign} options={[["+", "Adds pay"], ["-", "Takes off pay"]]} />}
        <Field label="Amount (₱)" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^\d.,]/g, ""))} />
      </div>
    </Sheet>
  );
}

function FinalizeSheet({ people, expenses, negative, total, label, withExpenses, noExp, openChecks, onClose, onConfirm }: { people: number; expenses: number; negative: string | null; total: number; label: string; withExpenses: boolean; noExp: string | null; openChecks: number; onClose: () => void; onConfirm: () => Promise<void> }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  return (
    <Sheet open onClose={onClose} title="Finalize payroll?" footer={<><Button variant="plain" onClick={onClose}>Cancel</Button><Button busy={busy} disabled={!!negative} onClick={async () => { setBusy(true); try { await onConfirm(); onClose(); } catch (e) { setErr((e as Error).message); } setBusy(false); }}>Finalize</Button></>}>
      <div className="space-y-3">
        <p>{label} · {people} {people === 1 ? "person" : "people"} · <b className="tabular-nums">{peso(total)}</b></p>
        <ul className="grid gap-1.5 text-sm">
          <li>• Hours for this period lock. To change them, void this payroll.</li>
          {withExpenses && expenses ? <li>• {expenses} Payroll {expenses === 1 ? "expense is" : "expenses are"} added, unpaid. Pay them in Expenses.</li> : null}
          {noExp ? <li className="font-medium">• {noExp}</li> : null}
          {openChecks ? <li className="text-muted">• {openChecks} {openChecks === 1 ? "check is" : "checks are"} still open (see Hours).</li> : null}
        </ul>
        {negative ? <p role="alert" className="text-sm text-danger">{negative}'s net pay is below zero. Lower the cash advance.</p> : null}
        {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
      </div>
    </Sheet>
  );
}

function VoidSheet({ label, onClose, onConfirm }: { label: string; onClose: () => void; onConfirm: (why: string) => Promise<void> }) {
  const [why, setWhy] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  return (
    <Sheet open onClose={onClose} title="Void payroll?" footer={<><Button variant="plain" onClick={onClose}>Cancel</Button><Button variant="danger" busy={busy} disabled={!why.trim()} onClick={async () => { setBusy(true); try { await onConfirm(why.trim()); } catch (e) { setErr((e as Error).message); setBusy(false); } }}>Void payroll</Button></>}>
      <div className="space-y-3">
        <p>{label}. Hours unlock and this period's Payroll expenses are voided. This can't be undone, but you can finalize again.</p>
        <Field label="Reason" value={why} maxLength={120} onChange={(e) => setWhy(e.target.value)} error={err || undefined} />
      </div>
    </Sheet>
  );
}

export function RunsList({ rows, onOpen }: { rows: PayrollRun[]; onOpen: (start: string) => void }) {
  if (!rows.length) return <p className="text-muted">No payrolls yet. Review a period's payroll to finalize it.</p>;
  return (
    <div className="divide-y divide-border">
      {rows.map((r) => (
        <button key={r.id} onClick={() => onOpen(r.periodStart)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
          <span className="min-w-0 flex-1"><b className="block">{periodLabel(r.periodStart, r.periodEnd)}, {r.periodEnd.slice(0, 4)}</b><span className="text-sm text-muted">{r.status === "final" ? `${r.lines.length} people` : "Adjustments saved"}</span></span>
          <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${r.status === "final" ? "bg-accent-soft text-accent" : "bg-fill text-muted"}`}>{r.status === "final" ? "Finalized" : "Draft"}</span>
          <b className="min-w-24 text-right tabular-nums">{r.status === "final" ? peso(r.total) : ""}</b><Icon name="chevron_right" className="text-muted" />
        </button>
      ))}
    </div>
  );
}
