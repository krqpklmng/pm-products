import { useState } from "react";
import { mergeAccounts, peso, searchAccounts, type Account } from "@pm/shared";
import { Banner, Button, Icon, Sheet, toast } from "@pm/ui";
import { useLive } from "@/data/live";
import { mergeInto } from "@/data/mergeWrites";
import { useSession } from "@/stores/session";

const info = (c: Account) => [c.reclubHandle ? `@${c.reclubHandle}` : c.reclubName, c.phone, c.memberId, `Balance ${peso(c.balance ?? 0)}`, (c.credit ?? 0) > 0 ? `Credit ${peso(c.credit!)}` : null].filter(Boolean).join(", ");

/** Combine two accounts of the same person. Managers only: the second one is removed. */
export function MergeSheet({ first, second, onClose, onMerged }: { first?: Account | null; second?: Account | null; onClose: () => void; onMerged: (id: string) => void }) {
  const role = useSession((s) => s.claims?.r ?? ""), owner = role === "owner" || role === "superadmin";
  const customers = useLive((s) => s.customers);
  const [aId, setA] = useState(first?.id ?? null), [bId, setB] = useState<string | null>(second?.id ?? null);
  const [busy, setBusy] = useState(false);
  const a = customers.find((c) => c.id === aId) ?? null, b = customers.find((c) => c.id === bId) ?? null;
  const m = a && b ? mergeAccounts(a, b, owner) : null;

  async function go() {
    if (!a || !b || !window.confirm(`Merge "${b.name}" into "${a.name}"? "${b.name}" is removed and this can't be undone.`)) return;
    setBusy(true);
    try { const n = await mergeInto(a, b, owner); toast(`${b.name} is now part of ${a.name}${n ? `, ${n} record${n > 1 ? "s" : ""} moved` : ""}`); onMerged(a.id); }
    catch (e) { setBusy(false); toast(`Not merged: ${(e as Error).message}. Both accounts are still here. Try again.`, "error"); }
  }
  return (
    <Sheet open onClose={() => { if (!busy) onClose(); }} title="Merge accounts" footer={<><Button variant="plain" disabled={busy} onClick={onClose}>Cancel</Button><Button variant="danger" busy={busy} disabled={!m} onClick={() => void go()}>{a && b ? `Merge into ${a.name}` : "Merge accounts"}</Button></>}>
      <div className="space-y-4">
        <p className="text-muted">Combine two accounts of the same person.</p>
        <Pick label="Keep this account" hint="Its name and details stay." value={a} not={bId} disabled={busy} onPick={setA} />
        {a && b ? <button disabled={busy} onClick={() => { setA(bId); setB(aId); }} className="mx-auto flex min-h-11 items-center gap-2 font-semibold text-accent"><Icon name="swap_vert" />Swap</button> : null}
        <Pick label="Merge into it and remove" hint="Its records move to the account above." value={b} not={aId} disabled={busy} onPick={setB} />
        {m && a && b ? (
          <div className="space-y-3">
            <dl className="divide-y divide-line rounded-[var(--radius-card)] border border-border px-3.5 text-[15px]">
              {([["Account kept", a.name], ["New balance", peso(m.update.balance as number)], ["New credit", peso(m.update.credit as number)], ["Credit limit", peso((m.update.creditLimit as number | undefined) ?? a.creditLimit ?? 0)], ...(m.copied.length ? [[`Copied from ${b.name}`, m.copied.join(", ")]] : []),
                ...(m.membership ? [["Membership", m.membership === "copied" ? `${b.memberId}, copied` : `${a.memberId}, until ${m.update.expiresOn}`]] : [])] as [string, string][]).map(([k, v]) => <div key={k} className="flex min-h-11 items-center justify-between gap-4 py-1.5"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}
            </dl>
            {a.memberId && b.memberId ? <Banner kind="warn" icon="card_membership">Both are members. {b.memberId} is no longer used; {a.memberId} stays.</Banner> : null}
            <Banner kind="warn" icon="warning">All orders, payments, bookings, memberships and Open Play records of {b.name} move to {a.name}. Then {b.name} is removed. This can't be undone.</Banner>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}

function Pick({ label, hint, value, not, disabled, onPick }: { label: string; hint: string; value: Account | null; not: string | null; disabled: boolean; onPick: (id: string | null) => void }) {
  const customers = useLive((s) => s.customers);
  const [q, setQ] = useState("");
  const list = searchAccounts(customers.filter((c) => c.id !== not), q, 5);
  return (
    <section>
      <h3 className="font-semibold">{label}</h3>
      <p className="mb-2 text-[13px] text-muted">{hint}</p>
      <div className="overflow-hidden rounded-[var(--radius-card)] border border-line">
        {value ? (
          <div className="flex min-h-14 items-center gap-3 px-3.5 py-2">
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{value.name}</span><span className="block text-[13px] text-muted">{info(value)}</span></span>
            <button disabled={disabled} onClick={() => { setQ(""); onPick(null); }} className="min-h-11 px-2 font-semibold text-accent">Change</button>
          </div>
        ) : (<>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, Reclub or phone" aria-label={label} autoComplete="off" className="min-h-12 w-full bg-fill px-3.5 outline-none ring-inset ring-accent focus:ring-2" />
          {list.map((c) => <button key={c.id} onClick={() => onPick(c.id)} className="block min-h-[52px] w-full border-t border-line px-3.5 py-2 text-left hover:bg-fill"><span className="block truncate font-medium">{c.name}</span><span className="block text-[13px] text-muted">{info(c)}</span></button>)}
          {q.trim() && !list.length ? <p className="border-t border-line px-3.5 py-3 text-muted">No account matches.</p> : null}
        </>)}
      </div>
    </section>
  );
}
