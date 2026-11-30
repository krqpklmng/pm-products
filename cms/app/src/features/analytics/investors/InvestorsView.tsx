import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { breakEven, cashRows, compareRanges, invRange, isoPlus, monthRows, monthsIn, outlook, ownershipRows, payback, pctChange, perCourtHour, playerBase, profitOf, risks, steadyIncome, sumRange, todayISO, type InvPreset } from "@pm/shared";
import { Banner, Button, Icon } from "@pm/ui";
import { useInvTabData } from "@/data/growthData";
import { useInvestorData } from "@/data/investorData";
import { rebuildMonths } from "@/data/reports";
import { courtRate } from "@/data/bookings";
import { useLive } from "@/data/live";
import { fmtMonth, fmtRange, Skeleton } from "../parts";
import { ExportPdf, PrintHeader } from "../ExportPdf";
import { BreakEven, CashCard, CourtHour, IncomeMonths, Outlook, Ownership, PaybackBand, PlayerBase, ProfitSteps, Risks, Steady, UseVsGoal } from "./Cards";

const PRE: [InvPreset, string][] = [["3", "Last 3 months"], ["6", "Last 6 months"], ["12", "Last 12 months"], ["open", "Since opening"]];

/** Investors tab: what investors ask about, for whole months. Ownership only for those who may see it, and only when switched on. */
export default function InvestorsView() {
  const [q, setQ] = useSearchParams(), today = todayISO();
  const p = (PRE.find(([k]) => k === q.get("r"))?.[0] ?? "12") as InvPreset;
  const openedOn = useLive((s) => (s.settings.openedOn as string | null | undefined) ?? null), customers = useLive((s) => s.customers), tenant = useLive((s) => s.tenant);
  const r = useMemo(() => invRange(p, today, openedOn), [p, today, openedOn]);
  const set = (patch: Record<string, string | null>) => { const n = new URLSearchParams(q); for (const [k, v] of Object.entries(patch)) if (v == null) n.delete(k); else n.set(k, v); setQ(n, { replace: true }); };
  const [tick, setTick] = useState(0), [busy, setBusy] = useState<number | null>(null);
  const { data, left, error } = useInvTabData(r, openedOn, tick), inv = useInvestorData(), goals = inv.goals;
  const showOwn = inv.seesOwners && q.get("own") === "1";
  const costs = useMemo(() => ({ assets: inv.assets, loans: inv.loans, taxes: inv.taxes }), [inv.assets, inv.loans, inv.taxes]);

  const C = useMemo(() => {
    if (!data) return null;
    try {
      const { months } = data, rows = monthRows(months, r, today, costs), t = sumRange(months, r, today), pr = profitOf(t, costs, r);
      const lyR = compareRanges(r).lastYear;
      let ly: { t: ReturnType<typeof sumRange>; p: ReturnType<typeof profitOf> } | null = null;
      // only a year when the venue was open the whole time: a part-year makes growth look huge
      const fullYear = (!openedOn || openedOn <= lyR.from) && monthsIn(lyR.from, lyR.to).every((ym) => Object.values(months[ym]?.days ?? {}).some((d) => d.orders > 0));
      try { const lt = sumRange(months, lyR, today); ly = fullYear && lt.orders ? { t: lt, p: profitOf(lt, costs, lyR) } : null; } catch { ly = null; }
      const openFrom = openedOn && openedOn >= data.from ? openedOn : data.from, capital = goals.capitalTotal ?? 0;
      const pb = payback(monthRows(months, { from: openFrom, to: today }, today, costs), capital, today);
      const r12 = { from: isoPlus(today, -364), to: today }, p12 = profitOf(sumRange(months, r12, today), costs, r12);
      return {
        rows, t, pr, ly, pb, capital, roi: capital ? p12.net / capital : null,
        be: breakEven(t, pr), ch: perCourtHour(t, pr), cash: cashRows(rows, goals.payoutsByMonth ?? {}, inv.assets, openedOn),
        out: outlook(months, today, data.bookedAhead ?? {}, courtRate()), steady: steadyIncome(months, r, t),
        base: playerBase(months, customers as never, today), risk: risks(months, r, t, today), growth: ly ? pctChange(t.income, ly.t.income) : null,
      };
    } catch (e) { return { error: (e as Error).message } as const; }
  }, [data, r, today, costs, goals, openedOn, inv.assets, customers]);
  const own = useMemo(() => (showOwn ? ownershipRows(inv.investors, inv.capital, inv.payouts) : null), [showOwn, inv.investors, inv.capital, inv.payouts]);

  const rebuild = async () => { if (!tenant || !data) return; setBusy(0); try { await rebuildMonths(tenant, data.from, today, setBusy); } catch { /* the reload shows the error */ } finally { setBusy(null); setTick((x) => x + 1); } };
  const sub = `${fmtMonth(r.from.slice(0, 7))} – ${fmtMonth(today.slice(0, 7))}${openedOn ? ` · open since ${fmtMonth(openedOn.slice(0, 7))}` : ""}`;
  const err = error ?? (C && "error" in C ? C.error : null);

  return (
    <div className="mx-auto max-w-6xl px-5 py-5">
      <div className="no-print mb-2 flex flex-wrap items-center gap-2">
        {PRE.map(([k, l]) => <button key={k} aria-pressed={p === k} onClick={() => set({ r: k === "12" ? null : k })} className={`min-h-11 rounded-full px-3.5 text-[14px] font-medium ${p === k ? "bg-ink text-white" : "bg-fill"}`}>{l}</button>)}
        <span className="flex-1" />
        {inv.seesOwners ? (
          <button role="switch" aria-checked={showOwn} onClick={() => set({ own: showOwn ? null : "1" })} className="flex min-h-11 items-center gap-2 rounded-full px-2 text-[14px] font-medium">
            <span className={`relative h-6 w-10 rounded-full transition-colors ${showOwn ? "bg-accent" : "bg-line"}`}><i className={`absolute top-0.5 size-5 rounded-full bg-white shadow-sm transition-[left] ${showOwn ? "left-[18px]" : "left-0.5"}`} /></span>Show ownership
          </button>
        ) : null}
        <ExportPdf label="Export investor report" />
        <details className="relative">
          <summary aria-label="More" title="More" className="grid size-11 cursor-pointer list-none place-items-center rounded-full bg-fill"><Icon name="more_horiz" /></summary>
          <div className="absolute right-0 z-10 mt-1 w-48 rounded-[var(--radius-card)] border border-border bg-white p-1 shadow-sm">
            <button disabled={!data || busy != null} onClick={(e) => { (e.currentTarget.closest("details") as HTMLDetailsElement).open = false; void rebuild(); }} className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-left text-[14px] hover:bg-fill disabled:opacity-50"><Icon name="refresh" size={18} />Rebuild months</button>
          </div>
        </details>
      </div>
      <PrintHeader tab="Investor report" range={`${fmtRange(r)}${openedOn ? ` · open since ${fmtMonth(openedOn.slice(0, 7))}` : ""}`} compared={C && !("error" in C) && C.ly ? `compared with the same months a year before` : null} />
      <p className="no-print mb-4 text-[14px] text-muted">{sub}</p>
      {p === "open" && !openedOn ? <div className="no-print mb-4"><Banner kind="info" icon="info">Set the opening date in Investors › Venue facts to count from the first day. Showing the last 12 months.</Banner></div> : null}

      {err ? <Banner kind="danger" icon="error"><span className="flex flex-wrap items-center gap-3">Couldn't load the investor report: {err}<Button variant="tinted" onClick={() => setTick((x) => x + 1)}>Try again</Button></span></Banner>
        : !C || "error" in C ? <div className="grid gap-3">{(busy ?? left) ? <p role="status" className="text-[14px] text-muted">Updating {busy ?? left} {(busy ?? left) === 1 ? "month" : "months"}…</p> : null}<Skeleton /></div> : (
        <div className="grid gap-4">
          {busy ? <p role="status" className="text-[14px] text-muted">Updating {busy} {busy === 1 ? "month" : "months"}…</p> : null}
          <PaybackBand pb={C.pb} capital={C.capital} roi={C.roi} margin={C.pr.margin} marginLY={C.ly?.p.margin ?? null} growth={C.growth} openedOn={openedOn} />
          <div className="grid gap-4 lg:grid-cols-2">
            <IncomeMonths rows={C.rows} />
            <ProfitSteps t={C.t} p={C.pr} range={r} />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <BreakEven be={C.be} />
            <CourtHour ch={C.ch} />
            <UseVsGoal rows={C.rows} goal={goals.utilizationPct ?? null} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <CashCard rows={C.cash} />
            <Outlook rows={C.out} bookingsOn={data!.bookedAhead != null} />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Steady s={C.steady} />
            <PlayerBase b={C.base} />
            <Risks k={C.risk} />
          </div>
          {own ? <Ownership rows={own} earned={C.pb.earned} /> : null}
        </div>
      )}
    </div>
  );
}
