import { dayKind, dayPay, isoPlus, personPay, type DayKind, type PayBucket, type PayCheck, type PayRate, type PaySettings, type TimeEntry } from "@pm/shared";

export const MAX_OUT = 1800; // 6:00 AM the next day

/** "87h 40m", "12h", "40m"; "—" for none. */
export const dur = (min: number): string => (min <= 0 ? "—" : `${min >= 60 ? `${Math.floor(min / 60)}h` : ""}${min % 60 ? `${min >= 60 ? " " : ""}${min % 60}m` : ""}`);
/** "8:00" for the timesheet; "–" for none. */
export const hmDash = (min: number): string => (min <= 0 ? "–" : `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`);
export const money = (c: number): string => (c / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dowOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
export const dShort = (iso: string) => `${MON[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}`;
export const dRow = (iso: string) => `${DOW[dowOf(iso)]} ${+iso.slice(8, 10)}`;
export const dayName = (n: number) => DOW[n]!;
export const periodLabel = (s: string, e: string) =>
  `${dShort(s)} – ${s.slice(0, 7) === e.slice(0, 7) ? +e.slice(8, 10) : dShort(e)}, ${e.slice(0, 4)}`;

/** "HH:MM" from a time input to minutes; null when empty or malformed. */
export function toMin(v: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v);
  return m && +m[1]! < 24 && +m[2]! < 60 ? +m[1]! * 60 + +m[2]! : null;
}
export const toHHMM = (min: number): string => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Empty string when the times can be saved. Out may run to 6:00 AM the next day (1800). */
export function checkTimes(from: number | null, to: number | null, breakMin: number): string {
  if (from === null) return "Enter a start time.";
  if (to === null) return "Enter an end time.";
  if (to > MAX_OUT) return "End time can't be after 6:00 AM the next day.";
  if (from >= to) return "Start must be before the end.";
  if (!Number.isInteger(breakMin) || breakMin < 0) return "Break must be 0 or more minutes.";
  if (breakMin >= to - from) return "Break must be shorter than the shift.";
  return "";
}

export interface Draft { from: string; to: string; brk: string }
/** Time-input text to minutes. An end at or before the start is the next day (so 10 PM to 1 AM is 1320 to 1500). */
export function parseDraft(d: Draft): { from: number | null; to: number | null; brk: number; err: string } {
  const from = toMin(d.from), t = toMin(d.to), brk = d.brk.trim() === "" ? 0 : Number(d.brk);
  const to = t === null ? null : from !== null && t <= from ? t + 1440 : t;
  return { from, to, brk, err: checkTimes(from, to, brk) };
}

export interface PersonRow {
  personId: string; name: string; rate: number; regular: number; ot: number; special: number; night: number;
  minutes: number; gross: number; checks: PayCheck[]; entries: number;
}
const sum = (b: PayBucket[], f: (x: PayBucket) => boolean) => b.filter(f).reduce((n, x) => n + x.minutes, 0);

/** One row per person on payroll, even with no hours. Entries must already be the period's. */
export function personRows(entries: TimeEntry[], rates: PayRate[], s: PaySettings, checks: PayCheck[]): PersonRow[] {
  return rates.filter((r) => r.active).map((r) => {
    const mine = entries.filter((e) => e.personId === r.personId), p = personPay(mine, r, s);
    return {
      personId: r.personId, name: r.personName, rate: r.rate, minutes: p.minutes, gross: p.gross, entries: mine.length,
      regular: sum(p.buckets, (b) => b.key === "ordinary"),
      ot: sum(p.buckets, (b) => b.key.endsWith("Ot")),
      special: sum(p.buckets, (b) => b.key !== "ordinary" && b.key !== "night" && !b.key.endsWith("Ot")),
      night: sum(p.buckets, (b) => b.key === "night"),
      checks: checks.filter((c) => c.personId === r.personId),
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export interface DayRow {
  key: string; date: string; kind: DayKind; entry: TimeEntry | null; first: boolean;
  hours: number; ot: number; night: number; pay: number;
}

/** A row per entry, or one thin row for a day with none, for every date from start to end. Day totals sit on the day's first row. */
export function dayRows(start: string, end: string, entries: TimeEntry[], r: PayRate, s: PaySettings): DayRow[] {
  const out: DayRow[] = [];
  for (let d = start; d <= end; d = isoPlus(d, 1)) {
    const kind = dayKind(d, r.restDays, s.holidays), es = entries.filter((e) => e.date === d).sort((a, b) => a.from - b.from);
    if (!es.length) { out.push({ key: d, date: d, kind, entry: null, first: true, hours: 0, ot: 0, night: 0, pay: 0 }); continue; }
    const b = dayPay(es, r.rate, r.mult ?? s.mult, s, kind);
    const tot = { hours: sum(b, (x) => x.key !== "night"), ot: sum(b, (x) => x.key.endsWith("Ot")), night: sum(b, (x) => x.key === "night"), pay: b.reduce((n, x) => n + x.amount, 0) };
    es.forEach((e, i) => out.push({ key: e.id, date: d, kind, entry: e, first: i === 0, ...(i === 0 ? tot : { hours: 0, ot: 0, night: 0, pay: 0 }) }));
  }
  return out;
}
