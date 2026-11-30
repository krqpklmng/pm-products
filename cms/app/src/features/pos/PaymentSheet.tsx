import { useEffect, useState } from "react";
import { cashChange, creditCheck, creditSplit, peso, type Account, type CreditOverride, type PayMethod } from "@pm/shared";
import { Banner, Button, Icon, Segmented, Sheet, toast } from "@pm/ui";
import { quickCash, useLive } from "@/data/live";
import { commitSale } from "@/data/writes";
import { fromCentavos, toCentavos } from "@/lib/money";
import { useCart } from "./cartStore";
import { useTotals } from "./CartPanel";
import { Receipt, type ReceiptData } from "./Receipt";
import { useModuleActive } from "@/lib/modules";
import { AccountPicker } from "@/features/accounts/AccountPicker";
import { AccountForm } from "@/features/accounts/AccountForm";
import { PinSheet } from "@/components/PinSheet";
import { CheckoutCustomer } from "./CheckoutCustomer";
import { auth } from "@/firebase/init";

export function PaymentSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const settings = useLive((s) => s.settings);
  const cart = useCart();
  const { items, discount, due, account } = useTotals();
  const chargeOn = useModuleActive("accounts");
  const cardOn = !!settings.cardEnabled;
  const customers = useLive((st) => st.customers);
  const [chargeId, setChargeId] = useState<string | null>(null);
  // a customer linked here, on a sale the cart had no customer for
  const [walkId, setWalkId] = useState<string | null>(null);
  const askCust = !account && !cart.cust, walkAcct = askCust ? customers.find((c) => c.id === walkId) ?? null : null;
  const [newName, setNewName] = useState<string | null>(null);
  const [ov, setOv] = useState<CreditOverride | null>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const chargeAcct: Account | null = customers.find((c) => c.id === (chargeId ?? account?.id ?? walkAcct?.id)) ?? null;
  const cr = chargeAcct ? creditCheck(chargeAcct.balance ?? 0, chargeAcct.creditLimit ?? 0, due) : null;
  const [mode, setMode] = useState<PayMethod>("cash"), [restM, setRestM] = useState<"cash" | "gcash_maya" | "card">("cash");
  const method: PayMethod = mode === "credit" ? restM : mode; // Credit pays first; restM pays what it doesn't cover
  const [received, setReceived] = useState("");
  const [ref, setRef] = useState("");
  const [done, setDone] = useState<ReceiptData | null>(null);
  const [showReceipt, setShowReceipt] = useState(false);
  const payer = account ?? walkAcct, credit = payer?.credit ?? 0, { used, rest } = creditSplit(mode === "credit" ? credit : 0, due);
  const covered = used > 0 && rest === 0;
  useEffect(() => { setReceived(fromCentavos(rest)); }, [rest]);
  const creditOn = credit > 0 && due > 0; // only a linked account has credit, never a walk-in
  useEffect(() => { if (mode === "credit" && !creditOn && !done) setMode("cash"); }, [mode, creditOn]); // eslint-disable-line react-hooks/exhaustive-deps
  const online = items.some((l) => l.booking) ? cart.pay : null;
  useEffect(() => { if (open) { setMode(online ? "gcash_maya" : "cash"); setRestM("cash"); setReceived(fromCentavos(due)); setRef(online?.ref ?? ""); setDone(null); setShowReceipt(false); setChargeId(null); setWalkId(null); setOv(null); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const rec = method === "cash" ? toCentavos(received) : rest;
  const cc = cashChange(Number.isFinite(rec) ? rec : 0, rest);
  const canPay = covered || (method === "cash" ? cc.ok && Number.isFinite(rec) : method === "charge" ? !!chargeAcct && !chargeAcct.light && (!cr!.over || !!ov) : ref.trim().length > 0);

  function pay() {
    try {
      const acct = method === "charge" ? chargeAcct : account ?? walkAcct;
      const r = commitSale({ items, discount, creditUsed: used, method, received: method === "charge" || covered ? 0 : rec, referenceNo: (method === "gcash_maya" || method === "card") && !covered ? ref : null, customerName: acct?.name ?? cart.cust, account: acct, creditOverride: method === "charge" ? ov : null });
      setDone({ no: String(r.n).padStart(4, "0"), orderNo: r.order.orderNo, at: new Date(), items: r.order.items, subtotal: r.order.subtotal, discount: r.order.discount, discountAmount: r.order.discountAmount, total: r.order.total,
        method: r.order.payment.method, creditUsed: r.order.payment.creditUsed, received: r.order.payment.amountReceived, change: r.order.payment.change, referenceNo: r.order.payment.referenceNo, customerName: r.order.customerName, unpaid: r.order.status === "charged", memberNote: r.member ? `Member ${r.member.memberId}, until ${new Date(r.member.expiresOn + "T00:00").toLocaleDateString("en-PH", { dateStyle: "medium" })}` : null });
      cart.clear();
    } catch (e) { toast((e as Error).message, "error"); }
  }
  const finish = () => { setDone(null); onClose(); };

  if (done) {
    return (
      <Sheet open={open} onClose={finish} title={showReceipt ? "Receipt" : "Payment complete"} footer={<>{showReceipt ? <Button variant="tinted" onClick={() => window.print()}><Icon name="print" />Print</Button> : <Button variant="tinted" onClick={() => setShowReceipt(true)}>View receipt</Button>}<Button onClick={finish}>New order</Button></>}>
        {showReceipt ? <Receipt r={done} venue={settings.venueName} footer={settings.receiptFooter} /> : (
          <div className="py-4 text-center">
            <div className="mx-auto grid size-16 place-items-center rounded-full bg-accent-soft text-accent"><Icon name="check" size={36} /></div>
            <p className="mt-4 text-[34px] font-semibold tracking-tight num">{peso(done.total)}</p>
            <p className="text-muted">{done.method === "cash" ? "Cash" : done.method === "charge" ? `Charged to ${done.customerName}, unpaid` : done.method === "credit" ? "Account credit" : done.method === "card" ? "Card" : "GCash / Maya"}{done.creditUsed ? ` and ${peso(done.creditUsed)} credit` : ""}, order {done.no}</p>
            {done.memberNote ? <p className="mt-2 font-medium text-accent">{done.memberNote}</p> : null}
            {done.method === "cash" && done.change > 0 ? <p className="mt-4 text-xl">Change <b className="num">{peso(done.change)}</b></p> : null}
          </div>
        )}
      </Sheet>
    );
  }

  return (
    <Sheet open={open} onClose={onClose} title="Take payment" footer={<><Button variant="plain" onClick={onClose}>Cancel</Button><Button disabled={!canPay} onClick={pay}>{covered ? "Pay with credit" : method === "cash" ? "Confirm cash payment" : method === "charge" ? `Charge to account ${peso(due)}` : "Mark as paid"}</Button></>}>
      <div className="space-y-5">
        <div><p className="text-sm text-muted">Amount due</p><p className="text-[40px] font-semibold leading-tight tracking-tight num">{peso(due)}</p></div>
        {askCust ? <CheckoutCustomer linked={walkAcct} onLink={setWalkId} startOpen={!!settings.askCustomer} /> : null}
        <Segmented label="Payment method" value={mode} onChange={setMode} options={[["cash", "Cash"], ["gcash_maya", "GCash / Maya"], ...(cardOn ? [["card", "Card"] as [PayMethod, string]] : []), ...(chargeOn ? [["charge", "Charge"] as [PayMethod, string]] : []), ...(creditOn ? [["credit", "Credit"] as [PayMethod, string]] : [])]} />
        {used ? (
          <dl className="space-y-1 text-[15px]">
            <div className="flex justify-between"><dt className="text-muted">Credit used</dt><dd className="num">−{peso(used)}</dd></div>
            <div className="flex justify-between font-semibold"><dt>Left to pay</dt><dd className="num">{peso(rest)}</dd></div>
            <div className="flex justify-between text-muted"><dt>{payer!.name}'s credit after</dt><dd className="num">{peso(credit - used)}</dd></div>
          </dl>
        ) : null}
        {used && rest ? <div><p className="mb-1.5 text-sm font-medium text-muted">Pay the rest with</p><Segmented label="Pay the rest with" value={restM} onChange={setRestM} options={[["cash", "Cash"], ["gcash_maya", "GCash / Maya"], ...(cardOn ? [["card", "Card"] as ["card", string]] : [])]} /></div> : null}
        {covered ? null : <>
        {method === "charge" ? (
          chargeAcct?.light ? (
            <div className="space-y-2"><Banner kind="warn" icon="info">{chargeAcct.name} was added at checkout, so they can't charge yet. Edit their account in Accounts to allow it.</Banner>
              <button className="min-h-11 font-semibold text-accent" onClick={() => { setChargeId("__pick"); setOv(null); }}>Pick another account</button></div>
          ) : chargeAcct ? (
            <div className="space-y-3">
              <div className="rounded-[var(--radius-card)] border border-line p-4">
                <div className="flex items-center justify-between gap-3"><div><p className="font-semibold">{chargeAcct.name}</p><p className="text-sm text-muted">{chargeAcct.reclubHandle ? `@${chargeAcct.reclubHandle}` : chargeAcct.phone ?? "Account"}</p></div><button className="font-semibold text-accent" onClick={() => { setChargeId("__pick"); setOv(null); }}>Change</button></div>
                <dl className="mt-3 space-y-1 text-[15px]">
                  <div className="flex justify-between"><dt className="text-muted">Balance now</dt><dd className="num">{peso(chargeAcct.balance ?? 0)}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted">New balance</dt><dd className={`font-semibold num ${cr!.over ? "text-danger" : ""}`}>{peso(cr!.after)}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted">Credit limit</dt><dd className="num">{peso(chargeAcct.creditLimit ?? 0)}</dd></div>
                </dl>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-fill" role="meter" aria-valuenow={cr!.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Credit limit used"><div className={`h-full rounded-full ${cr!.pct >= 100 ? "bg-danger" : cr!.pct >= 80 ? "bg-warn" : "bg-accent"}`} style={{ width: `${cr!.pct}%` }} /></div>
              </div>
              {cr!.over && !ov ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-field)] bg-[#FEF2F2] px-4 py-3 text-danger"><span>Over the credit limit by <b className="num">{peso(cr!.over)}</b>.</span><Button variant="danger" onClick={() => setPinOpen(true)}>Override with PIN</Button></div> : null}
              {ov ? <p className="rounded-[var(--radius-field)] bg-accent-soft px-4 py-3 text-accent">Credit limit override approved.</p> : null}
            </div>
          ) : (
            <div className="space-y-2"><p className="text-muted">Charge needs an account. Search for one, or create a new account.</p><AccountPicker initial={cart.cust} onPick={(c) => { setChargeId(c.id); setOv(null); }} onNew={(n) => setNewName(n)} /></div>
          )
        ) : method === "cash" ? (
          <div className="space-y-3">
            <label htmlFor="rcv" className="block text-sm font-medium text-muted">Cash received (₱)</label>
            <input id="rcv" inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value)} onFocus={(e) => e.target.select()}
              className="h-16 w-full rounded-[var(--radius-btn)] bg-fill px-4 text-[28px] font-semibold num outline-none ring-accent focus:ring-2" />
            <div className="flex flex-wrap gap-2">
              <button onClick={() => setReceived(fromCentavos(rest))} className="min-h-11 rounded-[var(--radius-field)] bg-accent-soft px-4 font-medium text-accent">Exact</button>
              {quickCash(settings).filter((q) => q >= rest).slice(0, 5).map((q) => (
                <button key={q} onClick={() => setReceived(fromCentavos(q))} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-4 font-medium num">{peso(q)}</button>
              ))}
            </div>
            <p className={`text-xl font-semibold num ${cc.ok ? "text-accent" : "text-danger"}`}>{cc.ok ? `Change ${peso(cc.change)}` : `Short ${peso(cc.short)}`}</p>
          </div>
        ) : (
          <div className="space-y-4">
            {online ? (
              <Banner kind={online.verified ? "info" : "warn"} icon={online.verified ? "check_circle" : "search"}>{online.verified ? `GCash payment${online.total != null ? ` of ${peso(online.total)}` : ""} verified, reference ${online.ref}.` : `Customer says they sent ${online.total != null ? peso(online.total) : "the payment"} by GCash. Find reference ${online.ref} in your GCash before you mark this as paid.`}{online.total != null && online.total !== due ? ` This order is ${peso(due)}, so it may be one of several bookings in that payment, or the amounts differ.` : ""}</Banner>
            ) : null}
            {online ? null : method === "card" ? <p className="text-muted">Run <b className="text-ink">{peso(rest)}</b> on the card terminal, then enter the approval code.</p> : <p className="text-muted">Ask the customer to pay <b className="text-ink">{peso(rest)}</b>, then enter the reference number from their receipt.</p>}
            <div>
              <label htmlFor="ref" className="mb-1.5 block text-sm font-medium text-muted">{method === "card" ? "Approval code or last 4 digits" : "Reference no."}</label>
              <input id="ref" value={ref} onChange={(e) => setRef(e.target.value)} autoComplete="off" className="min-h-12 w-full rounded-[var(--radius-field)] bg-fill px-3.5 text-[17px] num outline-none ring-accent focus:ring-2" />
            </div>
          </div>
        )}
        </>}
      </div>
      <AccountForm open={newName !== null} initialName={newName ?? ""} onClose={() => setNewName(null)} onSaved={(id) => { setChargeId(id); setNewName(null); }} />
      <PinSheet open={pinOpen} title="Credit limit override" detail={cr ? `Over the limit by ${peso(cr.over)}.` : null} onClose={() => setPinOpen(false)}
        onApproved={(reason) => { setOv({ by: "daily-pin", cashier: auth.currentUser?.uid ?? "", reason, at: new Date().toISOString(), overLimitBy: cr!.over, limitAtTime: chargeAcct!.creditLimit ?? 0, balanceBefore: chargeAcct!.balance ?? 0 }); setPinOpen(false); }} />
    </Sheet>
  );
}
