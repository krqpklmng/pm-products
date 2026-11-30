import { useEffect, useState } from "react";
import { cashChange, orderDue, payPlan, peso } from "@pm/shared";
import { Button, Field, Segmented, Sheet, toast } from "@pm/ui";
import { useLive, type Order } from "@/data/live";
import { payOrder } from "@/data/orderPay";
import { fromCentavos, toCentavos } from "@/lib/money";

/** Receive a payment on one unpaid order: whole or part, by cash, GCash or the account's credit. */
export function OrderPaySheet({ order: o, onClose, onPaid }: { order: Order; onClose: () => void; onPaid: (left: number, amount: number) => void }) {
  const customers = useLive((s) => s.customers), cardOn = useLive((s) => !!s.settings.cardEnabled);
  const card = cardOn ? [["card", "Card"] as ["card", string]] : [];
  const acct = customers.find((c) => c.id === o.customerId) ?? null, credit = Math.max(0, acct?.credit ?? 0), due = orderDue(o);
  const [amt, setAmt] = useState(fromCentavos(due));
  const [mode, setMode] = useState<"cash" | "gcash_maya" | "card" | "credit">("cash");
  const [restM, setRestM] = useState<"cash" | "gcash_maya" | "card">("cash");
  const [received, setReceived] = useState(""), [ref, setRef] = useState(""), [busy, setBusy] = useState(false);
  const p = payPlan({ due, amount: toCentavos(amt), credit, useCredit: mode === "credit" }), method = mode === "credit" ? restM : mode;
  useEffect(() => { setReceived(fromCentavos(p.rest)); }, [p.rest]);
  const cc = cashChange(toCentavos(received) || 0, p.rest);
  const ok = !p.error && (!p.rest || (method === "cash" ? cc.ok : !!ref.trim()));

  async function go() {
    setBusy(true);
    try { const left = await payOrder(o, { amount: p.amount, used: p.used, rest: p.rest, method, referenceNo: p.rest && method !== "cash" ? ref.trim() : null });
      toast(left ? `${peso(p.amount)} received, ${peso(left)} left` : `Order ${o.orderNo.split("-").pop()} is paid`); onPaid(left, p.amount); }
    catch (e) { toast(`Payment not recorded: ${(e as Error).message}`, "error"); setBusy(false); }
  }
  return (
    <Sheet open onClose={() => { if (!busy) onClose(); }} title={`Payment for order ${o.orderNo.split("-").pop()}`}
      footer={<><Button variant="plain" disabled={busy} onClick={onClose}>Cancel</Button><Button busy={busy} disabled={!ok} onClick={() => void go()}>Record payment{p.error ? "" : ` ${peso(p.amount)}`}</Button></>}>
      <div className="space-y-4">
        <div className="flex items-baseline justify-between gap-4"><span className="text-muted">{o.customerName ?? "Walk-in"}, left to pay</span><b className="text-[24px] num">{peso(due)}</b></div>
        <Field label="Amount to pay now (₱)" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} error={amt && p.error ? p.error : undefined} hint={p.left ? `${peso(p.left)} stays unpaid.` : undefined} />
        <Segmented label="Payment method" value={mode} onChange={setMode} options={[["cash", "Cash"], ["gcash_maya", "GCash / Maya"], ...card, ...(credit > 0 ? [["credit", "Credit"] as ["credit", string]] : [])]} />
        {mode === "credit" && !p.error ? (
          <dl className="space-y-1 text-[15px]">
            <div className="flex justify-between"><dt className="text-muted">Credit used</dt><dd className="num">−{peso(p.used)}</dd></div>
            <div className="flex justify-between font-semibold"><dt>Left to pay</dt><dd className="num">{peso(p.rest)}</dd></div>
            <div className="flex justify-between text-muted"><dt>{acct!.name}'s credit after</dt><dd className="num">{peso(credit - p.used)}</dd></div>
          </dl>
        ) : null}
        {mode === "credit" && p.rest ? <Segmented label="Pay the rest with" value={restM} onChange={setRestM} options={[["cash", "Cash"], ["gcash_maya", "GCash / Maya"], ...card]} /> : null}
        {!p.rest ? null : method === "cash" ? (
          <Field label="Cash received (₱)" inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value)} onFocus={(e) => e.target.select()} hint={cc.ok ? `Change ${peso(cc.change)}` : `Short ${peso(cc.short)}`} />
        ) : <Field label={method === "card" ? "Approval code or last 4 digits" : "Reference no."} value={ref} autoComplete="off" onChange={(e) => setRef(e.target.value)} />}
      </div>
    </Sheet>
  );
}
