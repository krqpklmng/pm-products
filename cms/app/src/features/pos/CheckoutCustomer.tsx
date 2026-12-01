import { useState } from "react";
import { CUSTOMER_SOURCES, isMobile, matchCustomer, type Account, type CustomerSource } from "@pm/shared";
import { Button, Field, Icon } from "@pm/ui";
import { useLive } from "@/data/live";
import { createLightAccount } from "@/data/accountWrites";
import { SameAsHint } from "@/features/accounts/SameAsHint";

/** Optional customer on a walk-in sale: find by mobile or name, or add them with where they heard about us. */
export function CheckoutCustomer({ linked, onLink, startOpen }: { linked: Account | null; onLink: (id: string | null) => void; startOpen: boolean }) {
  const customers = useLive((s) => s.customers);
  const [open, setOpen] = useState(startOpen), [q, setQ] = useState(""), [adding, setAdding] = useState(false);
  const [name, setName] = useState(""), [phone, setPhone] = useState(""), [src, setSrc] = useState<CustomerSource | null>(null);
  const m = matchCustomer(q, customers), opts = m.options.map((id) => customers.find((c) => c.id === id)!).filter(Boolean);
  const isPhone = (t: string) => /^[\d\s+()-]+$/.test(t.trim());

  if (linked) return (
    <div className="grid gap-2">
      <div className="flex min-h-11 items-center justify-between gap-3 rounded-[var(--radius-field)] bg-fill px-4">
        <p><span className="font-medium">{linked.name}</span><span className="text-muted">, linked</span></p>
        <button className="min-h-11 font-semibold text-accent" onClick={() => { onLink(null); setQ(""); setOpen(true); }}>Change</button>
      </div>
      <SameAsHint account={linked} onUse={onLink} />
    </div>
  );
  if (!open) return <button onClick={() => setOpen(true)} className="flex min-h-11 items-center gap-2 font-medium text-accent"><Icon name="person_add" />Add a name or phone</button>;
  if (adding) {
    // the number may already belong to someone: link them rather than make a second account
    const dupId = isMobile(phone) ? matchCustomer(phone, customers).exact : null, dup = dupId ? customers.find((c) => c.id === dupId) ?? null : null;
    const ok = !dup && name.trim().length > 0 && (!phone.trim() || isMobile(phone));
    return (
      <div className="grid gap-3 rounded-[var(--radius-card)] border border-line p-4">
        <p className="font-semibold">New customer</p>
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <Field label="Mobile (optional)" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} hint={phone.trim() && !isMobile(phone) ? "Enter an 11-digit mobile number, like 0917 123 4567." : undefined} />
        {dup ? <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-field)] bg-accent-soft px-4 py-2.5"><span>{dup.name} has this number.</span>
          <Button variant="tinted" onClick={() => { onLink(dup.id); setAdding(false); setQ(""); }}>Link {dup.name}</Button></div> : null}
        <div role="radiogroup" aria-label="How did they hear about us?">
          <p className="mb-2 text-sm font-medium text-muted">How did they hear about us?</p>
          <div className="flex flex-wrap gap-1.5">{CUSTOMER_SOURCES.map((s) => <button key={s} role="radio" aria-checked={src === s} onClick={() => setSrc(src === s ? null : s)} className={`min-h-10 rounded-full px-3 text-[14px] ${src === s ? "bg-ink text-white" : "bg-fill"}`}>{s}</button>)}</div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="plain" onClick={() => setAdding(false)}>Back</Button>
          <Button disabled={!ok} onClick={() => { onLink(createLightAccount({ name, phone: phone.trim() || null, source: src })); setAdding(false); setQ(""); }}>Save customer</Button>
        </div>
      </div>
    );
  }
  return (
    <div className="grid gap-2">
      <Field label="Customer (optional)" value={q} placeholder="Name or mobile number" onChange={(e) => {
        const v = e.target.value, x = matchCustomer(v, customers);
        setQ(v);
        if (x.exact) onLink(x.exact);
      }} />
      {isPhone(q) && isMobile(q) && !m.exact ? <p className="text-[14px] text-muted">No account has this number.</p> : null}
      <div className="flex flex-wrap gap-1.5">
        {opts.map((c) => <button key={c.id} onClick={() => onLink(c.id)} className="min-h-10 rounded-full bg-fill px-3 text-[14px]">{c.name}</button>)}
        {q.trim() ? <button onClick={() => { setName(isPhone(q) ? "" : q.trim()); setPhone(isPhone(q) ? q.trim() : ""); setSrc(null); setAdding(true); }} className="inline-flex min-h-10 items-center gap-1 rounded-full px-3 text-[14px] font-medium text-accent"><Icon name="add" size={18} />Add as new</button> : null}
      </div>
    </div>
  );
}
