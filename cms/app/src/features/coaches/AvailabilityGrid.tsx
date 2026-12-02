import { useMemo, useState } from "react";
import { query, where } from "firebase/firestore";
import { addDays, hourLabel, isoPlus, mondayOf, rangesOn, todayISO, type AvailSeries, type CoachProfile, type Schedule } from "@pm/shared";
import { Button, Icon, Sheet } from "@pm/ui";
import { col, ref, useLive } from "@/data/live";
import { useLiveDoc, useLiveQuery } from "@/data/useQuery";
import { bookedConflicts, useCoachSeries } from "@/data/coachAvail";
import { AvailabilityCalendar } from "./AvailabilityCalendar";

export interface CoachBookingDoc { coachId: string; date: string; hour: number; hours: number; court: number; slots: string[]; product: string; clientName: string; note: string | null; coachStatus: "pending" | "accepted" | "declined"; answeredByName?: string | null; fee?: number; payRate?: number }
const label = (h: number) => (h === 24 ? "12 AM" : hourLabel(h));
const wk = (a: string) => `${new Date(`${a}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric" })} – ${new Date(`${addDays(a, 6)}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })}`;

/** Booking hours of the venue (Court Bookings › Schedule), for warnings on availability outside them. */
export function useBookingHours(): { open: number; close: number } {
  const t = useLive((s) => s.tenant);
  const pub = useLiveDoc<{ schedule?: Schedule }>(t ? ref(t, "settings", "public") : null, [t]);
  return { open: pub.data?.schedule?.open ?? 7, close: pub.data?.schedule?.close ?? 22 };
}

/** Coaches › Availability: a week with coaches as rows. Booked (purple), waiting (blue), open hours (green). */
export function AvailabilityGrid({ edit, calendarFor, setCalendarFor }: { edit: boolean; calendarFor: string | null; setCalendarFor: (id: string | null) => void }) {
  const t = useLive((s) => s.tenant)!, coaches = useLive((s) => s.coaches).filter((c) => c.active);
  const [ws, setWs] = useState(mondayOf(todayISO()));
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(ws, i)), [ws]);
  const series = useCoachSeries(null);
  const bk = useLiveQuery<CoachBookingDoc>(query(col(t, "coachBookings"), where("date", ">=", ws), where("date", "<=", addDays(ws, 6))), [t, ws]);
  const hours = useBookingHours();
  const of = (id: string) => series.rows.filter((s) => s.coachId === id);
  const cal = calendarFor ? coaches.find((c) => c.id === calendarFor) ?? null : null;
  const live = bk.rows.filter((b) => b.coachStatus !== "declined");

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-1">
        <button aria-label="Previous week" onClick={() => setWs(isoPlus(ws, -7))} className="grid size-11 place-items-center rounded-full hover:bg-fill"><Icon name="chevron_left" /></button>
        <b className="min-w-[200px] text-center">{wk(ws)}</b>
        <button aria-label="Next week" onClick={() => setWs(isoPlus(ws, 7))} className="grid size-11 place-items-center rounded-full hover:bg-fill"><Icon name="chevron_right" /></button>
        {ws !== mondayOf(todayISO()) ? <Button variant="plain" onClick={() => setWs(mondayOf(todayISO()))}>This week</Button> : null}
      </div>
      {!coaches.length ? <p className="rounded-[var(--radius-card)] bg-bg p-6 text-center text-muted">No coaches yet. Add one in the Coaches view.</p> : (
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-border">
          <table className="w-full min-w-[860px] table-fixed border-collapse text-[13px]">
            <thead><tr className="bg-bg"><th className="w-[170px] px-3 py-2 text-left font-semibold">Coach</th>
              {days.map((d) => <th key={d} className={`px-2 py-2 font-semibold ${d === todayISO() ? "text-accent" : ""}`}>{new Date(`${d}T00:00`).toLocaleDateString("en-PH", { weekday: "short", day: "numeric" })}</th>)}</tr></thead>
            <tbody>
              {coaches.map((c) => { const S = of(c.id), B = live.filter((b) => b.coachId === c.id), bad = bookedConflicts(S, B); return (
                <tr key={c.id} className="border-t border-line align-top">
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    <button onClick={() => setCalendarFor(c.id)} className="flex min-h-11 items-center gap-2.5 text-left">
                      <span className="grid size-9 shrink-0 place-items-center rounded-full text-[14px] font-semibold text-white" style={{ background: c.color }}>{c.name.replace(/^coach\s+/i, "").slice(0, 1).toUpperCase()}</span>
                      <span className="min-w-0"><b className="block truncate font-medium">{c.name}</b><span className="block text-[12px] text-muted">{B.filter((b) => b.coachStatus === "accepted").length} booked{B.some((b) => b.coachStatus === "pending") ? `, ${B.filter((b) => b.coachStatus === "pending").length} waiting` : ""}</span></span>
                    </button>
                  </th>
                  {!S.length ? <td colSpan={7} className="px-3 py-2 text-muted"><span className="mr-3">Customers can't book {c.name} until their hours are set.</span>{edit ? <Button variant="tinted" className="min-h-9" onClick={() => setCalendarFor(c.id)}>Set hours</Button> : null}</td>
                    : days.map((d) => { const here0 = B.filter((b) => b.date === d), taken = new Set(here0.flatMap((b) => Array.from({ length: b.hours }, (_, k) => b.hour + k))), R = freeRanges(rangesOn(S, d), taken), here = B.filter((b) => b.date === d).sort((a, b) => a.hour - b.hour), warn = bad.some((x) => x.date === d); return (
                      <td key={d} className="border-l border-line px-1.5 py-2">
                        {here.map((b) => <span key={`${b.date}${b.hour}${b.court}`} title={`${b.clientName}, ${b.product}, Court ${b.court}`} className={`mb-1 block truncate rounded-md px-1.5 py-0.5 font-medium ${b.coachStatus === "pending" ? "bg-[#e8f0fe] text-[#0a63f6]" : "bg-[#f1ebfd] text-[#6d28d9]"}`}>{label(b.hour)} {b.clientName.split(" ")[0]}{b.coachStatus === "pending" ? "?" : ""}</span>)}
                        {R.map((r) => <span key={r.from} className="mb-1 block truncate rounded-md bg-accent-soft px-1.5 py-0.5 text-[#166534]">{label(r.from)}–{label(r.to)}</span>)}
                        {!R.length && !here.length ? <span className="text-muted">Not available</span> : null}
                        {warn ? <span className="flex items-center gap-1 text-warn" title={`Booked, but ${c.name} is off`}><Icon name="warning" className="text-[16px]" />Off but booked</span> : null}
                      </td>); })}
                </tr>); })}
            </tbody>
          </table>
        </div>)}
      {cal ? <CoachCalendarSheet coach={cal} series={of(cal.id)} edit={edit} hours={hours} booked={live.filter((b) => b.coachId === cal.id)} onClose={() => setCalendarFor(null)} /> : null}
    </div>
  );
}

/** Open ranges minus booked hours, for display. */
function freeRanges(R: { from: number; to: number }[], taken: Set<number>) {
  const out: { from: number; to: number }[] = [];
  for (const r of R) for (let h = r.from; h < r.to; h++) { if (taken.has(h)) continue; const l = out[out.length - 1]; if (l && l.to === h) l.to++; else out.push({ from: h, to: h + 1 }); }
  return out;
}

export function CoachCalendarSheet({ coach, series, edit, hours, booked, onClose }: { coach: CoachProfile; series: AvailSeries[]; edit: boolean; hours: { open: number; close: number }; booked: { date: string; hour: number; hours: number }[]; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title={`${coach.name}'s hours`}>
      <AvailabilityCalendar coach={coach} series={series} edit={edit} open={hours.open} close={hours.close} booked={booked} />
    </Sheet>
  );
}
