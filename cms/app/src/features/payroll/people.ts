import type { PayMult, PaySettings } from "@pm/shared";

const sorted = (o: object) => JSON.stringify(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
/** True when the editable parts of two settings are equal (key order ignored). */
export const samePay = (a: PaySettings, b: PaySettings) =>
  a.period === b.period && a.otAfterMin === b.otAfterMin && sorted(a.mult) === sorted(b.mult)
  && sorted(a.holidays) === sorted(b.holidays) && sorted(a.holidayNames) === sorted(b.holidayNames);

export interface PayPerson { id: string; kind: "staff" | "coach"; name: string; designation: string }
interface StaffDoc { id: string; name?: string; username?: string; designation?: string; deleted?: boolean; active?: boolean; coachId?: string | null }
interface CoachDoc { id: string; name: string; uid: string | null; active: boolean }

/** Roster person id (coach profile id) → payroll person id (the linked login's uid), for coaches that have a login. */
export function coachLogins(staff: { id: string; coachId?: string | null }[], coaches: { id: string; uid: string | null }[]): Map<string, string> {
  const uids = new Set(staff.map((s) => s.id)), m = new Map<string, string>();
  for (const c of coaches) if (c.uid && uids.has(c.uid)) m.set(c.id, c.uid);
  for (const s of staff) if (s.coachId) m.set(s.coachId, s.id);
  return m;
}

/** Logins (turned-off ones only while they still have a rate) plus coach profiles that have no login (a coach with a login is listed once, as staff). Never the app role. */
export function payPeople(staff: StaffDoc[], coaches: CoachDoc[], rated: Set<string> = new Set()): PayPerson[] {
  const linked = new Set(staff.map((s) => s.coachId).filter(Boolean)), uids = new Set(staff.map((s) => s.id));
  const a: PayPerson[] = staff.filter((s) => !s.deleted && (s.active !== false || rated.has(s.id))).map((s) => ({ id: s.id, kind: "staff", name: s.name || s.username || "Staff", designation: s.designation ?? "" }));
  const b: PayPerson[] = coaches.filter((c) => c.active && !linked.has(c.id) && !(c.uid && uids.has(c.uid))).map((c) => ({ id: c.id, kind: "coach", name: c.name, designation: "Coach" }));
  return [...a, ...b].sort((x, y) => x.name.localeCompare(y.name));
}

export const MULT_KEYS: [keyof PayMult, string][] = [
  ["ordinary", "Ordinary day"], ["otOrdinary", "Ordinary day overtime"], ["rest", "Rest day"], ["special", "Special non-working day"],
  ["specialRest", "Special day on a rest day"], ["regular", "Regular holiday"], ["regularRest", "Regular holiday on a rest day"],
  ["otPremium", "Holiday and rest-day overtime (day rate ×)"], ["night", "Night shift (10 PM – 6 AM)"],
];

export type MultText = Record<keyof PayMult, string>;

/** Text inputs → PayMult (each 1 to 5, rounded to 2 decimals), or null if any is out of range. */
export function parseMult(v: MultText): PayMult | null {
  const out = {} as PayMult;
  for (const [k] of MULT_KEYS) {
    const n = Number(v[k]);
    if (v[k].trim() === "" || !(n >= 1 && n <= 5)) return null;
    out[k] = Math.round(n * 100) / 100;
  }
  return out;
}
export const multText = (m: PayMult) => Object.fromEntries(MULT_KEYS.map(([k]) => [k, m[k].toFixed(2)])) as MultText;
