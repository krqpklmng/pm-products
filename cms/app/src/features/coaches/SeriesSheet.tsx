import { useState } from "react";
import { hourLabel, rangeError, seriesSummary, type AvailRange, type AvailSeries, type CoachProfile } from "@pm/shared";
import { Button, Field, Icon, Sheet, toast } from "@pm/ui";
import { editDay, newSeriesId, saveSeries, splitFrom } from "@/data/coachAvail";

export type SeriesMode = { kind: "new"; date?: string } | { kind: "series"; s: AvailSeries } | { kind: "day"; s: AvailSeries; date: string } | { kind: "from"; s: AvailSeries; date: string };

const DAYS: [number, string][] = [[1, "M"], [2, "T"], [3, "W"], [4, "T"], [5, "F"], [6, "S"], [0, "S"]];
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const HOURS = Array.from({ length: 25 }, (_, h) => h);
const dayOf = (d: string) => new Date(`${d}T00:00`).getDay();
const nice = (d: string) => new Date(`${d}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
const today = () => new Date().toLocaleDateString("en-CA");
const label = (h: number) => (h === 24 ? "12 AM (midnight)" : hourLabel(h));

/** Add or change a repeating schedule, one day of it, or it from a date on. Hours are whole and follow the booking grid. */
export function SeriesSheet({ coach, all, mode, open, close, onClose }: { coach: CoachProfile; all: AvailSeries[]; mode: SeriesMode; open: number; close: number; onClose: () => void }) {
  const base = mode.kind === "new" ? null : mode.s;
  const dayEx = mode.kind === "day" ? mode.s.exceptions[mode.date] : undefined;
  const [name, setName] = useState(base?.name ?? "");
  const [days, setDays] = useState<number[]>(base?.days ?? (mode.kind === "new" && mode.date ? [dayOf(mode.date)] : [1, 3, 5]));
  const [ranges, setRanges] = useState<AvailRange[]>(dayEx && "ranges" in dayEx ? dayEx.ranges : base?.ranges ?? [{ from: Math.max(open, 6), to: Math.min(close, 10) }]);
  const [auto, setAuto] = useState(dayEx && "ranges" in dayEx ? dayEx.autoAccept ?? base!.autoAccept : base?.autoAccept ?? false);
  const [start, setStart] = useState(mode.kind === "new" ? mode.date ?? today() : base!.start);
  const [end, setEnd] = useState<string | null>(mode.kind === "new" ? (mode.date ?? null) : base!.end);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const oneDay = mode.kind === "day";
  const rErr = rangeError(ranges);
  const outside = ranges.some((r) => r.from < open || r.to > close);
  const sum = seriesSummary({ days, ranges, start, end });
  const title = mode.kind === "new" ? "Add availability" : mode.kind === "day" ? `${DAY_NAMES[dayOf(mode.date)]}, ${nice(mode.date)} only` : mode.kind === "from" ? `From ${nice(mode.date)} on` : "Edit schedule";
  const valid = !rErr && ranges.length > 0 && (oneDay || (days.length > 0 && (!end || end >= start)));

  async function save() {
    setBusy(true); setErr("");
    try {
      if (mode.kind === "day") await editDay(coach, all, mode.s, mode.date, { ranges, autoAccept: auto });
      else if (mode.kind === "from") await splitFrom(coach, all, mode.s, mode.date, { name: name.trim() || null, days, ranges, autoAccept: auto });
      else await saveSeries(coach, all, { id: base?.id ?? newSeriesId(), coachId: coach.id, name: name.trim() || null, days, ranges, autoAccept: auto, start, end, color: base?.color ?? coach.color, exceptions: base?.exceptions ?? {} });
      toast("Availability saved"); onClose();
    } catch (e) { setErr((e as Error).message.includes("permission") ? "You can't change this coach's hours." : "Couldn't save. Check your connection and try again."); }
    setBusy(false);
  }

  return (
    <Sheet open onClose={onClose} title={title} footer={<><Button variant="plain" onClick={onClose}>Cancel</Button><Button busy={busy} disabled={!valid} onClick={() => void save()}>Save</Button></>}>
      <div className="space-y-5">
        {oneDay ? <p className="text-[15px] text-muted">Only this day changes. The rest of {base!.name ?? "the schedule"} stays the same.</p> : null}
        {mode.kind === "from" ? <p className="text-[15px] text-muted">{base!.name ?? "This schedule"} keeps its hours until {nice(mode.date)}. These hours apply from then on.</p> : null}
        {!oneDay ? <Field label="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} placeholder="Weekday mornings" /> : null}
        {!oneDay ? <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-muted">Repeats on</legend>
          <div className="grid grid-cols-7 gap-1.5">
            {DAYS.map(([d, l]) => <button key={d} type="button" aria-pressed={days.includes(d)} aria-label={DAY_NAMES[d]} onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}
              className={`min-h-11 rounded-[12px] text-[15px] font-semibold ${days.includes(d) ? "bg-accent text-white" : "bg-fill"}`}>{l}</button>)}
          </div>
        </fieldset> : null}
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-muted">Hours</legend>
          {ranges.map((r, i) => (
            <div key={i} className="mb-2 grid grid-cols-[1fr_auto_1fr_44px] items-center gap-2">
              <HourSelect aria-label="From" value={r.from} onChange={(v) => setRanges(ranges.map((x, j) => (j === i ? { ...x, from: v } : x)))} max={23} />
              <span className="text-muted">to</span>
              <HourSelect aria-label="To" value={r.to} onChange={(v) => setRanges(ranges.map((x, j) => (j === i ? { ...x, to: v } : x)))} min={1} />
              <button type="button" aria-label="Remove these hours" disabled={ranges.length === 1} onClick={() => setRanges(ranges.filter((_, j) => j !== i))} className="grid size-11 place-items-center rounded-full text-muted hover:bg-fill disabled:opacity-30"><Icon name="close" /></button>
            </div>))}
          <Button type="button" variant="tinted" onClick={() => { const last = ranges[ranges.length - 1]; const from = Math.min(23, (last?.to ?? open) + 2); setRanges([...ranges, { from, to: Math.min(24, from + 2) }]); }}><Icon name="add" />Add hours</Button>
          {rErr ? <p role="alert" className="mt-2 text-[13px] text-danger">{rErr}</p> : outside ? <p className="mt-2 text-[13px] text-warn">Hours outside {label(open)}–{label(close)} won't show to customers.</p> : null}
        </fieldset>
        {mode.kind === "new" || mode.kind === "series" ? <div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            <Field label="Ends" type="date" value={end ?? ""} disabled={end == null} onChange={(e) => setEnd(e.target.value || null)} />
          </div>
          <label className="mt-2 flex min-h-11 items-center justify-between"><span>No end date</span>
            <input type="checkbox" role="switch" checked={end == null} onChange={(e) => setEnd(e.target.checked ? null : start)} className="size-6 accent-[var(--color-accent)]" /></label>
        </div> : null}
        <label className="flex min-h-11 items-start justify-between gap-3">
          <span>Confirm bookings automatically<span className="block text-[13px] text-muted">{auto ? "Customers who book these hours are confirmed right away." : "You accept or decline each booking in Requests."}</span></span>
          <input type="checkbox" role="switch" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="mt-1 size-6 shrink-0 accent-[var(--color-accent)]" />
        </label>
        {!oneDay && valid ? <p className="rounded-[var(--radius-card)] bg-accent-soft px-4 py-3 text-[14px] text-[#14532d]">
          Every {days.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DAY_NAMES[d]).join(", ")}, {ranges.map((r) => `${label(r.from)}–${label(r.to)}`).join(" and ")}
          {mode.kind === "from" ? `, from ${nice(mode.date)}.` : end ? `, from ${nice(start)} to ${nice(end)}. That's ${sum.days} days, ${sum.hours} bookable hours.` : `, from ${nice(start)}, no end date.`}
        </p> : null}
        {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
      </div>
    </Sheet>
  );
}

function HourSelect({ value, onChange, min = 0, max = 24, ...p }: { value: number; onChange: (v: number) => void; min?: number; max?: number; "aria-label": string }) {
  return (
    <select {...p} value={value} onChange={(e) => onChange(+e.target.value)} className="min-h-11 w-full rounded-[var(--radius-field)] bg-fill px-3 outline-none ring-accent focus:ring-2">
      {HOURS.filter((h) => h >= min && h <= max).map((h) => <option key={h} value={h}>{label(h)}</option>)}
    </select>
  );
}
