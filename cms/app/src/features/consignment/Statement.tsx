import { useState } from "react";
import { createPortal } from "react-dom";
import { isoPlus, payoutState, peso, statement, todayISO, type ConsignMove, type ConsignPayout, type Consignor } from "@pm/shared";
import { Button, Icon } from "@pm/ui";
import { useLive } from "@/data/live";
import { useSession } from "@/stores/session";
import { useConsignMoves } from "@/data/consignData";
import { day } from "./PayoutSheet";
import "./statement.css";

const field = "min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none ring-accent focus:ring-2";
const firstOfLastMonth = (iso: string) => { const [y, m] = iso.split("-").map(Number) as [number, number]; return m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, "0")}-01`; };
const span = (a: string, b: string) => `${day(a)} – ${day(b, true)}`;

/** Consignor statement for a period: what sold, what the venue owes, what's still in the venue. Only the consignor price is shown. */
export function Statement({ consignor: c, payouts, paid, onBack }: { consignor: Consignor; payouts: ConsignPayout[]; paid: Set<string>; onBack: () => void }) {
  const { products, consign, settings } = useLive();
  const brand = useSession((s) => s.branding?.name);
  const today = todayISO();
  const oldest = isoPlus(today, -365); // bounds the moves listener to a year
  const [from, setFrom] = useState(() => firstOfLastMonth(today)), [to, setTo] = useState(today);
  const fk = from.replaceAll("-", ""), tk = to.replaceAll("-", "");
  const moves = useConsignMoves(c.id, fk, tk);
  const s = statement(moves, payouts, paid, c.id, fk, tk);
  const due = payouts.filter((p) => p.consignorId === c.id && p.upToKey >= fk && p.upToKey <= tk && payoutState(p, paid) === "for_payment").map((p) => day(p.upTo));
  const still = products.filter((p) => consign[p.id]?.active && consign[p.id]?.consignorId === c.id && (p.stockQty ?? 0) > 0).sort((a, b) => a.name.localeCompare(b.name));
  const venue = settings.venueName || brand || "";

  const h3 = "mb-1.5 mt-5 text-[15px] font-semibold";
  const none = <p className="text-[13px] text-muted">None</p>;
  const lines = (L: ConsignMove[]) => <table className="w-full text-[14px]">
    <thead><tr className="text-left text-[13px] text-muted"><th className="py-1 font-medium">Date</th><th className="font-medium">Item</th><th className="text-right font-medium">Qty</th><th className="text-right font-medium">Price</th><th className="text-right font-medium">Amount</th></tr></thead>
    <tbody>{[...L].sort((a, b) => a.dateKey.localeCompare(b.dateKey)).map((m) => <tr key={m.id} className="border-t border-line">
      <td className="whitespace-nowrap py-1.5 pr-2">{day(m.date)}</td><td className="pr-2">{m.productName}{m.reason ? <span className="text-muted">, {m.reason}</span> : null}</td>
      <td className="num text-right">{m.qty}</td><td className="num pl-2 text-right">{peso(m.cost)}</td><td className="num pl-2 text-right">{peso(m.amount)}</td></tr>)}</tbody>
  </table>;
  const sum = (k: string, v: number, tot?: boolean) => <tr className={tot ? "border-t-2 border-ink font-semibold" : "border-t border-line"}><td className="py-1.5">{k}</td><td className="num text-right">{peso(v)}</td></tr>;

  const paper = <article className="stmt-paper rounded-[var(--radius-card)] border border-border bg-surface p-5 sm:p-8">
    <header className="flex flex-wrap justify-between gap-4">
      <div><h1 className="text-[20px] font-semibold">Consignment statement</h1><p className="text-muted">{venue}</p></div>
      <div className="text-right"><b>{c.name}</b><p className="text-[13px] text-muted">{span(from, to)}</p></div>
    </header>
    <h3 className={h3}>Sold</h3>{s.sold.length ? lines(s.sold) : none}
    <h3 className={h3}>Damaged or lost (paid by the venue)</h3>{s.damaged.length ? lines(s.damaged) : none}
    {s.voids.length ? <><h3 className={h3}>Voids</h3>{lines(s.voids)}</> : null}
    {s.adjustments.length ? <><h3 className={h3}>Adjustments</h3><table className="w-full text-[14px]"><tbody>{s.adjustments.map((a, i) =>
      <tr key={i} className="border-t border-line"><td className="py-1.5">{a.label}<span className="text-muted">, payout {day(a.upTo)}</span></td><td className="num text-right">{peso(a.amount)}</td></tr>)}</tbody></table></> : null}
    <h3 className={h3}>Summary</h3>
    <table className="w-full text-[14px]"><tbody>
      {sum("Total for the period", s.total)}{sum("Paid", s.paid)}{sum(due.length ? `For payment (payout ${due.join(", ")})` : "For payment", s.forPayment)}{sum("Balance", s.balance, true)}
    </tbody></table>
    <h3 className={h3}>Still in the venue</h3>
    {still.length ? <table className="w-full text-[14px]"><tbody>{still.map((p) => <tr key={p.id} className="border-t border-line"><td className="py-1.5">{p.name}</td><td className="num text-right">{p.stockQty}</td></tr>)}</tbody></table> : none}
    <p className="mt-6 text-[13px] text-muted">Delivered: {s.delivered} · Sold: {s.soldQty} · Pulled out: {s.pulled} · Damaged: {s.damagedQty}</p>
  </article>;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button aria-label={`Back to ${c.name}`} onClick={onBack} className="grid size-11 place-items-center rounded-full hover:bg-fill"><Icon name="arrow_back" /></button>
        <span className="text-[13px] text-muted">Period</span>
        <input type="date" aria-label="From" value={from} min={oldest} max={to} onChange={(e) => e.target.value && setFrom(e.target.value < oldest ? oldest : e.target.value)} className={field} /><span className="text-muted">to</span>
        <input type="date" aria-label="To" value={to} min={from} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} className={field} />
        <Button className="ml-auto" onClick={() => window.print()}><Icon name="print" />Print or save as PDF</Button>
      </div>
      {paper}
      {createPortal(<div className="stmt-root">{paper}</div>, document.body)}
    </div>
  );
}
