import { useEffect, useState } from "react";
import { addDays, copyFee, dayOutlook, hourLabel, mondayOf, peso, rangesOn, todayISO, weekOutlook, type AvailSeries, type CoachProfile } from "@pm/shared";
import { Button, toast } from "@pm/ui";
import { answerAsCoach, useCoachBookings, type CoachBooking } from "@/data/coachBookings";
import { useCoachEarnings } from "@/data/coachEarnings";
import { useVenueCharge } from "@/data/coachSettings";
import { DeclineSheet, waited } from "./CoachRequests";

const span = (b: { hour: number; hours: number }) => `${hourLabel(b.hour)}–${hourLabel(b.hour + b.hours)}`;
const dayName = (d: string) => new Date(`${d}T00:00`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" });
const wk = (a: string) => `${new Date(`${a}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric" })} – ${new Date(`${addDays(a, 6)}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric" })}`;

/** The hour now, updated each minute. */
function useHour() {
  const [h, setH] = useState(() => new Date().getHours());
  useEffect(() => { const t = setInterval(() => setH(new Date().getHours()), 60_000); return () => clearInterval(t); }, []);
  return h;
}

/** Coach Home: today at a glance, requests to answer, and what this week brings (after the venue charge). */
export function CoachHome({ coach, series, onOpen }: { coach: CoachProfile; series: AvailSeries[]; onOpen: (tab: "schedule" | "requests" | "earnings") => void }) {
  const today = todayISO(), ws = mondayOf(today), nowH = useHour();
  const bk = useCoachBookings(coach.id, ws, addDays(ws, 13));
  const { rate } = useVenueCharge();
  const pays = useCoachEarnings(coach.id);
  const [busy, setBusy] = useState<string | null>(null), [decline, setDecline] = useState<CoachBooking | null>(null);
  const day = dayOutlook(bk.rows, rangesOn(series, today), today, nowH);
  const week = weekOutlook(bk.rows, ws, rate, coach.payRate);
  const openLeft = Array.from({ length: 7 }, (_, i) => addDays(ws, i)).filter((d) => d >= today)
    .reduce((n, d) => n + dayOutlook(bk.rows, rangesOn(series, d), d, d === today ? nowH : -1).open.reduce((k, r) => k + r.to - r.from, 0), 0);
  const pending = bk.rows.filter((b) => b.coachStatus === "pending" && b.date >= today).sort((a, b) => (a.date + a.hour).localeCompare(b.date + b.hour));
  const last = pays.rows.filter((p) => p.status === "final").sort((a, b) => b.weekStart.localeCompare(a.weekStart))[0];
  const left = day.sessions.filter((s) => s.hour + s.hours > nowH);
  const summary = [left.length ? `${left.length} session${left.length > 1 ? "s" : ""} today` : day.sessions.length ? "Done for today" : "No sessions today", pending.length ? `${pending.length} request${pending.length > 1 ? "s need" : " needs"} your answer` : ""].filter(Boolean).join(". ") + ".";
  const card = day.now ?? (day.next && day.next.date === today ? day.next : null);

  async function accept(b: CoachBooking) {
    setBusy(b.id);
    try { const r = await answerAsCoach(b.id, true, null, coach.name); toast(r === "ok" ? `Accepted. ${b.clientName} is booked with you.` : "Already answered by the venue."); }
    catch { toast("Couldn't accept. Check your connection and try again.", "error"); }
    setBusy(null);
  }

  return (
    <div>
      <p className="mb-1 px-1 text-[15px] text-muted">{bk.loading ? " " : summary}</p>

      {card ? (
        <button onClick={() => onOpen("schedule")} className={`mt-4 block w-full rounded-[var(--radius-card)] border-[1.5px] p-4 text-left ${day.now ? "border-accent bg-accent-soft/40" : "border-border"}`}>
          <span className={`flex items-center gap-2 text-[13px] font-semibold ${day.now ? "text-accent" : "text-muted"}`}>
            {day.now ? <><i className="size-2 rounded-full bg-accent" />Now, until {hourLabel(card.hour + card.hours)}</> : `Next at ${hourLabel(card.hour)}, in ${card.hour - nowH} hr${card.hour - nowH > 1 ? "s" : ""}`}
          </span>
          <b className="mt-1 block text-[20px] font-semibold">{card.clientName}</b>
          <span className="text-[15px] text-muted">{card.product}, Court {card.court}, {span(card)}</span>
        </button>
      ) : null}

      {pending.length ? <section className="mt-5">
        <h2 className="mb-2 px-1 text-[13px] font-semibold text-muted">Waiting for your answer</h2>
        {pending.slice(0, 3).map((b) => (
          <article key={b.id} className="mb-2 rounded-[var(--radius-card)] border border-border p-4">
            <div className="flex items-baseline justify-between gap-2"><b className="text-[17px] font-semibold">{b.clientName}</b>
              <span className="text-[13px] text-warn">{waited(b.createdAt?.toMillis()) ? `Asked ${waited(b.createdAt?.toMillis())} ago` : "New"}</span></div>
            <p className="mb-3 text-[15px] text-muted">{b.product}, {dayName(b.date)}, {span(b)}. You earn <b className="num text-ink">{peso(copyFee(b, coach.payRate))}</b></p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="plain" className="!bg-[#fdecec] !text-danger" disabled={!!busy} onClick={() => setDecline(b)}>Decline</Button>
              <Button busy={busy === b.id} disabled={!!busy} onClick={() => void accept(b)}>Accept</Button>
            </div>
          </article>))}
        {pending.length > 3 ? <Button variant="plain" className="w-full" onClick={() => onOpen("requests")}>See all {pending.length} requests</Button> : null}
      </section> : null}

      <section className="mt-5">
        <h2 className="mb-2 px-1 text-[13px] font-semibold text-muted">Today</h2>
        <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
          {day.sessions.map((s) => (
            <li key={s.id} className="flex items-center gap-3 px-4 py-3 text-[15px]">
              <span className="num w-14 shrink-0 text-[14px] text-muted">{hourLabel(s.hour)}</span>
              <span className="min-w-0 flex-1"><b className="block truncate font-semibold">{s.clientName}</b><span className="text-[13px] text-muted">{s.product}, {s.hours} hr{s.hours > 1 ? "s" : ""}, Court {s.court}</span></span>
              {day.now?.id === s.id ? <span className="rounded-md bg-accent-soft px-2 py-0.5 text-[12px] font-semibold text-accent">Now</span>
                : s.hour + s.hours <= nowH ? <span className="text-[13px] text-muted">Done</span> : <span className="text-[13px] text-muted">in {s.hour - nowH} hr{s.hour - nowH > 1 ? "s" : ""}</span>}
            </li>))}
          {day.open.map((r) => (
            <li key={r.from} className="flex items-center gap-3 px-4 py-3 text-[15px]">
              <span className="num w-14 shrink-0 text-[14px] text-muted">{hourLabel(r.from)}</span>
              <span className="flex-1 text-accent">Open for booking until {hourLabel(r.to)}</span>
            </li>))}
          {!day.sessions.length && !day.open.length ? <li className="p-5 text-center text-[15px] text-muted">{series.length ? "No sessions and no open hours left today." : "No hours set yet. Add them in Availability."}</li> : null}
        </ul>
      </section>

      <section className="mt-5">
        <h2 className="mb-2 px-1 text-[13px] font-semibold text-muted">This week, {wk(ws)}</h2>
        <button onClick={() => onOpen("earnings")} className="block w-full rounded-[var(--radius-card)] border border-border p-4 text-left">
          <span className="grid grid-cols-3 gap-2">
            {([["Sessions", week.sessions], ["Hours", week.hours], ["Open hours left", openLeft]] as const).map(([k, v]) => <span key={k}><small className="block text-[12px] text-muted">{k}</small><b className="num text-[20px] font-semibold">{v}</b></span>)}
          </span>
          <span className="mt-3 block space-y-1 border-t border-line pt-3 text-[15px]">
            <span className="flex justify-between"><span className="text-muted">Coach fees</span><span className="num">{peso(week.fees)}</span></span>
            {week.charge ? <span className="flex justify-between"><span className="text-muted">Venue charge, {week.hours} hr{week.hours === 1 ? "" : "s"} × {peso(rate)}</span><span className="num">−{peso(week.charge)}</span></span> : null}
            <span className="flex justify-between pt-1 text-[17px] font-semibold"><span>You'll receive</span><span className="num">{peso(week.net)}</span></span>
          </span>
          <small className="mt-1.5 block text-[13px] text-muted">If all booked sessions happen. {last ? `Last payout: ${peso(last.total)}, ${last.paid >= last.total ? "paid" : "not paid yet"}.` : "No payouts yet."}</small>
        </button>
      </section>
      {decline ? <DeclineSheet b={decline} coach={coach} onClose={() => setDecline(null)} /> : null}
    </div>
  );
}
