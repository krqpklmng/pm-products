/** Staff schedule: one record per shift. Times are minutes since midnight in 30-minute steps; dates are Manila YYYY-MM-DD. */
import { isoPlus } from "./dates";

export interface RosterShift { id: string; personId: string; personName: string; personKind: "staff" | "coach"; date: string; from: number; to: number; roleId: string | null; groupId: string | null; note: string | null }
export interface DutyRole { id: string; name: string; color: string }

export const MAX_REPEAT_WEEKS = 12;
export const ROLE_COLORS = ["#0a63f6", "#7c3aed", "#15803d", "#d97706", "#db2777", "#0891b2"];

export function minLabel(m: number): string {
  const h = Math.floor(m / 60), mm = m % 60, h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(mm).padStart(2, "0")} ${h % 24 < 12 ? "AM" : "PM"}`;
}

export const timeOptions = (open: number, close: number): number[] => {
  const out: number[] = [];
  for (let m = open * 60; m <= close * 60; m += 30) out.push(m);
  return out;
};

/** "" when valid, else a message for the manager. */
export function timeError(from: number, to: number, open: number, close: number): string {
  if (from % 30 || to % 30) return "Use half-hour times.";
  if (to <= from) return "Pick an end time after the start time.";
  if (from < open * 60 || to > close * 60) return `Shifts must be within ${minLabel(open * 60)} – ${minLabel(close * 60)}.`;
  return "";
}

const dow = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

/** Dates in the `weeks` weeks starting at `start` that fall on a chosen weekday (0 = Sunday). */
export function repeatDates(start: string, weekdays: number[], weeks: number): string[] {
  const n = Math.min(MAX_REPEAT_WEEKS, Math.max(1, Math.round(weeks) || 1)) * 7;
  return Array.from({ length: n }, (_, i) => isoPlus(start, i)).filter((d) => weekdays.includes(dow(d)));
}

/** Other shifts of the same person that overlap the candidate (touching ends do not overlap). */
export function overlapsOf(all: RosterShift[], c: { id?: string; personId: string; date: string; from: number; to: number }): RosterShift[] {
  return all.filter((s) => s.id !== c.id && s.personId === c.personId && s.date === c.date && s.from < c.to && c.from < s.to);
}

/** Monday..Sunday of the week containing `iso`. */
export function weekDates(iso: string): string[] {
  const start = isoPlus(iso, -((dow(iso) + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => isoPlus(start, i));
}

/** Sunday-first month cells: leading nulls, then every date of "YYYY-MM". */
export function monthCells(ym: string): (string | null)[] {
  const first = `${ym}-01`, n = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate();
  return [...Array<null>(dow(first)).fill(null), ...Array.from({ length: n }, (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`)];
}

/** Lane (0, 1, …) for each shift of one day, in input order: overlapping shifts of a row stack in separate lanes. */
export function lanesOf(shifts: { from: number; to: number }[]): number[] {
  const ends: number[] = [], out: number[] = Array(shifts.length).fill(0);
  [...shifts.keys()].sort((a, b) => shifts[a]!.from - shifts[b]!.from).forEach((i) => {
    let l = ends.findIndex((e) => e <= shifts[i]!.from);
    if (l < 0) l = ends.length;
    ends[l] = shifts[i]!.to; out[i] = l;
  });
  return out;
}

/** People on duty in each half hour from `open` to `close` (hours). A person with two overlapping shifts counts once. */
export function coverageOf(shifts: Pick<RosterShift, "personId" | "from" | "to">[], open: number, close: number): number[] {
  return Array.from({ length: (close - open) * 2 }, (_, i) => {
    const m = open * 60 + i * 30;
    return new Set(shifts.filter((s) => s.from <= m && m < s.to).map((s) => s.personId)).size;
  });
}
