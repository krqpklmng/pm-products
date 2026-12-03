/** Payroll: hours -> pay. Money is integer centavos, times are minutes since midnight (a stint may run past 1440), dates are Manila YYYY-MM-DD. */
import { isoPlus } from "./dates";

export type Holiday = "regular" | "special";
export type DayKind = "ordinary" | "rest" | "special" | "specialRest" | "regular" | "regularRest";
export interface PayMult { ordinary: number; rest: number; special: number; specialRest: number; regular: number; regularRest: number; otOrdinary: number; otPremium: number; night: number }
export interface PaySettings { period: "weekly" | "semi"; mult: PayMult; otAfterMin: number; nightFrom: number; nightTo: number; holidays: Record<string, Holiday>; holidayNames: Record<string, string> }

/** DOLE rates: rest day 130%, special 130% (150% on rest day), regular holiday 200% (260% on rest day), OT +25% (+30% on holidays and rest days), night +10%. */
export const PH_MULT: PayMult = { ordinary: 1, rest: 1.3, special: 1.3, specialRest: 1.5, regular: 2, regularRest: 2.6, otOrdinary: 1.25, otPremium: 1.3, night: 1.1 };
export const PAY_DEFAULTS: PaySettings = { period: "semi", mult: PH_MULT, otAfterMin: 480, nightFrom: 1320, nightTo: 360, holidays: {}, holidayNames: {} };

/**
 * 2026: Proclamation No. 1006 s.2025 (text read on lawphil.net).
 * 2027: from news reports of the proclamation (number not verified) — check against the Official Gazette.
 * Eid'l Fitr / Eid'l Adha (regular) are proclaimed separately after the NCMF sets the dates.
 * // not yet proclaimed / unverified: Eid'l Fitr 2026, Eid'l Adha 2026, Eid'l Fitr 2027, Eid'l Adha 2027
 */
export const PH_HOLIDAYS: Record<string, { kind: Holiday; name: string }> = {
  "2026-01-01": { kind: "regular", name: "New Year's Day" },
  "2026-02-17": { kind: "special", name: "Chinese New Year" },
  "2026-04-02": { kind: "regular", name: "Maundy Thursday" },
  "2026-04-03": { kind: "regular", name: "Good Friday" },
  "2026-04-04": { kind: "special", name: "Black Saturday" },
  "2026-04-09": { kind: "regular", name: "Araw ng Kagitingan" },
  "2026-05-01": { kind: "regular", name: "Labor Day" },
  "2026-06-12": { kind: "regular", name: "Independence Day" },
  "2026-08-21": { kind: "special", name: "Ninoy Aquino Day" },
  "2026-08-31": { kind: "regular", name: "National Heroes Day" },
  "2026-11-01": { kind: "special", name: "All Saints' Day" },
  "2026-11-02": { kind: "special", name: "All Souls' Day" },
  "2026-11-30": { kind: "regular", name: "Bonifacio Day" },
  "2026-12-08": { kind: "special", name: "Feast of the Immaculate Conception" },
  "2026-12-24": { kind: "special", name: "Christmas Eve" },
  "2026-12-25": { kind: "regular", name: "Christmas Day" },
  "2026-12-30": { kind: "regular", name: "Rizal Day" },
  "2026-12-31": { kind: "special", name: "Last Day of the Year" },
  "2027-01-01": { kind: "regular", name: "New Year's Day" },
  "2027-02-06": { kind: "special", name: "Chinese New Year" },
  "2027-03-25": { kind: "regular", name: "Maundy Thursday" },
  "2027-03-26": { kind: "regular", name: "Good Friday" },
  "2027-03-27": { kind: "special", name: "Black Saturday" },
  "2027-04-09": { kind: "regular", name: "Araw ng Kagitingan" },
  "2027-05-01": { kind: "regular", name: "Labor Day" },
  "2027-06-12": { kind: "regular", name: "Independence Day" },
  "2027-08-21": { kind: "special", name: "Ninoy Aquino Day" },
  "2027-08-30": { kind: "regular", name: "National Heroes Day" },
  "2027-11-01": { kind: "special", name: "All Saints' Day" },
  "2027-11-02": { kind: "special", name: "All Souls' Day" },
  "2027-11-30": { kind: "regular", name: "Bonifacio Day" },
  "2027-12-08": { kind: "special", name: "Feast of the Immaculate Conception" },
  "2027-12-24": { kind: "special", name: "Christmas Eve" },
  "2027-12-25": { kind: "regular", name: "Christmas Day" },
  "2027-12-30": { kind: "regular", name: "Rizal Day" },
  "2027-12-31": { kind: "special", name: "Last Day of the Year" },
};

export interface PayRate { personId: string; personKind: "staff" | "coach"; personName: string; rate: number; restDays: number[]; mult: PayMult | null; active: boolean }
export interface EntryEdit { from: number; to: number; breakMin: number; by: string; at: number; reason: string }
export interface TimeEntry { id: string; personId: string; personKind: "staff" | "coach"; personName: string; date: string; from: number; to: number; breakMin: number; source: "manual" | "schedule" | "clock"; rosterId: string | null; note: string | null; runId: string | null; edited: EntryEdit[] | null }
export type BucketKey = DayKind | `${DayKind}Ot` | "night";
export interface PayBucket { key: BucketKey; minutes: number; mult: number; amount: number }
export interface Adjustment { label: string; amount: number }
export interface RunLine { personId: string; personName: string; designation: string; rate: number; mult: PayMult; buckets: PayBucket[]; minutes: number; adjustments: Adjustment[]; gross: number; net: number; expenseId: string | null }
export interface PayCheck { personId: string; date: string; kind: "long" | "overlap" | "edited" | "noHours" | "flatHoliday"; text: string }

const dow = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const round2 = (x: number) => Math.round(x * 100) / 100;
const pad = (n: number) => String(n).padStart(2, "0");

export function dayKind(date: string, restDays: number[], holidays: Record<string, Holiday>): DayKind {
  const h = holidays[date], rest = restDays.includes(dow(date));
  if (h === "regular") return rest ? "regularRest" : "regular";
  if (h === "special") return rest ? "specialRest" : "special";
  return rest ? "rest" : "ordinary";
}

export function periodOf(date: string, period: PaySettings["period"]): { start: string; end: string } {
  if (period === "weekly") {
    const start = isoPlus(date, -((dow(date) + 6) % 7));
    return { start, end: isoPlus(start, 6) };
  }
  const ym = date.slice(0, 7), d = +date.slice(8, 10);
  if (d <= 15) return { start: `${ym}-01`, end: `${ym}-15` };
  const last = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7), 0)).getUTCDate();
  return { start: `${ym}-16`, end: `${ym}-${last}` };
}

export function periodShift(start: string, period: PaySettings["period"], n: number): { start: string; end: string } {
  if (period === "weekly") return periodOf(isoPlus(start, 7 * n), period);
  const k = +start.slice(0, 4) * 24 + (+start.slice(5, 7) - 1) * 2 + (+start.slice(8, 10) > 15 ? 1 : 0) + n;
  const y = Math.floor(k / 24), m = Math.floor((k % 24) / 2) + 1;
  return periodOf(`${y}-${pad(m)}-${k % 2 ? "16" : "01"}`, period);
}

const overlap = (a: number, b: number, c: number, d: number) => Math.max(0, Math.min(b, d) - Math.max(a, c));

/** Buckets for one person on one date. OT is the last `ot` clock minutes; the break comes off regular time. */
export function dayPay(entries: TimeEntry[], rate: number, mult: PayMult, s: PaySettings, kind: DayKind): PayBucket[] {
  const stints = [...entries].sort((a, b) => a.from - b.from);
  const clock = stints.reduce((n, e) => n + e.to - e.from, 0);
  const paid = Math.max(0, clock - stints.reduce((n, e) => n + e.breakMin, 0));
  const ot = Math.max(0, paid - s.otAfterMin);
  const dayMult = mult[kind], otMult = kind === "ordinary" ? mult.otOrdinary : round2(dayMult * mult.otPremium);
  const amt = (min: number, m: number) => Math.round((min * rate * m) / 60);
  const isNight = (a: number, b: number) => overlap(a, b, s.nightFrom, 1440) + overlap(a, b, 0, s.nightTo) + overlap(a, b, 1440, 1440 + s.nightTo);

  let left = ot, nReg = 0, nOt = 0;
  for (const e of [...stints].reverse()) {
    const take = Math.min(left, e.to - e.from);
    left -= take;
    nOt += isNight(e.to - take, e.to);
    nReg += isNight(e.from, e.to - take);
  }

  // Night is placed on clock times but never pays unpaid (break) time.
  nReg = Math.min(nReg, paid - ot);
  nOt = Math.min(nOt, ot);
  const out: PayBucket[] = [
    { key: kind, minutes: paid - ot, mult: dayMult, amount: amt(paid - ot, dayMult) },
    { key: `${kind}Ot`, minutes: ot, mult: otMult, amount: amt(ot, otMult) },
  ];
  if (mult.night > 1) out.push({ key: "night", minutes: nReg + nOt, mult: mult.night, amount: Math.round((nReg * rate * dayMult * (mult.night - 1)) / 60) + Math.round((nOt * rate * otMult * (mult.night - 1)) / 60) });
  return out.filter((b) => b.minutes > 0);
}

const byDate = (entries: TimeEntry[]) => {
  const m = new Map<string, TimeEntry[]>();
  for (const e of entries) m.set(e.date, [...(m.get(e.date) ?? []), e]);
  return m;
};

export function personPay(entries: TimeEntry[], r: PayRate, s: PaySettings): { buckets: PayBucket[]; minutes: number; gross: number } {
  const merged = new Map<BucketKey, PayBucket>();
  for (const [date, es] of byDate(entries)) {
    for (const b of dayPay(es, r.rate, r.mult ?? s.mult, s, dayKind(date, r.restDays, s.holidays))) {
      const cur = merged.get(b.key);
      merged.set(b.key, cur ? { ...cur, minutes: cur.minutes + b.minutes, amount: cur.amount + b.amount } : b);
    }
  }
  const buckets = [...merged.values()];
  return { buckets, minutes: buckets.filter((b) => b.key !== "night").reduce((n, b) => n + b.minutes, 0), gross: buckets.reduce((n, b) => n + b.amount, 0) };
}

export function runLine(entries: TimeEntry[], r: PayRate, s: PaySettings, designation: string, adjustments: Adjustment[]): RunLine {
  const p = personPay(entries, r, s);
  return { personId: r.personId, personName: r.personName, designation, rate: r.rate, mult: r.mult ?? s.mult, buckets: p.buckets, minutes: p.minutes, adjustments, gross: p.gross, net: p.gross + adjustments.reduce((n, a) => n + a.amount, 0), expenseId: null };
}

const MD = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const md = (d: string) => `${MD[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}`;

export function payChecks(entries: TimeEntry[], roster: { personId: string; date: string }[], rates: PayRate[], s: PaySettings): PayCheck[] {
  const out: PayCheck[] = [], worked = new Set<string>();
  const people = new Map<string, TimeEntry[]>();
  for (const e of entries) people.set(e.personId, [...(people.get(e.personId) ?? []), e]);
  for (const [personId, list] of people) {
    const r = rates.find((x) => x.personId === personId);
    for (const [date, es] of byDate(list)) {
      worked.add(`${personId}|${date}`);
      const name = es[0]!.personName, sorted = [...es].sort((a, b) => a.from - b.from);
      const clock = sorted.reduce((n, e) => n + e.to - e.from, 0);
      if (clock > 840) out.push({ personId, date, kind: "long", text: `${name} has ${hm(clock)} on ${md(date)}.` });
      if (sorted.some((e, i) => i > 0 && e.from < Math.max(...sorted.slice(0, i).map((x) => x.to)))) out.push({ personId, date, kind: "overlap", text: `${name} has overlapping hours on ${md(date)}.` });
      if (es.some((e) => e.edited?.length)) out.push({ personId, date, kind: "edited", text: `${name}'s hours on ${md(date)} were edited.` });
      const kind = dayKind(date, r?.restDays ?? [], s.holidays);
      if (kind !== "ordinary" && (r?.mult ?? s.mult)[kind] === 1) out.push({ personId, date, kind: "flatHoliday", text: `${name} worked a holiday or rest day on ${md(date)} paid at the plain rate.` });
    }
  }
  for (const x of roster) {
    if (worked.has(`${x.personId}|${x.date}`)) continue;
    out.push({ personId: x.personId, date: x.date, kind: "noHours", text: `${rates.find((r) => r.personId === x.personId)?.personName ?? "Someone"} was on the schedule on ${md(x.date)} with no hours.` });
  }
  return out;
}

const x = (m: number) => `×${m.toFixed(2)}`;
export const bucketLabel = (k: BucketKey, m: PayMult): string => {
  if (k === "night") return `Night shift +${Math.round((m.night - 1) * 100)}%`;
  if (k === "ordinary") return "Regular";
  if (k === "ordinaryOt") return `Overtime ${x(m.otOrdinary)}`;
  const ot = k.endsWith("Ot"), day = (ot ? k.slice(0, -2) : k) as Exclude<DayKind, "ordinary">;
  const name = { rest: "Rest day", special: "Special holiday", specialRest: "Special holiday + rest day", regular: "Regular holiday", regularRest: "Regular holiday + rest day" }[day];
  return ot ? `${name} overtime ${x(round2(m[day] * m.otPremium))}` : `${name} ${x(m[day])}`;
};

export const hm = (min: number): string => `${Math.floor(min / 60)}:${pad(min % 60)}`;
