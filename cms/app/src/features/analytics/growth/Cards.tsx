import { GROUPS, HEALTH_GOAL, isoPlus, MIN_HEALTH, paceText, peso, STREAMS, todayISO, type attach, type churnRisk, type cohorts, type demand, type GrowthCmp, type journey, type priceChanges, type promoReturns, type pvm, type Range, type rfm, type sources, type unusualDays } from "@pm/shared";
import { Banner, Button, Icon } from "@pm/ui";
import { useLive } from "@/data/live";
import { Card, Cols, Drill, Empty, Est, fmtDay, fmtMonth, fmtRange, fmtWeekday, fmtYearAgo, HBar, ordersUrl, pctStr, pesoShort, Prog, Row } from "../parts";

const AMBER = "text-[#9A3412]";
const COLOR = Object.fromEntries(STREAMS.map(([k, , c]) => [k, c])) as Record<string, string>;
const signed = (v: number) => `${v >= 0 ? "+" : "−"}${pesoShort(Math.abs(v))}`;
const pctSigned = (x: number | null) => (x == null ? "—" : `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x * 100))}%`);
const useName = () => { const C = useLive((s) => s.customers); return (id: string) => C.find((c) => c.id === id)?.name ?? "Removed customer"; };

/** Customer cards wait for enough sales with a customer attached. */
function Gate({ enough, health, children }: { enough: boolean; health: number | null; children: React.ReactNode }) {
  return enough ? <>{children}</> : <Empty>Not enough customer data yet: {pctStr(health)} of sales have a customer attached. This shows once it's {Math.round(MIN_HEALTH * 100)}% or more.</Empty>;
}

export function Health({ h }: { h: number | null }) {
  const ok = h != null && h >= HEALTH_GOAL;
  return (
    <Banner kind={ok ? "info" : "warn"} icon="fact_check">
      <div className="min-w-0 flex-1">
        <b>Data health: {pctStr(h)} of sales have a customer attached.</b> Customer cards below use only those sales.{ok ? "" : ` Aim for ${Math.round(HEALTH_GOAL * 100)}%+ by asking for a name or phone at checkout.`}
        <div className="max-w-[360px]"><Prog share={h ?? 0} mark={HEALTH_GOAL} color={ok ? "var(--color-accent)" : "#b45309"} label={`${pctStr(h)} of sales with a customer, goal ${Math.round(HEALTH_GOAL * 100)}%`} /></div>
      </div>
    </Banner>
  );
}

export function WhyChanged({ w, r, cr, cmp }: { w: ReturnType<typeof pvm> | null; r: Range; cr: Range; cmp: GrowthCmp }) {
  const label = cmp === "before" ? fmtRange(cr) : fmtYearAgo(cr);
  if (!w) return <Card title="Why income changed" sub="Split into causes"><Empty>No data for {label} to compare with.</Empty></Card>;
  const steps: { k: string; label: string; v: number }[] = [
    { k: "vol", label: w.volume >= 0 ? "More sold" : "Fewer sold", v: w.volume }, { k: "price", label: w.price >= 0 ? "Higher prices" : "Lower prices", v: w.price }, { k: "mix", label: w.mix >= 0 ? "Pricier mix" : "Cheaper mix", v: w.mix }];
  // waterfall: each step floats from the running total
  let run = w.before;
  const bars = [{ k: "b", label: "Before", lo: 0, hi: w.before, color: "#94a3b8", txt: pesoShort(w.before) },
    ...steps.map((s) => { const a = run; run += s.v; return { k: s.k, label: s.label, lo: Math.min(a, run), hi: Math.max(a, run), color: s.v >= 0 ? "var(--color-accent)" : "var(--color-danger)", txt: signed(s.v) }; }),
    { k: "a", label: "After", lo: 0, hi: w.after, color: "var(--color-ink)", txt: pesoShort(w.after) }];
  const max = Math.max(1, ...bars.map((b) => b.hi));
  return (
    <Card title="Why income changed" sub={`${label} ${pesoShort(w.before)} → ${fmtRange(r)} ${pesoShort(w.after)}, split into causes`}
      how="More or fewer sold = the change in how many items sold, at the old average price. Higher or lower prices = the change in each item's price, on what sold now. Mix = the rest: a shift toward cheaper or pricier items (say, more court hours and fewer drinks), and discounts.">
      <div role="img" aria-label={`Income went from ${peso(w.before)} to ${peso(w.after)}: ${steps.map((s) => `${s.label} ${signed(s.v)}`).join(", ")}`} className="flex h-44 items-stretch gap-2">
        {bars.map((b) => (
          <div key={b.k} className="relative flex min-w-0 flex-1 flex-col">
            <div className="relative flex-1">
              <span className="num absolute inset-x-0 text-center text-[11px] font-medium" style={{ bottom: `calc(${(b.hi / max) * 100}% + 2px)` }}>{b.txt}</span>
              <i className="absolute inset-x-1 block rounded-[3px]" style={{ bottom: `${(b.lo / max) * 100}%`, height: `max(2px, ${((b.hi - b.lo) / max) * 100}%)`, background: b.color }} />
            </div>
            <span className="pt-1 text-center text-[11px] leading-tight text-muted">{b.label}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function Groups({ g, enough, health }: { g: ReturnType<typeof rfm>; enough: boolean; health: number | null }) {
  return (
    <Card title="Customer groups" sub="By how recently, how often and how much they spend, last 12 months"
      how="Each customer gets a 1–5 score for recency, visits and spend, by fifths. Gone: no visit in 90 days. Slipping: 3+ for visits but quiet 21+ days. Champions: 4+ on all three. Loyal: 4+ for visits. Promising: first seen in the last 60 days, 2+ visits. Each customer is in the first group that fits, in that order.">
      <Gate enough={enough} health={health}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {GROUPS.map(([k, name, what]) => (
            <div key={k} className="rounded-[var(--radius-field)] bg-bg px-3 py-2">
              <b className="text-[14px]">{name}</b>
              <div className={`num text-[15px] ${k === "slipping" && g[k].n ? AMBER : k === "gone" ? "text-muted" : ""}`}>{g[k].n}{k !== "gone" && g[k].spend ? ` · ${pesoShort(g[k].spend)}` : ""}</div>
              <div className="text-[12px] text-muted">{what}</div>
            </div>
          ))}
        </div>
      </Gate>
    </Card>
  );
}

export function Cohorts({ rows, enough, health }: { rows: ReturnType<typeof cohorts>; enough: boolean; health: number | null }) {
  const cell = (x: number | null) => (x == null ? { background: "transparent" } : { background: `color-mix(in srgb, var(--color-accent) ${Math.round(8 + x * 92)}%, white)`, color: x > 0.45 ? "#fff" : undefined });
  return (
    <Card title="Do new players stay?" sub="% visiting again, by the month of their first visit" how="Customers grouped by the month of their first visit (none in the 12 months before). Each later column is the share with any visit in that month. Blank cells are months still to come.">
      <Gate enough={enough} health={health}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] border-separate border-spacing-0.5 text-[13px]">
            <thead><tr className="text-[12px] text-muted"><th className="py-1 text-left font-medium">First visit</th><th className="py-1 text-right font-medium">Players</th>{[1, 2, 3, 4, 5, 6].map((k) => <th key={k} className="py-1 font-medium">+{k} mo</th>)}</tr></thead>
            <tbody>{rows.map((x) => (
              <tr key={x.ym}><td className="py-1">{fmtMonth(x.ym)}</td><td className="num pr-1 text-right">{x.size}</td>
                {x.ret.map((v, i) => <td key={i} aria-label={v == null ? "Not yet" : `${pctStr(v)} came back ${i + 1} months later`} className="num h-8 rounded text-center" style={cell(v)}>{v == null ? "" : pctStr(v)}</td>)}</tr>))}</tbody>
          </table>
        </div>
      </Gate>
    </Card>
  );
}

export function Journey({ j, enough, health }: { j: ReturnType<typeof journey>; enough: boolean; health: number | null }) {
  const st: [string, number, string][] = [["First visit", j.first, "#334155"], ["Joined Open Play", j.op, COLOR.op!], ["Booked a court", j.court, COLOR.court!], ["Became a member", j.mem, COLOR.mem!]];
  return (
    <Card title="Player journey" sub={`Of ${j.first} first-time ${j.first === 1 ? "player" : "players"} in this range`} how="First-timers had no visit in the 12 months before the range. Each step counts those who did it any time from their first month. The steps don't have to happen in order.">
      <Gate enough={enough} health={health}>
        {!j.first ? <Empty>No first-time players with a customer record in this range.</Empty> : <>
          <div className="grid gap-2">
            {st.map(([l, n, c], i) => (
              <div key={l} className="text-[14px]">
                <div className="flex justify-between gap-2"><span>{l}</span><b className="num">{n}{i ? <span className="font-normal text-muted"> · {pctStr(n / j.first)}</span> : null}</b></div>
                <div className="mt-1 h-3 rounded-full bg-fill"><i className="block h-full rounded-full" style={{ width: `${(n / j.first) * 100}%`, background: c }} /></div>
              </div>))}
          </div>
          {j.drop ? <p className="mt-2 text-[14px]">Biggest drop: {j.drop.text}. <b className="text-accent">{j.drop.tip}</b></p> : null}
        </>}
      </Gate>
    </Card>
  );
}

export function Churn({ list, enough, health }: { list: ReturnType<typeof churnRisk>; enough: boolean; health: number | null }) {
  const name = useName(), C = useLive((s) => s.customers);
  const csv = () => {
    const q = (s: string) => `"${s.replaceAll('"', '""')}"`;
    const lines = [["Name", "Phone", "Visits", "Usual gap (days)", "Last visit", "Days since"].join(","),
      ...list.map((x) => { const c = C.find((y) => y.id === x.id); return [q(name(x.id)), q(String(c?.phone ?? "")), x.visits, Math.round(x.usual), x.last, x.since].join(","); })];
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" })), a = document.createElement("a");
    a.href = url; a.download = "likely-to-stop-coming.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <Card title={<>Likely to stop coming <Est /></>} sub="Visiting much less than their usual pace" how="Customers with 4 or more visits whose days since their last visit are over twice their usual gap between visits. Those away 90 days or more are in Gone instead.">
      <Gate enough={enough} health={health}>
        {!list.length ? <Empty>Nobody is far off their usual pace.</Empty> : <>
          {list.slice(0, 6).map((x) => <Row key={x.id} left={<>{name(x.id)} <span className="text-muted">· {paceText(x.usual)}</span></>} right={<span className="text-muted">no visit in {x.since} days</span>} />)}
          <div className="no-print mt-2"><Button variant="tinted" onClick={csv}><Icon name="download" size={18} />List of {list.length} for a message</Button></div>
        </>}
      </Gate>
    </Card>
  );
}

export function Promos({ rows, r }: { rows: ReturnType<typeof promoReturns>; r: Range }) {
  return (
    <Card title={<>Did the promos pay off? <Est /></>} sub="Extra income compared with a normal week"
      how="Cost is the value given away. Extra income is income in the hours each promo was used, minus the same weekday and hours averaged over the 4 weeks before. Return = extra ÷ cost. Estimate only: other things change week to week too.">
      {!rows.length ? <Empty>No vouchers or discounts used in this range.</Empty> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-[14px]">
            <thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-medium">Promo</th>{["Used", "Cost", "Extra income", "Return"].map((h) => <th key={h} className="py-1 text-right font-medium">{h}</th>)}</tr></thead>
            <tbody>{rows.slice(0, 8).map((x) => (
              <tr key={x.kind + x.name} className="border-t border-line"><td className="py-1.5">{x.name}<span className="text-[12px] text-muted"> · {x.kind}</span></td><td className="text-right">{x.kind === "discount" ? <Drill to={ordersUrl(r, { status: "discount" })} label={`${x.name}: used ${x.uses} times. See the discounted orders`} className="justify-end">{x.uses}</Drill> : <span className="num">{x.uses}</span>}</td><td className="num text-right">{pesoShort(x.cost)}</td>
                <td className={`num text-right ${x.extra < 0 ? "text-danger" : ""}`}>{signed(x.extra)}</td><td className={`num text-right font-medium ${x.ret == null ? "" : x.ret >= 1 ? "text-accent" : "text-danger"}`}>{x.ret == null ? "—" : `${x.ret.toFixed(1)}×`}</td></tr>))}</tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export function Prices({ rows }: { rows: ReturnType<typeof priceChanges> }) {
  const tone = (x: number | null) => (x == null ? "" : x >= 0 ? "text-accent" : "text-danger");
  return (
    <Card title="Price changes" sub="Sales per day, 4 weeks before vs after" how="From the price history kept since Nov 26, 2026, for changes in the last 6 months. After is cut at today, so a recent change compares fewer days.">
      {!rows.length ? <Empty>No price changes in the last 6 months.</Empty> : rows.slice(0, 5).map((x) => (
        <div key={x.name + x.date} className="py-1.5 text-[14px]">
          <div><Drill to={ordersUrl({ from: isoPlus(x.date, -28), to: [isoPlus(x.date, 27), todayISO()].sort()[0]! }, { q: x.name })} label={`${x.name}, ${peso(x.from)} to ${peso(x.to)}. See its orders 4 weeks before and after`} className="font-sans">{x.name}</Drill> {peso(x.from)} → {peso(x.to)} <span className="text-[12px] text-muted">· {fmtDay(x.date)}{x.days < 28 ? `, ${x.days} days after` : ""}</span></div>
          <div className="num text-[13px] text-muted">sold <span className={tone(x.qtyPct)}>{pctSigned(x.qtyPct)}</span>, income <span className={tone(x.incPct)}>{pctSigned(x.incPct)}</span></div>
        </div>))}
    </Card>
  );
}

export function Attach({ a }: { a: ReturnType<typeof attach> }) {
  return (
    <Card title="Buys extras with a booking" sub="Court bookings with a store item" how="Sales with a court rental that also had a store item in the same sale, or a store sale by the same customer that day. Pairs are counted for the whole months in range.">
      {!a.court ? <Empty>No court rentals sold in this range.</Empty> : <>
        <div className="num text-[28px] font-semibold">{pctStr(a.rate)}</div>
        <p className="text-[13px] text-muted">{a.withStore} of {a.court} court sales</p>
        {a.top.length ? <><h3 className="mt-3 text-[13px] font-semibold text-muted">Often bought together</h3>{a.top.map((x) => <Row key={x.a + x.b} left={`${x.a} + ${x.b}`} right={<span className="text-muted">{x.n}×</span>} />)}</> : null}
      </>}
    </Card>
  );
}

export function Sources({ s, enough, health }: { s: ReturnType<typeof sources>; enough: boolean; health: number | null }) {
  const COL = ["var(--color-accent)", COLOR.court!, COLOR.op!, COLOR.store!, COLOR.mem!, COLOR.ev!, "#94a3b8"];
  return (
    <Card title="Where players come from" sub={`${s.n} new ${s.n === 1 ? "customer" : "customers"} in this range`}
      how="Where they heard about us, asked when the account is made (tracked since Nov 26, 2026). Cost to win one = Marketing expenses in the range ÷ new customers. Worth over a year = average spend in a customer's first 12 months; while history is short it's scaled up from what they spent so far (est.).">
      <Gate enough={enough} health={health}>
        {!s.n ? <Empty>No new customers in this range.</Empty> : s.by.slice(0, 6).map((x, i) => <HBar key={x.source} label={x.source} share={x.n / s.n} color={COL[i % COL.length]!} value={pctStr(x.n / s.n)} />)}
        <div className="mt-2 border-t border-line pt-1">
          <Row left={<span className="text-muted">Cost to win one (marketing ÷ new)</span>} right={<b>{s.costToWin == null ? "—" : peso(s.costToWin)}</b>} />
          <Row left={<span className="text-muted">Worth over a year{s.est ? <Est /> : null}</span>} right={<b>{s.yearValue == null ? "—" : peso(s.yearValue)}</b>} />
        </div>
      </Gate>
    </Card>
  );
}

export function Unusual({ rows }: { rows: ReturnType<typeof unusualDays> }) {
  return (
    <Card title="Unusual days" sub="Far from the usual for that weekday" how="A day whose income is 40% or more above or below the average of the same weekday over the 8 weeks before. The cause is a guess from closures, events income and turned-away bookings that day.">
      {!rows.length ? <Empty>No unusual days in this range.</Empty> : rows.map((x) => (
        <div key={x.date} className="flex items-center gap-2 text-[14px]">
          <Icon name={x.dev < 0 ? "south" : "north"} size={18} className={`shrink-0 ${x.dev < 0 ? "text-danger" : "text-accent"}`} />
          <Drill to={ordersUrl({ from: x.date, to: x.date })} label={`${fmtWeekday(x.date)}: see that day's orders`} className="w-24 shrink-0 font-sans">{fmtWeekday(x.date)}</Drill>
          <span className="min-w-0">Income {Math.abs(Math.round(x.dev * 100))}% {x.dev < 0 ? "below" : "above"} usual ({pesoShort(x.income)} vs {pesoShort(x.usual)}){x.cause ? `, ${x.cause}` : ""}</span>
        </div>))}
    </Card>
  );
}

export function Demand({ rows, gaps }: { rows: ReturnType<typeof demand> | null; gaps: number | null }) {
  return (
    <Card title={<>Expected demand next week <Est /></>} sub="Court-hours booked so far, and likely by the day"
      how="Booked so far, plus the average booked after this much lead time on the same weekday over the last 4 weeks. Idle gaps are single open hours left unbooked between two bookings on the same court, in the last 4 weeks.">
      {!rows ? <Empty>Court bookings aren't available for this venue.</Empty> : <>
        <Cols label={`Expected court-hours by day: ${rows.map((x) => `${fmtWeekday(x.date)} ${x.expected}`).join(", ")}`} height={130}
          items={rows.map((x) => ({ key: x.date, label: fmtWeekday(x.date).slice(0, 3), value: x.expected, inner: x.booked, color: "#93c5fd", top: x.expected, title: `${fmtWeekday(x.date)}: ${x.booked} booked, ~${x.expected} expected` }))} />
        <p className="mt-1 text-[12px] text-muted">Dark: booked so far · light: likely by the day</p>
        <div className="mt-2 border-t border-line pt-1"><Row left={<span className="text-muted">Idle gaps between bookings (1 h, unsold)</span>} right={<b>{gaps ?? 0} h in the last 4 weeks</b>} /></div>
      </>}
    </Card>
  );
}
