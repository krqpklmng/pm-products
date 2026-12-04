import { useState } from "react";
import { moveAmount, payoutState, peso, todayISO, unpaidMoves, type ConsignMove, type ConsignPayout, type Consignor } from "@pm/shared";
import { Banner, Button, Field, Sheet, toast } from "@pm/ui";
import { savePayout, voidPayout } from "@/data/consignWrites";
import { fromCentavos, toSignedCentavos } from "@/lib/money";

export const day = (iso: string, year = false) => new Date(`${iso}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}) });
const WORD = { sale: "Sold", void: "Voided", damage: "Damaged", delivery: "Delivery", pullout: "Pull-out" } as const;
export const moveTitle = (m: ConsignMove) => `${WORD[m.type]} ${m.qty} × ${m.productName}`;
export const orderTag = (m: ConsignMove) => (m.orderNo ? `#${m.orderNo.split("-").pop()}` : m.reason ?? "");

export type PayStatus = "Draft" | "For payment" | "Paid" | "Void";
export const payStatus = (p: ConsignPayout, paid: Set<string>): PayStatus => (p.status === "draft" ? "Draft" : p.status === "void" ? "Void" : payoutState(p, paid) === "paid" ? "Paid" : "For payment");
export const STATUS_TONE: Record<PayStatus, string> = { Draft: "text-muted", "For payment": "text-warn", Paid: "text-accent", Void: "text-muted" };

/** Create or edit a draft payout: lines owed up to a date, one optional adjustment, then finalize or save the draft. */
export function PayoutSheet({ consignor, ex, open, expensesOn, onClose }: { consignor: Consignor; ex: ConsignPayout | null; open: ConsignMove[]; expensesOn: boolean; onClose: () => void }) {
  const [upTo, setUpTo] = useState(ex?.upTo ?? todayISO());
  const lines = unpaidMoves(open.filter((m) => m.consignorId === consignor.id), upTo.replaceAll("-", ""));
  // a draft keeps its own picks; lines after its old Up to date start ticked
  const ticked = (m: ConsignMove) => !ex || ex.moveIds.includes(m.id) || m.dateKey > ex.upToKey || m.type === "void";
  const [flip, setFlip] = useState<Set<string>>(() => new Set());
  const sel = lines.filter((m) => ticked(m) !== flip.has(m.id));
  const a0 = ex?.adjustments[0];
  const [label, setLabel] = useState(a0?.label ?? ""), [amt, setAmt] = useState(a0 ? fromCentavos(a0.amount) : "");
  const adj = amt.trim() ? toSignedCentavos(amt) : 0;
  const total = sel.reduce((s, m) => s + moveAmount(m.type, m.qty, m.cost), 0) + (Number.isNaN(adj) ? 0 : adj);
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);

  async function save(final: boolean) {
    if (!upTo) return setErr("Pick the Up to date.");
    if (Number.isNaN(adj)) return setErr("Enter a valid adjustment amount.");
    if (!sel.length && !adj) return setErr("Pick at least one line.");
    if (final && total <= 0) return setErr("The payout must be above ₱0.");
    try {
      setBusy(true);
      await savePayout(ex, consignor, upTo, sel, adj ? [{ label, amount: adj }] : [], final, expensesOn);
      toast(!final ? "Draft saved" : expensesOn ? "Payout finalized. Pay it in Expenses." : "Payout finalized. Pay it outside the system.");
      onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  async function del() {
    if (!ex || !window.confirm("Delete this draft? Its lines go back to owed.")) return;
    try { setBusy(true); await voidPayout(ex, "draft deleted"); toast("Draft deleted"); onClose(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  const pick = (id: string) => { const n = new Set(flip); n.has(id) ? n.delete(id) : n.add(id); setFlip(n); setErr(""); };

  return (
    <Sheet open onClose={onClose} title={`${ex ? "Payout draft" : "Create payout"}, ${consignor.name}`} footer={<div className="grid w-full gap-2">
      <Button className="w-full" busy={busy} disabled={total <= 0} onClick={() => void save(true)}>Finalize {peso(total)} payout</Button>
      <div className="grid grid-cols-2 gap-2"><Button variant="tinted" disabled={busy} onClick={() => void save(false)}>Save draft</Button>{ex ? <Button variant="plain" className="!text-danger" disabled={busy} onClick={() => void del()}>Delete draft</Button> : <span />}</div>
    </div>}>
      <div className="grid gap-4">
        <Field label="Up to" type="date" max={todayISO()} value={upTo} onChange={(e) => { setUpTo(e.target.value); setErr(""); }} />
        <div className="divide-y divide-line rounded-[var(--radius-card)] border border-border">
          {lines.map((m) => <label key={m.id} className="flex min-h-14 cursor-pointer items-center gap-3 px-3.5 py-2">
            <input type="checkbox" className="size-5 accent-[var(--color-accent)]" checked={sel.includes(m)} onChange={() => pick(m.id)} />
            <span className="min-w-0 flex-1"><span className="block truncate">{day(m.date)} · {moveTitle(m)}</span><span className="block truncate text-[13px] text-muted">{orderTag(m)}</span></span>
            <b className="num">{peso(moveAmount(m.type, m.qty, m.cost))}</b></label>)}
          {!lines.length ? <p className="p-4 text-muted">Nothing owed to {consignor.name} up to this date.</p> : null}
        </div>
        <section>
          <div className="mb-1.5 text-sm font-medium text-muted">Adjustment (optional)</div>
          <div className="grid grid-cols-[1fr_110px] gap-2">
            <input aria-label="Adjustment label" value={label} placeholder="Label" onChange={(e) => setLabel(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none ring-accent focus:ring-2" />
            <input aria-label="Adjustment amount" inputMode="decimal" value={amt} placeholder="₱0" onChange={(e) => { setAmt(e.target.value); setErr(""); }} className="num min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none ring-accent focus:ring-2" />
          </div>
          <p className="mt-1.5 text-[13px] text-muted">Use a minus amount for a deduction.</p>
        </section>
        <Banner icon="payments">{expensesOn ? `Finalize makes an unpaid expense, "Consignment payouts, ${consignor.name}". Pay it from Expenses.` : "Expenses is off. Finalize records the payout as paid. Pay it outside the system."}</Banner>
        {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
      </div>
    </Sheet>
  );
}

/** A finalized or void payout. Void needs a reason and, when there is an expense, the Expenses module. */
export function PayoutDetail({ p, paid, edit, expensesOn, onClose }: { p: ConsignPayout; paid: Set<string>; edit: boolean; expensesOn: boolean; onClose: () => void }) {
  const st = payStatus(p, paid);
  const [voiding, setVoiding] = useState(false), [why, setWhy] = useState("");
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const blocked = p.status !== "final" ? null : p.expenseId && st === "Paid" ? "Already paid in Expenses. Reverse the payment there first." : p.expenseId && !expensesOn ? "Voiding needs the Expenses module." : null;
  async function doVoid() {
    try { setBusy(true); await voidPayout(p, why.trim()); toast("Payout voided. Its lines can be paid again."); onClose(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  if (voiding) return (
    <Sheet open onClose={() => setVoiding(false)} title="Void payout" footer={<Button variant="danger" className="w-full" busy={busy} disabled={!why.trim()} onClick={() => void doVoid()}>Void {peso(p.total)} payout</Button>}>
      <div className="grid gap-4">
        <p className="text-[15px] text-muted">{p.consignorName}, up to {day(p.upTo, true)}. Its lines go back to owed{p.expenseId ? " and the expense is voided" : ""}.</p>
        <Field label="Reason" value={why} onChange={(e) => { setWhy(e.target.value); setErr(""); }} />
        {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
      </div>
    </Sheet>
  );
  return (
    <Sheet open onClose={onClose} title={`Payout, ${p.consignorName}`} footer={edit && p.status === "final" && !blocked ? <Button variant="plain" className="w-full !text-danger" onClick={() => setVoiding(true)}>Void payout</Button> : null}>
      <p className="mb-3 text-[15px] text-muted">Up to {day(p.upTo, true)} · <span className={STATUS_TONE[st]}>{st}</span></p>
      <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-border text-[15px]">
        <li className="flex justify-between gap-3 px-3.5 py-2.5"><span>{p.moveIds.length} line{p.moveIds.length === 1 ? "" : "s"}</span><span className="num">{peso(p.linesTotal)}</span></li>
        {p.adjustments.map((a, k) => <li key={k} className="flex justify-between gap-3 px-3.5 py-2.5"><span>{a.label}</span><span className="num">{peso(a.amount)}</span></li>)}
        <li className="flex justify-between px-3.5 py-2.5 font-semibold"><span>Total</span><span className="num">{peso(p.total)}</span></li>
      </ul>
      {st === "For payment" ? <p className="mt-3 text-[15px]">Not yet paid. Record the payment in Expenses.</p> : null}
      {edit && blocked ? <p className="mt-3 text-[15px] text-muted">{blocked}</p> : null}
    </Sheet>
  );
}
