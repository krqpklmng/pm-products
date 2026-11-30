import { peso, type OrderDiscount, type OrderItem, type PayMethod } from "@pm/shared";

export interface ReceiptData {
  no: string; orderNo: string; at: Date; items: OrderItem[]; subtotal: number; discount: OrderDiscount | null; discountAmount: number; total: number;
  method: PayMethod | string; received: number; change: number; referenceNo: string | null; customerName: string | null; void?: boolean; unpaid?: boolean; creditUsed?: number; memberNote?: string | null;
}

const Row = ({ a, b, strong }: { a: React.ReactNode; b: React.ReactNode; strong?: boolean }) => (
  <div className={`flex justify-between gap-4 ${strong ? "text-lg font-semibold" : ""}`}><span>{a}</span><span className="shrink-0 num">{b}</span></div>
);

/** Screen + print receipt (prints only this block). */
export function Receipt({ r, venue, footer }: { r: ReceiptData; venue?: string; footer?: string }) {
  return (
    <div id="receipt" className="mx-auto max-w-[340px] space-y-3 text-[15px]">
      <div className="text-center">
        <p className="text-lg font-semibold">{venue || "Receipt"}</p>
        <p className="text-sm text-muted">Order {r.no}, {r.at.toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}</p>
        {r.customerName ? <p className="text-sm">{r.customerName}</p> : null}
      </div>
      <hr className="border-dashed border-border" />
      <div className="space-y-1.5">
        {r.items.map((l) => (
          <div key={l.lineId}>
            <Row a={`${l.qty}× ${l.name}`} b={peso(l.lineTotal)} />
            {l.modifiers.length ? <p className="text-[13px] text-muted">{l.modifiers.map((m) => m.name).join(", ")}</p> : null}
          </div>
        ))}
      </div>
      <hr className="border-dashed border-border" />
      <Row a="Subtotal" b={peso(r.subtotal)} />
      {r.discount ? <Row a={r.discount.reason} b={`−${peso(r.discountAmount)}`} /> : null}
      <Row a="Total" b={peso(r.total)} strong />
      <Row a="Payment" b={r.method === "cash" ? "Cash" : r.method === "gcash_maya" ? "GCash / Maya" : r.method === "card" ? "Card" : r.method === "charge" ? "Charged to account" : r.method === "credit" ? "Account credit" : r.method} />
      {r.creditUsed ? <><Row a="Account credit used" b={peso(r.creditUsed)} /><Row a={r.method === "cash" ? "Paid in cash" : "Paid by GCash / Maya"} b={peso(r.total - r.creditUsed)} /></> : null}
      {r.unpaid ? <p className="text-center font-semibold text-danger">Unpaid</p> : null}
      {r.memberNote ? <p className="text-center text-sm text-accent">{r.memberNote}</p> : null}
      {r.method === "cash" ? <><Row a="Received" b={peso(r.received)} /><Row a="Change" b={peso(r.change)} /></> : null}
      {r.referenceNo ? <Row a="Reference" b={r.referenceNo} /> : null}
      {r.void ? <p className="text-center font-semibold text-danger">Void</p> : null}
      <p className="pt-2 text-center text-sm text-muted">{footer || "Thank you!"}</p>
      <p className="text-center text-[11px] text-muted">{r.orderNo}</p>
    </div>
  );
}
