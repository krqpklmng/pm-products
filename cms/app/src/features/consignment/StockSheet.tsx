import { useState } from "react";
import { moveAmount, peso, todayISO, type Consignor } from "@pm/shared";
import { Banner, Button, Field, Icon, Select, Sheet, toast } from "@pm/ui";
import { useLive } from "@/data/live";
import { recordStock } from "@/data/consignWrites";

type Kind = "delivery" | "pullout" | "damage";
const TITLE: Record<Kind, string> = { delivery: "Record delivery", pullout: "Pull-out", damage: "Damaged or lost" };
const DONE: Record<Kind, string> = { delivery: "Delivery saved", pullout: "Pull-out recorded", damage: "Damage recorded" };

/** Delivery, pull-out or damage for one consignor's items. Amounts show only for damage (admin only). */
export function StockSheet({ type, consignor, onClose }: { type: Kind; consignor?: Consignor; onClose: () => void }) {
  const { products, consign, consignors } = useLive();
  const mine = (cid: string) => products.filter((p) => consign[p.id]?.active && consign[p.id]!.consignorId === cid).sort((a, b) => a.name.localeCompare(b.name));
  const opts = consignors.filter((c) => c.id === consignor?.id || (c.active && mine(c.id).length));
  const [pick, setCid] = useState(consignor?.id ?? "");
  const cid = pick || opts[0]?.id || ""; // consignors may load after mount
  const items = mine(cid);
  const [date, setDate] = useState(todayISO());
  const [picked, setRows] = useState<{ pid: string; qty: string }[] | null>(null);
  const rows = picked ?? (items[0] ? [{ pid: items[0].id, qty: "" }] : []);
  const [why, setWhy] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const lines = rows.map((r) => ({ product: products.find((p) => p.id === r.pid)!, qty: parseInt(r.qty, 10) || 0 })).filter((l) => l.product);
  const n = lines.reduce((s, l) => s + l.qty, 0);
  const owe = lines.reduce((s, l) => s + moveAmount("damage", l.qty, consign[l.product.id]?.cost ?? 0), 0);
  const free = items.find((p) => !rows.some((r) => r.pid === p.id));
  const set = (k: number, v: Partial<{ pid: string; qty: string }>) => { setRows(rows.map((r, j) => (j === k ? { ...r, ...v } : r))); setErr(""); };

  async function save() {
    const c = consignors.find((x) => x.id === cid);
    if (!c) return setErr("Pick a consignor.");
    if (!date) return setErr("Pick the date.");
    if (type === "damage" && !why.trim()) return setErr("Say what happened.");
    try { setBusy(true); await recordStock(type, c, lines, why.trim() || null, date); toast(DONE[type]); onClose(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  const label = type === "damage" ? `Record, owe ${peso(owe)}` : `${type === "delivery" ? "Save delivery" : "Record pull-out"}, ${n} item${n === 1 ? "" : "s"}`;
  const inp = "min-h-11 w-full rounded-[var(--radius-field)] bg-fill px-3 outline-none ring-accent focus:ring-2";
  return (
    <Sheet open onClose={onClose} title={TITLE[type]} footer={<Button className="w-full" busy={busy} disabled={!opts.length} onClick={() => void save()}>{label}</Button>}>
      {!opts.length ? <p className="text-[15px] text-muted">No consigned items yet. A manager adds them in Admin › Consignment.</p> : (
        <div className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label="Consignor" value={cid} onChange={(e) => { const v = e.target.value, f = mine(v)[0]; setCid(v); setRows(f ? [{ pid: f.id, qty: "" }] : []); setErr(""); }}>
              {opts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <Field label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <section>
            <div className="mb-2 text-[13px] font-semibold text-muted">Items</div>
            <div className="grid gap-2">{rows.map((r, k) => { const p = products.find((x) => x.id === r.pid); return (
              <div key={k}>
                <div className="grid grid-cols-[1fr_72px_auto] items-center gap-2">
                  <select aria-label="Item" value={r.pid} onChange={(e) => set(k, { pid: e.target.value })} className={inp}>
                    {items.filter((x) => x.id === r.pid || !rows.some((o) => o.pid === x.id)).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                  <input aria-label={`Quantity of ${p?.name ?? "item"}`} inputMode="numeric" placeholder="Qty" value={r.qty} onChange={(e) => set(k, { qty: e.target.value.replace(/\D/g, "") })} className={`${inp} num text-center`} />
                  <button aria-label={`Remove ${p?.name ?? "item"}`} onClick={() => setRows(rows.filter((_, j) => j !== k))} className="grid size-11 place-items-center rounded-full text-muted hover:bg-fill"><Icon name="delete" size={20} /></button>
                </div>
                {type !== "delivery" && p ? <p className="mt-1 text-[13px] text-muted">{p.stockQty ?? 0} on hand</p> : null}
              </div>); })}
            </div>
            {free ? <Button variant="tinted" className="mt-2" onClick={() => setRows([...rows, { pid: free.id, qty: "" }])}><Icon name="add" />Add item</Button> : null}
          </section>
          {type === "damage" ? <Field label="What happened" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Torn on display" />
            : type === "pullout" ? <Field label="Reason (optional)" value={why} onChange={(e) => setWhy(e.target.value)} /> : null}
          {type === "damage" ? <Banner kind="warn">The venue pays for it. {peso(owe)} is added to what you owe {consignors.find((c) => c.id === cid)?.name}, and it shows on their statement.</Banner>
            : <Banner>Only this consignor's items are listed. A new item is added by a manager in Admin › Consignment › Items.</Banner>}
          {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
        </div>
      )}
    </Sheet>
  );
}
