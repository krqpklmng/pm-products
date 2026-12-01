import { useMemo, useState } from "react";
import { hourLabel, rangesOn, type AvailSeries, type CoachProfile } from "@pm/shared";
import { Button, Icon, Sheet, toast } from "@pm/ui";
import { dayOffAll, deleteSeries, editDay } from "@/data/coachAvail";
import { SeriesSheet, type SeriesMode } from "./SeriesSheet";

const pad = (n: number) => String(n).padStart(2, "0");
const ym = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const today = () => new Date().toLocaleDateString("en-CA");
const label = (h: number) => (h === 24 ? "12 AM" : hourLabel(h));
const rText = (L: { from: number; to: number }[]) => L.map((r) => `${label(r.from)}–${label(r.to)}`).join(" and ");
const long = (d: string) => new Date(`${d}T00:00`).toLocaleDateString("en-PH", { weekday: "long", month: "short", day: "numeric" });
const short = (d: string) => new Date(`${d}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Coach availability as a month calendar: a bar per schedule each day (solid = confirmed automatically, outlined = coach confirms). */
export function AvailabilityCalendar({ coach, series, edit, open = 7, close = 22, booked = [] }: {
  coach: CoachProfile; series: AvailSeries[]; edit: boolean; open?: number; close?: number; booked?: { date: string; hour: number; hours: number }[];
}) {
  const [month, setMonth] = useState(() => ym(new Date()));
  const [day, setDay] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SeriesMode | null>(null);
  const cells = useMemo(() => {
    const first = new Date(`${month}-01T00:00`), n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return [...Array<null>(first.getDay()).fill(null), ...Array.from({ length: n }, (_, i) => `${month}-${pad(i + 1)}`)];
  }, [month]);
  const shift = (k: number) => { const d = new Date(`${month}-01T00:00`); d.setMonth(d.getMonth() + k); setMonth(ym(d)); };
  const covering = (d: string) => series.filter((s) => d >= s.start && (!s.end || d <= s.end) && s.days.includes(new Date(`${d}T00:00`).getDay()));
  const t = today();

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <button aria-label="Previous month" onClick={() => shift(-1)} className="grid size-11 place-items-center rounded-full hover:bg-fill"><Icon name="chevron_left" /></button>
        <b>{new Date(`${month}-01T00:00`).toLocaleDateString("en-PH", { month: "long", year: "numeric" })}</b>
        <button aria-label="Next month" onClick={() => shift(1)} className="grid size-11 place-items-center rounded-full hover:bg-fill"><Icon name="chevron_right" /></button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center" role="grid">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <span key={i} className="py-1 text-[12px] text-muted" aria-hidden>{d}</span>)}
        {cells.map((d, i) => {
          if (!d) return <span key={`b${i}`} />;
          const cov = covering(d), off = cov.length > 0 && cov.every((s) => { const e = s.exceptions[d]; return e && "off" in e; });
          const bars = cov.flatMap((s) => { const e = s.exceptions[d]; if (e && "off" in e) return []; const L = e && "ranges" in e ? e.ranges : s.ranges, auto = e && "ranges" in e ? e.autoAccept ?? s.autoAccept : s.autoAccept; return L.map((_, k) => ({ k: `${s.id}${k}`, color: e ? "var(--color-warn)" : s.color, auto })); });
          return (
            <button key={d} onClick={() => setDay(d)} aria-label={`${long(d)}${bars.length ? `, ${rText(rangesOn(series, d))}` : off ? ", day off" : ", not available"}`}
              className={`flex min-h-[52px] flex-col items-center gap-1 rounded-[12px] pt-1.5 text-[15px] hover:bg-fill ${d < t ? "text-muted/60" : ""}`}>
              <b className={`grid size-[26px] place-items-center rounded-full font-medium ${d === t ? "bg-accent text-white" : ""} ${off ? "text-muted line-through" : ""}`}>{+d.slice(8)}</b>
              <span className="flex w-7 flex-col gap-0.5">{bars.slice(0, 3).map((b) => <i key={b.k} className="block h-1 rounded-sm" style={b.auto ? { background: b.color } : { boxShadow: `inset 0 0 0 1.5px ${b.color}`, height: 5 }} />)}</span>
            </button>);
        })}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 px-1 text-[12px] text-muted">
        <span><i className="mr-1.5 inline-block h-1 w-3 rounded-sm bg-accent align-middle" />Confirmed automatically</span>
        <span><i className="mr-1.5 inline-block h-[5px] w-3 rounded-sm align-middle" style={{ boxShadow: "inset 0 0 0 1.5px var(--color-accent)" }} />You confirm</span>
        <span><i className="mr-1.5 inline-block h-1 w-3 rounded-sm bg-warn align-middle" />Changed for one day</span>
      </p>

      <div className="mb-2 mt-5 flex items-center justify-between px-1">
        <h3 className="text-[13px] font-semibold text-muted">Repeating schedules</h3>
        {edit ? <Button variant="tinted" onClick={() => setSheet({ kind: "new" })}><Icon name="add" />Add</Button> : null}
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
        {series.slice().sort((a, b) => a.start.localeCompare(b.start)).map((s) => (
          <li key={s.id}><button disabled={!edit} onClick={() => setSheet({ kind: "series", s })} className="flex min-h-16 w-full items-stretch gap-3 px-4 py-2.5 text-left hover:bg-bg disabled:hover:bg-transparent">
            <span className="w-1.5 shrink-0 rounded-sm" style={s.autoAccept ? { background: s.color } : { boxShadow: `inset 0 0 0 1.5px ${s.color}` }} />
            <span className="min-w-0 flex-1 text-[14px]"><b className="block font-semibold">{s.name ?? s.days.map((d) => DAY_NAMES[d]).join(", ")}</b>
              <span className="block text-[13px] text-muted">{s.days.map((d) => DAY_NAMES[d]).join(", ")}: {rText(s.ranges)}</span>
              <span className="block text-[13px] text-muted">{short(s.start)}{s.end ? ` – ${short(s.end)}` : ", no end date"}. {s.autoAccept ? "Confirmed automatically" : "Coach confirms each booking"}</span></span>
            {edit ? <Icon name="chevron_right" className="self-center text-muted" /> : null}
          </button></li>))}
        {!series.length ? <li className="p-6 text-center text-[15px] text-muted">No hours set. {edit ? "Add a repeating schedule so customers can book." : ""}</li> : null}
      </ul>

      {day ? <DaySheet date={day} coach={coach} all={series} covering={covering(day)} edit={edit} booked={booked.filter((b) => b.date === day).length} onClose={() => setDay(null)} onMode={(m) => { setDay(null); setSheet(m); }} /> : null}
      {sheet ? <SeriesSheet coach={coach} all={series} mode={sheet} open={open} close={close} onClose={() => setSheet(null)} /> : null}
    </div>
  );
}

function DaySheet({ date, coach, all, covering, edit, booked, onClose, onMode }: { date: string; coach: CoachProfile; all: AvailSeries[]; covering: AvailSeries[]; edit: boolean; booked: number; onClose: () => void; onMode: (m: SeriesMode) => void }) {
  const [busy, setBusy] = useState(false);
  const now = rangesOn(all, date), off = covering.length > 0 && !now.length;
  const run = async (fn: () => Promise<void>, ok: string) => { setBusy(true); try { await fn(); toast(ok); onClose(); } catch { toast("Couldn't save. Try again.", "error"); } setBusy(false); };
  const opt = "flex min-h-14 w-full items-center gap-3 px-4 text-left hover:bg-bg";
  return (
    <Sheet open onClose={onClose} title={long(date)} footer={<Button variant="plain" onClick={onClose}>Close</Button>}>
      <p className="mb-4 text-[15px] text-muted">{now.length ? rText(now) : off ? "Day off" : "Not available"}{booked ? `. ${booked} ${booked === 1 ? "session" : "sessions"} booked.` : "."}</p>
      {!edit ? null : covering.length === 0 ? (
        <Button variant="tinted" className="w-full" onClick={() => onMode({ kind: "new", date })}><Icon name="add" />Add hours on this day</Button>
      ) : (
        <div className="space-y-4">
          {covering.map((s) => { const e = s.exceptions[date]; return (
            <div key={s.id}>
              {covering.length > 1 ? <h3 className="mb-1.5 px-1 text-[13px] font-semibold text-muted">{s.name ?? "Schedule"}</h3> : null}
              <div className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
                <button className={opt} onClick={() => onMode({ kind: "day", s, date })}><span className="ms">edit_calendar</span><span className="flex-1">Change hours for this day only<small className="block text-[13px] text-muted">The rest of the schedule stays the same</small></span></button>
                {e ? <button className={opt} disabled={busy} onClick={() => void run(() => editDay(coach, all, s, date, null), "Back to the usual hours")}><span className="ms">undo</span><span className="flex-1">Undo the change on this day</span></button> : null}
                <button className={opt} onClick={() => onMode({ kind: "from", s, date })}><span className="ms">event_repeat</span><span className="flex-1">Edit this and following days<small className="block text-[13px] text-muted">From {short(date)} on</small></span></button>
                <button className={opt} onClick={() => onMode({ kind: "series", s })}><span className="ms">repeat</span><span className="flex-1">Edit the whole schedule<small className="block text-[13px] text-muted">{s.name ?? "Schedule"}, {short(s.start)}{s.end ? ` – ${short(s.end)}` : " on"}</small></span></button>
                <button className={`${opt} text-danger`} disabled={busy} onClick={() => { if (confirm(`Delete ${s.name ?? "this schedule"}? Booked sessions stay.`)) void run(() => deleteSeries(coach, all, s), "Schedule deleted"); }}><span className="ms">delete</span><span className="flex-1">Delete the whole schedule</span></button>
              </div>
            </div>); })}
          {!off ? <Button variant="tinted" className="w-full" busy={busy} onClick={() => void run(() => dayOffAll(coach, all, covering, date), `Day off on ${short(date)}`)}><Icon name="event_busy" />Mark this day off</Button> : null}
          {booked && !off ? <p className="text-[13px] text-muted">Booked sessions stay if you take the day off. Staff will see a warning.</p> : null}
        </div>
      )}
    </Sheet>
  );
}


