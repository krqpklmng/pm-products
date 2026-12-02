import { useState } from "react";
import { addDays, copyFee, hourLabel, mondayOf, peso, todayISO, weekOutlook, type CoachProfile } from "@pm/shared";
import { useVenueCharge } from "@/data/coachSettings";
import { Icon } from "@pm/ui";
import { useCoachBookings } from "@/data/coachBookings";
import { useCoachEarnings } from "@/data/coachEarnings";

const wk = (a: string) => `${new Date(`${a}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric" })} – ${new Date(`${addDays(a, 6)}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })}`;
const when = (d: string, h: number | null) => `${new Date(`${d}T00:00`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" })}${h != null ? `, ${hourLabel(h)}` : ""}`;

/** The coach's earnings for a week: sessions at the package coach fee, the venue charge, what was paid, what is still coming. Read-only. */
export function CoachEarnings({ coach }: { coach: CoachProfile }) {
  const [ws, setWs] = useState(mondayOf(todayISO()));
  const bk = useCoachBookings(coach.id, ws, addDays(ws, 6));
  const pays = useCoachEarnings(coach.id);
  const done = bk.rows.filter((b) => b.coachStatus === "accepted").sort((a, b) => (a.date + a.hour).localeCompare(b.date + b.hour));
  const fee = (b: { fee?: number; payRate?: number; hours: number }) => copyFee(b, coach.payRate);
  const { rate } = useVenueCharge(), wkO = weekOutlook(bk.rows, ws, rate, coach.payRate);
  const final = pays.rows.filter((p) => p.status === "final");
  const inPayout = (d: string, h: number) => final.some((p) => p.sessions.some((s) => s.date === d && s.hour === h));
  const earned = wkO.net;
  const week = final.filter((p) => p.weekStart === ws), paid = week.reduce((n, p) => n + p.paid, 0), owed = week.reduce((n, p) => n + p.total, 0);
  const toCome = Math.max(0, earned - paid);
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <button aria-label="Previous week" onClick={() => setWs(addDays(ws, -7))} className="grid size-11 place-items-center rounded-full hover:bg-fill"><Icon name="chevron_left" /></button>
        <b className="text-[15px]">{wk(ws)}</b>
        <button aria-label="Next week" onClick={() => setWs(addDays(ws, 7))} className="grid size-11 place-items-center rounded-full hover:bg-fill"><Icon name="chevron_right" /></button>
      </div>
      <div className="mb-1 grid grid-cols-2 gap-2">
        <Kpi label="Sessions" value={String(done.length)} sub={`${done.reduce((n, b) => n + b.hours, 0)} hours`} />
        <Kpi label="You earned" value={peso(earned)} sub={wkO.charge ? `${peso(wkO.fees)} fees − ${peso(wkO.charge)} venue charge` : "Coach fees"} />
        <Kpi label="Paid to you" value={peso(paid)} sub={week.length ? (paid >= owed ? "Payout paid" : `Payout ${peso(owed)}`) : "No payout yet"} />
        <Kpi label="Still to receive" value={peso(toCome)} warn={toCome > 0} sub={toCome ? "Paid in a later payout" : "All paid"} />
      </div>
      <h2 className="mb-2 mt-5 px-1 text-[13px] font-semibold text-muted">Sessions</h2>
      <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
        {done.map((b) => { const ok = inPayout(b.date, b.hour); return (
          <li key={b.id} className="flex items-center gap-3 px-4 py-3 text-[14px]">
            <span className="min-w-0 flex-1"><b className="block font-semibold">{b.clientName}</b><span className="text-muted">{when(b.date, b.hour)}. {b.product}, {b.hours} hr{b.hours > 1 ? "s" : ""}</span></span>
            <span className="text-right"><b className="num block">{peso(fee(b))}</b><span className={`rounded-md px-1.5 py-0.5 text-[12px] font-semibold ${ok ? "bg-accent-soft text-accent" : "bg-[#fdf3e4] text-[#a15c04]"}`}>{ok ? "In a payout" : "Not yet"}</span></span>
          </li>); })}
        {!done.length ? <li className="p-6 text-center text-muted">No sessions this week.</li> : null}
      </ul>
      <h2 className="mb-2 mt-5 px-1 text-[13px] font-semibold text-muted">Payouts</h2>
      <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
        {final.sort((a, b) => b.weekStart.localeCompare(a.weekStart)).slice(0, 8).map((p) => (
          <li key={p.weekStart + p.total} className="flex items-center gap-3 px-4 py-3 text-[14px]">
            <span className="min-w-0 flex-1"><b className="block font-semibold">{wk(p.weekStart)}</b>
              <span className="text-muted">{p.sessions.length} session{p.sessions.length === 1 ? "" : "s"}{p.adjustments.map((a) => `, ${a.amount < 0 ? "minus" : "plus"} ${peso(Math.abs(a.amount))} ${a.label.toLowerCase()}`).join("")}</span></span>
            <span className="text-right"><b className="num block">{peso(p.total)}</b><span className="text-[12px] text-muted">{p.paid >= p.total ? "Paid" : p.paid ? `${peso(p.paid)} paid` : "Not paid yet"}</span></span>
          </li>))}
        {!final.length ? <li className="p-6 text-center text-muted">No payouts yet. The venue pays out by week.</li> : null}
      </ul>
    </div>
  );
}

function Kpi({ label, value, sub, warn }: { label: string; value: string; sub: string; warn?: boolean }) {
  return <div className="rounded-[var(--radius-card)] bg-bg px-3.5 py-3"><small className="text-[13px] text-muted">{label}</small><b className={`num block text-[22px] font-semibold ${warn ? "text-warn" : ""}`}>{value}</b><small className="text-[13px] text-muted">{sub}</small></div>;
}
