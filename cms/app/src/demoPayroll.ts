// Sample payroll for demo mode (pure data; written by seedPayroll in demo.ts): four people, the Nov 16-30 2026 period (mockup screens A-C), one draft run.
import { PH_HOLIDAYS, type Adjustment, type PayRate, type PaySettings, type TimeEntry } from "@pm/shared";

const H = (h: number, m = 0) => h * 60 + m;
// The full built-in PH list, as a venue gets it; Nov 30 is the period's holiday.
const ph = Object.entries(PH_HOLIDAYS);
export const DEMO_PAY_SETTINGS: Pick<PaySettings, "holidays" | "holidayNames"> = {
  holidays: Object.fromEntries(ph.map(([d, h]) => [d, h.kind])),
  holidayNames: Object.fromEntries(ph.map(([d, h]) => [d, h.name])),
};

type Who = { id: string; name: string; kind: "staff" | "coach"; designation: string; rate: number; restDays: number[]; coachId?: string };
export const DEMO_PEOPLE: Who[] = [
  { id: "u-ana", name: "Ana Reyes", kind: "staff", designation: "Front desk", rate: 8000, restDays: [4] },
  { id: "u-jun", name: "Jun Bautista", kind: "staff", designation: "Front desk lead", rate: 7500, restDays: [3] },
  { id: "u-lea", name: "Lea Santos", kind: "staff", designation: "Court marshal", rate: 7000, restDays: [] },
  { id: "u-migs", name: "Coach Migs", kind: "staff", designation: "Queue marshal", rate: 9000, restDays: [], coachId: "dk-migs" },
];

type Stint = [date: string, from: number, to: number, breakMin?: number, x?: Partial<TimeEntry>];
const d = (n: number) => `2026-11-${n}`;
const eve = (n: number): Stint => [d(n), H(14), H(22)], day = (n: number): Stint => [d(n), H(8), H(17), 60];
const ANA: Stint[] = [
  eve(16), [d(17), H(14), H(23, 30)], eve(18), eve(20), day(21), day(22), eve(23), eve(24),
  [d(26), H(14), H(18), 0, { source: "manual" }],
  [d(27), H(14, 20), H(22), 0, { edited: [{ from: H(14), to: H(22), breakMin: 0, by: "demo", at: Date.parse("2026-11-28T09:00:00+08:00"), reason: "Came in late" }] }],
  day(28), day(29), eve(30),
].map((s) => s as Stint);
const JUN: Stint[] = [16, 17, 18, 19, 20, 23, 24, 25, 26, 27, 30].map((n) => [d(n), H(8), H(16, 30), 30]);
const LEA: Stint[] = [17, 18, 19, 20, 21, 24, 25, 26, 27, 28, 30].map((n) => [d(n), H(16), H(22)]);
const MIGS: Stint[] = [16, 18, 20, 23, 25, 27].map((n) => [d(n), H(17), H(21)]);
const STINTS: Record<string, Stint[]> = { "u-ana": ANA, "u-jun": JUN, "u-lea": LEA, "u-migs": MIGS };

export const demoRates = (): PayRate[] => DEMO_PEOPLE.map((p) => ({ personId: p.id, personKind: p.kind, personName: p.name, rate: p.rate, restDays: p.restDays, mult: null, active: true }));
export const demoEntries = (): Omit<TimeEntry, "id">[] => DEMO_PEOPLE.flatMap((p) => STINTS[p.id]!.map(([date, from, to, breakMin = 0, x = {}]) => ({
  personId: p.id, personKind: p.kind, personName: p.name, date, from, to, breakMin, source: "manual" as const, rosterId: null, note: null, runId: null, edited: null, ...x,
})));
export const DEMO_ADJUSTMENTS: Record<string, Adjustment[]> = { "u-jun": [{ label: "Cash advance", amount: -50000 }] };
