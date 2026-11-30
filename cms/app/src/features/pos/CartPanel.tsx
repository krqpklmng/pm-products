import { useState } from "react";
import { discountAmount, lineTotal, peso, priceLines, savingsOf, searchAccounts, subtotal, todayISO, total, type Account } from "@pm/shared";
import { Button, Field, Icon, Select, Sheet } from "@pm/ui";
import { presets, useLive } from "@/data/live";
import { PinSheet } from "@/components/PinSheet";
import { toCentavos } from "@/lib/money";
import { useCart } from "./cartStore";
import { useMembershipOn, useModuleActive } from "@/lib/modules";

/** Cart totals with member prices applied for the picked account (membership on). */
export function useTotals() {
  const { items: raw, disc, cid } = useCart();
  const settings = useLive((s) => s.settings);
  const products = useLive((s) => s.products);
  const customers = useLive((s) => s.customers);
  const memOn = useMembershipOn();
  const account: Account | null = cid ? customers.find((c) => c.id === cid) ?? null : null;
  const items = priceLines(raw, products, memOn ? account : null, settings, todayISO());
  const p = presets(settings).find((x) => x.id === disc);
  const d = p ? { type: p.type, value: p.value, reason: p.label } : null;
  const sub = subtotal(items);
  return { items, discount: d, sub, discAmt: discountAmount(sub, d), due: total(items, d), account, savings: savingsOf(items) };
}

export function CartPanel({ readOnly, onPay }: { readOnly: boolean; onPay: () => void }) {
  const cart = useCart();
  const settings = useLive((s) => s.settings);
  const shift = useLive((s) => s.shift);
  const { items, sub, discAmt, due, discount, account, savings } = useTotals();
  const accLic = useModuleActive("accounts");
  const memLic = useModuleActive("membership");
  const accountsOn = accLic || memLic;
  const customers = useLive((s) => s.customers);
  const [sugOpen, setSugOpen] = useState(false);
  const sugs = accountsOn && sugOpen ? searchAccounts(customers, cart.cust, 6) : [];
  const [ovFor, setOvFor] = useState<string | null>(null);
  const [ovPrice, setOvPrice] = useState("");
  const [pinFor, setPinFor] = useState<{ id: string; price: number } | null>(null);
  const ovLine = items.find((l) => l.lineId === ovFor);
  const count = items.reduce((s, l) => s + l.qty, 0);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between px-5">
        <h2 className="text-lg font-semibold">Order{count ? <span className="ml-1.5 font-normal text-muted num">{count} {count === 1 ? "item" : "items"}</span> : null}</h2>
        {items.length && !readOnly ? <button onClick={() => { if (confirm("Clear this order?")) cart.clear(); }} className="grid size-11 place-items-center rounded-full text-muted hover:bg-fill" title="Clear order" aria-label="Clear order"><Icon name="delete_sweep" /></button> : null}
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-3">
        {items.length === 0 ? (
          <div className="grid h-full place-items-center px-6 text-center text-muted"><div><Icon name="shopping_bag" size={30} /><p className="mt-2">Tap an item to add it to the order.</p></div></div>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((l) => (
              <li key={l.lineId} className="flex gap-2 px-2 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium leading-snug">{l.name}</p>
                  {l.modifiers.length ? <p className="text-[13px] text-muted">{l.modifiers.map((m) => m.name).join(", ")}</p> : null}
                  {l.note ? <p className="text-[13px] text-accent">{l.note}</p> : null}
                  {l.plan && !account ? <p className="text-[13px] text-danger">Pick the customer's account below</p> : null}
                  <p className="mt-0.5 text-sm num">{peso(lineTotal(l))}{l.ov ? <s className="ml-1.5 text-muted">{peso((l.origPrice ?? 0) * l.qty)}</s> : null}{l.srp != null ? <><s className="ml-1.5 text-muted">{peso(l.srp * l.qty)}</s><span className="ml-1.5 rounded-full bg-accent-soft px-1.5 py-px text-[11px] font-semibold text-accent">Member</span></> : null}</p>
                </div>
                {readOnly ? <span className="self-center text-sm num text-muted">×{l.qty}</span> : (
                  <div className="flex items-center gap-0.5 self-center">
                    <button onClick={() => { setOvFor(l.lineId); setOvPrice(""); }} title="Change price" aria-label={`Change price of ${l.name}`} className="grid size-11 place-items-center rounded-full text-muted hover:bg-fill"><Icon name="edit" size={20} /></button>
                    <button onClick={() => cart.qty(l.lineId, l.qty - 1)} aria-label={`One less ${l.name}`} className="grid size-9 place-items-center rounded-full bg-fill"><Icon name={l.qty === 1 ? "delete" : "remove"} size={18} /></button>
                    <span className="w-7 text-center font-semibold num">{l.qty}</span>
                    <button onClick={() => cart.qty(l.lineId, l.qty + 1)} aria-label={`One more ${l.name}`} className="grid size-9 place-items-center rounded-full bg-accent-soft text-accent"><Icon name="add" size={18} /></button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="shrink-0 space-y-3 border-t border-line px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
        <div className="relative">
          <label htmlFor="cust" className="mb-1.5 block text-sm font-medium text-muted">Customer name (optional)</label>
          <input id="cust" value={cart.cust} onChange={(e) => { cart.setCust(e.target.value); setSugOpen(true); }} onFocus={() => setSugOpen(true)} onBlur={() => setTimeout(() => setSugOpen(false), 150)}
            disabled={readOnly} placeholder="Walk-in" autoComplete="off" role="combobox" aria-expanded={sugs.length > 0} aria-controls="cust-sugs"
            className={`min-h-12 w-full rounded-[var(--radius-field)] bg-fill px-3.5 text-[17px] outline-none ring-accent focus:ring-2 ${account ? "pr-24" : ""}`} />
          {account ? <span className="absolute bottom-3 right-3 rounded-full bg-accent-soft px-2 py-0.5 text-[12px] font-semibold text-accent">{account.memberId ?? "Account"}</span> : null}
          {sugs.length ? (
            <ul id="cust-sugs" role="listbox" className="absolute inset-x-0 bottom-full z-20 mb-1 max-h-64 overflow-auto rounded-[var(--radius-card)] border border-line bg-surface py-1 shadow-xl">
              {sugs.map((c) => (
                <li key={c.id} role="option" aria-selected={c.id === cart.cid}>
                  <button onMouseDown={(e) => e.preventDefault()} onClick={() => { cart.pickAccount(c.id, c.name); setSugOpen(false); }} className="flex min-h-11 w-full items-center justify-between gap-3 px-3.5 text-left hover:bg-fill">
                    <span className="min-w-0"><span className="block truncate font-medium">{c.name}</span><span className="block truncate text-[13px] text-muted">{[c.memberId, c.reclubHandle ? `@${c.reclubHandle}` : c.nickname].filter(Boolean).join(", ") || "Account"}</span></span>
                    {c.balance ? <span className="shrink-0 text-sm text-danger num">{peso(c.balance)}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <Select label="Discount" value={discount ? cart.disc : ""} onChange={(e) => cart.setDisc(e.target.value)} disabled={readOnly}>
          <option value="">None</option>
          {presets(settings).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </Select>
        <dl className="space-y-1 text-[15px]">
          <div className="flex justify-between text-muted"><dt>Subtotal</dt><dd className="num">{peso(sub)}</dd></div>
          {savings ? <div className="flex justify-between text-accent"><dt>Member savings</dt><dd className="num">−{peso(savings)}</dd></div> : null}
          {discAmt ? <div className="flex justify-between text-muted"><dt>{discount?.reason}</dt><dd className="num">−{peso(discAmt)}</dd></div> : null}
          <div className="flex justify-between pt-1 text-xl font-semibold"><dt>Total</dt><dd className="num">{peso(due)}</dd></div>
        </dl>
        <Button className="h-14 w-full text-[17px]" disabled={!items.length || readOnly} onClick={onPay}>
          {!shift ? "Open shift to take payment" : items.length ? `Take payment ${peso(due)}` : "Take payment"}
        </Button>
      </div>

      <Sheet open={!!ovLine} onClose={() => setOvFor(null)} title="Change price"
        footer={<><Button variant="plain" onClick={() => setOvFor(null)}>Cancel</Button><Button disabled={!(toCentavos(ovPrice) >= 0)} onClick={() => { setPinFor({ id: ovFor!, price: toCentavos(ovPrice) }); setOvFor(null); }}>Next</Button></>}>
        {ovLine ? <div className="space-y-4"><p className="text-muted">{ovLine.name}, now {peso(ovLine.unitPrice)} each.</p><Field label="New price each (₱)" inputMode="decimal" autoFocus value={ovPrice} onChange={(e) => setOvPrice(e.target.value)} hint="Use 0 to give it free. Needs today's PIN." /></div> : null}
      </Sheet>
      <PinSheet open={!!pinFor} title="Approve price change" detail={pinFor ? `New price ${peso(pinFor.price)} each.` : null} onClose={() => setPinFor(null)}
        onApproved={(reason) => { cart.override(pinFor!.id, pinFor!.price, reason); setPinFor(null); }} />
    </div>
  );
}
