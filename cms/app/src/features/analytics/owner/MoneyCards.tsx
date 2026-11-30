import { MIN_FINDING_DAYS, ownerFindings, pctChange, peso, profitOf, spendPerVisit, STREAMS, usePct, type Finding, type VenueCosts } from "@pm/shared";
import { Icon } from "@pm/ui";
import type { OwnerData } from "@/data/ownerData";
import type { Goals } from "@/data/investorWrites";
import { Card, Delta, Empty, fmtYearAgo, HBar, Kpi, pctStr, Stack } from "../parts";

export function TopNumbers({ d, costs, goals }: { d: OwnerData; costs: VenueCosts; goals: Goals }) {
  // a period with no sales (before the venue opened, or before V2) has nothing to compare with
  const { t, before, lastYear } = d, p = profitOf(t, costs, d.r), use = usePct(t), useB = before.orders ? usePct(before) : null, spv = spendPerVisit(t), spvB = spendPerVisit(before);
  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      <Kpi label="Income" value={peso(t.income)} notes={<><Delta v={pctChange(t.income, before.income)} /> vs last period · <Delta v={lastYear ? pctChange(t.income, lastYear.income) : null} /> vs {fmtYearAgo(d.cmp.lastYear)}</>} />
      <Kpi label="Profit after all costs" value={peso(p.net)} notes={<>{pctStr(p.margin)} of income kept{goals.marginPct ? ` · goal ${goals.marginPct}%` : ""}</>} />
      <Kpi label="Courts used" value={pctStr(use)} notes={<><Delta v={use != null && useB != null ? (use - useB) * 100 : null} unit="pts" />{goals.utilizationPct ? ` · goal ${goals.utilizationPct}%` : ""}</>} />
      <Kpi label="Average spend per visit" value={spv == null ? "—" : peso(spv)} notes={<><Delta v={spv != null && spvB ? pctChange(spv, spvB) : null} /> vs last period</>} />
    </div>
  );
}

export function ProfitCard({ d, costs }: { d: OwnerData; costs: VenueCosts }) {
  const p = profitOf(d.t, costs, d.r);
  const rows: [string, number][] = [["Income", d.t.income], ["Store cost of goods", -d.t.cogs], ["Expenses", -d.t.expTotal], ["Operating profit (EBITDA)", p.ebitda], ["Wear on courts and equipment (depreciation)", -p.depreciation], ["Loan interest", -p.interest], ["Taxes", -p.taxes]];
  return (
    <Card title="Profit after all costs" sub="From income to what the venue keeps"
      how="Income minus store cost of goods, expenses, wear on courts and equipment (depreciation), loan interest and taxes. Monthly costs are split by days when the range is part of a month. Overview's Net cash counts money in and out instead, so the two can differ.">
      <dl className="grid gap-1 text-[14px]">
        {rows.map(([k, v]) => <div key={k} className={`flex justify-between gap-3 ${k.startsWith("Operating") ? "border-t border-line pt-1.5 font-medium" : ""}`}><dt className="text-muted">{k}</dt><dd className="num">{peso(v || 0)}</dd></div>)}
        <div className="flex justify-between gap-3 border-t border-line pt-1.5 font-semibold"><dt>Profit after all costs</dt><dd className={`num ${p.net < 0 ? "text-danger" : "text-accent"}`}>{peso(p.net)}</dd></div>
      </dl>
    </Card>
  );
}

export function Findings({ list, days }: { list: Finding[]; days: number }) {
  return (
    <Card title="What stands out" sub="Up to 5 points, each with a next step">
      {days < MIN_FINDING_DAYS ? <Empty>Pick a range of 14 days or more to see findings.</Empty> : !list.length ? <Empty>Nothing stands out in this range.</Empty> : (
        <ul className="divide-y divide-line">
          {list.map((f) => <li key={f.id} className="flex gap-3 py-2.5 first:pt-0 last:pb-0"><Icon name={f.icon} className="mt-0.5 shrink-0 text-accent" /><div className="min-w-0 text-[14px]"><p>{f.text}</p><p className="mt-0.5 font-semibold">{f.action}</p></div></li>)}
        </ul>
      )}
    </Card>
  );
}
export const findingsOf = (d: OwnerData, idle: { name: string; stockValue: number }[], goals: Goals) =>
  ownerFindings({ t: d.t, days: d.t.days, idle, goals: { monthlyIncome: goals.monthlyIncome ?? undefined, utilizationPct: goals.utilizationPct ?? undefined } });

export function Streams({ d }: { d: OwnerData }) {
  const tot = d.t.income, rows = STREAMS.map(([k, name, color]) => ({ k, name, color, v: d.t.inc[k] })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  return (
    <Card title="Where the money comes from" sub="Income by source" how="Each sale line goes to one source by what was sold. Order discounts are spread across its lines.">
      {!tot ? <Empty>No sales in this range.</Empty> : <>
        <Stack parts={rows.map((r) => ({ key: r.k, share: r.v / tot, color: r.color }))} />
        <div className="mt-3">{rows.map((r) => <div key={r.k} className="flex items-center justify-between gap-3 py-1.5 text-[14px]"><span className="flex items-center gap-2"><i className="size-2.5 rounded-sm" style={{ background: r.color }} />{r.name}</span><span className="num">{peso(r.v)} <span className="text-muted">{Math.round((r.v / tot) * 100)}%</span></span></div>)}</div>
      </>}
    </Card>
  );
}

const PAY: [keyof OwnerData["t"]["collected"], string, string][] = [["gcash", "GCash / Maya", "#2a78d6"], ["cash", "Cash", "#1baf7a"], ["card", "Card", "#8b5cf6"], ["credit", "On account", "#eda100"], ["other", "Other", "#94a3b8"]];
export function HowPay({ d }: { d: OwnerData }) {
  const c = d.t.collected, tot = Object.values(c).reduce((s, x) => s + x, 0);
  return (
    <Card title="How people pay" sub="Share of money collected at the till" how="Payments taken with each sale. Account payments made later are in Overview.">
      {!tot ? <Empty>No payments in this range.</Empty> : PAY.filter(([k]) => c[k] > 0).map(([k, l, color]) => <HBar key={k} label={l} share={c[k] / tot} color={color} value={`${Math.round((c[k] / tot) * 100)}%`} />)}
    </Card>
  );
}
