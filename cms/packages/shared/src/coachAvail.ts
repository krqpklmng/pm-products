/** Coach availability: repeating schedules with per-day edits. Hours are whole, `to` exclusive, local dates YYYY-MM-DD. */
import { coachKey } from "./bookings";

export interface AvailRange { from: number; to: number }
export type AvailException = { off: true } | { ranges: AvailRange[]; autoAccept?: boolean };
export interface AvailSeries {
  id: string; coachId: string; name: string | null; days: number[]; ranges: AvailRange[]; autoAccept: boolean;
  start: string; end: string | null; color: string; exceptions: Record<string, AvailException>;
}

const dayOf = (date: string) => new Date(`${date}T00:00`).getDay();
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (date: string, n: number) => { const d = new Date(`${date}T00:00`); d.setDate(d.getDate() + n); return iso(d); };

/** Ranges one series gives on a date (exceptions applied), with their auto-accept flag. */
function seriesOn(s: AvailSeries, date: string): { ranges: AvailRange[]; auto: boolean } | null {
  if (date < s.start || (s.end && date > s.end) || !s.days.includes(dayOf(date))) return null;
  const e = s.exceptions[date];
  if (!e) return { ranges: s.ranges, auto: s.autoAccept };
  if ("off" in e) return null;
  return { ranges: e.ranges, auto: e.autoAccept ?? s.autoAccept };
}

/** Open hours of a date across all series: hour → { auto }. An hour is auto when any covering range is auto. */
export function hoursOn(series: AvailSeries[], date: string): Map<number, { auto: boolean }> {
  const M = new Map<number, { auto: boolean }>();
  for (const s of series) {
    const on = seriesOn(s, date);
    if (!on) continue;
    for (const r of on.ranges) for (let h = r.from; h < r.to; h++) M.set(h, { auto: (M.get(h)?.auto ?? false) || on.auto });
  }
  return M;
}

export function isCoachOpen(series: AvailSeries[], date: string, hour: number, hours: number): boolean {
  const M = hoursOn(series, date);
  for (let h = hour; h < hour + hours; h++) if (!M.has(h)) return false;
  return true;
}

export function autoAcceptAt(series: AvailSeries[], date: string, hour: number, hours: number): boolean {
  const M = hoursOn(series, date);
  for (let h = hour; h < hour + hours; h++) if (!M.get(h)?.auto) return false;
  return true;
}

/** "This and following days": old series ends the day before `from`; the new one starts at `from` with the patch and later exceptions. */
export function splitSeries(s: AvailSeries, from: string, patch: Partial<Pick<AvailSeries, "days" | "ranges" | "autoAccept" | "name">>, newId: string): [AvailSeries, AvailSeries] {
  const before = Object.fromEntries(Object.entries(s.exceptions).filter(([d]) => d < from));
  const after = Object.fromEntries(Object.entries(s.exceptions).filter(([d]) => d >= from));
  return [{ ...s, end: addDays(from, -1), exceptions: before }, { ...s, ...patch, id: newId, start: from, exceptions: after }];
}

/** Days and hours a series covers (exceptions ignored). No end date → zeros. */
export function seriesSummary(s: Pick<AvailSeries, "days" | "ranges" | "start" | "end">): { days: number; hours: number } {
  if (!s.end || s.end < s.start) return { days: 0, hours: 0 };
  const perDay = s.ranges.reduce((n, r) => n + Math.max(0, r.to - r.from), 0);
  let days = 0;
  for (let d = s.start; d <= s.end; d = addDays(d, 1)) if (s.days.includes(dayOf(d))) days++;
  return { days, hours: days * perDay };
}

/** "" when valid, else a message for the person editing. */
export function rangeError(ranges: AvailRange[]): string {
  if (ranges.some((r) => r.to <= r.from)) return "Pick an end time after the start time.";
  const L = [...ranges].sort((a, b) => a.from - b.from);
  for (let i = 1; i < L.length; i++) if (L[i]!.from < L[i - 1]!.to) return "These hours overlap. Combine them into one.";
  return "";
}

/** First start (date, hour) from `from` within `horizonDays` where the coach is open for `hours` and not booked. */
export function nextOpen(series: AvailSeries[], takenCoach: Set<string>, coachId: string, from: { date: string; hour: number }, hours: number, horizonDays: number): { date: string; hour: number } | null {
  for (let i = 0; i < horizonDays; i++) {
    const date = addDays(from.date, i), M = hoursOn(series, date);
    const starts = [...M.keys()].sort((a, b) => a - b).filter((h) => i > 0 || h >= from.hour);
    for (const h of starts) {
      let ok = true;
      for (let k = h; k < h + hours; k++) if (!M.has(k) || takenCoach.has(coachKey(date, k, coachId))) { ok = false; break; }
      if (ok) return { date, hour: h };
    }
  }
  return null;
}

/** Open hours of a date as display ranges: touching hours merge unless the auto-accept setting changes. */
export function rangesOn(series: AvailSeries[], date: string): (AvailRange & { auto: boolean })[] {
  const M = hoursOn(series, date), out: (AvailRange & { auto: boolean })[] = [];
  for (const h of [...M.keys()].sort((a, b) => a - b)) {
    const last = out[out.length - 1], auto = M.get(h)!.auto;
    if (last && last.to === h && last.auto === auto) last.to = h + 1; else out.push({ from: h, to: h + 1, auto });
  }
  return out;
}
