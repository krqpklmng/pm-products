import { useState } from "react";
import { peso, searchAccounts, type Account } from "@pm/shared";
import { Icon } from "@pm/ui";
import { useLive } from "@/data/live";

/** Search an account by name, Reclub or phone; or start a new one. */
export function AccountPicker({ initial = "", onPick, onNew }: { initial?: string; onPick: (c: Account) => void; onNew: (name: string) => void }) {
  const customers = useLive((s) => s.customers);
  const [q, setQ] = useState(initial);
  const list = searchAccounts(customers, q, 6);
  return (
    <div className="overflow-hidden rounded-[var(--radius-card)] border border-line">
      <div className="flex items-center gap-2 border-b border-line px-3">
        <Icon name="person_search" className="text-muted" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, Reclub or phone" aria-label="Search account"
          onKeyDown={(e) => { if (e.key === "Enter") list[0] ? onPick(list[0]) : onNew(q.trim()); }}
          className="min-h-12 w-full bg-transparent outline-none" />
      </div>
      <ul className="divide-y divide-border">
        {list.map((c) => (
          <li key={c.id}>
            <button onClick={() => onPick(c)} className="flex min-h-[52px] w-full items-center gap-3 px-3 py-2 text-left hover:bg-fill">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft font-semibold text-accent">{c.name.slice(0, 1).toUpperCase()}</span>
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.name}</span><span className="block truncate text-[13px] text-muted">{[c.reclubHandle ? `@${c.reclubHandle}` : c.nickname, `Balance ${peso(c.balance ?? 0)}`, (c.credit ?? 0) > 0 ? `Credit ${peso(c.credit!)}` : null].filter(Boolean).join(", ")}</span></span>
            </button>
          </li>
        ))}
        {q.trim() && !list.length ? <li className="px-3 py-3 text-muted">No account matches.</li> : null}
        <li>
          <button onClick={() => onNew(q.trim())} className="flex min-h-12 w-full items-center gap-3 px-3 text-left font-medium text-accent hover:bg-fill">
            <Icon name="person_add" />{q.trim() ? `New account "${q.trim()}"` : "New account"}
          </button>
        </li>
      </ul>
    </div>
  );
}
