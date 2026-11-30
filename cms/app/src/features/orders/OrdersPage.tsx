import { useEffect, useMemo, useState } from "react";
import { getDocs, query, where } from "firebase/firestore";
import { useSearchParams } from "react-router";
import { creditSpent, orderDue, peso, salesSplit, todayISO, voidBlock } from "@pm/shared";
import { Banner, Button, Card, Icon, Segmented, Sheet, toast } from "@pm/ui";
import { col, useLive, type Order } from "@/data/live";
import { voidOrder } from "@/data/writes";
import { useSession } from "@/stores/session";
import { useTabLevel } from "@/lib/useTab";
import { PinSheet } from "@/components/PinSheet";
import { useLiveQuery } from "@/data/useQuery";
import { OrderPaySheet } from "./OrderPaySheet";
import { Receipt } from "@/features/pos/Receipt";
import { PAY_KINDS, paidBy, PayChip, payText, type PayKind } from "./payKind";

const time = (o: Order) => (o.createdAt ? new Date(o.createdAt.toMillis()) : null);
const isOp = (o: object) => !!(o as { openPlay?: unknown }).openPlay;
const keyOf = (iso: string) => iso.replaceAll("-", "");

/** Orders: this shift (live) or a date range. Same page for the POS tab and Admin › Orders. */
export function OrdersPage({ admin = false }: { admin?: boolean }) {
  const level = useTabLevel(admin ? "a_ord" : "ord");
  const tenant = useSession((s) => s.claims?.t);
  const { shift, shiftOrders, settings } = useLive();
  const [scope, setScope] = useState<"shift" | "range">(admin || !shift ? "range" : "shift");
  // Admin › Orders opens pre-filtered from Analytics: ?from&to&cashier=<name>&status=void|discount&q=<search>
  const [sp0] = useSearchParams(), url = (k: string) => (admin ? sp0.get(k) : null), iso = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const [from, setFrom] = useState(iso(url("from")) ?? todayISO());
  const [to, setTo] = useState(iso(url("to")) ?? todayISO());
  const [cashier, setCashier] = useState(url("cashier"));
  const [only, setOnly] = useState<"void" | "discount" | null>(url("status") === "void" ? "void" : url("status") === "discount" ? "discount" : null);
  const [rows, setRows] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [q, setQ] = useState(url("q") ?? "");
  const [pay, setPay] = useState<PayKind[]>([]);
  const [open, setOpen] = useState<Order | null>(null);
  const [voiding, setVoiding] = useState<Order | null>(null);
  const [paying, setPaying] = useState<Order | null>(null);
  // Open Play tagged "settle later" in an earlier shift and still not paid
  const owed = useLiveQuery<Omit<Order, "id">>(tenant && shift && !admin && import.meta.env.MODE !== "demo" ? query(col(tenant, "orders"), where("status", "==", "charged")) : null, [tenant, shift?.id, admin]);
  const carried = owed.rows.filter((o) => isOp(o) && o.shiftId !== shift?.id && orderDue(o) > 0).sort((a, b) => (time(a)?.getTime() ?? 0) - (time(b)?.getTime() ?? 0));

  useEffect(() => {
    if (scope !== "range" || !tenant) return;
    setLoading(true); setErr("");
    getDocs(query(col(tenant, "orders"), where("dateKey", ">=", keyOf(from)), where("dateKey", "<=", keyOf(to < from ? from : to))))
      .then((s) => setRows(s.docs.map((d) => ({ ...(d.data() as Order), id: d.id }))))
      .catch((e: Error) => setErr(e.message)).finally(() => setLoading(false));
  }, [scope, from, to, tenant]);

  const found = useMemo(() => {
    const src = scope === "shift" ? shiftOrders : rows;
    const t = q.trim().toLowerCase();
    return src.filter((o) => !t || (o.orderNo ?? "").toLowerCase().includes(t) || (o.customerName ?? "").toLowerCase().includes(t) || (o.items ?? []).some((l) => (l.name ?? "").toLowerCase().includes(t)))
      .filter((o) => (!cashier || (o.cashierName || o.cashierId || "Unknown") === cashier) && (only !== "void" || o.status === "void") && (only !== "discount" || ((o as { discountAmount?: number }).discountAmount ?? 0) > 0))
      .sort((a, b) => (time(b)?.getTime() ?? Infinity) - (time(a)?.getTime() ?? Infinity));
  }, [scope, shiftOrders, rows, q, cashier, only]);
  const list = pay.length ? found.filter((o) => pay.some((k) => paidBy(o, k))) : found;
  const payRows = (Object.keys(PAY_KINDS) as PayKind[]).map((k) => [k, found.filter((o) => paidBy(o, k)).length] as const).filter(([k, n]) => n || pay.includes(k));
  const sp = salesSplit(list);
  const canVoid = level === "edit";

  return (
    <div className="mx-auto max-w-5xl px-5 py-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {shift && !admin ? <Segmented label="Which orders" value={scope} onChange={setScope} options={[["shift", "This shift"], ["range", "By date"]]} /> : null}
        {scope === "range" ? (
          <div className="flex items-center gap-2">
            <input type="date" aria-label="From" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none ring-accent focus:ring-2" />
            <span className="text-muted">to</span>
            <input type="date" aria-label="To" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none ring-accent focus:ring-2" />
          </div>
        ) : null}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search order, customer or item" aria-label="Search orders" className="min-h-11 min-w-0 flex-1 rounded-[var(--radius-field)] bg-fill px-3.5 outline-none ring-accent focus:ring-2 sm:max-w-xs" />
        {cashier ? <button onClick={() => setCashier(null)} aria-label={`Remove filter: cashier ${cashier}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[14px] font-medium text-white">Cashier: {cashier}<Icon name="close" size={18} /></button> : null}
        {only ? <button onClick={() => setOnly(null)} aria-label={`Remove filter: ${only === "void" ? "voided" : "discounted"} only`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[14px] font-medium text-white">{only === "void" ? "Voided only" : "Discounted only"}<Icon name="close" size={18} /></button> : null}
      </div>

      {payRows.length ? (
        <div role="group" aria-label="Filter by payment" className="mb-4 flex flex-wrap gap-2">
          {[[null, found.length] as const, ...payRows].map(([k, n]) => {
            const on = k ? pay.includes(k) : !pay.length;
            return (
              <button key={k ?? "all"} aria-pressed={on} onClick={() => setPay((p) => (!k ? [] : p.includes(k) ? p.filter((x) => x !== k) : [...p, k]))}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-medium ${on ? "bg-ink text-white" : "bg-fill"}`}>
                {k ? <Icon name={PAY_KINDS[k][1]} size={18} /> : null}{k ? PAY_KINDS[k][0] : "All"} <span className="num opacity-70">{n}</span>
              </button>
            );
          })}
        </div>
      ) : null}
      <div className="mb-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[["Orders", String(sp.count)], ["Sales", peso(sp.sales)], ["Cash", peso(sp.cash)], ["GCash / Maya", peso(sp.gcash)], ...(sp.card ? [["Card", peso(sp.card)]] : []), ["Credit", peso(sp.credit)], ["Settle later", peso(sp.settleLater)], ["Unpaid", peso(sp.unpaid)], ["Paid later", peso(sp.paidLater)], ...(sp.other ? [["Other", peso(sp.other)]] : [])].map(([a, b]) => (
          <Card key={a} className="px-4 py-3"><p className="text-sm text-muted">{a}</p><p className="mt-0.5 text-xl font-semibold num">{b}</p></Card>
        ))}
      </div>

      <p className="mb-4 px-1 text-[13px] text-muted">Cash, GCash, card, credit, settle later, unpaid and paid later add up to sales. Paid later was charged first; its payment is under Account payments in the shift that received it.</p>
      {scope === "shift" && carried.length ? (
        <section className="mb-4">
          <h2 className="mb-2 font-semibold">From earlier shifts, settle later <span className="font-normal text-muted num">{peso(carried.reduce((s, o) => s + orderDue(o), 0))}</span></h2>
          <Card className="divide-y divide-border overflow-hidden">{carried.map((o) => (
            <button key={o.id} onClick={() => setOpen(o as Order)} className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-bg">
              <span className="w-10 shrink-0 font-semibold num sm:w-14">{o.orderNo.split("-").pop()}</span>
              <span className="min-w-0 flex-1"><span className="block truncate">{o.customerName ?? "Walk-in"}</span><span className="block truncate text-sm text-muted">{[time(o as Order)?.toLocaleDateString("en-PH", { dateStyle: "medium" }), (o as { openPlay?: { label?: string } }).openPlay?.label].filter(Boolean).join(", ")}</span></span>
              <span className="w-24 shrink-0 text-right font-medium num">{peso(orderDue(o))}</span>
            </button>))}
          </Card>
          <p className="mt-1.5 px-1 text-[13px] text-muted">Not counted in this shift's sales.</p>
        </section>
      ) : null}
      {err ? <Banner kind="danger" icon="error">{err.includes("index") ? "This date range needs a Firestore index. Open the link in the browser console to create it." : err}</Banner> : null}
      {loading ? <p className="py-8 text-center text-muted">Loading orders…</p> : list.length === 0 ? (
        <div className="py-14 text-center text-muted"><Icon name="receipt_long" size={30} /><p className="mt-2">{q || pay.length ? "No orders match." : scope === "shift" ? "No orders in this shift yet." : "No orders on these dates."}</p></div>
      ) : (
        <Card className="divide-y divide-border overflow-hidden">
          {list.map((o) => (
            <button key={o.id} onClick={() => setOpen(o)} className={`flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-bg ${o.status === "void" ? "opacity-55" : ""}`}>
              <span className="w-10 shrink-0 font-semibold num sm:w-14">{o.orderNo.split("-").pop()}</span>
              <PayChip o={o} />
              <div className="min-w-0 flex-1">
                <p className="truncate">{o.items.map((l) => `${l.qty}× ${l.name}`).join(", ")}</p>
                <p className="truncate text-sm text-muted">{[time(o)?.toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" }), o.customerName].filter(Boolean).join(", ")}<span className="sm:sr-only">, {payText(o)}</span></p>
              </div>
              <span className="flex shrink-0 flex-col-reverse items-end gap-1 sm:flex-row sm:items-center sm:gap-3">{o.status === "void" ? <span className="rounded-full bg-[#FEF2F2] px-2.5 py-0.5 text-[13px] font-medium text-danger">Void</span> : o.status === "charged" ? <span className="rounded-full bg-[#FFF7ED] px-2.5 py-0.5 text-[13px] font-medium text-[#9A3412]">{isOp(o) ? "Settle later" : "Unpaid"}{orderDue(o) < o.total ? `, ${peso(orderDue(o))} left` : ""}</span> : null}
              <span className="text-right font-medium num sm:w-24">{peso(o.total)}</span></span>
            </button>
          ))}
        </Card>
      )}

      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? `Order ${open.orderNo.split("-").pop()}` : ""}
        footer={open ? <>
          {open.status !== "void" && canVoid ? <Button variant="plain" className="mr-auto text-danger" onClick={() => { const why = voidBlock(open as never); if (why) return toast(why, "error"); setVoiding(open); setOpen(null); }}>Void order</Button> : null}
          {orderDue(open) > 0 && canVoid ? <Button onClick={() => { if (!shift) return toast("Open a shift first.", "error"); setPaying(open); setOpen(null); }}>Record payment {peso(orderDue(open))}</Button> : null}
          <Button variant="tinted" onClick={() => window.print()}>Print</Button>
          <Button variant={orderDue(open) > 0 && canVoid ? "tinted" : "primary"} onClick={() => setOpen(null)}>Done</Button>
        </> : null}>
        {open ? (
          <div className="space-y-3">
            <p className="text-sm text-muted">By {open.cashierName ?? "staff"}{open.status === "void" && open.voidReason ? `. Voided: ${open.voidReason}` : ""}</p>
            {orderDue(open) > 0 ? <Banner kind="warn" icon="schedule">{isOp(open) ? "Settle later" : "Unpaid"}. {peso(orderDue(open))} left to pay{orderDue(open) < open.total ? ` of ${peso(open.total)}` : ""}.</Banner> : null}
            {open.items.some((l) => l.ov) ? <Banner kind="warn" icon="edit">Price changed: {open.items.filter((l) => l.ov).map((l) => `${l.name} was ${peso(l.origPrice ?? 0)} (${l.ov!.reason})`).join("; ")}</Banner> : null}
            <Receipt venue={settings.venueName} footer={settings.receiptFooter} r={{ no: open.orderNo.split("-").pop()!, orderNo: open.orderNo, at: time(open) ?? new Date(), items: open.items, subtotal: open.subtotal, discount: open.discount, discountAmount: open.discountAmount,
              total: open.total, method: open.payment?.method ?? "", creditUsed: open.payment?.creditUsed, received: open.payment?.amountReceived ?? 0, change: open.payment?.change ?? 0, referenceNo: open.payment?.referenceNo ?? null, customerName: open.customerName, void: open.status === "void" }} />
          </div>
        ) : null}
      </Sheet>
      {paying ? <OrderPaySheet order={paying} onClose={() => setPaying(null)} onPaid={(left, amount) => { const id = paying.id; setRows((r) => r.map((o) => (o.id === id ? { ...o, balanceDue: left, amountPaid: (o.amountPaid ?? 0) + amount, status: left ? "charged" : "paid" } : o))); setPaying(null); }} /> : null}
      <PinSheet open={!!voiding} title={voiding ? `Void order ${voiding.orderNo.split("-").pop()}` : ""} confirmLabel="Void order"
        detail={voiding ? <>{peso(voiding.total)} is removed from sales and its stock is returned.{voiding.payment?.method === "charge" ? " The customer's balance goes down by the same amount." : ""}{creditSpent(voiding) ? ` ${peso(creditSpent(voiding))} goes back to the customer's credit.` : ""}</> : null}
        onClose={() => setVoiding(null)}
        onApproved={(reason) => { voidOrder(voiding!, reason); const id = voiding!.id; setRows((r) => r.map((o) => (o.id === id ? { ...o, status: "void", voidReason: reason } : o))); setVoiding(null); }} />
    </div>
  );
}
