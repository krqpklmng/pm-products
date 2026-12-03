import { PH_HOLIDAYS, type PaySettings, type RosterShift, type RunLine, type TimeEntry } from "@pm/shared";

type Hol = Pick<PaySettings, "holidays" | "holidayNames">;
/** Adds the built-in PH holidays for every year the stored list has no date in (stored years are left as saved). */
export function withDefaultHolidays(stored: Hol): Hol {
  const have = new Set(Object.keys(stored.holidays).map((d) => d.slice(0, 4)));
  const holidays = { ...stored.holidays }, holidayNames = { ...stored.holidayNames };
  for (const [d, h] of Object.entries(PH_HOLIDAYS)) if (!have.has(d.slice(0, 4))) { holidays[d] = h.kind; holidayNames[d] = h.name; }
  return { holidays, holidayNames };
}

/** Schedule shifts to copy into time entries: only people on payroll, never a shift already copied. */
export function entriesFromRoster(shifts: RosterShift[], existing: TimeEntry[], onPayroll: Set<string>, _by: string, coachLogin: Map<string, string> = new Map()): Omit<TimeEntry, "id">[] {
  const done = new Set(existing.map((e) => e.rosterId).filter(Boolean));
  // a coach with a login is paid under the login's uid, but the schedule has the coach profile id
  const pid = (s: RosterShift) => coachLogin.get(s.personId) ?? s.personId;
  return shifts.filter((s) => onPayroll.has(pid(s)) && !done.has(s.id)).map((s) => ({
    personId: pid(s), personKind: coachLogin.has(s.personId) ? "staff" as const : s.personKind, personName: s.personName, date: s.date, from: s.from, to: s.to,
    breakMin: 0, source: "schedule" as const, rosterId: s.id, note: null, runId: null, edited: null,
  }));
}

/** Which entries a run locks, and which expenses it creates (one per positive net). */
export function finalizeWrites(run: { id: string; periodStart: string; periodEnd: string }, lines: RunLine[], entries: TimeEntry[], withExpenses: boolean): { entryIds: string[]; expenses: { personId: string; payee: string; amount: number }[] } {
  const people = new Set(lines.map((l) => l.personId));
  return {
    entryIds: entries.filter((e) => people.has(e.personId) && e.runId === null && e.date >= run.periodStart && e.date <= run.periodEnd).map((e) => e.id),
    expenses: withExpenses ? lines.filter((l) => l.net > 0).map((l) => ({ personId: l.personId, payee: l.personName, amount: l.net })) : [],
  };
}
