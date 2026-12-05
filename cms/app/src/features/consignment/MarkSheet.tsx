import { useState } from "react";
import { bySize, groupKey, OWED_TYPES, unmarkBlock, type ConsignMove, type MenuItem } from "@pm/shared";
import { Banner, Button, Field, Select, Sheet, toast } from "@pm/ui";
import { useLive } from "@/data/live";
import { markConsigned, setConsignCost, unmarkConsigned } from "@/data/consignWrites";
import { toCentavos } from "@/lib/money";

/** No item: mark a product consigned (opening-stock banner). With an item: change its consignor price or stop consigning it. */
export function MarkSheet({ item, openMoves, onClose }: { item?: MenuItem; openMoves: ConsignMove[]; onClose: () => void }) {
  const { products, consign, consignors } = useLive();
  const it = item ? consign[item.id] : undefined;
  const choices = products.filter((p) => p.active !== false && !consign[p.id]?.active && p.type !== "package").sort((a, b) => a.name.localeCompare(b.name));
  const active = consignors.filter((c) => c.active);
  const [pid, setPid] = useState(""), [cid, setCid] = useState("");
  const [price, setPrice] = useState(it ? String(it.cost / 100) : "");
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const p = item ?? products.find((x) => x.id === (pid || choices[0]?.id)), c = active.find((x) => x.id === (cid || active[0]?.id));
  const [all, setAll] = useState(true);
  const sibs = !item && p && groupKey(p) ? choices.filter((x) => groupKey(x) === groupKey(p)).sort((a, b) => bySize(a.variant!.label, b.variant!.label)) : [];
  const marking = sibs.length > 1 && all ? sibs : p ? [p] : [];
  const stock = item ? (p?.stockQty ?? 0) : marking.reduce((t, x) => t + Math.max(0, x.stockQty ?? 0), 0);
  const block = item ? unmarkBlock(stock, openMoves.filter((m) => m.productId === item.id && OWED_TYPES.includes(m.type)).length) : null;

  async function run(f: () => Promise<void>, done: string) {
    try { setBusy(true); await f(); toast(done); onClose(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  const cost = () => { const v = toCentavos(price); if (Number.isNaN(v)) throw new Error("Enter a valid consignor price."); return v; };
  function save() {
    if (item) return run(() => setConsignCost(item.id, item.name, cost()), "Consignor price saved");
    if (!p) return setErr("Pick a product.");
    if (!c) return setErr("Pick a consignor.");
    return run(() => markConsigned(marking, c, cost()), marking.length > 1 ? `${marking.length} items marked consigned` : "Marked consigned");
  }
  function unmark() {
    if (!item || !window.confirm(`Stop consigning ${item.name}? It becomes a regular product again. Past moves and payouts keep it.`)) return;
    void run(() => unmarkConsigned(item, openMoves.filter((m) => m.productId === item.id && OWED_TYPES.includes(m.type)).length), "No longer consigned");
  }

  const canMark = !!item || (choices.length > 0 && active.length > 0);
  return (
    <Sheet open onClose={onClose} title={item ? item.name : "Mark a product consigned"} footer={<div className="grid w-full gap-2">
      <Button className="w-full" busy={busy} disabled={!canMark} onClick={() => void save()}>{item ? "Save price" : marking.length > 1 ? `Mark ${marking.length} items consigned` : "Mark consigned"}</Button>
      {item ? <Button variant="plain" className="w-full !text-danger" disabled={busy || !!block} onClick={unmark}>Stop consigning</Button> : null}
    </div>}>
      <div className="grid gap-4">
        {!item && !active.length ? <Banner kind="warn">Add a consignor first, in the Consignors view.</Banner> : null}
        {!item && active.length && !choices.length ? <Banner kind="warn">Every product is already consigned. New items are added in Menu first.</Banner> : null}
        {item ? <p className="text-[15px] text-muted">From {it?.consignorName}. {stock} on hand.</p> : <>
          <Select label="Product" hint="New items are added in Menu first." value={p?.id ?? ""} onChange={(e) => { setPid(e.target.value); setErr(""); }}>
            {choices.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
          <Select label="Consignor" value={c?.id ?? ""} onChange={(e) => { setCid(e.target.value); setErr(""); }}>
            {active.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
        </>}
        {sibs.length > 1 ? <label className="flex min-h-11 items-start gap-2.5 rounded-[var(--radius-card)] bg-bg p-3"><input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--color-accent)]" checked={all} onChange={(e) => setAll(e.target.checked)} />
          <span>Mark all {sibs.length} sizes<span className="block text-sm text-muted">{sibs.map((x) => x.variant!.label).join(", ")} at the same consignor price. You can change one size's price later.</span></span></label> : null}
        <Field label="Consignor price" inputMode="decimal" className="num" value={price} placeholder="₱0" onChange={(e) => { setPrice(e.target.value); setErr(""); }} hint="What you owe for each one sold. Discounts don't change it." />
        {!item && p && c && stock > 0 ? <Banner icon="inventory_2">{marking.length > 1 ? `These sizes have ${stock}` : `This product has ${stock}`} in stock. They'll be recorded as opening stock from {c.name}.</Banner> : null}
        {block ? <Banner kind="warn">{block}</Banner> : null}
        {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
      </div>
    </Sheet>
  );
}
