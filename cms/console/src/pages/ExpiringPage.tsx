import { useMemo, useState } from "react";
import { Link } from "react-router";
import { expiringSoon, type Client, type Product, type Subscription } from "@pm/shared";
import { Card, Icon, Segmented } from "@pm/ui";
import { Empty, Page } from "../components/Layout";
import { q, useCollection } from "../lib/data";
import { daysLeft, fmtDay } from "../lib/helpers";

export function ExpiringPage() {
  const [days, setDays] = useState<"7" | "14" | "30">("14");
  const clients = useCollection<Client>(q.clients());
  const subs = useCollection<Subscription>(q.subscriptionsAll());
  const products = useCollection<Product>(q.products());
  const rows = useMemo(() => {
    const now = Date.now();
    return subs.rows.flatMap((s) => {
      const clientId = s.path.split("/")[1]!;
      const c = clients.rows.find((x) => x.id === clientId);
      if (!c) return [];
      const prod = products.rows.find((p) => p.id === s.productId);
      return expiringSoon(s, now, Number(days)).map((e) => ({ ...e, client: c, product: prod?.name ?? s.productId, module: prod?.modules.find((m) => m.id === e.moduleId)?.name ?? e.moduleId }));
    }).sort((a, b) => a.expiresAt - b.expiresAt);
  }, [subs.rows, clients.rows, products.rows, days]);

  return (
    <Page title="Expiring soon" actions={<Segmented label="Window" value={days} onChange={setDays} options={[["7", "7 days"], ["14", "14 days"], ["30", "30 days"]]} />}>
      {rows.length === 0 && !subs.loading ? <Empty icon="event_available" title="Nothing expiring">No module expires in the next {days} days.</Empty> : (
        <Card className="divide-y divide-border overflow-hidden">
          {rows.map((r) => {
            const left = daysLeft(r.expiresAt);
            return (
              <Link key={r.client.id + r.moduleId + r.product} to={`/clients/${r.client.id}`} className="flex min-h-[56px] items-center gap-3 px-4 py-2 hover:bg-bg">
                <div className="min-w-0 flex-1"><p className="truncate font-medium">{r.client.name}</p><p className="truncate text-sm text-muted">{r.product}, {r.module}</p></div>
                <p className={`text-sm ${r.expired ? "text-danger" : "text-[#9A3412]"}`}>{r.expired ? `Expired ${fmtDay(r.expiresAt)}` : left <= 1 ? `Ends today` : `Ends ${fmtDay(r.expiresAt)}, ${left} days`}</p>
                <Icon name="chevron_right" className="text-muted" />
              </Link>
            );
          })}
        </Card>
      )}
    </Page>
  );
}
