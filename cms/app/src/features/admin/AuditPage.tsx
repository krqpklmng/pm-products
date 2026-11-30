import { useState } from "react";
import { limit, orderBy, query } from "firebase/firestore";
import { Card, Segmented } from "@pm/ui";
import { col, useLive } from "@/data/live";
import { useLiveQuery } from "@/data/useQuery";
import { AdminPage } from "./AdminPage";

interface Entry { type?: string; summary?: string; reason?: string | null; actorName?: string | null; actorId?: string; at?: { toMillis(): number } | null; deviceCode?: string }

export default function AuditPage() {
  const tenant = useLive((s) => s.tenant)!;
  const [type, setType] = useState<"all" | "money" | "menu" | "staff" | "settings">("all");
  const rows = useLiveQuery<Entry>(query(col(tenant, "auditLog"), orderBy("at", "desc"), limit(300)), [tenant]);
  const list = rows.rows.filter((r) => type === "all" || r.type === type);
  return (
    <AdminPage intro="The last 300 sensitive actions: voids, price changes, PINs, menu, staff and settings changes.">
      <Segmented label="Kind" value={type} onChange={setType} options={[["all", "All"], ["money", "Money"], ["menu", "Menu"], ["staff", "Staff"], ["settings", "Settings"]]} />
      {rows.error ? <p className="text-danger">{rows.error}</p> : null}
      <Card className="divide-y divide-border overflow-hidden">
        {list.map((r) => (
          <div key={r.id} className="px-4 py-3">
            <p className="font-medium">{r.summary ?? "—"}</p>
            <p className="text-sm text-muted">{[r.at ? new Date(r.at.toMillis()).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" }) : "Saving…", r.actorName ?? null, r.reason ? `Reason: ${r.reason}` : null].filter(Boolean).join(", ")}</p>
          </div>
        ))}
        {!rows.loading && !list.length ? <p className="p-4 text-muted">Nothing here yet.</p> : null}
      </Card>
    </AdminPage>
  );
}
