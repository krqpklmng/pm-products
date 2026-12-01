import { useMemo, useState } from "react";
import { addDays, hourLabel, hoursOn, mondayOf, todayISO, type AvailSeries, type CoachProfile } from "@pm/shared";
import { Icon } from "@pm/ui";
import { useCoachBookings, type CoachBooking } from "@/data/coachBookings";

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
type Row = { kind: "open"; from: number; to: number } | { kind: "booked"; b: CoachBooking } | { kind: "gap"; from: number; to: number };

/** The coach's week: a day strip, then the day's open hours, sessions and requests in time order. */
export function CoachSchedule({ coach, series }: { coach: CoachProfile; series: AvailSeries[] }) {
  const [ws, setWs] = useState(mondayOf(todayISO())), [day, setDay] = useState(todayISO());
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(ws, i)), [ws]);
  const bk = useCoachBookings(coach.id, ws, addDays(ws, 6));
  const live = bk.rows.filter((b) => b.coachStatus !== "declined");
  const rows = useMemo(() => rowsOf(series, live.filter((b) => b.date === day), day), [series, live, day]);
  const [open, setOpen] = useState<CoachBooking | null>(null);
  const today = live.filter((b) => b.date === day), nAcc = today.filter((b) => b.coachStatus === "accepted").length, nPen = today.length - nAcc;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <button aria-label="Previous week" onClick={() => { setWs(addDays(ws, -7)); setDay(addDays(ws, -7)); }} className="grid size-11 place-items-center rounded-full hover:bg-fill"><Icon name="chevron_left" /></button>
        <b className="text-[15px]">{new Date(`${ws}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric" })} – {new Date(`${addDays(ws, 6)}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric" })}</b>
        <button aria-label="Next week" onClick={() => { setWs(addDays(ws, 7)); setDay(addDays(ws, 7)); }} className="grid size-11 place-items-center rounded-full hover:bg-fill"><Icon name="chevron_right" /></button>
      </div>
      <div className="mb-4 grid grid-cols-7 gap-1">
        {days.map((d) => { const L = live.filter((b) => b.date === d), sel = d === day; return (
          <button key={d} aria-pressed={sel} onClick={() => setDay(d)} className={`flex flex-col items-center gap-0.5 rounded-[14px] pb-2 pt-1.5 text-[12px] ${sel ? "bg-ink text-white/70" : "text-muted"}`}>
            <span>{DAY[new Date(`${d}T00:00`).getDay()]}</span><b className={`text-[17px] font-semibold ${sel ? "text-white" : d === todayISO() ? "text-accent" : "text-ink"}`}>{+d.slice(8)}</b>
            <span className="flex h-1.5 gap-0.5">{L.slice(0, 3).map((b) => <i key={b.id} className={`size-[5px] rounded-full ${b.coachStatus === "pending" ? "bg-[#0a63f6]" : "bg-[#7c3aed]"}`} />)}{!L.length && hoursOn(series, d).size ? <i className="size-[5px] rounded-full bg-[#c7d2c9]" /> : null}</span>
          </button>); })}
      </div>
      <p className="mb-2 px-1 text-[13px] font-semibold text-muted">{new Date(`${day}T00:00`).toLocaleDateString("en-PH", { weekday: "long", month: "short", day: "numeric" })}{today.length ? `: ${nAcc} session${nAcc === 1 ? "" : "s"}${nPen ? `, ${nPen} request${nPen > 1 ? "s" : ""}` : ""}` : ""}</p>
      {!rows.length ? <p className="rounded-[var(--radius-card)] bg-bg p-6 text-center text-muted">No hours set for this day. Add hours in Availability.</p> : (
        <ol className="space-y-2">
          {rows.map((r, i) => r.kind === "gap" ? <li key={i} className="py-1 text-center text-[12px] text-muted">Not available {hourLabel(r.from)} – {hourLabel(r.to)}</li>
            : r.kind === "open" ? <li key={i} className="flex gap-3"><span className="w-12 shrink-0 pt-2 text-right text-[12px] text-muted">{hourLabel(r.from)}</span>
                <span className="flex-1 rounded-[12px] border border-dashed border-[#9fd3b1] bg-[repeating-linear-gradient(135deg,#eaf6ee_0_8px,#f4fbf6_8px_16px)] px-3 py-2.5 text-[14px] font-medium text-accent" style={{ minHeight: 44 * (r.to - r.from) }}>Open, {hourLabel(r.from)}–{hourLabel(r.to)}</span></li>
            : <li key={i} className="flex gap-3"><span className="w-12 shrink-0 pt-2 text-right text-[12px] text-muted">{hourLabel(r.b.hour)}</span>
                <button onClick={() => setOpen(open?.id === r.b.id ? null : r.b)} className={`flex-1 rounded-[12px] border-l-4 px-3 py-2 text-left text-[14px] ${r.b.coachStatus === "pending" ? "border-[#0a63f6] bg-[#e8f0fe]" : "border-[#7c3aed] bg-[#f1ebfd]"}`} style={{ minHeight: 44 * r.b.hours }}>
                  <b className="block font-semibold">{r.b.coachStatus === "pending" ? `Request: ${r.b.clientName}` : r.b.clientName}</b>
                  {r.b.coachStatus === "pending" ? "Needs your reply in Requests" : `${r.b.product}, ${r.b.hours} hr${r.b.hours > 1 ? "s" : ""}, Court ${r.b.court}`}
                  {open?.id === r.b.id && r.b.note ? <span className="mt-1 block text-muted">Note: {r.b.note}</span> : null}
                </button></li>)}
        </ol>)}
    </div>
  );
}

function rowsOf(series: AvailSeries[], booked: CoachBooking[], date: string): Row[] {
  const open = hoursOn(series, date), taken = new Map<number, CoachBooking>();
  booked.forEach((b) => { for (let h = b.hour; h < b.hour + b.hours; h++) taken.set(h, b); });
  const hrs = [...new Set([...open.keys(), ...taken.keys()])].sort((a, b) => a - b), out: Row[] = [];
  for (const h of hrs) {
    const last = out[out.length - 1], end = last ? (last.kind === "booked" ? last.b.hour + last.b.hours : last.kind === "open" ? last.to : last.to) : null;
    if (end != null && h > end) out.push({ kind: "gap", from: end, to: h });
    const b = taken.get(h);
    if (b) { if (!(last?.kind === "booked" && last.b.id === b.id)) out.push({ kind: "booked", b }); }
    else if (last?.kind === "open" && last.to === h) last.to = h + 1;
    else out.push({ kind: "open", from: h, to: h + 1 });
  }
  return out;
}
