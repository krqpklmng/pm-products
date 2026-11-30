import { useEffect, useState } from "react";
import { onValue, ref } from "firebase/database";
import type { Client } from "@pm/shared";
import { Banner, Card } from "@pm/ui";
import { Page } from "../components/Layout";
import { rtdb } from "../firebase";
import { API_BASE } from "../env";
import { q, useCollection } from "../lib/data";
import { countSessions } from "../lib/helpers";

const SPARK_MAX = 100;

export function SystemPage() {
  const [live, setLive] = useState<{ total: number; byTenant: Record<string, number> } | null>(null);
  const [rtdbError, setRtdbError] = useState("");
  const [worker, setWorker] = useState<"checking" | "ok" | "down">("checking");
  const clients = useCollection<Client>(q.clients());
  useEffect(() => {
    try {
      return onValue(ref(rtdb(), "sessions"), (s) => setLive(countSessions(s.val())), (e) => setRtdbError(e.message));
    } catch (e) { setRtdbError((e as Error).message); }
  }, []);
  useEffect(() => { fetch(API_BASE + "/").then((r) => setWorker(r.ok ? "ok" : "down")).catch(() => setWorker("down")); }, []);
  const pct = live ? Math.min(100, (live.total / SPARK_MAX) * 100) : 0;

  return (
    <Page title="Devices & system">
      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="p-5">
          <p className="text-sm text-muted">Devices signed in now, all clients</p>
          <p className="mt-1 text-[34px] font-semibold tracking-tight num">{live?.total ?? "—"}<span className="text-lg font-normal text-muted"> of {SPARK_MAX}</span></p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-fill" role="meter" aria-valuemin={0} aria-valuemax={SPARK_MAX} aria-valuenow={live?.total ?? 0} aria-label="Device connections used">
            <div className={`h-full rounded-full ${pct >= 80 ? "bg-danger" : "bg-accent"}`} style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-[13px] text-muted">The free Firebase plan allows {SPARK_MAX} live connections. Upgrade only the licensing project to Blaze before you reach it.</p>
        </Card>
        <Card className="p-5">
          <p className="text-sm text-muted">Platform Worker</p>
          <p className={`mt-1 text-[22px] font-semibold ${worker === "ok" ? "text-accent" : worker === "down" ? "text-danger" : ""}`}>{worker === "ok" ? "Online" : worker === "down" ? "Not reachable" : "Checking"}</p>
          <p className="mt-2 break-all text-[13px] text-muted">{API_BASE || "VITE_API_BASE is not set"}</p>
        </Card>
      </div>
      {live && live.total >= 80 ? <div className="mt-4"><Banner kind="danger" icon="warning">You're at {live.total} of {SPARK_MAX} device connections. New devices will fail to connect past {SPARK_MAX}.</Banner></div> : null}
      {rtdbError ? <div className="mt-4"><Banner kind="warn">Can't read live devices: {rtdbError}</Banner></div> : null}
      <h2 className="mb-3 mt-8 text-lg font-semibold">By client</h2>
      <Card className="divide-y divide-border overflow-hidden">
        {clients.rows.map((c) => (
          <div key={c.id} className="flex min-h-[52px] items-center justify-between px-4"><span>{c.name}</span><span className="num text-muted">{live?.byTenant[c.slug] ?? 0} live</span></div>
        ))}
      </Card>
    </Page>
  );
}
