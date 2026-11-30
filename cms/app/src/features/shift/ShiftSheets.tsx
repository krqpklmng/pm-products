import { useEffect, useState } from "react";
import { peso, shiftTotals, type ShiftTotals } from "@pm/shared";
import { Button, Field, Sheet, toast } from "@pm/ui";
import { useLive, type Shift } from "@/data/live";
import { lastDrawerCash, useLedgerAccounts } from "@/data/ledger";
import { closeShift, openShift } from "@/data/writes";
import { toCentavos } from "@/lib/money";
import { DepositSheet } from "@/features/ledger/LedgerSheets";

export function useShiftSummary() {
  const shift = useLive((s) => s.shift);
  const orders = useLive((s) => s.shiftOrders);
  const settlements = useLive((s) => s.shiftSettlements);
  const reversals = useLive((s) => s.shiftReversals);
  const dues = useLive((s) => s.shiftDues);
  const rp = useLive((s) => s.shiftRestockPay), ep = useLive((s) => s.shiftExpensePay), mv = useLive((s) => s.shiftMoves).filter((m) => m.status !== "void");
  return shift ? shiftTotals(shift.openingCash, orders, { settlements, reversals, dues, cashPayouts: [...rp, ...ep].reduce((a, x) => a + x.amount, 0),
    cashMovedOut: mv.filter((m) => m.from === "drawer").reduce((a, m) => a + m.amount + (m.fee ?? 0), 0), cashMovedIn: mv.filter((m) => m.to === "drawer" && m.status === "active").reduce((a, m) => a + m.amount, 0) }) : null;
}

const Row = ({ a, b, tone }: { a: string; b: string | number; tone?: "bad" | "ok" }) => (
  <div className={`flex min-h-10 items-center justify-between gap-4 border-b border-border last:border-0 ${tone === "bad" ? "text-danger" : tone === "ok" ? "text-accent" : ""}`}><span>{a}</span><span className="font-medium num">{b}</span></div>
);

export function OpenShiftSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [cash, setCash] = useState("");
  const [last, setLast] = useState<number | null>(null), [note, setNote] = useState("");
  const ledgerOn = useLedgerAccounts().length > 0;
  useEffect(() => { setLast(null); setNote(""); if (open && ledgerOn) void lastDrawerCash().then(setLast); }, [open, ledgerOn]);
  const v = cash.trim() === "" ? 0 : toCentavos(cash);
  const off = last != null && cash.trim() !== "" && v >= 0 && v !== last;
  return (
    <Sheet open={open} onClose={onClose} title="Open shift" footer={<><Button variant="plain" onClick={onClose}>Cancel</Button><Button disabled={!(v >= 0) || (off && !note.trim())} onClick={() => { openShift(v, off ? note.trim() : null); toast("Shift opened"); setCash(""); onClose(); }}>Open shift</Button></>}>
      <Field label="Opening cash in the drawer (₱)" inputMode="decimal" autoFocus value={cash} onChange={(e) => setCash(e.target.value)} placeholder="0.00" hint="Count the cash before the first sale." />
      {off ? <div className="mt-4 grid gap-3"><Row a={v > last! ? "More than the cash left last time" : "Less than the cash left last time"} b={peso(Math.abs(v - last!))} tone="bad" /><Field label="Why is it different?" value={note} onChange={(e) => setNote(e.target.value)} /></div> : null}
    </Sheet>
  );
}

function Totals({ t, opening }: { t: ShiftTotals; opening: number }) {
  return (
    <div>
      <Row a="Opening cash" b={peso(opening)} />
      <Row a="Orders" b={t.ordersCount} />
      <Row a="Cash sales" b={peso(t.cashSales)} />
      <Row a="GCash / Maya sales" b={peso(t.gcashMayaSales)} />
      {t.cardSales ? <Row a="Card sales" b={peso(t.cardSales)} /> : null}
      {t.creditSales ? <Row a="Paid with account credit" b={peso(t.creditSales)} /> : null}
      {t.chargedSales ? <Row a="Charged (unpaid)" b={peso(t.chargedSales)} /> : null}
      {t.cashSettlements + t.gcashMayaSettlements + (t.cardSettlements ?? 0) ? <Row a="Account payments received" b={peso(t.cashSettlements + t.gcashMayaSettlements + (t.cardSettlements ?? 0))} /> : null}
      {t.cashPayouts ? <Row a="Cash paid out" b={peso(t.cashPayouts)} /> : null}
      {t.cashMovedOut ? <Row a="Cash deposited or moved out" b={peso(t.cashMovedOut)} /> : null}
      {t.cashMovedIn ? <Row a="Cash moved in" b={peso(t.cashMovedIn)} /> : null}
      <Row a="Discounts" b={peso(t.discountsTotal)} />
      <Row a="Voids" b={t.voidsCount} />
    </div>
  );
}

/** Live summary → count cash → result (note required when off) → Z-report. */
export function ShiftSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const shift = useLive((s) => s.shift);
  const sum = useShiftSummary();
  const [step, setStep] = useState<"summary" | "count" | "result" | "z">("summary");
  const [count, setCount] = useState("");
  const [note, setNote] = useState("");
  const [closed, setClosed] = useState<{ s: Shift; t: ShiftTotals; expected: number; counted: number; note: string | null } | null>(null);
  const accounts = useLedgerAccounts(), canDeposit = accounts.some((a) => a.id !== "drawer" && a.active !== false), [dep, setDep] = useState(false);
  const close = () => { setStep("summary"); setCount(""); setNote(""); setClosed(null); onClose(); };
  if (step === "z" && closed) {
    const v = closed.counted - closed.expected;
    return (
      <Sheet open={open} onClose={close} title="Z-report" footer={<><Button variant="tinted" onClick={() => window.print()}>Print</Button><Button onClick={close}>Done</Button></>}>
        <div id="receipt">
          <Totals t={closed.t} opening={closed.s.openingCash} />
          <Row a="Expected cash" b={peso(closed.expected)} />
          <Row a="Counted cash" b={peso(closed.counted)} />
          <Row a="Difference" b={peso(v)} tone={v ? "bad" : "ok"} />
          {closed.note ? <p className="mt-3 text-sm text-muted">{closed.note}</p> : null}
        </div>
      </Sheet>
    );
  }
  if (!shift || !sum) return null;
  if (open && dep) return <DepositSheet accounts={accounts} available={sum.expected} onClose={() => setDep(false)} />;
  const counted = toCentavos(count);
  const diff = counted - sum.expected;
  if (step === "count" || step === "result") {
    return (
      <Sheet open={open} onClose={close} title="Close shift" footer={<>
        <Button variant="plain" onClick={() => setStep("summary")}>Back</Button>
        {step === "count"
          ? <Button disabled={!(counted >= 0)} onClick={() => setStep("result")}>See result</Button>
          : <Button disabled={!!diff && !note.trim()} onClick={() => { closeShift(shift, counted, sum.expected, note.trim() || null, sum.totals); setClosed({ s: shift, t: sum.totals, expected: sum.expected, counted, note: note.trim() || null }); setStep("z"); }}>Close shift</Button>}
      </>}>
        {step === "count" ? (
          <Field label="Cash counted in the drawer (₱)" inputMode="decimal" autoFocus value={count} onChange={(e) => setCount(e.target.value)} hint="Count before you see the expected amount." />
        ) : (
          <div className="space-y-4">
            <div><Row a="Expected" b={peso(sum.expected)} /><Row a="Counted" b={peso(counted)} /><Row a={diff > 0 ? "Over" : diff < 0 ? "Short" : "Difference"} b={peso(Math.abs(diff))} tone={diff ? "bad" : "ok"} /></div>
            {diff ? <Field label="Why is it different?" value={note} onChange={(e) => setNote(e.target.value)} hint="Required when the count doesn't match." /> : null}
          </div>
        )}
      </Sheet>
    );
  }
  return (
    <Sheet open={open} onClose={close} title="Shift" footer={<><Button variant="plain" onClick={close}>Back</Button>{canDeposit ? <Button variant="tinted" onClick={() => setDep(true)}>Deposit cash</Button> : null}<Button onClick={() => setStep("count")}>Close shift</Button></>}>
      <p className="mb-3 text-sm text-muted">Open since {shift.openedAt ? new Date(shift.openedAt.toMillis()).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" }) : "just now"}{shift.openedByName ? `, by ${shift.openedByName}` : ""}.</p>
      <Totals t={sum.totals} opening={shift.openingCash} />
    </Sheet>
  );
}

export function ShiftPill({ canOpen }: { canOpen: boolean }) {
  const shift = useLive((s) => s.shift);
  const ready = useLive((s) => s.ready.shift);
  const pending = useLive((s) => s.pending);
  const [open, setOpen] = useState<"open" | "shift" | null>(null);
  if (!ready) return null;
  return (
    <div className="flex items-center gap-2">
      {pending ? <span className="hidden text-sm text-muted sm:inline">{pending} waiting to sync</span> : null}
      {shift ? (
        <button onClick={() => setOpen("shift")} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-accent-soft px-3.5 text-sm font-semibold text-accent">
          <span className="size-2 rounded-full bg-accent" aria-hidden /><span className="whitespace-nowrap">Shift open<span className="hidden sm:inline"> since {shift.openedAt ? new Date(shift.openedAt.toMillis()).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" }) : "now"}</span></span>
        </button>
      ) : (
        <button disabled={!canOpen} onClick={() => setOpen("open")} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#FEF2F2] px-3.5 text-sm font-semibold text-danger disabled:opacity-70">
          <span className="size-2 rounded-full bg-danger" aria-hidden /><span className="whitespace-nowrap">No shift open</span>
        </button>
      )}
      <OpenShiftSheet open={open === "open"} onClose={() => setOpen(null)} />
      <ShiftSheet open={open === "shift"} onClose={() => setOpen(null)} />
    </div>
  );
}
