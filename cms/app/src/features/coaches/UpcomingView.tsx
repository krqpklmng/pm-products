import { query, where } from "firebase/firestore";
import { hourLabel, isoPlus, manilaHour, todayISO, upcomingSessions } from "@pm/shared";
import { col, useLive } from "@/data/live";
import { useLiveQuery } from "@/data/useQuery";
import type { CoachBooking } from "@/data/coachBookings";

const DAYS = 14;
const dayName = (d: string, today: string) => d === today ? "Today" : d === isoPlus(today, 1) ? "Tomorrow" : new Date(`${d}T00:00`).toLocaleDateString("en-PH", { weekday: "long", month: "short", day: "numeric" });

/** Coaches › Upcoming: booked and waiting coaching sessions for the next two weeks, by day. */
export function UpcomingView() {
  const t = useLive((s) => s.tenant)!, coaches = useLive((s) => s.coaches);
  const today = todayISO();
  const bk = useLiveQuery<CoachBooking>(query(col(t, "coachBookings"), where("date", ">=", today), where("date", "<=", isoPlus(today, DAYS - 1))), [t, today]);
  const L = upcomingSessions(bk.rows, today, manilaHour(Date.now()));
  const coach = (id: string) => coaches.find((c) => c.id === id);
  const days = [...new Set(L.map((b) => b.date))];
  if (!L.length) return <p className="rounded-[var(--radius-card)] bg-bg p-6 text-center text-muted">{bk.loading ? "Loading sessions…" : "No coaching sessions in the next two weeks."}</p>;
  return (
    <div>
      {days.map((d) => (
        <section key={d} className="mb-5">
          <h2 className="mb-2 px-1 text-[15px] font-semibold">{dayName(d, today)}</h2>
          <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
            {L.filter((b) => b.date === d).map((b) => { const c = coach(b.coachId); return (
              <li key={b.id} className="flex flex-col gap-1 px-4 py-3 text-[14px] sm:flex-row sm:gap-3">
                <b className="flex shrink-0 items-center gap-2 font-semibold sm:w-[140px]"><span className="size-2.5 rounded-full" style={{ background: c?.color ?? "var(--color-muted)" }} aria-hidden />{hourLabel(b.hour)}–{hourLabel(b.hour + b.hours)}</b>
                <span className="min-w-0 flex-1"><b className="font-medium">{b.clientName}</b> with {c?.name ?? "Coach"}
                  <span className="block text-muted">{b.product}, Court {b.court}.{b.note ? ` ${b.note}` : ""}</span>
                  {b.coachStatus === "pending" ? <span className="mt-1 inline-block rounded-md bg-[#e8f0fe] px-2 py-0.5 text-[12px] font-semibold text-[#0a63f6]">Waiting for coach</span> : null}</span>
              </li>); })}
          </ul>
        </section>))}
      <p className="px-1 text-[13px] text-muted">Showing the next {DAYS} days. Older and later sessions are in Availability.</p>
    </div>
  );
}
