import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { attach, blockAt, churnRisk, cohorts, dataHealth, demand, growthCompare, growthRange, hoursOf, idleGaps, isoPlus, itemTotals, journey, MIN_HEALTH, priceChanges, promoReturns, pvm, rfm, sources, sumRange, todayISO, unusualDays, type GrowthCmp, type GrowthPreset } from "@pm/shared";
import { Banner, Button, Icon } from "@pm/ui";
import { useGrowthData } from "@/data/growthData";
import { rebuildMonths } from "@/data/reports";
import { nCourts, useBK } from "@/data/bookings";
import { useLive } from "@/data/live";
import { fmtRange, fmtYearAgo, Skeleton } from "../parts";
import { ExportPdf, PrintHeader } from "../ExportPdf";
import { Attach, Churn, Cohorts, Demand, Groups, Health, Journey, Prices, Promos, Sources, Unusual, WhyChanged } from "./Cards";

const PRE: [GrowthPreset, string][] = [["30", "Last 30 days"], ["90", "Last 90 days"], ["365", "Last 12 months"], ["custom", "Custom"]];
const CMP: [GrowthCmp, string][] = [["before", "Period before"], ["lastYear", "Same period last year"]];
const field = "min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none";
const chip = (on: boolean) => `min-h-11 rounded-full px-3.5 text-[14px] font-medium ${on ? "bg-ink text-white" : "bg-fill"}`;

/** Growth tab: customers, pricing, promos and demand, for a range compared with the period before or last year. */
export default function GrowthView() {
  const [q, setQ] = useSearchParams(), today = todayISO();
  const p = (PRE.find(([k]) => k === q.get("r"))?.[0] ?? "90") as GrowthPreset, c = (CMP.find(([k]) => k === q.get("cmp"))?.[0] ?? "before") as GrowthCmp;
  const r = useMemo(() => growthRange(p, today, { from: q.get("from") ?? today, to: q.get("to") ?? today }), [p, today, q]);
  const set = (patch: Record<string, string | null>) => { const n = new URLSearchParams(q); for (const [k, v] of Object.entries(patch)) if (v == null) n.delete(k); else n.set(k, v); setQ(n, { replace: true }); };
  const [tick, setTick] = useState(0), [busy, setBusy] = useState<number | null>(null);
  const { data, left, error } = useGrowthData(r, tick), customers = useLive((s) => s.customers), tenant = useLive((s) => s.tenant), sched = useBK((s) => s.schedule);
  const cr = growthCompare(r, c);

  const G = useMemo(() => {
    if (!data) return null;
    try {
      const { months } = data, t = sumRange(months, r, today), span = { from: isoPlus(r.from, -365), to: r.to };
      let tc: ReturnType<typeof sumRange> | null = null;
      try { tc = sumRange(months, cr, today); } catch { tc = null; }
      const bk = data.bookings, H = hoursOf(sched);
      return {
        t, health: dataHealth(months, r, t),
        why: tc ? pvm(itemTotals(months, cr, today), itemTotals(months, r, today), tc.income, t.income) : null,
        groups: rfm(months, today), coh: cohorts(months, today), jour: journey(months, r, span), churn: churnRisk(months, today),
        promos: promoReturns(months, r, today), prices: priceChanges(data.prices.filter((x) => x.date >= isoPlus(today, -180)), months, today), att: attach(months, r, today),
        src: sources(months, r, span, today, customers as never, t.exp.Marketing ?? 0, data.from), odd: unusualDays(months, r, today),
        dem: bk ? demand(bk, today, Date.now()) : null, gaps: bk ? idleGaps(bk, H, nCourts(), isoPlus(today, -28), today, (d, h, ct) => !!blockAt(sched, d, h, ct)) : null,
      };
    } catch (e) { return { error: (e as Error).message } as const; }
  }, [data, r, cr, today, customers, sched]);

  const rebuild = async () => { if (!tenant || !data) return; setBusy(0); try { await rebuildMonths(tenant, data.from, today, setBusy); } catch { /* the reload shows the error */ } finally { setBusy(null); setTick((x) => x + 1); } };
  const cmpText = `compared with ${c === "before" ? fmtRange(cr) : fmtYearAgo(cr)}`, err = error ?? (G && "error" in G ? G.error : null);
  const enough = G && !("error" in G) && G.health != null && G.health >= MIN_HEALTH;

  return (
    <div className="mx-auto max-w-6xl px-5 py-5">
      <div className="no-print mb-2 flex flex-wrap items-center gap-2">
        {PRE.map(([k, l]) => <button key={k} aria-pressed={p === k} onClick={() => set({ r: k === "90" ? null : k, ...(k === "custom" ? { from: r.from, to: r.to } : { from: null, to: null }) })} className={chip(p === k)}>{l}</button>)}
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
      <div className="no-print mb-2 flex flex-wrap items-center gap-2" role="group" aria-label="Compare with">
        <span className="text-[14px] text-muted">Compare with</span>
        {CMP.map(([k, l]) => <button key={k} aria-pressed={c === k} onClick={() => set({ cmp: k === "before" ? null : k })} className={chip(c === k)}>{l}</button>)}
      </div>
      <PrintHeader tab="Growth" range={fmtRange(r)} compared={cmpText} />
      <p className="no-print mb-4 text-[14px] text-muted">{fmtRange(r)} · {cmpText}</p>

      {err ? <Banner kind="danger" icon="error"><span className="flex flex-wrap items-center gap-3">Couldn't load the Growth report: {err}<Button variant="tinted" onClick={() => setTick((x) => x + 1)}>Try again</Button></span></Banner>
        : !G || "error" in G ? <div className="grid gap-3">{(busy ?? left) ? <p role="status" className="text-[14px] text-muted">Updating {busy ?? left} {(busy ?? left) === 1 ? "month" : "months"}…</p> : null}<Skeleton /></div> : (
        <div className="grid gap-4">
          {busy ? <p role="status" className="text-[14px] text-muted">Updating {busy} {busy === 1 ? "month" : "months"}…</p> : null}
          <Health h={G.health} />
          <div className="grid gap-4 lg:grid-cols-2">
            <WhyChanged w={G.why} r={r} cr={cr} cmp={c} />
            <Groups g={G.groups} enough={!!enough} health={G.health} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Cohorts rows={G.coh} enough={!!enough} health={G.health} />
            <Journey j={G.jour} enough={!!enough} health={G.health} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Churn list={G.churn} enough={!!enough} health={G.health} />
            <Promos rows={G.promos} r={r} />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Prices rows={G.prices} />
            <Attach a={G.att} />
            <Sources s={G.src} enough={!!enough} health={G.health} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Unusual rows={G.odd} />
            <Demand rows={G.dem} gaps={G.gaps} />
          </div>
        </div>
      )}
    </div>
  );
}
