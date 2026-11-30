import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { ownerRange, storeRows, todayISO, type OwnerPreset } from "@pm/shared";
import { Banner, Button, Icon } from "@pm/ui";
import { useOwnerData } from "@/data/ownerData";
import { useInvestorData } from "@/data/investorData";
import { rebuildMonths } from "@/data/reports";
import { useLive } from "@/data/live";
import { fmtRange, fmtYearAgo, Skeleton } from "../parts";
import { ExportPdf, PrintHeader } from "../ExportPdf";
import { Busiest, Lost } from "./CourtCards";
import { Coaches, OpenPlayQueue, Players, Staff, Store, WinBack } from "./PeopleCards";
import { Findings, findingsOf, HowPay, ProfitCard, Streams, TopNumbers } from "./MoneyCards";

const PRE: [OwnerPreset, string][] = [["today", "Today"], ["week", "This week"], ["month", "This month"], ["last", "Last month"], ["90", "Last 90 days"], ["custom", "Custom"]];
const field = "min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none";

/** Business Owner tab: how the venue is doing for one range, compared with the period before and last year. */
export default function OwnerView() {
  const [q, setQ] = useSearchParams(), today = todayISO();
  const p = (PRE.find(([k]) => k === q.get("r"))?.[0] ?? "month") as OwnerPreset;
  const r = useMemo(() => ownerRange(p, today, { from: q.get("from") ?? today, to: q.get("to") ?? today }), [p, today, q]);
  const set = (patch: Record<string, string | null>) => { const n = new URLSearchParams(q); for (const [k, v] of Object.entries(patch)) if (v == null) n.delete(k); else n.set(k, v); setQ(n, { replace: true }); };
  const [tick, setTick] = useState(0), [busy, setBusy] = useState<number | null>(null);
  const { data, left, error } = useOwnerData(r, tick), inv = useInvestorData(), tenant = useLive((s) => s.tenant), products = useLive((s) => s.products);
  const costs = { assets: inv.assets, loans: inv.loans, taxes: inv.taxes }, goals = inv.goals;
  const store = useMemo(() => (data ? storeRows(products as never, data.orders30) : null), [data, products]);
  const rebuild = async () => { if (!tenant || !data) return; setBusy(0); try { await rebuildMonths(tenant, data.span.from, r.to, setBusy); setTick((x) => x + 1); } catch { /* the reload shows the error */ setTick((x) => x + 1); } finally { setBusy(null); } };
  const compared = data ? `compared with ${fmtRange(data.cmp.before)} and ${fmtYearAgo(data.cmp.lastYear)}` : "";

  return (
    <div className="mx-auto max-w-6xl px-5 py-5">
      <div className="no-print mb-2 flex flex-wrap items-center gap-2">
        {PRE.map(([k, l]) => <button key={k} aria-pressed={p === k} onClick={() => set({ r: k === "month" ? null : k, ...(k === "custom" ? { from: r.from, to: r.to } : { from: null, to: null }) })} className={`min-h-11 rounded-full px-3.5 text-[14px] font-medium ${p === k ? "bg-ink text-white" : "bg-fill"}`}>{l}</button>)}
        {p === "custom" ? <span className="flex items-center gap-2">
          <input type="date" aria-label="From" value={r.from} max={today} onChange={(e) => e.target.value && set({ from: e.target.value })} className={field} /><span className="text-muted">to</span>
          <input type="date" aria-label="To" value={r.to} max={today} onChange={(e) => e.target.value && set({ to: e.target.value })} className={field} /></span> : null}
        <span className="flex-1" />
        <ExportPdf />
        <details className="relative">
          <summary aria-label="More" title="More" className="grid size-11 cursor-pointer list-none place-items-center rounded-full bg-fill"><Icon name="more_horiz" /></summary>
          <div className="absolute right-0 z-10 mt-1 w-48 rounded-[var(--radius-card)] border border-border bg-white p-1 shadow-sm">
            <button disabled={!data || busy != null} onClick={(e) => { (e.currentTarget.closest("details") as HTMLDetailsElement).open = false; void rebuild(); }} className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-left text-[14px] hover:bg-fill disabled:opacity-50"><Icon name="refresh" size={18} />Rebuild months</button>
          </div>
        </details>
      </div>
      <PrintHeader tab="Business Owner" range={fmtRange(r)} compared={compared || null} />
      <p className="no-print mb-4 text-[14px] text-muted">{fmtRange(r)}{compared ? ` · ${compared}` : ""}</p>

      {error ? <Banner kind="danger" icon="error"><span className="flex flex-wrap items-center gap-3">Couldn't load the Business Owner report: {error}<Button variant="tinted" onClick={() => setTick((x) => x + 1)}>Try again</Button></span></Banner>
        : !data || !store ? <div className="grid gap-3">{(busy ?? left) ? <p role="status" className="text-[14px] text-muted">Updating {busy ?? left} {(busy ?? left) === 1 ? "month" : "months"}…</p> : null}<Skeleton /></div> : (
        <div className="grid gap-4">
          {busy ? <p role="status" className="text-[14px] text-muted">Updating {busy} {busy === 1 ? "month" : "months"}…</p> : null}
          <TopNumbers d={data} costs={costs} goals={goals} />
          <div className="grid gap-4 lg:grid-cols-2">
            <Findings list={findingsOf(data, store.idle, goals)} days={data.t.days} />
            <Streams d={data} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Busiest d={data} />
            <Lost d={data} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <HowPay d={data} />
            <ProfitCard d={data} costs={costs} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Players d={data} />
            <OpenPlayQueue d={data} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Staff d={data} />
            <Store s={store} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2 empty:hidden">
            <WinBack d={data} />
            <Coaches d={data} />
          </div>
        </div>
      )}
    </div>
  );
}
