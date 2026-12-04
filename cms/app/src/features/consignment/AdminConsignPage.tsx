import { useState } from "react";
import { consignorTotals, isoPlus, payoutState, peso, todayISO, type ConsignPayout, type MenuItem } from "@pm/shared";
import { Button, Icon, Segmented } from "@pm/ui";
import { useLive } from "@/data/live";
import { useConsignMoves, useConsignPayouts, useOpenMoves, usePaidExpenseIds } from "@/data/consignData";
import { useTabLevel } from "@/lib/useTab";
import { useModuleActive } from "@/lib/modules";
import { ConsignorSheet } from "./ConsignorSheet";
import { ConsignorView, Kpis, MoveList, PayoutList } from "./ConsignorView";
import { MarkSheet } from "./MarkSheet";
import { PayoutDetail, PayoutSheet } from "./PayoutSheet";
import { Statement } from "./Statement";
import { StockSheet } from "./StockSheet";

type View = "cons" | "items" | "moves" | "pays";
type SheetState = null | "add" | "mark" | "pullout" | "damage" | { item: MenuItem } | { pay: ConsignPayout } | { view: ConsignPayout };
const box = "divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border";
const search = "min-h-11 min-w-0 flex-1 rounded-[var(--radius-field)] bg-fill px-3.5 outline-none ring-accent focus:ring-2 sm:max-w-xs";

/** Admin › Consignment (managers): consignors and what's owed, consigned items, stock moves and payouts. */
export default function AdminConsignPage() {
  const edit = useTabLevel("a_cons") === "edit", expensesOn = useModuleActive("expenses");
  const { products, consign, consignors } = useLive();
  const [view, setView] = useState<View>("cons");
  const [q, setQ] = useState("");
  const [cid, setCid] = useState<string | null>(null);
  const [stmt, setStmt] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetState>(null);
  const today = todayISO();
  const moves30 = useConsignMoves(null, isoPlus(today, -29).replaceAll("-", ""), today.replaceAll("-", ""));
  const open = useOpenMoves(), payouts = useConsignPayouts(null);
  const paid = usePaidExpenseIds(payouts.filter((p) => p.status === "final" && p.expenseId).map((p) => p.expenseId!));
  const totals = consignorTotals(open, payouts, paid);
  const items = products.filter((p) => consign[p.id]?.active);
  const stockOf = (id: string | null) => items.filter((p) => !id || consign[p.id]!.consignorId === id).reduce((s, p) => s + Math.max(0, p.stockQty ?? 0), 0);
  const sum = (k: "owed" | "forPayment") => Object.values(totals).reduce((s, t) => s + t[k], 0);
  const forPayN = payouts.filter((p) => payoutState(p, paid) === "for_payment").length;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), hit = (s: string) => words.every((w) => s.toLowerCase().includes(w));
  const close = () => setSheet(null);
  const pick = (v: View) => { setView(v); setQ(""); };
  const openPay = (p: ConsignPayout) => setSheet(p.status === "draft" && edit && consignors.some((c) => c.id === p.consignorId) ? { pay: p } : { view: p });

  const sc = stmt ? consignors.find((x) => x.id === stmt) : undefined;
  if (sc) return <div className="mx-auto max-w-4xl px-5 py-5"><Statement consignor={sc} payouts={payouts} paid={paid} onBack={() => setStmt(null)} /></div>;
  const c = cid ? consignors.find((x) => x.id === cid) : undefined;
  if (c) return (
    <div className="mx-auto max-w-4xl px-5 py-5">
      <ConsignorView consignor={c} moves30={moves30} open={open} payouts={payouts} paid={paid} edit={edit} expensesOn={expensesOn} onBack={() => setCid(null)} onStatement={() => setStmt(c.id)} />
    </div>
  );
  const cell = "num w-24 text-right";
  return (
    <div className="mx-auto max-w-4xl px-5 py-5">
      <div className="mb-4 overflow-x-auto"><Segmented label="Consignment view" value={view} onChange={pick} options={[["cons", "Consignors"], ["items", "Items"], ["moves", "Stock moves"], ["pays", "Payouts"]]} /></div>
      {view === "cons" ? <>
        <Kpis items={[["Owed, no payout yet", peso(sum("owed"))], ["For payment", peso(sum("forPayment")), forPayN ? `${forPayN} payout${forPayN === 1 ? "" : "s"} not yet paid${expensesOn ? " in Expenses" : ""}` : undefined],
          ["Stock in the venue", `${stockOf(null)} item${stockOf(null) === 1 ? "" : "s"}`, `${peso(items.reduce((s, p) => s + Math.max(0, p.stockQty ?? 0) * consign[p.id]!.cost, 0))} at consignor price`]]} />
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search consignor" aria-label="Search consignor" className={search} />
          {edit ? <Button className="ml-auto" onClick={() => setSheet("add")}><Icon name="person_add" />Add consignor</Button> : null}
        </div>
        <ul className={box}>
          <li className="hidden gap-3 px-4 py-2 text-[13px] text-muted sm:flex"><span className="flex-1">Consignor</span><span className={cell}>Sold, 30 days</span><span className={cell}>Owed</span><span className={cell}>For payment</span><span className={cell}>In stock</span><span className="w-11 sm:w-[124px]" /></li>
          {consignors.filter((x) => hit(`${x.name} ${x.contact ?? ""}`)).map((x) => { const t = totals[x.id], sold = moves30.filter((m) => m.consignorId === x.id).reduce((s, m) => s + (m.type === "sale" ? m.qty : m.type === "void" ? -m.qty : 0), 0); return (
            <li key={x.id} className="flex items-center pr-2"><button onClick={() => setCid(x.id)} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2 pl-4 text-left hover:bg-bg">
              <span className="min-w-0 flex-1"><b className={`block truncate font-medium ${x.active ? "" : "text-muted"}`}>{x.name}{x.active ? "" : ", inactive"}</b><span className="block truncate text-[13px] text-muted">{x.contact ?? ""}</span></span>
              <span className={`${cell} hidden sm:block`}>{sold}</span>
              <span className={cell}>{peso(t?.owed ?? 0)}<span className="block text-[12px] text-muted sm:hidden">owed</span></span>
              <span className={`${cell} hidden sm:block`}>{t?.forPayment ? peso(t.forPayment) : "—"}</span>
              <span className={`${cell} hidden sm:block`}>{stockOf(x.id)}</span>
            </button><Button variant="plain" aria-label={`Statement for ${x.name}`} className="ml-1 px-3" onClick={() => setStmt(x.id)}><Icon name="description" /><span className="hidden sm:inline">Statement</span></Button></li>); })}
          {!consignors.length ? <li className="p-8 text-center text-muted">No consignors yet.{edit ? " Add one to start." : ""}</li> : null}
        </ul>
      </> : view === "items" ? <>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search item" aria-label="Search item" className={search} />
          {edit ? <Button className="ml-auto" onClick={() => setSheet("mark")}><Icon name="add" />Mark a product consigned</Button> : null}
        </div>
        <ul className={box}>
          <li className="hidden gap-3 px-4 py-2 text-[13px] text-muted sm:flex"><span className="flex-1">Item</span><span className={cell}>Consignor price</span><span className={cell}>Selling price</span><span className={cell}>On hand</span></li>
          {items.filter((p) => hit(`${p.name} ${consign[p.id]!.consignorName}`)).sort((a, b) => a.name.localeCompare(b.name)).map((p) => (
            <li key={p.id}><button disabled={!edit} onClick={() => setSheet({ item: p })} className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left enabled:hover:bg-bg">
              <span className="min-w-0 flex-1"><b className="block truncate font-medium">{p.name}</b><span className="block truncate text-[13px] text-muted">{consign[p.id]!.consignorName}</span></span>
              <span className={cell}>{peso(consign[p.id]!.cost)}<span className="block text-[12px] text-muted sm:hidden">{p.stockQty ?? 0} on hand</span></span>
              <span className={`${cell} hidden text-muted sm:block`}>{peso(p.price)}</span>
              <span className={`${cell} hidden sm:block`}>{p.stockQty ?? 0}</span>
            </button></li>))}
          {!items.length ? <li className="p-8 text-center text-muted">No consigned items yet.{edit ? " Mark a product consigned to start." : ""}</li> : null}
        </ul>
      </> : view === "moves" ? <>
        {edit && items.length ? <div className="mb-3 flex flex-wrap gap-2">
          <Button variant="tinted" onClick={() => setSheet("pullout")}><Icon name="keyboard_return" />Pull-out</Button>
          <Button variant="tinted" onClick={() => setSheet("damage")}><Icon name="report" />Damaged or lost</Button>
        </div> : null}
        <MoveList moves={moves30} all />
      </> : <PayoutList payouts={payouts} paid={paid} all onOpen={openPay} />}
      {sheet === "add" ? <ConsignorSheet ex={null} onClose={close} />
        : sheet === "mark" ? <MarkSheet openMoves={open} onClose={close} />
        : sheet === "pullout" || sheet === "damage" ? <StockSheet type={sheet} onClose={close} />
        : sheet && "item" in sheet ? <MarkSheet item={sheet.item} openMoves={open} onClose={close} />
        : sheet && "pay" in sheet ? <PayoutSheet consignor={consignors.find((x) => x.id === sheet.pay.consignorId)!} ex={sheet.pay} open={open} expensesOn={expensesOn} onClose={close} />
        : sheet && "view" in sheet ? <PayoutDetail p={sheet.view} paid={paid} edit={edit} expensesOn={expensesOn} onClose={close} /> : null}
    </div>
  );
}
