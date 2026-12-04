import { useMemo, useState } from "react";
import { ACCOUNT_TYPES, peso, PAY_SOURCES, restockTotals, todayISO, type PaySource } from "@pm/shared";
import { Banner, Button, Field, Icon, Segmented, Sheet, toast } from "@pm/ui";
import { useLive } from "@/data/live";
import { needsRef, payFromOf, useLedgerAccounts, type PayFrom } from "@/data/ledger";
import { paymentOf, saveRestock, type Restock, type RestockItem } from "@/data/invWrites";
import { fromCentavos, toCentavos } from "@/lib/money";

const REF: [string, string][] = [["DR", "DR"], ["SI", "SI"], ["OR", "OR"], ["PO", "PO"], ["None", "None"]];
const SRC_ICON: Record<PaySource, string> = { drawer: "point_of_sale", owner: "account_balance_wallet", gcash: "qr_code_2", bank: "account_balance" };

/** Paid from: the ledger's accounts when the Ledger is set up, else the four fixed sources. */
export function SourcePicker({ v, set }: { v: PayFrom | ""; set: (s: PayFrom) => void }) {
  const shift = useLive((s) => s.shift), accounts = useLedgerAccounts().filter((a) => a.active !== false);
  const opts: [PayFrom, string, string][] = accounts.length
    ? [...accounts.map((a): [PayFrom, string, string] => [a.id in PAY_SOURCES ? (a.id as PaySource) : `acc:${a.id}`, a.name, ACCOUNT_TYPES[a.type][1]]), ["owner", "Owner, not from an account", SRC_ICON.owner]]
    : (Object.keys(PAY_SOURCES) as PaySource[]).map((k) => [k, PAY_SOURCES[k], SRC_ICON[k]]);
  return (
    <>
      <div role="radiogroup" aria-label="Paid from" className="grid grid-cols-2 gap-2">
        {opts.map(([k, label, icon]) => (
          <button key={k} role="radio" aria-checked={v === k} onClick={() => set(k)} className={`flex min-h-12 items-center gap-2 rounded-[var(--radius-field)] border-2 px-3 text-left text-[14px] ${v === k ? "border-accent bg-accent-soft font-semibold text-accent" : "border-border"}`}>
            <Icon name={icon} size={20} />{label}
          </button>
        ))}
      </div>
      {v === "drawer" ? <p className={`mt-1.5 text-[13px] ${shift ? "text-muted" : "text-danger"}`}>{shift ? "Taken from the open shift's cash. It's subtracted from the expected cash at close." : "No shift open. Open a shift first, or pick another source."}</p> : null}
    </>
  );
}

/** New or edited restock: items with unit cost, other charges, payment (V1 rsSheet). */
export function RestockSheet({ ex, preId, onClose }: { ex: Restock | null; preId?: string; onClose: () => void }) {
  const { products, shift, consign } = useLive();
  const op = ex?.payment, lock = !!ex && op?.status === "paid" && op.source === "drawer" && op.shiftId !== shift?.id;
  const tracked = products.filter((p) => p.trackStock && p.type !== "package" && !consign[p.id]?.active);
  const pre = preId ? tracked.find((p) => p.id === preId) : null;
  const [date, setDate] = useState(ex?.date ?? todayISO());
  const [supplier, setSupplier] = useState(ex?.supplier ?? "");
  const [refType, setRefType] = useState(ex ? ex.refType ?? "None" : "DR");
  const [refNo, setRefNo] = useState(ex?.refNo ?? "");
  const [items, setItems] = useState<(RestockItem & { c: string })[]>(() => (ex?.items ?? (pre ? [{ productId: pre.id, name: pre.name, qty: 1, unitCost: pre.lastCost ?? 0 }] : [])).map((i) => ({ ...i, c: fromCentavos(i.unitCost) })));
  const [charges, setCharges] = useState<{ label: string; c: string }[]>(() => (ex?.charges ?? []).map((x) => ({ label: x.label, c: fromCentavos(x.amount) })));
  const [pay, setPay] = useState<"paid" | "unpaid">(op?.status ?? "paid");
  const [src, setSrc] = useState<PayFrom | "">(payFromOf(op));
  const [payRef, setPayRef] = useState(op?.refNo ?? "");
  const [note, setNote] = useState(ex?.note ?? "");
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const old = useMemo(() => Object.fromEntries((ex?.items ?? []).map((i) => [i.productId, i.qty])), [ex]);
  const sups = useMemo(() => [...new Set(products.map((p) => p.lastSupplier).filter(Boolean) as string[])].sort(), [products]);
  const parsed = items.map((i) => ({ ...i, unitCost: toCentavos(i.c) }));
  const ch = charges.map((c) => ({ label: c.label, amount: toCentavos(c.c) }));
  const T = restockTotals(parsed, ch);
  const sug = q.trim() ? tracked.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 6) : [];
  const add = (pid: string) => { const p = tracked.find((x) => x.id === pid)!; setItems((L) => L.some((i) => i.productId === pid) ? L.map((i) => (i.productId === pid ? { ...i, qty: i.qty + 1 } : i)) : [...L, { productId: p.id, name: p.name, qty: 1, unitCost: p.lastCost ?? 0, c: fromCentavos(p.lastCost ?? 0) }]); setQ(""); };

  async function save() {
    if (!date) return setErr("Pick the restock date.");
    if (!parsed.length) return setErr("Add at least one item.");
    const bad = parsed.find((i) => !(i.qty >= 1)); if (bad) return setErr(`Enter a quantity of at least 1 for ${bad.name}.`);
    const cs = ch.filter((c) => c.label.trim() || c.amount); if (cs.some((c) => !(c.amount > 0))) return setErr("Enter an amount for each other charge, or remove it.");
    if (!lock && pay === "paid" && !src) return setErr("Pick where the money came from.");
    try {
      const payment = lock ? op! : paymentOf(pay, src, payRef, T.total, op);
      setBusy(true); await saveRestock(ex, { date, supplier, refType, refNo, items: parsed, charges: cs, note, payment });
      toast(ex ? "Restock updated" : "Restock saved"); onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  const inp = "min-h-11 w-full rounded-[var(--radius-field)] bg-fill px-3 outline-none ring-accent focus:ring-2 disabled:opacity-60";
  return (
    <Sheet open onClose={onClose} title={ex ? "Edit restock" : "Restock"} footer={<Button className="w-full" busy={busy} onClick={() => void save()}>{ex ? "Save changes" : "Save restock"}, {peso(T.total)}</Button>}>
      <div className="grid gap-4">
        {lock ? <Banner icon="lock">Paid from a closed shift's drawer, so the amounts can't change.</Banner> : null}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <Field label="Supplier (optional)" list="sups" value={supplier} onChange={(e) => setSupplier(e.target.value)} />
          <datalist id="sups">{sups.map((s) => <option key={s} value={s} />)}</datalist>
        </div>
        <div><div className="mb-2 text-[13px] font-semibold text-muted">Reference</div><Segmented label="Reference type" value={refType} onChange={setRefType} options={REF} /></div>
        {refType !== "None" ? <Field label={`${refType} no.`} value={refNo} onChange={(e) => setRefNo(e.target.value)} /> : null}
        <section>
          <div className="mb-2 text-[13px] font-semibold text-muted">Items</div>
          <div className="grid gap-2">{items.map((i, k) => { const p = products.find((x) => x.id === i.productId), on = p?.stockQty ?? 0, after = on - (old[i.productId] ?? 0) + (i.qty || 0);
            return (
              <div key={i.productId} className="rounded-[var(--radius-field)] border border-border p-3">
                <div className="flex items-center gap-2"><b className="min-w-0 flex-1 truncate font-medium">{i.name}</b>{lock ? null : <button aria-label={`Remove ${i.name}`} onClick={() => setItems(items.filter((_, j) => j !== k))} className="grid size-9 place-items-center rounded-full text-muted hover:bg-fill"><Icon name="close" size={20} /></button>}</div>
                <div className="mt-2 grid grid-cols-[80px_1fr_auto] items-center gap-2">
                  <input aria-label={`Quantity of ${i.name}`} inputMode="numeric" disabled={lock} value={i.qty || ""} onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, qty: Math.max(0, parseInt(e.target.value, 10) || 0) } : x)))} className={`${inp} num text-center`} />
                  <label className="flex items-center gap-1"><span className="text-muted">₱</span><input aria-label={`Unit cost of ${i.name}`} inputMode="decimal" disabled={lock} value={i.c} onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, c: e.target.value } : x)))} className={`${inp} num`} /></label>
                  <span className="num w-24 text-right font-medium">{peso((i.qty || 0) * toCentavos(i.c))}</span>
                </div>
                <p className="mt-1.5 text-[13px] text-muted">On hand {on} → {after}{p?.lastCost != null ? `, last cost ${peso(p.lastCost)}` : ", first restock"}</p>
              </div>); })}
          </div>
          {lock ? null : (
            <div className="relative mt-2">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={items.length ? "Add another item" : "Search an item to add"} aria-label="Add item" className={inp} onKeyDown={(e) => { if (e.key === "Enter" && sug[0]) { e.preventDefault(); add(sug[0].id); } }} />
              {q.trim() ? <div className="mt-1 divide-y divide-line overflow-hidden rounded-[var(--radius-field)] border border-border">
                {sug.map((p) => <button key={p.id} onClick={() => add(p.id)} className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left hover:bg-fill"><b className="font-medium">{p.name}</b><span className="text-[13px] text-muted">On hand {p.stockQty ?? 0}</span></button>)}
                {!sug.length ? <p className="px-3 py-2.5 text-[14px] text-muted">No tracked item matches. Turn on Track stock in Menu.</p> : null}
              </div> : null}
            </div>
          )}
        </section>
        <section>
          <div className="mb-2 text-[13px] font-semibold text-muted">Other charges</div>
          {charges.map((c, k) => (
            <div key={k} className="mb-2 grid grid-cols-[1fr_120px_auto] items-center gap-2">
              <input aria-label="Charge name" disabled={lock} value={c.label} placeholder="Delivery fee" onChange={(e) => setCharges(charges.map((x, j) => (j === k ? { ...x, label: e.target.value } : x)))} className={inp} />
              <input aria-label="Charge amount" disabled={lock} inputMode="decimal" value={c.c} onChange={(e) => setCharges(charges.map((x, j) => (j === k ? { ...x, c: e.target.value } : x)))} className={`${inp} num`} />
              {lock ? <span /> : <button aria-label="Remove charge" onClick={() => setCharges(charges.filter((_, j) => j !== k))} className="grid size-9 place-items-center rounded-full text-muted hover:bg-fill"><Icon name="close" size={20} /></button>}
            </div>))}
          {lock ? null : <Button variant="tinted" onClick={() => setCharges([...charges, { label: charges.length ? "" : "Delivery fee", c: "" }])}><Icon name="add" />Add charge</Button>}
          <p className="mt-1.5 text-[13px] text-muted">Delivery, ice, parking. Counted as expenses, not added to item cost.</p>
        </section>
        <dl className="rounded-[var(--radius-card)] bg-bg p-3.5 text-[15px]">
          <div className="flex justify-between"><dt className="text-muted">Items cost</dt><dd className="num">{peso(T.itemsTotal)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Other charges</dt><dd className="num">{peso(T.chargesTotal)}</dd></div>
          <div className="mt-1 flex justify-between border-t border-line pt-1 font-semibold"><dt>Total</dt><dd className="num">{peso(T.total)}</dd></div>
        </dl>
        {lock ? null : (
          <section className="grid gap-3">
            <div><div className="mb-2 text-[13px] font-semibold text-muted">Payment</div><Segmented label="Payment" value={pay} onChange={setPay} options={[["paid", "Paid"], ["unpaid", "Not paid yet"]]} /></div>
            {pay === "paid" ? <SourcePicker v={src} set={setSrc} /> : <p className="text-[13px] text-muted">It shows under unpaid restocks until you record the payment.</p>}
            {pay === "paid" && needsRef(src) ? <Field label="Reference no. (optional)" value={payRef} onChange={(e) => setPayRef(e.target.value)} /> : null}
          </section>
        )}
        <Field label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
      </div>
    </Sheet>
  );
}
