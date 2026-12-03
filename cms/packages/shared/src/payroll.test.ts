import { describe, expect, it } from "vitest";
import { PAY_DEFAULTS, PH_HOLIDAYS, PH_MULT, bucketLabel, dayKind, dayPay, hm, payChecks, periodOf, periodShift, personPay, runLine, type PayMult, type PayRate, type TimeEntry } from "./payroll";

const ANA: PayRate = { personId: "p1", personKind: "staff", personName: "Ana Reyes", rate: 8000, restDays: [4], mult: null, active: true };
let n = 0;
const E = (date: string, from: number, to: number, breakMin = 0): TimeEntry => ({ id: `e${++n}`, personId: "p1", personKind: "staff", personName: "Ana Reyes", date, from, to, breakMin, source: "manual", rosterId: null, note: null, runId: null, edited: null });
const ANA_ENTRIES = [
  E("2026-11-16", 840, 1320), E("2026-11-17", 840, 1410), E("2026-11-18", 840, 1320), E("2026-11-20", 840, 1320),
  E("2026-11-21", 480, 1020, 60), E("2026-11-22", 480, 1020, 60), E("2026-11-23", 840, 1320), E("2026-11-24", 840, 1320),
  E("2026-11-26", 840, 1080), E("2026-11-27", 860, 1320), E("2026-11-28", 480, 1020, 60), E("2026-11-29", 480, 1020, 60),
  E("2026-11-30", 840, 1320),
];

describe("payroll", () => {
  it("dayKind combines holiday and rest day", () => {
    const H = { "2026-11-30": "regular", "2026-12-08": "special" } as const;
    expect(dayKind("2026-11-30", [4], H)).toBe("regular");
    expect(dayKind("2026-11-30", [1], H)).toBe("regularRest");
    expect(dayKind("2026-12-08", [2], H)).toBe("specialRest");
    expect(dayKind("2026-11-26", [4], H)).toBe("rest");
    expect(dayKind("2026-11-27", [4], H)).toBe("ordinary");
  });
  it("periodOf / periodShift", () => {
    expect(periodOf("2026-11-20", "semi")).toEqual({ start: "2026-11-16", end: "2026-11-30" });
    expect(periodOf("2026-02-03", "semi")).toEqual({ start: "2026-02-01", end: "2026-02-15" });
    expect(periodOf("2026-02-20", "semi").end).toBe("2026-02-28");
    expect(periodOf("2026-12-03", "weekly")).toEqual({ start: "2026-11-30", end: "2026-12-06" });
    expect(periodShift("2026-11-16", "semi", 1)).toEqual({ start: "2026-12-01", end: "2026-12-15" });
    expect(periodShift("2026-12-01", "semi", -1)).toEqual({ start: "2026-11-16", end: "2026-11-30" });
    expect(periodShift("2026-12-16", "semi", 1)).toEqual({ start: "2027-01-01", end: "2027-01-15" });
    expect(periodShift("2026-11-30", "weekly", -1)).toEqual({ start: "2026-11-23", end: "2026-11-29" });
  });
  it("ordinary day with OT and night (mockup Nov 17)", () => {
    const b = dayPay([E("2026-11-17", 840, 1410)], 8000, PH_MULT, PAY_DEFAULTS, "ordinary");
    expect(b).toEqual([{ key: "ordinary", minutes: 480, mult: 1, amount: 64000 }, { key: "ordinaryOt", minutes: 90, mult: 1.25, amount: 15000 }, { key: "night", minutes: 90, mult: 1.1, amount: 1500 }]);
  });
  it("break comes off regular time; OT counted after 8 paid hours", () => {
    const b = dayPay([E("2026-11-21", 480, 1020, 60)], 8000, PH_MULT, PAY_DEFAULTS, "ordinary");
    expect(b).toEqual([{ key: "ordinary", minutes: 480, mult: 1, amount: 64000 }]);
  });
  it("split shift sums across stints before OT", () => {
    const b = dayPay([E("2026-11-18", 480, 720), E("2026-11-18", 900, 1260)], 8000, PH_MULT, PAY_DEFAULTS, "ordinary");
    expect(b.find((x) => x.key === "ordinaryOt")?.minutes).toBe(120);
  });
  it("overnight stint stays on its start date with night past midnight", () => {
    const b = dayPay([E("2026-11-20", 1200, 1560)], 8000, PH_MULT, PAY_DEFAULTS, "ordinary");
    expect(b).toEqual([{ key: "ordinary", minutes: 360, mult: 1, amount: 48000 }, { key: "night", minutes: 240, mult: 1.1, amount: 3200 }]);
  });
  it("holiday and rest-day multipliers", () => {
    expect(dayPay([E("2026-11-30", 840, 1320)], 8000, PH_MULT, PAY_DEFAULTS, "regular")[0]!.amount).toBe(128000);
    expect(dayPay([E("2026-11-26", 840, 1080)], 8000, PH_MULT, PAY_DEFAULTS, "rest")[0]!.amount).toBe(41600);
    const rr = dayPay([E("2026-11-30", 600, 1140)], 8000, PH_MULT, PAY_DEFAULTS, "regularRest");
    expect(rr).toEqual([{ key: "regularRest", minutes: 480, mult: 2.6, amount: 166400 }, { key: "regularRestOt", minutes: 60, mult: 3.38, amount: 27040 }]);
  });
  it("all multipliers at 1 pays the plain rate", () => {
    const one: PayMult = { ordinary: 1, rest: 1, special: 1, specialRest: 1, regular: 1, regularRest: 1, otOrdinary: 1, otPremium: 1, night: 1 };
    const b = dayPay([E("2026-11-30", 840, 1410)], 8000, one, PAY_DEFAULTS, "regular");
    expect(b.reduce((s, x) => s + x.amount, 0)).toBe(76000);
    expect(b.some((x) => x.key === "night")).toBe(false);
  });
  it("zero-minute day gives no buckets", () => {
    expect(dayPay([E("2026-11-16", 600, 660, 60)], 8000, PH_MULT, PAY_DEFAULTS, "ordinary")).toEqual([]);
  });
  it("night never pays break time", () => {
    expect(dayPay([E("2026-11-16", 1320, 1380, 60)], 8000, PH_MULT, PAY_DEFAULTS, "ordinary")).toEqual([]);
    expect(dayPay([E("2026-11-16", 1320, 1440, 60)], 8000, PH_MULT, PAY_DEFAULTS, "ordinary")).toEqual([{ key: "ordinary", minutes: 60, mult: 1, amount: 8000 }, { key: "night", minutes: 60, mult: 1.1, amount: 800 }]);
  });
  it("personPay matches the mockup's Ana total", () => {
    const p = personPay(ANA_ENTRIES, ANA, { ...PAY_DEFAULTS, holidays: { "2026-11-30": "regular" } });
    expect(p.gross).toBe(887433);
    expect(p.minutes).toBe(101 * 60 + 10);
  });
  it("per-person mult overrides venue mult", () => {
    const r = { ...ANA, restDays: [], mult: { ...PH_MULT, regular: 1 } };
    expect(personPay([E("2026-11-30", 840, 1320)], r, { ...PAY_DEFAULTS, holidays: { "2026-11-30": "regular" } }).gross).toBe(64000);
  });
  it("runLine applies adjustments to net", () => {
    const l = runLine([E("2026-11-16", 840, 1320)], { ...ANA, restDays: [], mult: null }, PAY_DEFAULTS, "Front desk", [{ label: "Cash advance", amount: -50000 }]);
    expect([l.gross, l.net, l.designation, l.expenseId]).toEqual([64000, 14000, "Front desk", null]);
  });
  it("payChecks", () => {
    const c = payChecks([E("2026-11-22", 360, 1270), E("2026-11-23", 840, 1000), E("2026-11-23", 960, 1100)], [{ personId: "p1", date: "2026-11-25" }], [ANA], PAY_DEFAULTS);
    expect(c.map((x) => x.kind).sort()).toEqual(["long", "noHours", "overlap"]);
  });
  it("payChecks flags edited entries and flat holiday pay", () => {
    const ed = { ...E("2026-11-16", 840, 1320), edited: [{ from: 840, to: 1200, breakMin: 0, by: "u", at: 1, reason: "x" }] };
    const s = { ...PAY_DEFAULTS, holidays: { "2026-11-30": "regular" as const }, mult: { ...PH_MULT, regular: 1 } };
    const c = payChecks([ed, E("2026-11-30", 840, 1320)], [], [ANA], s);
    expect(c.map((x) => x.kind).sort()).toEqual(["edited", "flatHoliday"]);
  });
  it("labels and hm", () => {
    expect(bucketLabel("ordinary", PH_MULT)).toBe("Regular");
    expect(bucketLabel("ordinaryOt", PH_MULT)).toBe("Overtime ×1.25");
    expect(bucketLabel("rest", PH_MULT)).toBe("Rest day ×1.30");
    expect(bucketLabel("regular", PH_MULT)).toBe("Regular holiday ×2.00");
    expect(bucketLabel("night", PH_MULT)).toBe("Night shift +10%");
    expect([hm(570), hm(0), hm(605)]).toEqual(["9:30", "0:00", "10:05"]);
  });
  it("PH_HOLIDAYS has the fixed dates", () => {
    for (const y of [2026, 2027]) {
      expect(PH_HOLIDAYS[`${y}-12-25`]?.kind).toBe("regular");
      expect(PH_HOLIDAYS[`${y}-12-08`]?.kind).toBe("special");
    }
    expect(PH_HOLIDAYS["2026-08-31"]?.kind).toBe("regular");
  });
});
