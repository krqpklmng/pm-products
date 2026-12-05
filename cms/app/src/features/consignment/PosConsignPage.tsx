import { useState } from "react";
import { bySize } from "@pm/shared";
import { Button, Icon } from "@pm/ui";
import { useLive } from "@/data/live";
import { useTabLevel } from "@/lib/useTab";
import { StockSheet } from "./StockSheet";

/** POS Consignment: consigned items, their consignor and stock. Never shows prices or amounts owed. */
export function PosConsignPage() {
  const edit = useTabLevel("cons") === "edit";
  const { products, consign } = useLive();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const all = products.filter((p) => consign[p.id]?.active);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = all.filter((p) => words.every((w) => `${p.name} ${consign[p.id]!.consignorName}`.toLowerCase().includes(w))).sort((a, b) => (a.variant?.group ?? a.name).localeCompare(b.variant?.group ?? b.name) || bySize(a.variant?.label ?? "", b.variant?.label ?? ""));

  return (
    <div className="mx-auto max-w-3xl px-5 py-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search item or consignor" aria-label="Search item or consignor" className="min-h-11 min-w-0 flex-1 rounded-[var(--radius-field)] bg-fill px-3.5 outline-none ring-accent focus:ring-2 sm:max-w-xs" />
        {edit && all.length ? <Button className="ml-auto" onClick={() => setOpen(true)}><Icon name="add" />Record delivery</Button> : null}
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
        {list.map((p) => { const n = p.stockQty ?? 0; return (
          <li key={p.id} className="flex min-h-16 items-center gap-3 px-4 py-2">
            <span className="min-w-0 flex-1"><b className="block truncate font-medium">{p.name}</b><span className="block truncate text-[13px] text-muted">Consignor: {consign[p.id]!.consignorName}</span></span>
            <span className="text-right"><span className="num block font-semibold">{n} on hand</span>{n <= 1 ? <span className={`text-[13px] font-medium ${n <= 0 ? "text-danger" : "text-warn"}`}>{n <= 0 ? "Out" : "Low"}</span> : null}</span>
          </li>); })}
        {!list.length ? <li className="p-8 text-center text-muted">{all.length ? "No items match. Clear the search." : "No consigned items yet. A manager adds them in Admin › Consignment."}</li> : null}
      </ul>
      {open ? <StockSheet type="delivery" onClose={() => setOpen(false)} /> : null}
    </div>
  );
}
