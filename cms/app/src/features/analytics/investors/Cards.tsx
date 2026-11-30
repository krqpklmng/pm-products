import { peso, pctChange, todayISO, ymAdd, type breakEven, type cashRows, type MonthRow, type outlook, type ownershipRows, type payback, type perCourtHour, type playerBase, type profitOf, type Range, type RangeTotals, type risks, type steadyIncome } from "@pm/shared";
import { Card, Cols, Delta, Drill, Empty, Est, expensesUrl, fmtMonth, fmtRange, ordersUrl, pctStr, pesoShort, Prog, Row, Stack, useExpensesOn } from "../parts";

const AMBER = "text-[#9A3412]";
/** A whole month, cut at today. */
const monthR = (ym: string) => { const [y, m] = ym.split("-").map(Number) as [number, number], end = `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`, t = todayISO(); return { from: `${ym}-01`, to: end < t ? end : t }; };
const Big = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <div className={`num text-[26px] font-semibold leading-tight sm:text-[30px] ${className}`}>{children}</div>;

export function PaybackBand({ pb, capital, roi, margin, marginLY, growth, openedOn }: { pb: ReturnType<typeof payback>; capital: number; roi: number | null; margin: number | null; marginLY: number | null; growth: number | null; openedOn: string | null }) {
  const since = openedOn ? "" : " (counted from the first month with data)";
  const line = !capital ? "Add the money investors put in, in Investors › Investors and payouts, to see payback."
    : pb.done ? <>Paid back in <b>{fmtMonth(pb.by!)}</b>{pb.monthsFromOpening != null ? `, ${pb.monthsFromOpening} months after opening` : ""}.</>
    : pb.by ? <>{pctStr(pb.pct)} recovered. At the current pace, fully paid back by <b>{fmtMonth(pb.by)}</b> <Est />{pb.monthsFromOpening != null ? ` (${pb.monthsFromOpening} months after opening)` : ""}.</>
    : <>{pctStr(pb.pct)} recovered. Not on track to pay back yet: the last 6 months didn't make a profit on average.</>;
  return (
    <section className="an-card rounded-[var(--radius-card)] bg-bg p-4">
      <div className="flex flex-wrap items-end gap-x-7 gap-y-4">
        <div className="min-w-0 flex-[2_1_260px]">
          <div className="text-[13px] text-muted">Payback progress</div>
          <Big>{peso(pb.earned)} <span className="text-[16px] font-medium text-muted sm:text-[18px]">of {peso(capital)} earned back</span></Big>
          <Prog share={pb.pct ?? 0} label={`${pctStr(pb.pct)} of the money put in is earned back`} />
          <p className="text-[14px]">{line}</p>
          <details className="how mt-1 text-[13px] text-muted"><summary className="min-h-11 cursor-pointer py-2.5 font-medium text-accent">How it's counted</summary>
            <p>Earned back is profit after all costs since opening{since}, before investor payouts. The payback month divides what's left by the average profit of the last 6 full months: an estimate, not a promise.</p></details>
        </div>
        <div className="min-w-[140px] flex-1"><div className="text-[13px] text-muted">Yearly return on investment</div><Big>{pctStr(roi)}</Big><div className="text-[12px] text-muted">Last 12 months' profit ÷ money put in</div></div>
        <div className="min-w-[140px] flex-1"><div className="text-[13px] text-muted">Profit margin</div><Big>{pctStr(margin)}</Big><div className="text-[12px] text-muted"><Delta v={margin != null && marginLY != null ? (margin - marginLY) * 100 : null} unit="pts" /> vs the year before</div></div>
        <div className="min-w-[140px] flex-1"><div className="text-[13px] text-muted">Income growth</div><Big>{growth == null ? "—" : `${growth >= 0 ? "+" : "−"}${Math.abs(Math.round(growth * 100))}%`}</Big><div className="text-[12px] text-muted">{growth == null ? "Needs a full year of sales before this range" : "vs the same months a year before"}</div></div>
      </div>
    </section>
  );
}

export function IncomeMonths({ rows }: { rows: MonthRow[] }) {
  return (
    <Card title="Income and profit, month by month" sub="Bars: income · dark: profit after all costs · % = margin · tap a month for its orders" how="Each month's income, with profit after all costs inside it. A month with a loss shows its margin in red and no dark bar. This month runs to today.">
      {rows.every((x) => !x.income) ? <Empty>No sales in these months.</Empty> : (
        <Cols label={`Income per month, highest ${peso(Math.max(...rows.map((x) => x.income)))}`} height={180}
          items={rows.map((x) => ({ key: x.ym, label: fmtMonth(x.ym, true), value: x.income, inner: x.net, color: "#93c5fd", title: `${fmtMonth(x.ym)}: income ${peso(x.income)}, profit ${peso(x.net)}`, to: ordersUrl(monthR(x.ym)),
            top: x.margin == null ? "" : <span className={x.margin < 0 ? "text-danger" : ""}>{Math.round(x.margin * 100)}%</span> }))} />
      )}
    </Card>
  );
}

export function ProfitSteps({ t, p, range }: { t: RangeTotals; p: ReturnType<typeof profitOf>; range: Range }) {
  const pc = (v: number) => (t.income ? <span className="text-muted"> {Math.round((v / t.income) * 100)}%</span> : null), exp = useExpensesOn();
  const rows: [string, number, boolean?, string?][] = [["Income", t.income, false, ordersUrl(range)], ["− Running costs (store cost of goods and expenses)", -p.opCosts, false, exp ? expensesUrl(range) : undefined], ["Operating profit (EBITDA)", p.ebitda, true],
    ["− Wear on courts and equipment (depreciation)", -p.depreciation], ["− Loan interest", -p.interest], ["− Taxes", -p.taxes]];
  return (
    <Card title="From income to profit" sub={fmtRange(range)}
      how="EBITDA is profit before depreciation, interest and taxes: it shows how well the venue runs, apart from how it was financed. Depreciation spreads each asset's cost over its useful life, from the Investor module. Loan interest follows each loan's payment schedule (est.). Running costs count store items at their cost when sold; the Expenses list shows restocks when bought, so its total can differ.">
      <dl className="grid gap-1 text-[14px]">
        {rows.map(([k, v, tot, to]) => <div key={k} className={`flex items-center justify-between gap-3 ${tot ? "border-t border-line pt-1.5 font-medium" : ""}`}><dt className={tot || k === "Income" ? "" : "text-muted"}>{k}</dt>
          <dd className="num shrink-0">{to ? <Drill to={to} label={`${k.replace("− ", "")}: ${peso(Math.abs(v))}. See the ${k === "Income" ? "orders" : "expenses"}`}>{peso(v || 0)}</Drill> : peso(v || 0)}{tot ? pc(v) : null}</dd></div>)}
        <div className="flex justify-between gap-3 border-t border-line pt-1.5 font-semibold"><dt>Net profit</dt><dd className={`num shrink-0 ${p.net < 0 ? "text-danger" : "text-accent"}`}>{peso(p.net)}{pc(p.net)}</dd></div>
      </dl>
    </Card>
  );
}

export function BreakEven({ be }: { be: ReturnType<typeof breakEven> }) {
  return (
    <Card title="Break-even" sub="Court use needed to cover all costs"
      how="All costs, less what Open Play, coaching, the store and memberships bring in, divided by court income per booked hour × open court-hours. The line on the bar is break-even; the bar is where you are.">
      {!be ? <Empty>Needs court bookings and court income in this range.</Empty> : <>
        <Big>{pctStr(be.need)}</Big>
        <Prog share={be.now} mark={be.need} label={`Courts ${pctStr(be.now)} used, break-even at ${pctStr(be.need)}`} />
        <p className="text-[14px]">{be.need === 0 ? <>Open Play, coaching, the store and memberships already cover all costs. Courts are <b>{pctStr(be.now)}</b> used, all of it on top.</>
          : <>You're at <b>{pctStr(be.now)}</b>, {be.cushion >= 0 ? `a safety cushion of ${Math.round(be.cushion * 100)} points.` : <span className="text-danger">{Math.round(-be.cushion * 100)} points short.</span>}</>}</p>
      </>}
    </Card>
  );
}

export function CourtHour({ ch }: { ch: ReturnType<typeof perCourtHour> }) {
  return (
    <Card title="Each court-hour" sub="Per open court-hour, in this range" how="All income, and all costs (including depreciation, interest and taxes), divided by the court-hours the venue was open.">
      {!ch ? <Empty>No open court-hours in this range.</Empty> : <dl className="grid gap-1 text-[14px]">
        <Row left={<span className="text-muted">Earns</span>} right={<b>{peso(ch.earns)}</b>} />
        <Row left={<span className="text-muted">Costs to run</span>} right={<b>{peso(ch.costs)}</b>} />
        <div className="border-t border-line"><Row left={<b>Keeps</b>} right={<b className={ch.keeps < 0 ? "text-danger" : "text-accent"}>{peso(ch.keeps)}</b>} /></div>
      </dl>}
    </Card>
  );
}

export function UseVsGoal({ rows, goal }: { rows: MonthRow[]; goal: number | null }) {
  const R = rows.filter((x) => x.use != null);
  return (
    <Card title="Court use vs goal" sub="Share of open court-hours booked, by month" how="Booked court-hours ÷ open court-hours. Hours closed for any reason aren't open. The goal is set in Investors › Goals.">
      {!R.length ? <Empty>No open court-hours in these months.</Empty> : <>
        <Cols label={`Court use by month${goal ? `, goal ${goal}%` : ""}`} height={130} goal={goal ? goal / 100 : null}
          items={R.map((x) => ({ key: x.ym, label: fmtMonth(x.ym, true), value: x.use!, color: goal && x.use! * 100 >= goal ? "var(--color-accent)" : "#93c5fd", title: `${fmtMonth(x.ym)}: ${pctStr(x.use)}`, top: pctStr(x.use) }))} />
        <p className="mt-1 text-[12px] text-muted">{goal ? `Dashed line = ${goal}% goal` : "Set a court use goal in Investors › Goals to see the line."}</p>
      </>}
    </Card>
  );
}

export function CashCard({ rows }: { rows: ReturnType<typeof cashRows> }) {
  const pay = rows.filter((x) => x.payouts > 0), exp = useExpensesOn();
  return (
    <Card title="Cash position" sub="In minus out, month by month (not a bank balance)"
      how="Starts at ₱0 at the first month shown. In is money taken at the till; sales charged to accounts aren't in it until paid, and account payments are in Overview. Out is expenses (by their date), restocks, investor payouts and assets bought after opening. The Ledger has the real balances.">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[340px] text-[14px]">
          <thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-medium">Month</th>{["Start", "In", "Out", "End"].map((h) => <th key={h} className="py-1 text-right font-medium">{h}</th>)}</tr></thead>
          <tbody>{rows.map((x) => <tr key={x.ym} className="border-t border-line"><td className="py-1.5">{fmtMonth(x.ym, true)}</td><td className="num text-right">{pesoShort(x.start)}</td><td className="text-right"><Drill to={ordersUrl(monthR(x.ym))} label={`${fmtMonth(x.ym)} money in: ${peso(x.in)}. See the orders`} className="justify-end text-accent">{pesoShort(x.in)}</Drill></td>
            <td className="text-right"><Drill to={exp ? expensesUrl(monthR(x.ym)) : null} label={`${fmtMonth(x.ym)} money out: ${peso(x.out)}. See the expenses and restocks`} className="justify-end">{pesoShort(x.out)}</Drill></td><td className={`num text-right font-medium ${x.end < 0 ? "text-danger" : ""}`}>{pesoShort(x.end)}</td></tr>)}</tbody>
        </table>
      </div>
      {pay.length ? <p className="mt-2 text-[12px] text-muted">Out includes investor payouts ({pay.map((x) => `${pesoShort(x.payouts)} in ${fmtMonth(x.ym, true)}`).join(", ")}).</p> : null}
    </Card>
  );
}

export function Outlook({ rows, bookingsOn }: { rows: ReturnType<typeof outlook>; bookingsOn: boolean }) {
  return (
    <Card title={<>Next 3 months <Est /></>} sub="Bookings already made, plus the recent pace"
      how="Court income is the larger of what's already booked and the last 8 weeks' pace. Everything else (Open Play, coaching, store, memberships) follows the last 8 weeks. The range is the usual week-to-week swing. A range, not a promise.">
      {rows.map((x) => <Row key={x.ym} left={<>{fmtMonth(x.ym)}{x.booked ? <span className="text-[12px] text-muted"> · {pesoShort(x.booked)} booked</span> : null}</>} right={`${pesoShort(x.low)} – ${pesoShort(x.high)}`} />)}
      {!bookingsOn ? <p className="mt-1 text-[12px] text-muted">Court bookings aren't available, so this is the recent pace only.</p> : null}
    </Card>
  );
}

export function Steady({ s }: { s: ReturnType<typeof steadyIncome> }) {
  return (
    <Card title={<>Steady vs one-off income <Est /></>} sub="In this range" how="Steady is membership income plus what regulars spent: customers with 3 or more visits in the 60 days before. Everything else, including sales with no customer, is one-off.">
      {s.share == null ? <Empty>No sales in this range.</Empty> : <>
        <Stack parts={[{ key: "s", share: s.share, color: "var(--color-accent)" }, { key: "o", share: 1 - s.share, color: "#cbd5e1" }]} />
        <div className="mt-2"><Row left="Members and regulars" right={<b>{pctStr(s.share)}</b>} /><Row left="Walk-ins and one-time" right={<b>{pctStr(1 - s.share)}</b>} /></div>
      </>}
    </Card>
  );
}

export function PlayerBase({ b }: { b: ReturnType<typeof playerBase> }) {
  return (
    <Card title="Player base" sub="With a visit in the last 30 days" how="Customers with a sale or an Open Play slot in the last 30 days, compared with the 30 days before. Players with no customer record aren't counted.">
      <div className="flex gap-6">
        <div><Big>{b.now.members}</Big><div className="text-[13px] text-muted">members <Delta v={pctChange(b.now.members, b.before.members)} /></div></div>
        <div><Big>{b.now.others}</Big><div className="text-[13px] text-muted">other players <Delta v={pctChange(b.now.others, b.before.others)} /></div></div>
      </div>
    </Card>
  );
}

export function Risks({ k }: { k: ReturnType<typeof risks> }) {
  const exp = useExpensesOn(), cur = todayISO().slice(0, 7);
  return (
    <Card title="Risks to watch" sub="How much depends on a few" how="Top 10 customers by spend in this range. Top coach by coaching income. Fastest-rising cost compares the last 3 full months with the 3 before, by expense category.">
      <Row left="Top 10 customers' share of income" right={<b>{pctStr(k.top10)}</b>} />
      <Row left={k.topCoach ? `Top coach's share of coaching (${k.topCoach.name})` : "Top coach's share of coaching"} right={<b className={k.topCoach && k.topCoach.share > 0.5 ? AMBER : ""}>{pctStr(k.topCoach?.share ?? null)}</b>} />
      <Row left={k.rising ? `Fastest-rising cost: ${k.rising.cat}` : "Fastest-rising cost"} right={k.rising
        ? <Drill to={exp ? expensesUrl({ from: `${ymAdd(cur, -3)}-01`, to: monthR(ymAdd(cur, -1)).to }, k.rising.cat) : null} label={`${k.rising.cat} up ${Math.round(k.rising.pct * 100)}%. See these expenses for the last 3 months`} className="font-bold text-danger">▲ {Math.round(k.rising.pct * 100)}%</Drill>
        : <span className="text-muted">None rising</span>} />
    </Card>
  );
}

export function Ownership({ rows, earned }: { rows: ReturnType<typeof ownershipRows>; earned: number }) {
  return (
    <Card title="Ownership" sub="Shown because Show ownership is on. It prints only while it's on."
      how="Put in is capital recorded in the Investor module, less voided entries. Paid out is investor payouts. Earned back is paid out as a share of what each put in. The venue's earnings not yet paid out stay in the business.">
      {!rows.length ? <Empty>No investors recorded yet.</Empty> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[460px] text-[14px]">
            <thead><tr className="text-left text-[12px] text-muted"><th className="py-1 font-medium">Investor</th><th className="py-1 text-right font-medium">Share</th><th className="py-1 text-right font-medium">Put in</th><th className="py-1 text-right font-medium">Paid out so far</th><th className="py-1 pl-3 font-medium">Earned back</th></tr></thead>
            <tbody>{rows.map((x) => (
              <tr key={x.id} className="border-t border-line">
                <td className="py-1.5">{x.name}{x.isOwner ? <span className="text-muted"> (owner)</span> : null}</td><td className="num text-right">{x.share}%</td><td className="num text-right">{peso(x.putIn)}</td><td className="num text-right">{peso(x.paidOut)}</td>
                <td className="w-32 pl-3"><Prog share={x.back ?? 0} label={`${x.name}: ${pctStr(x.back)} earned back`} /><span className="num text-[12px] text-muted">{pctStr(x.back)}</span></td>
              </tr>))}</tbody>
          </table>
          <p className="mt-2 text-[12px] text-muted">Venue profit since opening: {peso(earned)}.</p>
        </div>
      )}
    </Card>
  );
}
