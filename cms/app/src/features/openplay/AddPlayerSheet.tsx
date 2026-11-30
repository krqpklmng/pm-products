import { useMemo, useState } from "react";
import { searchAccounts, type Account } from "@pm/shared";
import { Button, Field, Sheet } from "@pm/ui";
import { useLive } from "@/data/live";
import { addManual } from "@/data/opWrites";

/** Walk-ins who aren't on the Reclub list. */
export function AddPlayerSheet({ session, onClose }: { session: string; onClose: () => void }) {
  const customers = useLive((s) => s.customers);
  const [name, setName] = useState("");
  const [acct, setAcct] = useState<Account | null>(null);
  const sug = useMemo(() => (acct ? [] : searchAccounts(customers, name, 5)), [acct, customers, name]);
  const nm = acct?.name ?? name.trim();
  return (
    <Sheet open onClose={onClose} title="Add player"
      footer={<Button className="w-full" disabled={!nm} onClick={() => { addManual(session, nm, acct?.id ?? null); onClose(); }}>Add {nm || "player"}</Button>}>
      <Field label="Name" value={acct ? acct.name : name} autoFocus autoComplete="off" onChange={(e) => { setAcct(null); setName(e.target.value); }}
        hint={acct ? "Linked to this account." : "Type a new name, or pick an existing account below."} />
      {sug.length ? (
        <div className="mt-3 divide-y divide-line rounded-[var(--radius-card)] border border-border">
          {sug.map((c) => (
            <button key={c.id} onClick={() => setAcct(c)} className="flex min-h-12 w-full items-center gap-2 px-3.5 text-left hover:bg-fill">
              <span className="font-medium">{c.name}</span><span className="truncate text-[13px] text-muted">{c.reclubName || c.nickname || c.phone || ""}</span>
            </button>
          ))}
        </div>
      ) : null}
    </Sheet>
  );
}
