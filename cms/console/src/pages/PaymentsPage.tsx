import { useMemo, useState } from "react";
import type { Client, Payment } from "@pm/shared";
import { Button, Card, Icon } from "@pm/ui";
import { Empty, Page } from "../components/Layout";
import { q, useCollection } from "../lib/data";
import { downloadCsv, fmtDate, fromIsoDay, todayIso } from "../lib/helpers";

const peso = (c: number) => "₱" + (c / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 });

export function PaymentsPage() {
  const [month, setMonth] = useState(todayIso().slice(0, 7));
  const [from, to] = useMemo(() => {
    const [y, m] = month.split("-").map(Number) as [number, number];
    const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
    return [fromIsoDay(`${month}-01`), fromIsoDay(`${next}-01`)];
  }, [month]);
  const pays = useCollection<Payment & { clientId?: string }>(q.paymentsAll(from, to), [from, to]);
  const clients = useCollection<Client>(q.clients());
  const cname = (id?: string) => clients.rows.find((c) => c.id === id)?.name ?? id ?? "—";
  const total = pays.rows.reduce((s, p) => s + p.amountCentavos, 0);

  return (
    <Page title="Payments" actions={<>
      <input type="month" aria-label="Month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none ring-accent focus:ring-2" />
      <Button variant="tinted" disabled={!pays.rows.length} onClick={() => downloadCsv(`payments-${month}.csv`, [["Date", "Client", "Product", "Amount (PHP)", "Method", "Reference", "Notes"], ...pays.rows.map((p) => [fmtDate(p.date), cname(p.clientId), p.productId, (p.amountCentavos / 100).toFixed(2), p.method, p.reference ?? "", p.notes ?? ""])])}><Icon name="download" />Export CSV</Button>
    </>}>
      {pays.error ? <p className="mb-4 text-danger">{pays.error.includes("index") ? "This list needs a Firestore index. Deploy firebase/licensing indexes (see docs/CMS.md)." : pays.error}</p> : null}
      <p className="mb-4 text-muted">{pays.rows.length} payments, <span className="font-semibold text-ink num">{peso(total)}</span> this month.</p>
      {pays.rows.length === 0 && !pays.loading ? <Empty icon="payments" title="No payments this month">Record payments from a client's page.</Empty> : (
        <Card className="divide-y divide-border overflow-hidden">
          {pays.rows.map((p) => (
            <div key={p.path} className="flex min-h-[52px] items-center gap-3 px-4 py-2">
              <div className="min-w-0 flex-1"><p className="truncate font-medium">{cname(p.clientId)}</p><p className="truncate text-sm text-muted">{p.productId}, {p.method}{p.reference ? `, ref ${p.reference}` : ""}</p></div>
              <p className="text-sm text-muted">{fmtDate(p.date)}</p>
              <p className="w-28 text-right font-medium num">{peso(p.amountCentavos)}</p>
            </div>
          ))}
        </Card>
      )}
    </Page>
  );
}
