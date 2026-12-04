import { useState } from "react";
import { consignorTotals, OWED_TYPES, peso, type ConsignMove, type ConsignPayout, type Consignor, type MenuItem } from "@pm/shared";
import { Button, Icon } from "@pm/ui";
import { useLive } from "@/data/live";
import { ConsignorSheet } from "./ConsignorSheet";
import { MarkSheet } from "./MarkSheet";
import { day, moveTitle, orderTag, payStatus, PayoutDetail, PayoutSheet, STATUS_TONE } from "./PayoutSheet";
import { StockSheet } from "./StockSheet";

const ICON = { sale: ["point_of_sale", "text-accent"], void: ["undo", "text-muted"], damage: ["report", "text-warn"], delivery: ["local_shipping", "text-muted"], pullout: ["keyboard_return", "text-muted"] } as const;
const box = "divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border";

export function Kpis({ items }: { items: [string, string, string?][] }) {
  return <div className="mb-5 grid grid-cols-1 gap-2 sm:grid-cols-3">{items.map(([k, v, s]) => (
    <div key={k} className="rounded-[var(--radius-card)] bg-bg px-3.5 py-3"><div className="text-[13px] text-muted">{k}</div><div className="num text-[22px] font-semibold">{v}</div>{s ? <div className="text-[12px] text-muted">{s}</div> : null}</div>))}</div>;
}

export function MoveList({ moves, all }: { moves: ConsignMove[]; all?: boolean }) {
  const L = [...moves].sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  return <ul className={box}>
    {L.map((m) => { const [ic, tone] = ICON[m.type], owed = OWED_TYPES.includes(m.type); return (
      <li key={m.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
        <Icon name={ic} className={tone} />
        <span className="min-w-0 flex-1"><b className="block truncate font-medium">{moveTitle(m)}</b>
          <span className="block truncate text-[13px] text-muted">{[all ? m.consignorName : null, orderTag(m), day(m.date), m.staffName].filter(Boolean).join(" · ")}</span></span>
        <span className={`num ${owed ? "" : "text-muted"}`}>{owed ? `${m.amount > 0 ? "+" : ""}${peso(m.amount)}` : "—"}</span>
      </li>); })}
    {!L.length ? <li className="p-6 text-center text-muted">No stock moves in the last 30 days.</li> : null}
  </ul>;
}

export function PayoutList({ payouts, paid, all, onOpen }: { payouts: ConsignPayout[]; paid: Set<string>; all?: boolean; onOpen: (p: ConsignPayout) => void }) {
  // deleted drafts are voided with this reason; they were never real payouts
  const L = payouts.filter((p) => (p as { voidReason?: string }).voidReason !== "draft deleted").sort((a, b) => b.upToKey.localeCompare(a.upToKey));
  return <ul className={box}>
    {L.map((p) => { const st = payStatus(p, paid); return (
      <li key={p.id}><button onClick={() => onOpen(p)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left hover:bg-bg">
        <span className="min-w-0 flex-1"><b className="block truncate font-medium">{all ? p.consignorName : `Up to ${day(p.upTo, true)}`}</b>
          <span className="block truncate text-[13px] text-muted">{all ? `Up to ${day(p.upTo, true)}, ` : ""}{p.moveIds.length} line{p.moveIds.length === 1 ? "" : "s"}</span></span>
        <span className="text-right"><b className="num block">{peso(p.total)}</b><span className={`text-[13px] font-medium ${STATUS_TONE[st]}`}>{st}</span></span>
      </button></li>); })}
    {!L.length ? <li className="p-6 text-center text-muted">No payouts yet.</li> : null}
  </ul>;
}

type Props = { consignor: Consignor; moves30: ConsignMove[]; open: ConsignMove[]; payouts: ConsignPayout[]; paid: Set<string>; edit: boolean; expensesOn: boolean; onBack: () => void; onStatement?: () => void };

/** One consignor: what's owed, items, last 30 days of moves, payouts, "Create payout" and "Statement". */
export function ConsignorView({ consignor: c, moves30, open, payouts, paid, edit, expensesOn, onBack, onStatement }: Props) {
  const { products, consign } = useLive();
  const [sheet, setSheet] = useState<null | "edit" | "delivery" | "pullout" | "damage" | { pay: ConsignPayout | null } | { view: ConsignPayout } | { item: MenuItem }>(null);
  const mine = payouts.filter((p) => p.consignorId === c.id);
  const t = consignorTotals(open, mine, paid)[c.id] ?? { owed: 0, forPayment: 0, paid: 0 };
  const items = products.filter((p) => consign[p.id]?.active && consign[p.id]!.consignorId === c.id).sort((a, b) => a.name.localeCompare(b.name));
  const draft = mine.find((p) => p.status === "draft");
  const h2 = "mb-2 mt-6 px-1 text-[15px] font-semibold";
  const openPay = (p: ConsignPayout) => setSheet(p.status === "draft" && edit ? { pay: p } : { view: p });

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button aria-label="All consignors" onClick={onBack} className="grid size-11 place-items-center rounded-full hover:bg-fill"><Icon name="arrow_back" /></button>
        <span className="min-w-0 flex-1"><h1 className="truncate text-[20px] font-semibold">{c.name}{c.active ? "" : <span className="text-[15px] font-normal text-muted">, inactive</span>}</h1>{c.contact ? <span className="block truncate text-[13px] text-muted">{c.contact}</span> : null}</span>
        {edit ? <Button variant="plain" onClick={() => setSheet("edit")}><Icon name="edit" />Edit</Button> : null}
      </div>
      <Kpis items={[["Owed, no payout yet", peso(t.owed)], ["For payment", peso(t.forPayment)], ["Paid", peso(t.paid)]]} />
      <div className="flex flex-wrap gap-2">
        {edit ? <Button onClick={() => setSheet({ pay: draft ?? null })}><Icon name="payments" />{draft ? `Draft ${peso(draft.total)}` : "Create payout"}</Button> : null}
        <Button variant="tinted" onClick={onStatement}><Icon name="description" />Statement</Button>
        {edit && items.length ? <>
          <Button variant="tinted" onClick={() => setSheet("delivery")}><Icon name="local_shipping" />Delivery</Button>
          <Button variant="tinted" onClick={() => setSheet("pullout")}><Icon name="keyboard_return" />Pull-out</Button>
          <Button variant="tinted" onClick={() => setSheet("damage")}><Icon name="report" />Damaged or lost</Button>
        </> : null}
      </div>
      <h2 className={h2}>Items</h2>
      <ul className={box}>
        {items.map((p) => <li key={p.id}><button disabled={!edit} onClick={() => setSheet({ item: p })} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left enabled:hover:bg-bg">
          <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
          <span className="num text-right">{peso(consign[p.id]!.cost)}<span className="block text-[13px] text-muted">{p.stockQty ?? 0} on hand</span></span>
        </button></li>)}
        {!items.length ? <li className="p-6 text-center text-muted">No items from {c.name}. Mark one in the Items view.</li> : null}
      </ul>
      <h2 className={h2}>Stock moves, last 30 days</h2>
      <MoveList moves={moves30.filter((m) => m.consignorId === c.id)} />
      <h2 className={h2}>Payouts</h2>
      <PayoutList payouts={mine} paid={paid} onOpen={openPay} />
      {sheet === "edit" ? <ConsignorSheet ex={c} onClose={() => setSheet(null)} />
        : sheet === "delivery" || sheet === "pullout" || sheet === "damage" ? <StockSheet type={sheet} consignor={c} onClose={() => setSheet(null)} />
        : sheet && "pay" in sheet ? <PayoutSheet consignor={c} ex={sheet.pay} open={open} expensesOn={expensesOn} onClose={() => setSheet(null)} />
        : sheet && "view" in sheet ? <PayoutDetail p={sheet.view} paid={paid} edit={edit} expensesOn={expensesOn} onClose={() => setSheet(null)} />
        : sheet && "item" in sheet ? <MarkSheet item={sheet.item} openMoves={open} onClose={() => setSheet(null)} /> : null}
    </div>
  );
}
