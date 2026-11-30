import { useState } from "react";
import { query, where } from "firebase/firestore";
import { peso, todayISO } from "@pm/shared";
import { Card, Icon, Sheet } from "@pm/ui";
import { col, useLive, type Shift } from "@/data/live";
import { useLiveQuery } from "@/data/useQuery";
import { AdminPage } from "./AdminPage";

const k = (iso: string) => iso.replaceAll("-", "");
const LABELS: [string, string][] = [["ordersCount", "Orders"], ["cashSales", "Cash sales"], ["gcashMayaSales", "GCash / Maya sales"], ["chargedSales", "Charged (unpaid)"], ["creditSales", "Paid with account credit"], ["cashSettlements", "Account payments, cash"], ["gcashMayaSettlements", "Account payments, GCash / Maya"], ["cashDues", "Dues, cash"], ["cashReversals", "Reversals, cash"], ["cashPayouts", "Cash paid out"], ["discountsTotal", "Discounts"], ["voidsCount", "Voids"]];

export default function ShiftsPage() {
  const tenant = useLive((s) => s.tenant)!;
  const monthStart = todayISO().slice(0, 8) + "01";
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(todayISO());
  const [open, setOpen] = useState<(Shift & { id: string }) | null>(null);
  const rows = useLiveQuery<Shift>(query(col(tenant, "shifts"), where("dateKey", ">=", k(from)), where("dateKey", "<=", k(to))), [tenant, from, to]);
  const list = [...rows.rows].sort((a, b) => (b.openedAt?.toMillis() ?? 0) - (a.openedAt?.toMillis() ?? 0));
  const t = (x?: { toMillis(): number } | null) => (x ? new Date(x.toMillis()).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
  return (
    <AdminPage>
      <div className="flex items-center gap-2">
        <input type="date" aria-label="From" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none ring-accent focus:ring-2" />
        <span className="text-muted">to</span>
        <input type="date" aria-label="To" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none ring-accent focus:ring-2" />
      </div>
      {rows.error ? <p className="text-danger">{rows.error}</p> : null}
      {!rows.loading && !list.length ? <p className="py-10 text-center text-muted">No shifts on these dates.</p> : (
        <Card className="divide-y divide-border overflow-hidden">
          {list.map((s) => (
            <button key={s.id} onClick={() => setOpen(s)} className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-bg">
              <div className="min-w-0 flex-1"><p className="font-medium">{t(s.openedAt)}{s.closedAt ? ` to ${new Date(s.closedAt.toMillis()).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" })}` : ""}</p><p className="text-sm text-muted">{s.openedByName ?? "Staff"}{s.deviceCode ? `, device ${s.deviceCode}` : ""}</p></div>
              {s.status === "open" ? <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[13px] font-semibold text-accent">Open</span>
                : <span className={`font-medium num ${s.variance ? "text-danger" : "text-accent"}`}>{s.variance ? `${s.variance > 0 ? "Over" : "Short"} ${peso(Math.abs(s.variance))}` : "Balanced"}</span>}
              <Icon name="chevron_right" className="text-muted" />
            </button>
          ))}
        </Card>
      )}
      <Sheet open={!!open} onClose={() => setOpen(null)} title="Shift report">
        {open ? (
          <div id="receipt">
            {[["Opened", t(open.openedAt)], ["Closed", t(open.closedAt)], ["Opening cash", peso(open.openingCash)],
              ...(open.totals ? LABELS.filter(([key]) => (open.totals![key] ?? 0) !== 0 || key === "ordersCount").map(([key, l]) => [l, key.endsWith("Count") ? String(open.totals![key]) : peso(open.totals![key] ?? 0)]) : []),
              ...(open.status === "closed" ? [["Expected cash", peso(open.expectedCash ?? 0)], ["Counted cash", peso(open.countedCash ?? 0)], ["Difference", peso(open.variance ?? 0)]] : [["Status", "Still open"]])]
              .map(([a, b]) => <div key={a} className="flex min-h-10 items-center justify-between border-b border-border last:border-0"><span>{a}</span><span className="font-medium num">{b}</span></div>)}
            {open.varianceNote ? <p className="mt-3 text-sm text-muted">Note: {open.varianceNote}</p> : null}
          </div>
        ) : null}
      </Sheet>
    </AdminPage>
  );
}
